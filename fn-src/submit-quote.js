// ../kh-supabase/functions/_shared/render_core.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
// ../kh-supabase/functions/_shared/company.ts
var COMPANY_NAME = "KH Logistics LLC";
var COMPANY_ADDRESS = "105 Skyline Dr, Brigham City, UT 84302";
var COMPANY_ADDRESS_UPPER = COMPANY_ADDRESS.toUpperCase();
var COMPANY_MC = "MC-660560";
var COMPANY_USDOT = "2243251";
var COMPANY_FILE_NAME = COMPANY_NAME.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
var AUTHORITY_LINE = `${COMPANY_MC} \u2022 U.S. DOT No. ${COMPANY_USDOT}`;
var COMPANY_PHONES = ["(801) 251-6254", "(801) 215-9702"];
var COMPANY_PHONE_PRIMARY = COMPANY_PHONES[0];
var AUTHORITY_PHONE_LINE = `${AUTHORITY_LINE} \u2022 ${COMPANY_PHONE_PRIMARY}`;
var COMPANY_PHONES_LINE = COMPANY_PHONES.join(" \xB7 ");

// ../kh-supabase/functions/_shared/render_core.ts
function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env configuration");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

// ../kh-supabase/functions/_shared/public_rate_limit.ts
function clientIp(req) {
  const xff = req.headers.get("x-forwarded-for") ?? "";
  const first = xff.split(",")[0]?.trim();
  if (first) return first;
  return (req.headers.get("x-real-ip") ?? "").trim() || "unknown";
}
async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function withinRateLimit(ip) {
  try {
    const salt = Deno.env.get("PUBLIC_TRACK_HASH_SALT") ?? "";
    const ipHash = await sha256Hex(new TextEncoder().encode(`${salt}|${ip}`));
    const admin = serviceClient();
    const { data } = await admin.rpc("public_track_check_rate_limit", { p_ip_hash: ipHash });
    return data === true;
  } catch (err) {
    console.error("public rate limit check failed", err);
    return true;
  }
}

// ../kh-supabase/functions/_shared/mail_message.ts
function sanitizeJobError(message, max = 300) {
  const text = String(message ?? "unknown error").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}\u2026` : text;
}

// ../kh-supabase/functions/_shared/email_jobs.ts
async function logTerminalFailure(admin, args) {
  const { error: insertError } = await admin.from("job_log").insert({
    type: args.type,
    related_id: args.relatedId,
    related_type: args.relatedType,
    recipient: args.recipient,
    status: "failed",
    attempts: 0,
    idempotency_key: null,
    error: sanitizeJobError(args.error),
    meta: args.variant ? { ...args.meta ?? {}, variant: args.variant } : args.meta ?? {},
    actor: args.actor ?? null
  });
  if (insertError) console.error("job_log terminal-failure insert failed:", insertError.message);
}

// ../kh-supabase/functions/submit-quote/index.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
var MAX = { name: 120, email: 254, phone: 32, service: 80, message: 4e3 };
var EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$/;
var SERVICES = [
  "Carrier Services",
  "Insurance Solutions",
  "Permits & Certificates",
  "Rented Trailer Program",
  "Other Support"
];
var SERVICE_LABEL = {
  "Carrier Services": "Carrier Services & Dedicated Lanes",
  "Insurance Solutions": "Commercial Truck Insurance",
  "Permits & Certificates": "Permits, TWIC & Liquor Authorizations",
  "Rented Trailer Program": "Rented Trailer Program",
  "Other Support": "General Inquiries"
};
var clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
var digits = (value) => value.replace(/\D/g, "");
async function sha256Hex2(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
globalThis.__fnHandler = (async (req) => {
  try {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);
    const receivedAt = /* @__PURE__ */ new Date();
    let payload;
    try {
      payload = await req.json();
    } catch {
      return json({ ok: false, error: "Invalid request." }, 400);
    }
    const honeypotHit = String(payload.company_website ?? "").trim().length > 0;
    if (honeypotHit) {
      try {
        const auditAdmin = serviceClient();
        await auditAdmin.from("audit_events").insert({
          entity_type: "quote_request",
          entity_id: `quote:${Date.now()}`,
          action: "honeypot_flagged",
          details: {
            name: String(payload.name ?? "").slice(0, 160),
            email: String(payload.email ?? "").slice(0, 254),
            phone: String(payload.phone ?? "").slice(0, 40),
            service: String(payload.service ?? "").slice(0, 120),
            message: String(payload.message ?? "").slice(0, 1e3),
            ip: clientIp(req),
            at: (/* @__PURE__ */ new Date()).toISOString()
          }
        });
      } catch (err) {
        console.error("submit-quote honeypot audit failed", String(err));
      }
    }
    const name = clean(payload.name, MAX.name);
    const email = clean(payload.email, MAX.email).toLowerCase();
    const rawPhone = clean(payload.phone, MAX.phone);
    const phone = digits(rawPhone);
    const serviceRaw = clean(payload.service ?? payload.subject, MAX.service);
    const service = SERVICES.includes(serviceRaw) ? serviceRaw : "Other Support";
    const message = String(payload.message ?? "").replace(/\r\n/g, "\n").trim().slice(0, MAX.message);
    const source = clean(payload.site, 200) || "https://movewithkhlogistics.com";
    if (name.length < 2) return json({ ok: false, error: "Please enter your full name." }, 400);
    if (!EMAIL_RE.test(email)) return json({ ok: false, error: "Please enter a valid email address, e.g. john@company.com." }, 400);
    if (phone.length < 10 || phone.length > 15) return json({ ok: false, error: "Please enter a phone number with area code \u2014 10 digits." }, 400);
    if (message.length < 10) return json({ ok: false, error: "Please tell us a little more about your trucking needs (10+ characters)." }, 400);
    const ip = clientIp(req);
    if (!await withinRateLimit(ip)) {
      return json({ ok: false, error: `Too many requests \u2014 please wait a moment or call ${COMPANY_PHONE_PRIMARY}.` }, 429);
    }
    const admin = serviceClient();
    const salt = Deno.env.get("PUBLIC_TRACK_HASH_SALT") ?? "";
    const ipHash = await sha256Hex2(new TextEncoder().encode(`${salt}|quote|${ip}`));
    const insertStarted = Date.now();
    const { data: inserted, error: insertError } = await admin.from("quote_requests").insert({
      name,
      email,
      phone,
      service: SERVICE_LABEL[service] ?? service,
      message,
      status: "new",
      source,
      ip_hash: ipHash
    }).select("id, created_at").single();
    const dbMs = Date.now() - insertStarted;
    if (insertError || !inserted) {
      console.error("quote_requests insert failed:", insertError?.message ?? "no row");
      return json({ ok: false, error: `We could not save your request. Please call ${COMPANY_PHONE_PRIMARY}.` }, 500);
    }
    const receivedMs = Date.now() - receivedAt.getTime();
    const quoteId = String(inserted.id);
    const workerUrl = `${Deno.env.get("SUPABASE_URL") ?? ""}/functions/v1/send-quote-emails`;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const workerBody = JSON.stringify({ id: quoteId, received_ms: receivedMs, db_ms: dbMs });
    const dispatchEmails = async () => {
      if (!Deno.env.get("SUPABASE_URL") || !serviceKey) {
        console.error("send-quote-emails: SUPABASE_URL / SERVICE_ROLE_KEY missing \u2014 emails not dispatched");
        return;
      }
      try {
        const response2 = await fetch(workerUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
          body: workerBody
        });
        await response2.body?.cancel();
        if (!response2.ok) throw new Error(`worker ${response2.status}`);
      } catch (err) {
        const message2 = err?.message ?? String(err);
        console.error("send-quote-emails dispatch failed:", message2);
        await logTerminalFailure(admin, {
          type: "quote_email",
          relatedId: quoteId,
          relatedType: "quote_request",
          recipient: null,
          error: `dispatch_failed: ${message2}`,
          meta: { quote_id: quoteId }
        });
      }
    };
    const response = json({ ok: true, id: quoteId, ms: Date.now() - receivedAt.getTime() });
    const runtime = globalThis.EdgeRuntime;
    if (runtime?.waitUntil) {
      void dispatchEmails();
      runtime.waitUntil(new Promise((resolve) => setTimeout(resolve, 400)));
    } else {
      await dispatchEmails();
    }
    return response;
  } catch (err) {
    const message = err?.message ?? String(err);
    console.error("submit-quote crashed:", message);
    return json({ ok: false, error: `server_error: ${message.slice(0, 300)}` }, 500);
  }
});
