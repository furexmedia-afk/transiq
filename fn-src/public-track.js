// public-track/index.ts
var { createClient } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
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
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const stateCode = (parts[parts.length - 1] ?? "").match(/\b([A-Z]{2})\b/)?.[1] ?? "";
  const cityCandidates = parts.map((p) => p.replace(/\b\d{5}(-\d{4})?\b/g, "").replace(/\b[A-Z]{2}\b/g, "").trim()).filter((p) => /^[A-Za-z][A-Za-z .'-]{2,}$/.test(p)).reverse();
  for (const city of cityCandidates.slice(0, 2)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4e3);
      const res = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=en&format=json&countryCode=US`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const body = await res.json();
        const hits = (body.results ?? []).filter((h) => h.country_code === "US" && h.latitude != null && h.longitude != null);
        const match = stateCode ? hits.find((h) => (h.admin1 ?? "").length > 0 && (h.admin1 ?? "") === stateName(stateCode)) ?? hits[0] : hits[0];
        if (match?.latitude != null && match?.longitude != null) {
          return { lat: match.latitude, lng: match.longitude };
        }
      }
    } catch {
    }
  }
  const variants = [address];
  if (parts.length >= 3) variants.push(parts.slice(1).join(", "));
  for (const variant of variants) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6e3);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(variant)}`,
        {
          headers: { "Accept-Language": "en", "User-Agent": "unitedworldexpressinc.com tracking" },
          signal: controller.signal
        }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const hits = await res.json();
      const hit = hits[0];
      if (hit?.lat && hit?.lon) return { lat: Number(hit.lat), lng: Number(hit.lon) };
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
      return json({ error: 'Request body must be JSON: { "identifier": "UWE-\u2026" }' }, 400);
    }
  }
  const trimmed = typeof identifier === "string" ? identifier.trim() : "";
  if (!isValidIdentifier(trimmed)) {
    return json({ error: "Enter a tracking ID (e.g. UWE-2026-0001) or a PRO number." }, 400);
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
  const { tracking, missing } = await withCoordinates(admin, payload);
  if (missing.length > 0) {
    const warm = async () => {
      for (const address of missing) await geocodeAndStore(admin, address);
    };
    const edgeRuntime = globalThis.EdgeRuntime;
    if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(warm());
    else await warm();
  }
  return json({ tracking });
});
