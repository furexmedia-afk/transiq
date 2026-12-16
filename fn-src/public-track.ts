// United World Express — public-track edge function
//
// GET|POST /functions/v1/public-track?id=UWE-2026-0001
//   or POST { "identifier": "UWE-2026-0001" }   (tracking ID or PRO number)
//
// The public /track page talks ONLY to this function — never to the database.
// The function:
//   1. Rate-limits by IP: 20 lookups per minute. The IP is SHA-256 hashed
//      (with an optional PUBLIC_TRACK_HASH_SALT secret) before storage; raw
//      IPs never touch the database. Buckets older than 10 minutes are
//      pruned on every check.
//   2. Reads the result from public.get_public_tracking(), a SECURITY DEFINER
//      RPC with a hard field whitelist. The function does not query tables
//      for payload data at all — even it cannot accidentally leak columns.
//
// Rate-limits, then returns get_public_tracking()'s payload verbatim. That
// payload is the owner-approved FULL detail (lane, rate, schedule, slot fee,
// carrier name/DOT) — deliberate public parity with the legacy PHP page
// (owner decision 2026-12-01). bol_on_file remains a boolean; no storage
// paths or file links are ever exposed.
//
// Secrets required (auto-provisioned by Supabase hosted functions):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Optional:
//   PUBLIC_TRACK_HASH_SALT — extra entropy for the stored IP hash.
//
// Deploy:  supabase functions deploy public-track
// (verify_jwt = false in config.toml — callers are the anonymous public.)

import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\/-]{3,99}$/
const RATE_LIMIT_PER_MINUTE = 20

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for') ?? ''
  const first = xff.split(',')[0]?.trim()
  if (first) return first
  return (req.headers.get('x-real-ip') ?? '').trim()
}

function isValidIdentifier(value: unknown): value is string {
  return typeof value === 'string' && IDENTIFIER_PATTERN.test(value.trim())
}


/**
 * Attach stored coordinates. Missing ones are geocoded ONCE, server-side, and
 * written to geocode_cache so the browser never talks to a geocoder and the
 * next lookup for the same address is a plain row read.
 */
async function withCoordinates(
  admin: ReturnType<typeof createClient>,
  payload: Record<string, unknown>,
): Promise<{ tracking: Record<string, unknown>; missing: string[] }> {
  const key = (address: unknown) => String(address ?? '').trim()

  /** Address for one lane point: the load column first, then the outbound stop. */
  const addressFor = (kind: 'pickup' | 'delivery'): string => {
    const direct = String(payload[`${kind}_address`] ?? '').trim()
    if (direct) return direct
    const stops = (payload.stops ?? []) as Array<Record<string, unknown>>
    const stop =
      stops.find((s) => s.leg === 'outbound' && s.stop_type === kind) ?? stops.find((s) => s.stop_type === kind)
    if (!stop) return ''
    return [stop.address, stop.city, stop.state, stop.zip]
      .map((part) => String(part ?? '').trim())
      .filter(Boolean)
      .join(', ')
  }

  const cached = async (address: string) => {
    const q = key(address).toLowerCase()
    if (q.length < 4) return null
    const { data } = await admin.from('geocode_cache').select('lat,lng').eq('q', q).maybeSingle()
    return data && typeof data.lat === 'number' && typeof data.lng === 'number'
      ? { lat: data.lat, lng: data.lng }
      : null
  }

  const pickupAddress = addressFor('pickup')
  const deliveryAddress = addressFor('delivery')
  const [pickup, delivery] = await Promise.all([cached(pickupAddress), cached(deliveryAddress)])

  const missing: string[] = []
  if (!pickup && pickupAddress) missing.push(pickupAddress)
  if (!delivery && deliveryAddress) missing.push(deliveryAddress)

  return { tracking: { ...payload, pickup_coords: pickup, delivery_coords: delivery }, missing }
}

/** Geocode once and store it. Only ever called after the response. */
async function geocodeAndStore(admin: ReturnType<typeof createClient>, address: string): Promise<void> {
  const q = address.trim().toLowerCase()
  if (q.length < 4) return
  const point = await geocode(address)
  if (!point) return
  await admin.from('geocode_cache').upsert({ q, lat: point.lat, lng: point.lng }, { onConflict: 'q' })
}

/**
 * Address → coordinates. Runs ONLY in the background warmer; the response path
 * reads the cache. Two providers, cheapest first:
 *   1. Open-Meteo geocoding (city level, no key, cloud-friendly)
 *   2. Nominatim (street level, 6 s budget)
 * A lane map only needs the city, so tier 1 covers almost every load.
 */
async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean)
  const stateCode = (parts[parts.length - 1] ?? '').match(/\b([A-Z]{2})\b/)?.[1] ?? ''
  const cityCandidates = parts
    .map((p) => p.replace(/\b\d{5}(-\d{4})?\b/g, '').replace(/\b[A-Z]{2}\b/g, '').trim())
    .filter((p) => /^[A-Za-z][A-Za-z .'-]{2,}$/.test(p))
    .reverse()

  for (const city of cityCandidates.slice(0, 2)) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 4000)
      const res = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=en&format=json&countryCode=US`,
        { signal: controller.signal },
      )
      clearTimeout(timer)
      if (res.ok) {
        const body = (await res.json()) as {
          results?: Array<{ latitude?: number; longitude?: number; admin1?: string; country_code?: string }>
        }
        const hits = (body.results ?? []).filter((h) => h.country_code === 'US' && h.latitude != null && h.longitude != null)
        const match = stateCode ? hits.find((h) => (h.admin1 ?? '').length > 0 && (h.admin1 ?? '') === stateName(stateCode)) ?? hits[0] : hits[0]
        if (match?.latitude != null && match?.longitude != null) {
          return { lat: match.latitude, lng: match.longitude }
        }
      }
    } catch {
      /* fall through to the next provider */
    }
  }

  // Street-level fallback (also the better answer for rural addresses).
  const variants = [address]
  if (parts.length >= 3) variants.push(parts.slice(1).join(', '))
  for (const variant of variants) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 6000)
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(variant)}`,
        {
          headers: { 'Accept-Language': 'en', 'User-Agent': 'unitedworldexpressinc.com tracking' },
          signal: controller.signal,
        },
      )
      clearTimeout(timer)
      if (!res.ok) continue
      const hits = (await res.json()) as Array<{ lat?: string; lon?: string }>
      const hit = hits[0]
      if (hit?.lat && hit?.lon) return { lat: Number(hit.lat), lng: Number(hit.lon) }
    } catch {
      /* timeout or network: try the next variant */
    }
  }
  return null
}

/** "TX" → "Texas" for the Open-Meteo admin1 filter. */
const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho',
  IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi',
  MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', DC: 'District of Columbia',
}
const stateName = (code: string): string => STATE_NAMES[code.toUpperCase()] ?? code

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'Tracking service is not configured' }, 500)
  }

  // ── 1. Rate limit by hashed IP ───────────────────────────────────────────
  const ip = clientIp(req)
  const salt = Deno.env.get('PUBLIC_TRACK_HASH_SALT') ?? ''
  // Unidentifiable callers share the "unknown" bucket, so they can't bypass
  // the limit by stripping forwarding headers.
  const ipHash = await sha256Hex(`${salt}|${ip || 'unknown'}`)

  // Server-side only client: the service role key never ships to the browser.
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // ── 2. Resolve the identifier (tracking ID or PRO number) ────────────────
  let identifier: unknown = null
  if (req.method === 'GET') {
    identifier = new URL(req.url).searchParams.get('id')
  } else {
    try {
      const body = await req.json()
      identifier = body?.identifier ?? body?.id ?? null
    } catch {
      return json({ error: 'Request body must be JSON: { "identifier": "UWE-…" }' }, 400)
    }
  }

  const trimmed = typeof identifier === 'string' ? identifier.trim() : ''
  if (!isValidIdentifier(trimmed)) {
    return json({ error: 'Enter a tracking ID (e.g. UWE-2026-0001) or a PRO number.' }, 400)
  }

  // ── 3. ONE round trip: rate limit + whitelisted payload + stored coords ──
  // public_track_lookup() does all three in a single statement — one network
  // hop instead of four. The RPC is service-role only.
  const { data, error } = await admin.rpc('public_track_lookup', {
    p_identifier: trimmed,
    p_ip_hash: ipHash,
  })
  if (error) {
    console.error('public-track lookup failed', error.message)
    return json({ error: 'Tracking is temporarily unavailable' }, 503)
  }
  const result = (data ?? {}) as { allowed?: boolean; tracking?: Record<string, unknown> | null }
  if (result.allowed !== true) {
    return json(
      { error: `Too many lookups. Please wait a minute and try again (limit ${RATE_LIMIT_PER_MINUTE}/minute).` },
      429,
    )
  }
  const payload = result.tracking ?? null
  if (!payload) {
    return json({ error: 'We could not find that tracking ID or PRO number.' }, 404)
  }

  // ── 4. Coordinates come from the cache; a cold address is warmed AFTER ───
  // the response (waitUntil), so plotting a lane for the first time can never
  // slow the page down. The client's quiet retry picks the coordinates up.
  const { tracking, missing } = await withCoordinates(admin, payload)
  if (missing.length > 0) {
    const warm = async () => {
      for (const address of missing) await geocodeAndStore(admin, address)
    }
    const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime
    if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(warm())
    else await warm()
  }
  return json({ tracking })
})
