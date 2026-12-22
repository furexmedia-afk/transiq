// ../kh-supabase/functions/_shared/render_core.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
// ../kh-supabase/functions/_shared/company.ts
var COMPANY_NAME = "KH Logistics LLC";
var COMPANY_LEGAL_NAME = "KH LOGISTICS LLC";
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
var LEGACY_IDENTITY_RE = /iq\s*freight|iqfreightinc/i;
function displayIdentity(value) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  if (s.includes("@")) return s;
  if (LEGACY_IDENTITY_RE.test(s)) return "";
  return s;
}
var FALLBACK_COMPANY = {
  legalName: COMPANY_LEGAL_NAME,
  address: COMPANY_ADDRESS_UPPER,
  phone: COMPANY_PHONE_PRIMARY,
  email: "",
  emailPhone1: COMPANY_PHONE_PRIMARY,
  emailPhone2: "",
  emailOnboarding: "",
  emailBilling: "",
  dispatchLabel: "Dispatch Team",
  dispatchPhone: COMPANY_PHONE_PRIMARY,
  dispatchEmail: "",
  signLinkTtlDays: 7
};
var TTL_MIN = 1;
var TTL_MAX = 30;
var clampTtl = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return FALLBACK_COMPANY.signLinkTtlDays;
  return Math.min(TTL_MAX, Math.max(TTL_MIN, Math.trunc(n)));
};
var CHROME_COLUMNS = "legal_name, address, phone, email";
var EMAIL_COLUMNS = ", email_phone_1, email_phone_2, email_onboarding, email_billing, dispatch_label, dispatch_phone, dispatch_email, sign_link_ttl_days";
async function loadCompanyProfile(admin) {
  const parse = (data, withEmail) => {
    const str = (v, fallback) => {
      const s = String(v ?? "").trim();
      return s || fallback;
    };
    if (!data) return FALLBACK_COMPANY;
    const legalName = displayIdentity(str(data.legal_name, FALLBACK_COMPANY.legalName));
    const base = {
      legalName,
      address: str(data.address, FALLBACK_COMPANY.address),
      phone: String(data.phone ?? "").trim(),
      email: displayIdentity(data.email),
      emailPhone1: FALLBACK_COMPANY.emailPhone1,
      emailPhone2: FALLBACK_COMPANY.emailPhone2,
      emailOnboarding: FALLBACK_COMPANY.emailOnboarding,
      emailBilling: FALLBACK_COMPANY.emailBilling,
      dispatchLabel: FALLBACK_COMPANY.dispatchLabel,
      dispatchPhone: FALLBACK_COMPANY.dispatchPhone,
      dispatchEmail: FALLBACK_COMPANY.dispatchEmail,
      signLinkTtlDays: FALLBACK_COMPANY.signLinkTtlDays
    };
    if (!withEmail) return base;
    return {
      ...base,
      emailPhone1: str(data.email_phone_1, FALLBACK_COMPANY.emailPhone1),
      emailPhone2: String(data.email_phone_2 ?? "").trim(),
      emailOnboarding: displayIdentity(str(data.email_onboarding, FALLBACK_COMPANY.emailOnboarding)),
      emailBilling: displayIdentity(str(data.email_billing, FALLBACK_COMPANY.emailBilling)),
      dispatchLabel: str(data.dispatch_label, FALLBACK_COMPANY.dispatchLabel),
      dispatchPhone: str(data.dispatch_phone, FALLBACK_COMPANY.dispatchPhone),
      dispatchEmail: displayIdentity(str(data.dispatch_email, FALLBACK_COMPANY.dispatchEmail)),
      signLinkTtlDays: clampTtl(data.sign_link_ttl_days)
    };
  };
  try {
    const full = await admin.from("company_profile").select(CHROME_COLUMNS + EMAIL_COLUMNS).eq("id", true).maybeSingle();
    if (!full.error) {
      if (!full.data) {
        console.warn("company_profile: no row \u2014 using built-in default identity");
        return FALLBACK_COMPANY;
      }
      return parse(full.data, true);
    }
    console.warn("company_profile full select failed \u2014 retrying chrome columns only:", full.error);
    const chrome = await admin.from("company_profile").select(CHROME_COLUMNS).eq("id", true).maybeSingle();
    if (chrome.error || !chrome.data) {
      console.warn("company_profile unavailable \u2014 using built-in default identity:", chrome.error ?? "no row");
      return FALLBACK_COMPANY;
    }
    return parse(chrome.data, false);
  } catch (err) {
    console.warn("company_profile lookup failed \u2014 using built-in default identity:", err);
    return FALLBACK_COMPANY;
  }
}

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

// ../kh-supabase/functions/_shared/ratecon_blocks.ts
var RATE_CON_BLOCK_KEYS = [
  "special_instructions",
  "remarks",
  "payment_options",
  "master_agreement_supplement"
];
function extractBlock(html, key) {
  const re = new RegExp(`<!--\\s*block:${key}\\s*-->([\\s\\S]*?)<!--\\s*/block\\s*-->`, "i");
  const match = re.exec(html);
  return match ? match[1].trim() : null;
}
var snapString = (snapshot, key) => {
  const value = snapshot[key];
  return value == null ? "" : String(value).trim();
};
async function loadTemplateBlocks(admin, templateVersion) {
  const { data: templates, error } = await admin.from("document_templates").select("id, name, version, body_html").eq("type", "ratecon").eq("version", Number(templateVersion)).order("created_at", { ascending: false });
  if (error) return { ok: false, error: `Template lookup failed: ${error.message}` };
  const template = (templates ?? [])[0];
  if (!template) {
    return { ok: false, error: `Template version ${templateVersion} for type 'ratecon' was not found \u2014 contact dispatch.` };
  }
  const bodyHtml = String(template.body_html ?? "");
  const blocks = {
    special_instructions: extractBlock(bodyHtml, "special_instructions"),
    remarks: extractBlock(bodyHtml, "remarks"),
    payment_options: extractBlock(bodyHtml, "payment_options"),
    master_agreement_supplement: extractBlock(bodyHtml, "master_agreement_supplement")
  };
  const missing = RATE_CON_BLOCK_KEYS.filter((key) => !blocks[key]);
  if (missing.length > 0) {
    return { ok: false, error: `Template v${template.version} is missing sentinel block(s): ${missing.join(", ")} \u2014 contact dispatch.` };
  }
  return { ok: true, blocks };
}

// ../kh-supabase/functions/_shared/ratecon_pdf.ts
var {  PDFDocument, rgb  } = globalThis.__deps["npm:pdf-lib@1.17.1"]
var fontkit = globalThis.__deps["npm:@pdf-lib/fontkit@1.1.1"].default
var PAGE_W = 612;
var PAGE_H = 792;
var MARGIN = 29;
var CONTENT_W = PAGE_W - MARGIN * 2;
var CONTENT_TOP = PAGE_H - 46;
var INK = rgb(0.08, 0.08, 0.08);
var BAR = rgb(0.2, 0.2, 0.2);
var LABEL_BG = rgb(0.925, 0.925, 0.925);
var YELLOW = rgb(0.992, 0.945, 0.769);
var YELLOW_EDGE = rgb(0.35, 0.35, 0.35);
var BLUE = rgb(0.902, 0.941, 0.98);
var BLUE_EDGE = rgb(0.45, 0.56, 0.67);
var SUPPLEMENT_BG = rgb(1, 1, 1);
var SUPPLEMENT_EDGE = rgb(0.4, 0.4, 0.4);
var GOLD = rgb(0.42, 0.36, 0.05);
var HIGHLIGHT = rgb(0.98, 0.92, 0.62);
var GRAY = rgb(0.42, 0.42, 0.42);
var HAIRLINE = rgb(0.55, 0.55, 0.55);
var ROW_LINE = rgb(0.35, 0.35, 0.35);
function sanitizeText(input) {
  if (input == null) return "";
  return String(input).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").replace(/\u00AD/g, "");
}
function decodeEntities(input) {
  return input.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}
var RATECON_TIME_ZONE = "America/Denver";
var zoneLabel = (date) => new Intl.DateTimeFormat("en-US", { timeZone: RATECON_TIME_ZONE, timeZoneName: "short" }).formatToParts(date).find((p) => p.type === "timeZoneName")?.value ?? "CT";
function confirmationParts(date) {
  const fmt = (opts) => new Intl.DateTimeFormat("en-US", { timeZone: RATECON_TIME_ZONE, hour12: false, ...opts });
  const h24 = (opts) => new Intl.DateTimeFormat("en-US", { timeZone: RATECON_TIME_ZONE, hour12: false, ...opts });
  const timeParts = h24({ hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(date);
  const timeStr = timeParts.map((part) => part.type === "hour" && part.value === "24" ? "00" : part.value).join("");
  const full = `${fmt({ month: "2-digit", day: "2-digit", year: "numeric" }).format(date)} ${timeStr}`;
  const box = `${fmt({ month: "2-digit", day: "2-digit", year: "2-digit" }).format(date)} ${timeStr}`;
  return {
    full,
    box,
    zoneLabel: zoneLabel(date),
    dateOnly: new Intl.DateTimeFormat("en-CA", {
      timeZone: RATECON_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(date)
  };
}
function parseRuns(html) {
  const out = [];
  const segments = sanitizeText(html).split(/<br\s*\/?>/gi);
  for (const segment of segments) {
    const tokenRe = /<(strong|b)>([\s\S]*?)<\/\1>/gi;
    let last = 0;
    let match;
    const push = (text, bold) => {
      const clean = decodeEntities(text.replace(/<[^>]+>/g, " ")).replace(/[ \t]+/g, " ").trim();
      if (clean) out.push({ text: clean, bold });
    };
    while (match = tokenRe.exec(segment)) {
      push(segment.slice(last, match.index), false);
      push(match[2], true);
      last = tokenRe.lastIndex;
    }
    push(segment.slice(last), false);
    out.push({ text: "\n", bold: false });
  }
  if (out.length > 0) out.pop();
  return out;
}
function parseBlockHtml(htmlRaw) {
  const src = sanitizeText(htmlRaw).replace(/<!--[\s\S]*?-->/g, "");
  const blocks = [];
  const tagRe = /<(h2|h3|p|ul|ol)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match;
  while (match = tagRe.exec(src)) {
    const tag = match[1].toLowerCase();
    const inner = match[3];
    if (tag === "h2") continue;
    if (tag === "ul" || tag === "ol") {
      const liRe = /<li(\s[^>]*)?>([\s\S]*?)<\/li>/gi;
      let li;
      while (li = liRe.exec(inner)) blocks.push({ kind: "li", runs: parseRuns(li[2]) });
      continue;
    }
    const parsed = parseRuns(inner);
    blocks.push({
      kind: tag === "h3" ? "h3" : "p",
      runs: tag === "h3" ? parsed.map((run) => ({ ...run, bold: true })) : parsed
    });
  }
  const orphan = src.replace(/<(h2|h3|p|ul|ol)(\s[^>]*)?>[\s\S]*?<\/\1>/gi, " ").trim();
  if (orphan) blocks.push({ kind: "p", runs: parseRuns(orphan) });
  return blocks;
}

// ../kh-supabase/functions/get-ratecon-by-token/index.ts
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
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const ip = clientIp(req);
  if (!await withinRateLimit(ip)) {
    return json({ ok: false, reason: "rate_limited", message: "Too many attempts. Please wait a minute and try again." }, 429);
  }
  let token = "";
  let action = "info";
  if (req.method === "GET") {
    const params = new URL(req.url).searchParams;
    token = (params.get("token") ?? "").trim().toLowerCase();
    action = params.get("action") === "download" ? "download" : "info";
  } else {
    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Request body must be JSON: { "token": "<64-hex>" }' }, 400);
    }
    token = typeof body.token === "string" ? body.token.trim().toLowerCase() : "";
    action = body.action === "download" ? "download" : "info";
  }
  if (!TOKEN_RE.test(token)) return json({ ok: false, reason: "not_found", message: "This signing link is not valid." }, 404);
  let admin;
  try {
    admin = serviceClient();
  } catch (err) {
    return json({ error: err.message }, 500);
  }
  const { data: ratecon, error } = await admin.from("ratecons").select("id, load_id, pro_number, revision, status, doc_id, pdf_path, issued_at, signed_at, template_version, field_snapshot, sign_token_revision, token_expires_at, carrier_id").eq("sign_token", token).maybeSingle();
  if (error) return json({ error: `RateCon lookup failed: ${error.message}` }, 500);
  if (!ratecon) {
    return json({ ok: false, reason: "not_found", message: "This signing link is not valid. Please use the link from your email." }, 404);
  }
  const status = String(ratecon.status);
  if (status === "signed") {
    return json({
      ok: false,
      reason: "already_signed",
      message: "This Rate Confirmation has already been signed and received by our team Inc.",
      signed_at: ratecon.signed_at ?? null
    }, 409);
  }
  if (status === "voided") {
    return json({ ok: false, reason: "voided", message: "This Rate Confirmation was voided. Please contact dispatch for a replacement." }, 410);
  }
  if (Number(ratecon.sign_token_revision ?? -1) !== Number(ratecon.revision)) {
    return json({
      ok: false,
      reason: "superseded",
      message: "A newer revision of this Rate Confirmation was issued. Please sign using the link in the latest email."
    }, 410);
  }
  if (status !== "issued" && status !== "superseded") {
    return json({ ok: false, reason: "not_issued", message: "This document has not been issued yet." }, 409);
  }
  if (ratecon.load_id && ratecon.carrier_id) {
    const { data: loadRow } = await admin.from("loads").select("carrier_id").eq("id", ratecon.load_id).maybeSingle();
    if (loadRow && String(loadRow.carrier_id ?? "") !== String(ratecon.carrier_id)) {
      return json({
        ok: false,
        reason: "superseded",
        message: "This Rate Confirmation was issued to a different carrier and is no longer valid for this load. Please contact dispatch."
      }, 410);
    }
  }
  if (ratecon.token_expires_at && new Date(String(ratecon.token_expires_at)).getTime() <= Date.now()) {
    return json({
      ok: false,
      reason: "expired",
      message: "This signing link has expired. Contact dispatch and we will send you a fresh one.",
      expires_at: ratecon.token_expires_at
    }, 410);
  }
  const snapshot = ratecon.field_snapshot ?? {};
  const company = await loadCompanyProfile(admin);
  const issuedAt = ratecon.issued_at ? new Date(String(ratecon.issued_at)) : /* @__PURE__ */ new Date();
  const confirmation = confirmationParts(issuedAt);
  const pdfPath = typeof ratecon.pdf_path === "string" ? ratecon.pdf_path : "";
  const pdfFilename = pdfPath ? pdfPath.split("/").pop() ?? `KH-RateConfirmation-${snapString(snapshot, "pro_number")}.pdf` : "";
  const pro = snapString(snapshot, "pro_number") || (ratecon.pro_number == null ? "" : String(ratecon.pro_number).trim()) || (ratecon.doc_id == null ? "" : String(ratecon.doc_id));
  if (action === "download") {
    if (!pdfPath) return json({ ok: false, reason: "no_pdf", message: "The PDF is not stored for this Rate Confirmation yet." }, 409);
    const { data: blob, error: downloadError } = await admin.storage.from("documents").download(pdfPath);
    if (downloadError || !blob) {
      return json({ ok: false, reason: "no_pdf", message: `The stored PDF could not be read: ${downloadError?.message ?? "empty file"}` }, 500);
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${pdfFilename}"`,
        "Cache-Control": "no-store"
      }
    });
  }
  const blocksResult = await loadTemplateBlocks(admin, Number(ratecon.template_version));
  if (!blocksResult.ok) return json({ ok: false, reason: "template_missing", message: blocksResult.error }, 409);
  const blocks = blocksResult.blocks;
  return json({
    ok: true,
    action: "info",
    doc_id: ratecon.doc_id,
    pro_number: pro,
    revision: ratecon.revision,
    issued_at: ratecon.issued_at,
    pdf_filename: pdfFilename,
    confirmation: { full: confirmation.full, date_only: confirmation.dateOnly, box: confirmation.box },
    snapshot,
    blocks: {
      special_instructions: parseBlockHtml(blocks.special_instructions),
      remarks: parseBlockHtml(blocks.remarks),
      payment_options: parseBlockHtml(blocks.payment_options),
      master_agreement_supplement: parseBlockHtml(blocks.master_agreement_supplement)
    },
    company: { legalName: company.legalName, address: company.address, phone: company.phone, email: company.email },
    // Field hints for the client (validated server-side again on submit).
    sign: { signature_max_bytes: 4e5 }
  });
});
