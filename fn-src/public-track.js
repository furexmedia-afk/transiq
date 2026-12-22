// ../kh-supabase/functions/public-track/index.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
var corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
var IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\/-]{3,99}$/;
var RATE_LIMIT_PER_MINUTE = 20;
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
async function sha256Hex(input) {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function clientIp(req) {
  const xff = req.headers.get("x-forwarded-for") ?? "";
  const first = xff.split(",")[0]?.trim();
  if (first) return first;
  return (req.headers.get("x-real-ip") ?? "").trim();
}
function isValidIdentifier(value) {
  return typeof value === "string" && IDENTIFIER_PATTERN.test(value.trim());
}
async function withCoordinates(admin, payload) {
  const key = (address) => String(address ?? "").trim();
  const addressFor = (kind) => {
    const direct = String(payload[`${kind}_address`] ?? "").trim();
    if (direct) return direct;
    const stops = payload.stops ?? [];
    const stop = stops.find((s) => s.leg === "outbound" && s.stop_type === kind) ?? stops.find((s) => s.stop_type === kind);
    if (!stop) return "";
    return [stop.address, stop.city, stop.state, stop.zip].map((part) => String(part ?? "").trim()).filter(Boolean).join(", ");
  };
  const cached = async (address) => {
    const q = key(address).toLowerCase();
    if (q.length < 4) return null;
    const { data } = await admin.from("geocode_cache").select("lat,lng").eq("q", q).maybeSingle();
    return data && typeof data.lat === "number" && typeof data.lng === "number" ? { lat: data.lat, lng: data.lng } : null;
  };
  const pickupAddress = addressFor("pickup");
  const deliveryAddress = addressFor("delivery");
  const [pickup, delivery] = await Promise.all([cached(pickupAddress), cached(deliveryAddress)]);
  const missing = [];
  if (!pickup && pickupAddress) missing.push(pickupAddress);
  if (!delivery && deliveryAddress) missing.push(deliveryAddress);
  return { tracking: { ...payload, pickup_coords: pickup, delivery_coords: delivery }, missing };
}
async function geocodeAndStore(admin, address) {
  const q = address.trim().toLowerCase();
  if (q.length < 4) return;
  const point = await geocode(address);
  if (!point) return;
  await admin.from("geocode_cache").upsert({ q, lat: point.lat, lng: point.lng }, { onConflict: "q" });
}
async function geocode(address) {
  const query = address.replace(/\s+/g, " ").trim();
  if (query.length < 4) return null;
  const parts = query.split(",").map((p) => p.trim()).filter(Boolean);
  const stateCode = query.match(/\b([A-Z]{2})\b(?:\s+\d{5})?/)?.[1] ?? "";
  const timed = async (url, ms, headers = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await fetch(url, { headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
  const ok = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  try {
    const res = await timed(
      `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(query)}&benchmark=Public_AR_Current&format=json`,
      5e3
    );
    if (res.ok) {
      const body = await res.json();
      const c = body.result?.addressMatches?.[0]?.coordinates;
      if (c?.x != null && c?.y != null) {
        const hit = ok(c.y, c.x);
        if (hit) return hit;
      }
    }
  } catch {
  }
  for (const variant of query.length > 0 ? [query] : []) {
    try {
      const res = await timed(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(variant)}`,
        6e3,
        { "Accept-Language": "en", "User-Agent": "movewithkhlogistics.com tracking" }
      );
      if (!res.ok) break;
      const hits = await res.json();
      const hit = hits[0];
      if (hit?.lat && hit?.lon) {
        const point = ok(Number(hit.lat), Number(hit.lon));
        if (point) return point;
      }
    } catch {
    }
  }
  try {
    const res = await timed(`https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(query)}`, 6e3);
    if (res.ok) {
      const body = await res.json();
      const c = body.features?.[0]?.geometry?.coordinates;
      if (c && c.length === 2) {
        const point = ok(c[1], c[0]);
        if (point) return point;
      }
    }
  } catch {
  }
  const cityCandidates = parts.map((p) => p.replace(/\b\d{5}(-\d{4})?\b/g, "").replace(/\b[A-Z]{2}\b/g, "").trim()).filter((p) => /^[A-Za-z][A-Za-z .'-]{2,}$/.test(p) && !/^\d/.test(p)).reverse();
  for (const city of cityCandidates.slice(0, 2)) {
    try {
      const res = await timed(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=en&format=json&countryCode=US`,
        4e3
      );
      if (!res.ok) continue;
      const body = await res.json();
      const hits = (body.results ?? []).filter((h) => h.country_code === "US" && h.latitude != null && h.longitude != null);
      const match = stateCode ? hits.find((h) => (h.admin1 ?? "") === stateName(stateCode)) ?? hits[0] : hits[0];
      if (match?.latitude != null && match?.longitude != null) {
        const point = ok(match.latitude, match.longitude);
        if (point) return point;
      }
    } catch {
    }
  }
  return null;
}
var STATE_NAMES = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
  DC: "District of Columbia"
};
var stateName = (code) => STATE_NAMES[code.toUpperCase()] ?? code;
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Tracking service is not configured" }, 500);
  }
  const ip = clientIp(req);
  const salt = Deno.env.get("PUBLIC_TRACK_HASH_SALT") ?? "";
  const ipHash = await sha256Hex(`${salt}|${ip || "unknown"}`);
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  let identifier = null;
  if (req.method === "GET") {
    identifier = new URL(req.url).searchParams.get("id");
  } else {
    try {
      const body = await req.json();
      identifier = body?.identifier ?? body?.id ?? null;
    } catch {
      return json({ error: 'Request body must be JSON: { "identifier": "KH-\u2026" }' }, 400);
    }
  }
  const trimmed = typeof identifier === "string" ? identifier.trim() : "";
  if (!isValidIdentifier(trimmed)) {
    return json({ error: "Enter a tracking ID (e.g. KH-2026-0001) or a PRO number." }, 400);
  }
  const { data, error } = await admin.rpc("public_track_lookup", {
    p_identifier: trimmed,
    p_ip_hash: ipHash
  });
  if (error) {
    console.error("public-track lookup failed", error.message);
    return json({ error: "Tracking is temporarily unavailable" }, 503);
  }
  const result = data ?? {};
  if (result.allowed !== true) {
    return json(
      { error: `Too many lookups. Please wait a minute and try again (limit ${RATE_LIMIT_PER_MINUTE}/minute).` },
      429
    );
  }
  const payload = result.tracking ?? null;
  if (!payload) {
    return json({ error: "We could not find that tracking ID or PRO number." }, 404);
  }
  const first = await withCoordinates(admin, payload);
  if (first.missing.length === 0) return json({ tracking: first.tracking });
  await Promise.all(first.missing.map((address) => geocodeAndStore(admin, address)));
  const resolved = await withCoordinates(admin, payload);
  return json({ tracking: resolved.tracking });
});
