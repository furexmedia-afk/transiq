var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// kh-supabase/functions/_shared/mail_message.ts
function htmlToText(html) {
  let text = String(html ?? "");
  text = text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  text = text.replace(/<\s*(br|\/p|\/div|\/tr|\/li|\/h[1-6])\s*\/?>/gi, "\n");
  text = text.replace(/<\s*li[^>]*>/gi, "\u2022 ");
  text = text.replace(/<[^>]+>/g, "");
  text = text.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
  text = text.split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).filter((line, index, lines) => !(line === "" && lines[index - 1] === "")).join("\n");
  return text.trim().slice(0, 8e3);
}
function buildIdempotencyKey(parts) {
  const clean = (value) => String(value ?? "-").trim().toLowerCase().replace(/\s+/g, "") || "-";
  return [
    clean(parts.type),
    clean(parts.relatedType),
    clean(parts.relatedId),
    clean(parts.variant),
    clean(parts.recipient)
  ].join(":");
}
function sanitizeJobError(message, max = 300) {
  const text = String(message ?? "unknown error").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}\u2026` : text;
}
function scrubSecrets(message, secrets) {
  let out = message;
  for (const secret of secrets) {
    const value = (secret ?? "").trim();
    if (value.length >= 4) out = out.split(value).join("***");
  }
  return out;
}
function bytesToBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  const CHUNK = 32768;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
var init_mail_message = __esm({
  "kh-supabase/functions/_shared/mail_message.ts"() {
  }
});

// kh-supabase/functions/_shared/company.ts
function displayIdentity(value) {
  const s3 = String(value ?? "").trim();
  if (!s3) return "";
  if (s3.includes("@")) return s3;
  if (LEGACY_IDENTITY_RE.test(s3)) return "";
  return s3;
}
async function loadCompanyProfile(admin) {
  const parse = (data, withEmail) => {
    const str = (v, fallback) => {
      const s3 = String(v ?? "").trim();
      return s3 || fallback;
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
var COMPANY_NAME, COMPANY_LEGAL_NAME, COMPANY_ADDRESS, COMPANY_ADDRESS_UPPER, COMPANY_MC, COMPANY_USDOT, COMPANY_FILE_NAME, AUTHORITY_LINE, COMPANY_PHONES, COMPANY_PHONE_PRIMARY, AUTHORITY_PHONE_LINE, COMPANY_PHONES_LINE, LEGACY_IDENTITY_RE, FALLBACK_COMPANY, TTL_MIN, TTL_MAX, clampTtl, CHROME_COLUMNS, EMAIL_COLUMNS;
var init_company = __esm({
  "kh-supabase/functions/_shared/company.ts"() {
    COMPANY_NAME = "KH Logistics LLC";
    COMPANY_LEGAL_NAME = "KH LOGISTICS LLC";
    COMPANY_ADDRESS = "105 Skyline Dr, Brigham City, UT 84302";
    COMPANY_ADDRESS_UPPER = COMPANY_ADDRESS.toUpperCase();
    COMPANY_MC = "MC-660560";
    COMPANY_USDOT = "2243251";
    COMPANY_FILE_NAME = COMPANY_NAME.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    AUTHORITY_LINE = `${COMPANY_MC} \u2022 U.S. DOT No. ${COMPANY_USDOT}`;
    COMPANY_PHONES = ["(801) 251-6254", "(801) 215-9702"];
    COMPANY_PHONE_PRIMARY = COMPANY_PHONES[0];
    AUTHORITY_PHONE_LINE = `${AUTHORITY_LINE} \u2022 ${COMPANY_PHONE_PRIMARY}`;
    COMPANY_PHONES_LINE = COMPANY_PHONES.join(" \xB7 ");
    LEGACY_IDENTITY_RE = /iq\s*freight|iqfreightinc/i;
    FALLBACK_COMPANY = {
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
    TTL_MIN = 1;
    TTL_MAX = 30;
    clampTtl = (value) => {
      const n = Number(value);
      if (!Number.isFinite(n)) return FALLBACK_COMPANY.signLinkTtlDays;
      return Math.min(TTL_MAX, Math.max(TTL_MIN, Math.trunc(n)));
    };
    CHROME_COLUMNS = "legal_name, address, phone, email";
    EMAIL_COLUMNS = ", email_phone_1, email_phone_2, email_onboarding, email_billing, dispatch_label, dispatch_phone, dispatch_email, sign_link_ttl_days";
  }
});

// kh-supabase/functions/_shared/mail_routing.ts
function mailboxFor(flow, profile) {
  const key = `MAIL_FROM_${flow.toUpperCase()}`;
  const fromEnv = read(key);
  if (looksLikeEmail(fromEnv)) return fromEnv;
  if (profile) {
    const fromProfile = flow === "billing" ? profile.emailBilling : flow === "onboarding" ? profile.emailOnboarding : "";
    const trimmed = String(fromProfile ?? "").trim();
    if (looksLikeEmail(trimmed)) return trimmed;
  }
  return FLOW_MAILBOX[flow];
}
var FLOW_MAILBOX, MAIL_FROM_NAME, read, looksLikeEmail;
var init_mail_routing = __esm({
  "kh-supabase/functions/_shared/mail_routing.ts"() {
    init_company();
    FLOW_MAILBOX = {
      billing: "billing@movewithkhlogistics.com",
      onboarding: "onboarding@movewithkhlogistics.com",
      support: "support@movewithkhlogistics.com",
      /**
       * notifications@ — the SENDER for owner copies (round 15). Owner mail used to
       * leave the same mailbox it was delivered to (onboarding@ → onboarding@),
       * which Gmail/Hostinger treat as a self-send and push to Spam. Client mail
       * keeps its flow mailbox; owner copies leave from notifications@ with
       * Reply-To = client. Needs SMTP_PASS_NOTIFICATIONS in Supabase once the
       * mailbox exists in hPanel.
       */
      notifications: "notifications@movewithkhlogistics.com"
    };
    MAIL_FROM_NAME = COMPANY_NAME;
    read = (key) => (Deno.env.get(key) ?? "").trim();
    looksLikeEmail = (value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
  }
});

// kh-supabase/functions/_shared/smtp_mail.ts
function smtpConfigFor(flow = "billing", profile) {
  const read2 = (key) => (Deno.env.get(key) ?? "").trim();
  const host = read2("SMTP_HOST") || DEFAULT_HOST;
  const mailbox = mailboxFor(flow, profile);
  const fromName = read2("SMTP_FROM_NAME") || MAIL_FROM_NAME;
  const perFlowPass = read2(`SMTP_PASS_${flow.toUpperCase()}`);
  if (!perFlowPass && flow === "notifications") {
    const billingPass = read2("SMTP_PASS_BILLING");
    if (billingPass) {
      const billingBox = mailboxFor("billing", profile);
      return {
        ok: true,
        config: {
          host,
          port: PORT,
          user: billingBox,
          pass: billingPass,
          fromName,
          fromEmail: billingBox,
          replyTo: billingBox,
          flow,
          identity: "flow"
        }
      };
    }
  }
  const legacyUser = read2("SMTP_USER");
  const legacyPass = read2("SMTP_PASS");
  const legacyFrom = read2("SMTP_FROM_EMAIL") || legacyUser;
  const identity = perFlowPass ? "flow" : "legacy";
  const user = identity === "flow" ? mailbox : legacyUser || mailbox;
  const pass = identity === "flow" ? perFlowPass : legacyPass;
  const fromEmail = identity === "flow" ? mailbox : legacyFrom || mailbox;
  const missing = [];
  if (!pass) missing.push(identity === "flow" ? `SMTP_PASS_${flow.toUpperCase()}` : "SMTP_PASS (or SMTP_PASS_" + flow.toUpperCase() + ")");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user)) missing.push("SMTP_USER (or MAIL_FROM_" + flow.toUpperCase() + ")");
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    config: { host, port: PORT, user, pass, fromName, fromEmail, replyTo: fromEmail, flow, identity }
  };
}
async function transport(config) {
  const key = `${config.host}|${config.port}|${config.user}`;
  const existing = transports.get(key);
  if (existing) return existing;
  const mod = globalThis.__deps["npm:nodemailer@6.9.16"];
  const nodemailer = mod.default ?? mod;
  const created = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: true,
    // implicit TLS on 465
    auth: { user: config.user, pass: config.pass },
    // One pool per sender mailbox. Two slots so the client copy and the owner
    // copy leave together instead of queueing behind one handshake; the pool
    // keeps them warm for the next event in the same isolate.
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    connectionTimeout: 15e3,
    greetingTimeout: 1e4,
    socketTimeout: 2e4
  });
  transports.set(key, created);
  return created;
}
async function sendSmtpMail(message, flow = "billing", profile) {
  const started = Date.now();
  const secrets = smtpConfigFor(flow, profile);
  if (!secrets.ok) {
    return { ok: false, error: `missing_secret: ${secrets.missing.join(", ")}`, ms: Date.now() - started };
  }
  const { config } = secrets;
  const to = message.to.map((t) => t.trim()).filter((t) => t.length > 0);
  if (to.length === 0) return { ok: false, error: "missing_recipient: no recipient address", ms: Date.now() - started };
  const text = message.text?.trim() || htmlToText(message.html);
  const bcc = (message.bcc ?? []).map((t) => t.trim()).filter((t) => t.length > 0);
  try {
    const mailer = await transport(config);
    const info = await mailer.sendMail({
      from: `${config.fromName} <${config.fromEmail}>`,
      to: to.join(", "),
      ...bcc.length > 0 ? { bcc: bcc.join(", ") } : {},
      replyTo: message.replyTo?.trim() || config.replyTo || config.fromEmail,
      subject: message.subject,
      html: message.html,
      text,
      attachments: (message.attachments ?? []).map((attachment) => ({
        filename: attachment.filename,
        content: attachment.contentBase64,
        encoding: "base64",
        contentType: attachment.contentType ?? void 0
      }))
    });
    return { ok: true, messageId: info?.messageId ?? null, ms: Date.now() - started };
  } catch (err) {
    const raw = err?.message ?? String(err);
    const scrubbed = scrubSecrets(raw, [config.pass, config.user]);
    return { ok: false, error: sanitizeJobError(`smtp_send_failed: ${scrubbed}`), ms: Date.now() - started };
  }
}
var DEFAULT_HOST, PORT, transports;
var init_smtp_mail = __esm({
  "kh-supabase/functions/_shared/smtp_mail.ts"() {
    init_mail_message();
    init_mail_routing();
    DEFAULT_HOST = "smtp.hostinger.com";
    PORT = 465;
    transports = /* @__PURE__ */ new Map();
  }
});

// kh-supabase/functions/_shared/pipeline.ts
var {  createClient: createClient2  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
function alertRecipient() {
  const fromEnv = (Deno.env.get("ALERT_EMAIL") ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEnv) ? fromEnv : ALERT_FALLBACK;
}
function callerClient(req) {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const client = createClient2(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return { client, token };
}
async function logStage(admin, args) {
  const { error } = await admin.from("job_log").insert({
    type: args.type,
    related_id: args.relatedId,
    related_type: args.relatedType,
    recipient: null,
    status: args.status,
    attempts: 0,
    idempotency_key: null,
    error: args.error ?? null,
    meta: { stage: args.stage, ...args.meta ?? {} },
    actor: null
  });
  if (error) console.error("pipeline logStage failed:", error.message);
}
async function alertPipelineFailure(admin, args) {
  try {
    const to = alertRecipient();
    const budget = await emailBudget(admin).catch(() => ({ ok: true }));
    if (!budget.ok) {
      await logStage(admin, {
        type: "pipeline_alert",
        relatedId: args.relatedId,
        relatedType: args.relatedType,
        stage: args.stage,
        status: "skipped",
        error: `alert_not_sent: ${budget.reason ?? "mailbox guard active"}`,
        meta: { to, wouldHaveAlerted: true }
      });
      return;
    }
    const company = await loadCompanyProfile(admin).catch(() => null);
    const rows = Object.entries({ stage: args.stage, type: args.type, record: args.relatedId ?? "\u2014", error: args.error, ...args.context ?? {} }).map(([k, v]) => `<tr><td style="padding:4px 10px;border-bottom:1px solid #eee;font-weight:bold;">${k}</td><td style="padding:4px 10px;border-bottom:1px solid #eee;">${String(v ?? "").replace(/</g, "&lt;")}</td></tr>`).join("");
    const result = await sendSmtpMail(
      {
        to: [to],
        subject: `\u26A0\uFE0F ${company?.legalName ?? "KH Logistics LLC"} pipeline failure \u2014 ${args.stage}`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#111">
  <p style="margin:0 0 12px"><strong>A background step failed and ran out of retries.</strong></p>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px">${rows}</table>
  <p style="margin:14px 0 0;color:#6b7280">Retry it from Admin \u2192 Jobs, or re-run the step from the record.</p>
</div>`
      },
      "notifications",
      company
    );
    await logStage(admin, {
      type: "pipeline_alert",
      relatedId: args.relatedId,
      relatedType: args.relatedType,
      stage: args.stage,
      status: result.ok ? "succeeded" : "failed",
      error: result.ok ? null : result.error ?? "alert_failed",
      meta: { to }
    });
  } catch (err) {
    console.error("alertPipelineFailure crashed:", err?.message ?? err);
  }
}
async function emailBudget(admin) {
  const burstCap = Number(Deno.env.get("SMTP_BURST_CAP") ?? "0");
  const hourlyCap = Number(Deno.env.get("SMTP_HOURLY_CAP") ?? "0");
  const cooldownMinutes = Number(Deno.env.get("SMTP_COOLDOWN_MINUTES") ?? "0");
  const unlimited = {
    ok: true,
    used: 0,
    cap: hourlyCap,
    burst: 0,
    burstCap,
    cooldownUntil: null,
    reason: null
  };
  if (!burstCap && !hourlyCap && !cooldownMinutes) return unlimited;
  const now = Date.now();
  const since10 = new Date(now - 10 * 60 * 1e3).toISOString();
  const since60 = new Date(now - 60 * 60 * 1e3).toISOString();
  const [{ count: burst }, { count: hourly }, guard] = await Promise.all([
    admin.from("job_log").select("id", { count: "exact", head: true }).eq("status", "succeeded").in("type", EMAIL_TYPES).gte("created_at", since10),
    admin.from("job_log").select("id", { count: "exact", head: true }).eq("status", "succeeded").in("type", EMAIL_TYPES).gte("created_at", since60),
    cooldownMinutes ? admin.from("email_guard").select("cooldown_until, reason").eq("id", 1).maybeSingle() : Promise.resolve({ data: null })
  ]);
  const cooldownUntil = guard.data?.cooldown_until ?? null;
  const cooling = cooldownMinutes > 0 && Boolean(cooldownUntil && new Date(cooldownUntil).getTime() > now);
  const used10 = burst ?? 0;
  const used60 = hourly ?? 0;
  const reason = cooling ? `cooldown until ${cooldownUntil}` : burstCap > 0 && used10 >= burstCap ? `burst ${used10}/${burstCap} in the last 10 minutes` : hourlyCap > 0 && used60 >= hourlyCap ? `hourly ${used60}/${hourlyCap}` : null;
  return { ok: reason === null, used: used60, cap: hourlyCap, burst: used10, burstCap, cooldownUntil, reason };
}
async function noteEmailRateLimit(admin, reason, minutes = 15) {
  const until = new Date(Date.now() + minutes * 60 * 1e3).toISOString();
  const { error } = await admin.from("email_guard").upsert({ id: 1, cooldown_until: until, reason: reason.slice(0, 300), updated_at: (/* @__PURE__ */ new Date()).toISOString() });
  if (error) console.error("noteEmailRateLimit failed:", error.message);
  else console.log(`email cooldown set until ${until} \u2014 ${reason.slice(0, 120)}`);
}
async function waitForRateconPdf(admin, rateconId, timeoutMs = 45e3) {
  const started = Date.now();
  for (; ; ) {
    const { data, error } = await admin.from("ratecons").select("status, pdf_path, pdf_status, pdf_error").eq("id", rateconId).maybeSingle();
    if (error) return { ok: false, error: `ratecon_lookup_failed: ${error.message}`, stage: "wait_for_pdf" };
    if (data?.pdf_path) return { ok: true, path: String(data.pdf_path) };
    if (data?.pdf_status === "failed") {
      return { ok: false, error: `pdf_generation_failed: ${data.pdf_error ?? "renderer error"}`, stage: "wait_for_pdf" };
    }
    if (Date.now() - started > timeoutMs) {
      return { ok: false, error: `pdf_not_ready_after_${Math.round(timeoutMs / 1e3)}s`, stage: "wait_for_pdf" };
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}
var EMAIL_TYPES, ALERT_FALLBACK;
var init_pipeline = __esm({
  "kh-supabase/functions/_shared/pipeline.ts"() {
    init_smtp_mail();
    init_company();
    EMAIL_TYPES = ["ratecon_email", "signed_copy_email", "quote_email", "agreement_email", "delivery_email", "pipeline_alert"];
    ALERT_FALLBACK = "onboarding@movewithkhlogistics.com";
  }
});

// kh-supabase/functions/_shared/template.ts
function escapeHtml(input) {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var init_template = __esm({
  "kh-supabase/functions/_shared/template.ts"() {
  }
});

// kh-supabase/functions/_shared/render_core.ts
var {  createClient: createClient3  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env configuration");
  return createClient3(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}
var init_render_core = __esm({
  "kh-supabase/functions/_shared/render_core.ts"() {
    init_template();
    init_company();
  }
});

// kh-supabase/functions/_shared/ratecon_email.ts
function buildEmailHtml(args) {
  const { company, carrierName, pro, snapshot, signLink } = args;
  const esc = escapeHtml;
  const stopsRaw = Array.isArray(snapshot.stops) ? snapshot.stops : [];
  const firstLeg = stopsRaw[0];
  const lastLeg = stopsRaw.length > 0 ? stopsRaw[stopsRaw.length - 1] : void 0;
  const pickupAddr = esc(s(firstLeg?.pickup_address) || "\u2014");
  const deliveryAddr = esc(s(lastLeg?.delivery_address) || "\u2014");
  const pickupAppt = esc(fmtAppointment(firstLeg?.appointment_date, firstLeg?.appointment_time, firstLeg?.appointment_tz) || "\u2014");
  const deliveryAppt = esc(fmtAppointment(lastLeg?.appointment_date, lastLeg?.appointment_time, lastLeg?.appointment_tz) || "\u2014");
  const driver = esc(s(snapshot.carrier_driver_name) || "\u2014");
  const truck = esc(s(snapshot.carrier_truck) || "\u2014");
  const trailer = esc(s(snapshot.carrier_trailer) || "\u2014");
  const rate = esc(fmtMoney(snapshot.total_rate_cents));
  const name = esc(carrierName);
  const safePro = esc(pro);
  const safeLink = esc(signLink);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(company.address)}`;
  const phone1 = company.emailPhone1.trim();
  const phone2 = company.emailPhone2.trim();
  const dispatchPhone = company.dispatchPhone.trim();
  const dispatchEmail = company.dispatchEmail.trim();
  const footerPhones = [
    phone1 ? `<a href="${telHref(phone1)}" style="color:#6b7280;text-decoration:none;">${esc(phone1)}</a>` : "",
    phone2 ? `<a href="${telHref(phone2)}" style="color:#6b7280;text-decoration:none;">${esc(phone2)}</a>` : ""
  ].filter(Boolean).join(" | ");
  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>Rate Confirmation - PRO # ${safePro}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<![endif]-->
</head>
<body style="margin:0;padding:0;word-spacing:normal;background-color:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Please find attached your Rate Confirmation for PRO # ${safePro}.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <!-- 1 \xB7 black header -->
        <tr>
          <td align="center" bgcolor="#000000" style="background-color:#000000;padding:32px 32px 28px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(company.legalName)}</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Rate Confirmation</div>
          </td>
        </tr>
        <!-- 2 \xB7 light gray content -->
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">Dear ${name},</p>
            <p style="margin:0 0 20px;">Please find attached your <strong>Rate Confirmation</strong> for PRO # <strong>${safePro}</strong>.</p>
            <!-- Load Details box -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;border:1px solid #e2e2e2;margin:0 0 18px;">
              <tr>
                <td style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;">
                  <div style="font-size:14px;line-height:20px;font-weight:bold;color:#111111;margin:0 0 10px;">Load Details:</div>
                  <div style="font-size:13px;line-height:21px;color:#1f2937;">
                    <div><strong>Driver:</strong> ${driver}</div>
                    <div><strong>Truck #:</strong> ${truck}</div>
                    <div><strong>Trailer #:</strong> ${trailer}</div>
                    <div style="margin-top:8px;"><strong>Pickup:</strong> ${pickupAddr} <span style="color:#4b5563;">(${pickupAppt})</span></div>
                    <div><strong>Delivery:</strong> ${deliveryAddr} <span style="color:#4b5563;">(${deliveryAppt})</span></div>
                    <div style="margin-top:8px;"><strong>Rate:</strong> ${rate}</div>
                  </div>
                </td>
              </tr>
            </table>
            <!-- IMPORTANT box -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#fffbeb;border-left:4px solid #d97706;margin:0 0 24px;">
              <tr>
                <td style="padding:12px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78350f;">
                  <strong style="color:#92400e;">IMPORTANT:</strong> Please review the attached Rate Confirmation carefully. All terms and conditions apply.
                </td>
              </tr>
            </table>
            <!-- Sign button (omitted on internal desk copies \u2014 a raw signing
                 URL trips spam filters on company-address mail; the carrier's
                 copy keeps it) -->
            ${signLink ? `
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 14px;">
              <tr>
                <td align="center" bgcolor="#000000" style="background-color:#000000;border-radius:10px;">
                  <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${safeLink}" arcsize="15%" stroke="false" fillcolor="#000000" style="height:46px;v-text-anchor:middle;width:340px;"><center style="color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;"><![endif]-->
                  <a href="${safeLink}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:18px;font-weight:bold;color:#ffffff;background-color:#000000;text-decoration:none;border-radius:10px;">Click here to sign the Rate Confirmation</a>
                  <!--[if mso]></center></v:roundrect><![endif]-->
                </td>
              </tr>
            </table>
            <p style="margin:0 0 24px;font-size:11px;line-height:17px;color:#6b7280;word-break:break-all;" align="center">If the button does not work, paste this URL into your browser:<br><a href="${safeLink}" style="color:#6b7280;">${safeLink}</a></p>
            ` : ""}
            <!-- Contact Information -->
            <div style="font-size:14px;line-height:20px;font-weight:bold;color:#111111;margin:0 0 8px;">Contact Information:</div>
            <div style="font-size:13px;line-height:22px;color:#1f2937;">
              <div><strong>${esc(company.dispatchLabel)}:</strong> ${esc(company.legalName)}</div>
              <div><strong>Phone:</strong> <a href="${telHref(dispatchPhone)}" style="color:#111111;text-decoration:underline;">${esc(dispatchPhone)}</a></div>
              <div><strong>Email:</strong> <a href="mailto:${esc(dispatchEmail)}" style="color:#111111;text-decoration:underline;">${esc(dispatchEmail)}</a></div>
            </div>
          </td>
        </tr>
        <!-- 3 \xB7 footer (below the rule) -->
        <tr>
          <td style="border-top:1px solid #e5e5e5;padding:18px 32px 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:19px;color:#6b7280;">
            <div style="font-weight:bold;color:#111111;">${esc(company.legalName)}</div>
            <div><a href="${esc(mapsUrl)}" style="color:#6b7280;text-decoration:none;">${esc(company.address)}</a></div>
            <div><strong style="color:#374151;">Phone:</strong> ${footerPhones || "\u2014"}</div>
            <div><strong style="color:#374151;">Email:</strong> <a href="mailto:${esc(company.emailOnboarding)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailOnboarding)}</a> | <a href="mailto:${esc(company.emailBilling)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailBilling)}</a></div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}
var s, fmtMoney, fmtAppointment, telHref;
var init_ratecon_email = __esm({
  "kh-supabase/functions/_shared/ratecon_email.ts"() {
    init_template();
    s = (value) => String(value ?? "").trim();
    fmtMoney = (cents) => {
      const n = Number(cents);
      if (!Number.isFinite(n)) return "\u2014";
      return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n / 100);
    };
    fmtAppointment = (dateRaw, timeRaw, tzRaw) => {
      const dateText = s(dateRaw);
      const timeText = s(timeRaw);
      const tz = s(tzRaw);
      let dateLabel = dateText;
      const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);
      if (parsed) {
        const d = new Date(Date.UTC(Number(parsed[1]), Number(parsed[2]) - 1, Number(parsed[3])));
        if (!Number.isNaN(d.getTime())) {
          dateLabel = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
        }
      }
      return [dateLabel, timeText, tz ? `(${tz})` : ""].filter(Boolean).join(" ");
    };
    telHref = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;
  }
});

// kh-supabase/functions/_shared/email_jobs.ts
async function claimJobSlot(args) {
  const key = args.isTest || args.bypassIdempotency ? null : buildIdempotencyKey({
    type: args.type,
    relatedType: args.relatedType,
    relatedId: args.relatedId,
    variant: args.variant,
    recipient: args.recipient
  });
  const insertRow = {
    type: args.type,
    related_id: args.relatedId,
    related_type: args.relatedType,
    recipient: args.recipient,
    status: "pending",
    attempts: 0,
    idempotency_key: key,
    meta: args.meta ?? {},
    actor: args.actor ?? null
  };
  const { data: inserted, error } = await args.admin.from("job_log").insert(insertRow).select("id").single();
  if (!error && inserted) return { duplicate: false, jobId: Number(inserted.id), priorAttempts: 0, key };
  if (isUniqueViolation(error)) {
    const { data: existing } = await args.admin.from("job_log").select("id, status, attempts").eq("idempotency_key", key).maybeSingle();
    if (!existing) return { duplicate: true, jobId: null };
    if (existing.status === "succeeded") return { duplicate: true, jobId: Number(existing.id) };
    return {
      duplicate: false,
      jobId: Number(existing.id),
      priorAttempts: Number(existing.attempts ?? 0),
      key
    };
  }
  console.error("job_log insert failed \u2014 sending anyway without a log row:", error?.message ?? error);
  return { duplicate: false, jobId: 0, priorAttempts: 0, key };
}
async function finishJobSlot(args) {
  if (args.jobId === 0) return;
  const { error } = await args.admin.from("job_log").update({
    status: args.status,
    error: args.error ? sanitizeJobError(args.error) : null,
    attempts: args.attempts,
    ...args.meta ? { meta: args.meta } : {}
  }).eq("id", args.jobId);
  if (error) console.error("job_log update failed (send outcome was already decided):", error.message);
}
async function runEmailJob(request) {
  const { admin } = request;
  const flow = request.flow ?? "billing";
  const started = Date.now();
  const claimStarted = Date.now();
  const claim = await claimJobSlot({
    admin,
    type: request.type,
    relatedId: request.relatedId,
    relatedType: request.relatedType,
    recipient: request.recipient,
    variant: request.variant,
    actor: request.actor,
    meta: request.meta,
    isTest: request.isTest
  });
  const claimMs = Date.now() - claimStarted;
  if (claim.duplicate) return { kind: "duplicate", jobId: claim.jobId ?? 0 };
  const timings = (extra) => ({
    ...request.meta ?? {},
    flow,
    sender: secrets.ok ? { identity: secrets.config.identity, from: secrets.config.fromEmail, reply_to: secrets.config.replyTo, name: secrets.config.fromName } : { identity: "none", from: null, reply_to: null, name: null },
    timings: {
      ...request.meta?.timings ?? {},
      ...request.timing ?? {},
      db_ms: claimMs,
      ...extra
    }
  });
  const secrets = smtpConfigFor(flow, request.profile);
  if (!secrets.ok) {
    await finishJobSlot({
      admin,
      jobId: claim.jobId,
      status: "missing_secret",
      error: `missing_secret: ${secrets.missing.join(", ")} \u2014 set these in Supabase \u2192 Edge Functions \u2192 Secrets, then Retry from /admin/jobs.`,
      attempts: claim.priorAttempts,
      meta: timings({ total_ms: Date.now() - started })
    });
    return { kind: "missing_secret", jobId: claim.jobId, missing: secrets.missing };
  }
  let message;
  try {
    message = await request.buildMessage();
  } catch (err) {
    const error = sanitizeJobError(`build_message_failed: ${err?.message ?? String(err)}`);
    await finishJobSlot({ admin, jobId: claim.jobId, status: "failed", error, attempts: claim.priorAttempts + 1, meta: timings({ total_ms: Date.now() - started }) });
    return { kind: "failed", jobId: claim.jobId, error };
  }
  const result = await sendSmtpMail(message, flow, request.profile);
  const attempts = claim.priorAttempts + 1;
  if (result.ok) {
    await finishJobSlot({
      admin,
      jobId: claim.jobId,
      status: "succeeded",
      error: null,
      attempts,
      meta: timings({ smtp_ms: result.ms, total_ms: Date.now() - started })
    });
    return { kind: "sent", jobId: claim.jobId, messageId: result.messageId };
  }
  if (result.error.startsWith("missing_secret:")) {
    await finishJobSlot({ admin, jobId: claim.jobId, status: "missing_secret", error: result.error, attempts: claim.priorAttempts, meta: timings({ smtp_ms: result.ms, total_ms: Date.now() - started }) });
    return { kind: "missing_secret", jobId: claim.jobId, missing: result.error.slice("missing_secret:".length).split(",").map((part) => part.trim()) };
  }
  await finishJobSlot({ admin, jobId: claim.jobId, status: "failed", error: result.error, attempts, meta: timings({ smtp_ms: result.ms, total_ms: Date.now() - started }) });
  return { kind: "failed", jobId: claim.jobId, error: result.error };
}
var isUniqueViolation;
var init_email_jobs = __esm({
  "kh-supabase/functions/_shared/email_jobs.ts"() {
    init_mail_message();
    init_smtp_mail();
    isUniqueViolation = (error) => Boolean(error) && ((error?.code ?? "") === "23505" || /duplicate key/i.test(error?.message ?? ""));
  }
});

// kh-supabase/functions/_shared/send_ratecon_email.ts
var send_ratecon_email_exports = {};
__export(send_ratecon_email_exports, {
  sendRateconEmail: () => sendRateconEmail
});
async function sendRateconEmail(args) {
  const admin = args.admin ?? serviceClient();
  const isTest = args.isTest === true;
  let { data: row, error } = await admin.from("ratecons").select("id, load_id, carrier_id, pro_number, revision, status, doc_id, pdf_path, sign_token, token_expires_at, sign_token_revision, field_snapshot, pdf_status, pdf_error").eq("id", args.rateconId).maybeSingle();
  if (error) return { ok: false, error: `RateCon lookup failed: ${error.message}`, link: null, link_expires_at: null };
  if (!row) return { ok: false, error: "RateCon not found", link: null, link_expires_at: null };
  if (!row.pdf_path || row.pdf_status === "generating") {
    const waited = await waitForRateconPdf(admin, args.rateconId, 6e4);
    if (!waited.ok) {
      await logStage(admin, {
        type: "ratecon_email",
        relatedId: args.rateconId,
        relatedType: "ratecon",
        stage: "wait_for_pdf",
        status: "failed",
        error: waited.error
      });
      return { ok: false, error: `Not emailed \u2014 ${waited.error}`, link: null, link_expires_at: null };
    }
    const refreshed = await admin.from("ratecons").select("id, load_id, carrier_id, pro_number, revision, status, doc_id, pdf_path, sign_token, token_expires_at, sign_token_revision, field_snapshot, pdf_status, pdf_error").eq("id", args.rateconId).maybeSingle();
    if (refreshed.error || !refreshed.data) {
      return { ok: false, error: `RateCon re-read failed: ${refreshed.error?.message ?? "not found"}`, link: null, link_expires_at: null };
    }
    row = refreshed.data;
  }
  if (row.status !== "issued" && row.status !== "superseded") {
    return { ok: false, error: `RateCon is ${row.status} \u2014 only issued (never voided) Rate Confirmations can be emailed.`, link: null, link_expires_at: null };
  }
  const company = await loadCompanyProfile(admin);
  const snapshot = row.field_snapshot ?? {};
  const pro = s2(snapshot.pro_number) || s2(row.pro_number) || s2(row.doc_id);
  const revision = Number(row.revision ?? 1);
  const variant = `rev${revision}`;
  const ttlDays = Math.min(30, Math.max(1, Math.trunc(Number(company.signLinkTtlDays) || 7)));
  const now = Date.now();
  let token = s2(row.sign_token);
  let expiresAt = row.token_expires_at ? new Date(String(row.token_expires_at)) : null;
  const tokenReusable = token !== "" && expiresAt !== null && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() > now && Number(row.sign_token_revision ?? -1) === revision;
  const siteUrl = (Deno.env.get("PUBLIC_SITE_URL") ?? "https://movewithkhlogistics.com").replace(/\/+$/, "");
  if (!tokenReusable) {
    token = randomHex(32);
    expiresAt = new Date(now + ttlDays * 864e5);
    const { error: tokenError } = await admin.from("ratecons").update({ sign_token: token, token_expires_at: expiresAt.toISOString(), sign_token_revision: revision }).eq("id", row.id).eq("revision", revision);
    if (tokenError) {
      await admin.from("job_log").insert({
        type: "ratecon_email",
        related_id: row.id,
        related_type: "ratecon",
        recipient: null,
        status: "failed",
        attempts: 0,
        error: `token_update_failed: ${String(tokenError.message).slice(0, 300)}`,
        meta: { pro_number: pro, variant, actor: args.actor ?? null },
        actor: args.actor ?? null
      });
      return { ok: false, error: `Could not mint the sign token: ${tokenError.message}`, link: null, link_expires_at: null };
    }
  } else if (!isTest && expiresAt) {
    const extended = new Date(Math.max(now + ttlDays * 864e5, expiresAt.getTime()));
    if (extended.getTime() > expiresAt.getTime()) {
      const { error: extendError } = await admin.from("ratecons").update({ token_expires_at: extended.toISOString() }).eq("id", row.id).eq("revision", revision);
      if (extendError) {
        console.error("sign link expiry extension failed:", extendError.message);
      } else {
        expiresAt = extended;
      }
    }
  }
  const expiresAtIso = expiresAt.toISOString();
  const signLink = `${siteUrl}/sign/ratecon/${token}`;
  let carrierName = s2(snapshot.carrier_name);
  let carrierFallback = null;
  if (!carrierName || !isTest && !s2(args.recipientOverride) && !s2(snapshot.carrier_email)) {
    if (row.carrier_id) {
      const { data: carrier } = await admin.from("carriers").select("legal_name, email").eq("id", row.carrier_id).maybeSingle();
      carrierFallback = carrier;
      if (!carrierName) carrierName = s2(carrier?.legal_name);
    }
  }
  carrierName = carrierName || "Carrier";
  const recipient = isTest ? s2(args.staffEmail) : s2(args.recipientOverride) || s2(snapshot.carrier_email) || s2(carrierFallback?.email);
  if (!recipient) {
    const detail = isTest ? "Your staff account has no email address on file \u2014 cannot send a test." : "The carrier has no email on file (snapshot or carriers table).";
    await admin.from("job_log").insert({
      type: "ratecon_email",
      related_id: row.id,
      related_type: "ratecon",
      recipient: null,
      status: "failed",
      attempts: 0,
      error: `missing_recipient: ${detail}`.slice(0, 300),
      meta: { pro_number: pro, variant, test: isTest },
      actor: args.actor ?? null
    });
    return { ok: false, error: detail, link: signLink, link_expires_at: expiresAtIso };
  }
  let bypassIdempotency = false;
  if (args.resend && !isTest) {
    const resendKey = buildIdempotencyKey({ type: "ratecon_email", relatedType: "ratecon", relatedId: row.id, variant, recipient });
    const { data: prior } = await admin.from("job_log").select("id").eq("idempotency_key", resendKey).eq("status", "succeeded").limit(1);
    bypassIdempotency = Array.isArray(prior) && prior.length > 0;
  }
  const pdfPath = String(row.pdf_path ?? "");
  const attachmentFallback = `KH-RateConfirmation-${pro || "document"}.pdf`;
  const meta = {
    pro_number: pro,
    recipient,
    test: isTest,
    resend: bypassIdempotency,
    sign_expires_at: expiresAtIso
  };
  const filename = pdfPath.split("/").pop() ?? attachmentFallback;
  const outcome = await runEmailJob({
    admin,
    type: "ratecon_email",
    relatedId: row.id,
    relatedType: "ratecon",
    recipient,
    variant,
    actor: args.actor ?? null,
    isTest,
    bypassIdempotency,
    meta,
    buildMessage: async () => {
      if (!pdfPath) throw new Error("no_pdf: generate the RateCon PDF before sending");
      const { data: blob, error: downloadError } = await admin.storage.from("documents").download(pdfPath);
      if (downloadError || !blob) {
        throw new Error(`pdf_download_failed: ${downloadError?.message ?? "empty download"}`);
      }
      const subject = `Rate Confirmation - PRO # ${pro}`;
      const html = buildEmailHtml({ company, carrierName, pro, snapshot, signLink });
      const attachmentBase64 = bytesToBase64(await blob.arrayBuffer());
      meta.filename = filename;
      return {
        to: [recipient],
        subject,
        html,
        attachments: [{ filename, contentBase64: attachmentBase64, contentType: "application/pdf" }]
      };
    }
  });
  if (!isTest && outcome.kind !== "failed" && outcome.kind !== "missing_secret") {
    const billingInbox = mailboxFor("billing", company);
    if (billingInbox.toLowerCase() !== recipient.toLowerCase()) {
      await runEmailJob({
        admin,
        type: "ratecon_email",
        relatedId: row.id,
        relatedType: "ratecon",
        recipient: billingInbox,
        variant: `${variant}-copy`,
        actor: args.actor ?? null,
        isTest: false,
        bypassIdempotency,
        meta: { ...meta, copy_of: recipient },
        buildMessage: async () => {
          const { data: copyBlob, error: copyDownloadError } = await admin.storage.from("documents").download(pdfPath);
          if (copyDownloadError || !copyBlob) {
            throw new Error(`pdf_download_failed: ${copyDownloadError?.message ?? "empty download"}`);
          }
          return {
            to: [billingInbox],
            subject: `Rate Confirmation - PRO # ${pro}`,
            html: buildEmailHtml({ company, carrierName, pro, snapshot, signLink }),
            attachments: [{ filename, contentBase64: bytesToBase64(await copyBlob.arrayBuffer()), contentType: "application/pdf" }]
          };
        }
      });
    }
  }
  if (outcome.kind === "duplicate") {
    let sentAt = null;
    let logId = null;
    if (!isTest) {
      const { data: prior } = await admin.from("job_log").select("id, created_at").eq("type", "ratecon_email").eq("related_id", row.id).eq("idempotency_key", buildIdempotencyKey({ type: "ratecon_email", relatedType: "ratecon", relatedId: row.id, variant, recipient })).order("created_at", { ascending: false }).limit(1);
      if (prior && prior.length > 0) {
        sentAt = String(prior[0].created_at);
        logId = Number(prior[0].id);
      }
    }
    return { ok: true, kind: "already_sent", sent_at: sentAt, log_id: logId, link: signLink, link_expires_at: expiresAtIso };
  }
  if (outcome.kind === "sent") {
    return { ok: true, kind: "sent", recipient, messageId: outcome.messageId, test: isTest, link: signLink, link_expires_at: expiresAtIso };
  }
  if (outcome.kind === "missing_secret") {
    return {
      ok: false,
      error: `missing_secret: ${outcome.missing.join(", ")} \u2014 set these in Supabase \u2192 Edge Functions \u2192 Secrets, then Retry from /admin/jobs. The email was NOT sent.`,
      link: signLink,
      link_expires_at: expiresAtIso,
      missing_secret: true
    };
  }
  return { ok: false, error: outcome.error, link: signLink, link_expires_at: expiresAtIso };
}
var s2, randomHex;
var init_send_ratecon_email = __esm({
  "kh-supabase/functions/_shared/send_ratecon_email.ts"() {
    init_render_core();
    init_pipeline();
    init_company();
    init_mail_routing();
    init_ratecon_email();
    init_mail_message();
    init_email_jobs();
    s2 = (value) => String(value ?? "").trim();
    randomHex = (bytes) => {
      const buf = new Uint8Array(bytes);
      crypto.getRandomValues(buf);
      return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
    };
  }
});

// kh-supabase/functions/_shared/staff_auth.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
function jsonError(message, status) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

// kh-supabase/functions/send-ratecon-email/index.ts
init_pipeline();
init_render_core();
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
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be JSON: { "ratecon_id": "<uuid>" }' }, 400);
  }
  const rateconId = typeof body.ratecon_id === "string" ? body.ratecon_id.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(rateconId)) return json({ error: "ratecon_id must be a UUID" }, 400);
  const isTest = body.test === true;
  const resend = body.resend === true;
  let admin;
  try {
    admin = serviceClient();
  } catch (err) {
    return jsonError(err.message, 500);
  }
  const startedAt = Date.now();
  const { client: caller } = callerClient(req);
  const { data: claim, error: claimError } = await caller.rpc("claim_ratecon_send", { p_ratecon_id: rateconId });
  if (claimError) return json({ error: `Could not queue the email: ${claimError.message}` }, 500);
  const staffEmail = String(claim?.email ?? "") || null;
  const state = String(claim?.state ?? "");
  if (state === "unauthenticated") return json({ error: "Missing or invalid session" }, 401);
  if (state === "forbidden") return json({ error: "Requires owner or dispatch role" }, 403);
  if (state === "not_found") return json({ error: "RateCon not found" }, 404);
  if (state === "not_sendable") {
    const st = String(claim?.status ?? "frozen");
    return json({ error: `RateCon is ${st} \u2014 only issued (never voided) Rate Confirmations can be emailed.` }, 409);
  }
  const runSend = async () => {
    const { sendRateconEmail: sendRateconEmail2 } = await Promise.resolve().then(() => (init_send_ratecon_email(), send_ratecon_email_exports));
    const budget = await emailBudget(admin);
    if (!budget.ok) {
      const msg = `smtp_deferred: ${budget.reason}`;
      await logStage(admin, {
        type: "ratecon_email",
        relatedId: rateconId,
        relatedType: "ratecon",
        stage: "email_guard",
        status: "failed",
        error: msg,
        meta: { test: isTest, resend, burst: budget.burst, hourly: budget.used, cooldown: budget.cooldownUntil }
      });
      await alertPipelineFailure(admin, { type: "ratecon_email", relatedId: rateconId, relatedType: "ratecon", stage: "email_guard", error: msg });
      return { ok: false, error: msg };
    }
    let last = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      last = await sendRateconEmail2({ admin, rateconId, actor: null, staffEmail, isTest, resend });
      if (last.ok) return last;
      if (last.missing_secret) return last;
      const errText = last.ok ? "" : last.error ?? "";
      if (/ratelimit|451/i.test(errText)) {
        await noteEmailRateLimit(admin, errText);
      }
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 5e3));
    }
    if (last && !last.ok) {
      console.error("send-ratecon-email background outcome:", last.ok ? "" : last.error);
      await alertPipelineFailure(admin, {
        type: "ratecon_email",
        relatedId: rateconId,
        relatedType: "ratecon",
        stage: "smtp_send",
        error: last.ok ? "unknown" : last.error,
        context: { test: isTest, resend }
      });
    }
    return last;
  };
  const edgeRuntime = globalThis.EdgeRuntime;
  if (edgeRuntime?.waitUntil) {
    edgeRuntime.waitUntil(runSend());
    return json({ ok: true, queued: true, sending: true, status: "sending", recipient: null, kind: "ratecon_email", test: isTest, server_ms: Date.now() - startedAt });
  }
  const result = await runSend();
  if (result.ok && result.kind === "sent") {
    return json({
      ok: true,
      kind: "ratecon_email",
      recipient: result.recipient,
      message_id: result.messageId,
      test: result.test,
      link_expires_at: result.link_expires_at
    });
  }
  if (result.ok && result.kind === "already_sent") {
    return json(
      {
        error: "An email for this revision was already sent \u2014 no second email went out. Use \u201CResend\u201D (resend: true) to mail the carrier again, or read them the sign link.",
        already_sent: true,
        sent_at: result.sent_at,
        log_id: result.log_id,
        link: result.link,
        link_expires_at: result.link_expires_at
      },
      409
    );
  }
  if (!result.ok && result.missing_secret) {
    return json({ ok: false, error: result.error, link: result.link, link_expires_at: result.link_expires_at }, 503);
  }
  return json(
    { ok: false, error: result.ok ? "Unknown outcome" : result.error, link: result.ok ? null : result.link, link_expires_at: result.ok ? null : result.link_expires_at },
    502
  );
});
