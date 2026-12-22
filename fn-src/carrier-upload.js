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

// ../kh-supabase/functions/carrier-upload/index.ts
var corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
var TOKEN_RE = /^[0-9a-f]{64}$/i;
var MAX_BYTES = 15 * 1024 * 1024;
var MAX_FILES = 5;
var ALLOWED_TYPES = /* @__PURE__ */ new Set(["application/pdf", "image/jpeg", "image/png"]);
async function lookupToken(admin, token) {
  const { data, error } = await admin.from("carrier_upload_tokens").select("id, load_id, carrier_id, expires_at, revoked_at").eq("token", token).maybeSingle();
  if (error) {
    console.error("carrier_upload_tokens lookup failed:", error.message);
    return "error";
  }
  return data ?? null;
}
function tokenProblem(row) {
  if (!row) {
    return { status: 404, body: { ok: false, reason: "not_found", message: "This upload link is not valid. Please check the link from our team dispatch." } };
  }
  if (row.revoked_at) {
    return { status: 410, body: { ok: false, reason: "revoked", message: "This upload link was revoked. Please contact dispatch for a new one." } };
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return { status: 410, body: { ok: false, reason: "expired", message: "This upload link has expired. Please contact dispatch for a new one." } };
  }
  return null;
}
var safeName = (name) => {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, "_");
  return clean.length > 80 ? clean.slice(-80) : clean || "file";
};
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = clientIp(req);
  if (!await withinRateLimit(ip)) {
    return json({ ok: false, reason: "rate_limited", message: "Too many attempts. Please wait a minute and try again." }, 429);
  }
  let admin;
  try {
    admin = serviceClient();
  } catch (err) {
    return json({ error: err.message }, 500);
  }
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    let body;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, reason: "bad_request", message: 'Request body must be JSON: { "token": "<64-hex>" }' }, 400);
    }
    const token2 = typeof body.token === "string" ? body.token.trim().toLowerCase() : "";
    if (!TOKEN_RE.test(token2)) {
      return json({ ok: false, reason: "not_found", message: "This upload link is not valid." }, 404);
    }
    const row2 = await lookupToken(admin, token2);
    if (row2 === "error") return json({ ok: false, reason: "error", message: "Something went wrong \u2014 please try again." }, 500);
    const problem2 = tokenProblem(row2);
    if (problem2) return json(problem2.body, problem2.status);
    const [{ data: load }, { data: carrier }] = await Promise.all([
      admin.from("loads").select("tracking_id, pro_number").eq("id", row2.load_id).maybeSingle(),
      admin.from("carriers").select("legal_name").eq("id", row2.carrier_id).maybeSingle()
    ]);
    return json({
      ok: true,
      load_tracking_id: load?.tracking_id ?? null,
      pro_number: load?.pro_number ?? null,
      carrier_name: carrier?.legal_name ?? "Carrier",
      accept: "application/pdf, image/jpeg, image/png",
      max_bytes: MAX_BYTES,
      max_files: MAX_FILES,
      expires_at: row2.expires_at
    });
  }
  let form;
  try {
    form = await req.formData();
  } catch {
    return json({ ok: false, reason: "bad_request", message: "Expected multipart form data with a token and files." }, 400);
  }
  const token = String(form.get("token") ?? "").trim().toLowerCase();
  if (!TOKEN_RE.test(token)) {
    return json({ ok: false, reason: "not_found", message: "This upload link is not valid." }, 404);
  }
  const row = await lookupToken(admin, token);
  if (row === "error") return json({ ok: false, reason: "error", message: "Something went wrong \u2014 please try again." }, 500);
  const problem = tokenProblem(row);
  if (problem) return json(problem.body, problem.status);
  const files = form.getAll("files").filter((value) => value instanceof File);
  if (files.length === 0) {
    return json({ ok: false, reason: "no_files", message: "Attach at least one file (PDF, JPG or PNG)." }, 422);
  }
  if (files.length > MAX_FILES) {
    return json({ ok: false, reason: "too_many_files", message: `Upload at most ${MAX_FILES} files at a time.` }, 422);
  }
  for (const file of files) {
    if (!ALLOWED_TYPES.has(file.type)) {
      return json({ ok: false, reason: "bad_type", message: `\u201C${file.name}\u201D must be a PDF, JPG or PNG.` }, 415);
    }
    if (file.size === 0) {
      return json({ ok: false, reason: "empty_file", message: `\u201C${file.name}\u201D is empty.` }, 422);
    }
    if (file.size > MAX_BYTES) {
      return json({ ok: false, reason: "too_large", message: `\u201C${file.name}\u201D is larger than 15 MB.` }, 413);
    }
  }
  const { data: existing } = await admin.from("documents").select("version").eq("load_id", row.load_id).eq("doc_type", "pod").order("version", { ascending: false }).limit(1);
  const nextVersion = (existing?.[0]?.version ?? 0) + 1;
  const registered = [];
  for (const [index, file] of files.entries()) {
    const path = `pod/${row.load_id}/carrier-${Date.now()}-${index}-${safeName(file.name)}`;
    const { error: uploadError } = await admin.storage.from("documents").upload(path, file, { upsert: false, contentType: file.type });
    if (uploadError) {
      console.error("carrier-upload storage failed:", uploadError.message);
      return json({
        ok: false,
        reason: "storage_failed",
        message: `Upload failed for \u201C${file.name}\u201D: ${uploadError.message}. ${registered.length} file(s) were stored before the error.`,
        uploaded: registered.length
      }, 503);
    }
    const { error: docError } = await admin.from("documents").insert({
      load_id: row.load_id,
      carrier_id: row.carrier_id,
      doc_type: "pod",
      version: nextVersion + index,
      storage_path: path,
      uploaded_by: null,
      // carrier upload — no staff user
      review_status: "pending"
      // shows up for dispatch as "Pending review"
    });
    if (docError) {
      console.error("carrier-upload register failed:", docError.message);
      return json({
        ok: false,
        reason: "register_failed",
        message: `\u201C${file.name}\u201D was stored but could not be registered: ${docError.message}`,
        uploaded: registered.length
      }, 500);
    }
    registered.push({ version: nextVersion + index, path });
  }
  return json({ ok: true, uploaded: registered.length, pending_review: true });
});
