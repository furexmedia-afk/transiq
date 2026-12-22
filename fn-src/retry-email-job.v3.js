// kh-supabase/functions/_shared/render_core.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
// kh-supabase/functions/_shared/template.ts
function escapeHtml(input) {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// kh-supabase/functions/_shared/company.ts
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
  const s6 = String(value ?? "").trim();
  if (!s6) return "";
  if (s6.includes("@")) return s6;
  if (LEGACY_IDENTITY_RE.test(s6)) return "";
  return s6;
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
      const s6 = String(v ?? "").trim();
      return s6 || fallback;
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

// kh-supabase/functions/_shared/render_core.ts
function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env configuration");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

// kh-supabase/functions/_shared/staff_auth.ts
var {  createClient: createClient2  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
async function requireStaffRole(req, roles = ["owner", "dispatch"]) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return jsonError("Missing Authorization header", 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonError("Function is missing Supabase env configuration", 500);
  }
  const callerClient = createClient2(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const {
    data: { user },
    error
  } = await callerClient.auth.getUser();
  if (error || !user) return jsonError("Invalid or expired session", 401);
  const admin = createClient2(supabaseUrl, serviceRoleKey);
  const { data: callerRoles, error: rolesError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (rolesError) return jsonError(`Role lookup failed: ${rolesError.message}`, 500);
  const held = new Set((callerRoles ?? []).map((row) => row.role));
  const allowed = roles.some((role) => held.has(role));
  if (!allowed) return jsonError(`Requires ${roles.join(" or ")} role`, 403);
  return { userId: user.id, email: user.email ?? null };
}
function jsonError(message, status) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

// kh-supabase/functions/_shared/pipeline.ts
var {  createClient: createClient3  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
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

// kh-supabase/functions/_shared/mail_routing.ts
var FLOW_MAILBOX = {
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
var MAIL_FROM_NAME = COMPANY_NAME;
var read = (key) => (Deno.env.get(key) ?? "").trim();
var looksLikeEmail = (value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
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

// kh-supabase/functions/_shared/smtp_mail.ts
var DEFAULT_HOST = "smtp.hostinger.com";
var PORT = 465;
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
var transports = /* @__PURE__ */ new Map();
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

// kh-supabase/functions/_shared/pipeline.ts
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

// kh-supabase/functions/_shared/ratecon_email.ts
var s = (value) => String(value ?? "").trim();
var fmtMoney = (cents) => {
  const n = Number(cents);
  if (!Number.isFinite(n)) return "\u2014";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n / 100);
};
var fmtAppointment = (dateRaw, timeRaw, tzRaw) => {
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
var telHref = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;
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

// kh-supabase/functions/_shared/email_jobs.ts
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
var isUniqueViolation = (error) => Boolean(error) && ((error?.code ?? "") === "23505" || /duplicate key/i.test(error?.message ?? ""));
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

// kh-supabase/functions/_shared/send_ratecon_email.ts
var s2 = (value) => String(value ?? "").trim();
var randomHex = (bytes) => {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
};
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

// kh-supabase/functions/_shared/agreement_link_email.ts
var telHref2 = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;
function buildAgreementLinkEmail(args) {
  const { company } = args;
  const esc = escapeHtml;
  const safeCarrier = esc(args.carrierName);
  const safeLink = esc(args.link);
  const safeExpires = esc(args.expiresLabel);
  const contactLine = [company.address, company.phone, company.email].filter(Boolean).join(" \xB7 ");
  const subject = "Action required: Master Agreement to sign";
  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()].filter(Boolean).map((p) => `<a href="${telHref2(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`).join(" | ");
  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <tr>
          <td align="center" bgcolor="#000000" style="background-color:#000000;padding:32px 32px 28px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:32px;font-weight:bold;color:#ffffff;">${esc(company.legalName)}</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Master Agreement</div>
          </td>
        </tr>
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">Hello${safeCarrier === "there" ? "" : ` ${safeCarrier}`},</p>
            <p style="margin:0 0 16px;">Please review and sign your Carrier Master Agreement. The link below is secure, single-use, and expires on <strong>${safeExpires}</strong>.</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;">
              <tr>
                <td align="center" bgcolor="#000000" style="border-radius:10px;">
                  <a href="${safeLink}" style="display:inline-block;background-color:#000000;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-size:14px;font-weight:bold;">Review and sign the agreement</a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 12px;font-size:12px;line-height:19px;color:#4b5563;">If the button does not work, paste this URL into your browser:<br><span style="word-break:break-all;">${safeLink}</span></p>
            <p style="margin:0;font-size:12px;line-height:19px;color:#4b5563;">You will type your name, draw your signature and confirm your agreement. Your countersignature request is recorded with a tamper-evident certificate.</p>
          </td>
        </tr>
        <tr>
          <td style="border-top:1px solid #e5e5e5;padding:18px 32px 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:19px;color:#6b7280;">
            <div style="font-weight:bold;color:#111111;">${esc(company.legalName)}</div>
            <div>${esc(contactLine)}</div>
            <div><strong style="color:#374151;">Phone:</strong> ${footerPhones || esc(company.phone) || "\u2014"}</div>
            <div><strong style="color:#374151;">Email:</strong> <a href="mailto:${esc(company.emailOnboarding)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailOnboarding)}</a></div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
  return { subject, html };
}

// kh-supabase/functions/_shared/send_agreement_email.ts
var s3 = (value) => String(value ?? "").trim();
async function sendAgreementEmail(args) {
  const admin = args.admin ?? serviceClient();
  const { data: agreement, error } = await admin.from("agreements").select("id, carrier_id, field_snapshot, sign_token, token_expires_at, revision, status, signed_pdf_path").eq("id", args.agreementId).maybeSingle();
  const siteUrl = (Deno.env.get("PUBLIC_SITE_URL") ?? "https://movewithkhlogistics.com").replace(/\/+$/, "");
  const failEarly = (jobError) => ({
    outcome: { kind: "failed", jobId: 0, error: jobError },
    recipient: "",
    link: "",
    linkExpiresAt: null
  });
  if (error) return failEarly(`Agreement lookup failed: ${error.message}`);
  if (!agreement) return failEarly("Agreement not found.");
  if (agreement.status === "voided") return failEarly("Agreement was voided.");
  const snapshot = agreement.field_snapshot ?? {};
  let carrierName = s3(snapshot.carrier_legal_name) || s3(snapshot.carrier_name);
  let carrierEmail = s3(snapshot.carrier_email);
  if (!carrierEmail || !carrierName) {
    if (agreement.carrier_id) {
      const { data: carrier } = await admin.from("carriers").select("legal_name, email").eq("id", agreement.carrier_id).maybeSingle();
      if (!carrierEmail) carrierEmail = s3(carrier?.email);
      if (!carrierName) carrierName = s3(carrier?.legal_name);
    }
  }
  carrierName = carrierName || "there";
  const isTest = Boolean(s3(args.testTo));
  const recipient = s3(args.recipientOverride) || (isTest ? s3(args.testTo) : carrierEmail);
  if (!recipient) {
    return {
      outcome: { kind: "failed", jobId: 0, error: "missing_recipient: the carrier has no email on file." },
      recipient: "",
      link: "",
      linkExpiresAt: null
    };
  }
  const token = s3(agreement.sign_token);
  if (!token) {
    return {
      outcome: { kind: "failed", jobId: 0, error: "This agreement has no active sign link \u2014 issue it again from the agreement panel." },
      recipient,
      link: "",
      linkExpiresAt: null
    };
  }
  const company = await loadCompanyProfile(admin);
  const link = `${siteUrl}/sign/agreement/${token}`;
  const expiresLabel = agreement.token_expires_at ? new Date(String(agreement.token_expires_at)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/Denver" }) : "soon";
  const variant = `rev${Number(agreement.revision ?? 1)}`;
  const linkExpiresAt = agreement.token_expires_at ? String(agreement.token_expires_at) : null;
  let bypassIdempotency = false;
  if (args.resend && !isTest) {
    const resendKey = buildIdempotencyKey({ type: "agreement_email", relatedType: "agreement", relatedId: args.agreementId, variant, recipient });
    const { data: prior } = await admin.from("job_log").select("id").eq("idempotency_key", resendKey).eq("status", "succeeded").limit(1);
    bypassIdempotency = Array.isArray(prior) && prior.length > 0;
  }
  const outcome = await runEmailJob({
    admin,
    type: "agreement_email",
    relatedId: args.agreementId,
    relatedType: "agreement",
    recipient,
    variant,
    actor: args.actor ?? null,
    isTest,
    bypassIdempotency,
    meta: { revision: Number(agreement.revision ?? 1), test: isTest, resend: bypassIdempotency },
    buildMessage: async () => {
      const { subject, html } = buildAgreementLinkEmail({ company, carrierName, link, expiresLabel });
      return { to: [recipient], subject, html };
    }
  });
  return { outcome, recipient, link, linkExpiresAt };
}

// kh-supabase/functions/_shared/ratecon_pdf.ts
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

// kh-supabase/functions/_shared/ratecon_signed_email.ts
var telHref3 = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;
function buildSignedConfirmationEmail(args) {
  const { company, copy } = args;
  const esc = escapeHtml;
  if (copy === "owner") {
    return {
      subject: `Signed Rate Confirmation \u2013 ${args.pro}`,
      html: `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Signed Rate Confirmation</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#111111;padding:16px 0;">
<p style="margin:0;">Carrier has signed the rate confirmation.</p>
</div>
</body></html>`
    };
  }
  const safePro = esc(args.pro);
  const safeName = esc(args.signerName);
  const safeCarrier = esc(args.carrierName);
  const safeDocId = esc(args.docId);
  const safeSignedAt = esc(args.signedAtFull);
  const safeRevision = esc(String(args.revision));
  const subject = copy === "carrier" ? `Signed Rate Confirmation \u2013 ${args.pro}` : `RateCon Signed \u2013 ${args.pro} \u2013 ${args.carrierName}`;
  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()].filter(Boolean).map((p) => `<a href="${telHref3(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`).join(" | ");
  const bodyLine = copy === "carrier" ? `The Rate Confirmation for PRO # <strong>${safePro}</strong> (revision ${safeRevision}) has been signed electronically by <strong>${safeName}</strong> on ${safeSignedAt} (CT). A copy of the signed document is attached as a PDF.` : `<strong>${safeName}</strong> (${safeCarrier}) signed the Rate Confirmation for PRO # <strong>${safePro}</strong> (revision ${safeRevision}, Doc ID ${safeDocId}) on ${safeSignedAt} (CT). The signed document is attached as a PDF. This mailbox received a copy for the records.`;
  const closing = copy === "carrier" ? "Please keep this email and the attached PDF for your records. If anything looks wrong, reply to this email or contact dispatch." : "No action is required. The signed PDF is stored in the documents bucket and referenced from the RateCon record.";
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(company.address)}`;
  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;word-spacing:normal;background-color:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Signed \u2014 ${esc(company.legalName)} Rate Confirmation PRO # ${safePro}. Signed copy attached.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <tr>
          <td align="center" bgcolor="#000000" style="background-color:#000000;padding:32px 32px 28px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(company.legalName)}</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Rate Confirmation \u2014 Signed</div>
          </td>
        </tr>
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">${copy === "carrier" ? `Dear ${safeCarrier},` : "Records,"}</p>
            <p style="margin:0 0 16px;">${bodyLine}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#fffbeb;border-left:4px solid #d97706;margin:0 0 18px;">
              <tr>
                <td style="padding:12px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78350f;">
                  <strong style="color:#92400e;">SIGNATURE ON FILE:</strong> ${safeName} \xB7 ${safeSignedAt} (CT) \xB7 Revision ${safeRevision} \xB7 Doc ID ${safeDocId}
                </td>
              </tr>
            </table>
            <p style="margin:0;font-size:13px;line-height:20px;color:#4b5563;">${esc(closing)}</p>
          </td>
        </tr>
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
  return { subject, html };
}

// kh-supabase/functions/_shared/agreement_signed_email.ts
var telHref4 = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;
function buildAgreementSignedEmail(args) {
  const { company, copy } = args;
  const esc = escapeHtml;
  const safeName = esc(args.signerName);
  const safeCarrier = esc(args.carrierName);
  const safeSignedAt = esc(args.signedAtFull);
  const safeRevision = esc(String(args.revision));
  const subject = copy === "carrier" ? `Master Agreement \u2014 Signed` : `SIGNED: Master Agreement (${args.carrierName})`;
  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()].filter(Boolean).map((p) => `<a href="${telHref4(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`).join(" | ");
  const bodyLine = copy === "carrier" ? `Your Carrier Master Agreement (revision ${safeRevision}) has been signed electronically by <strong>${safeName}</strong> on ${safeSignedAt}. A copy of the signed document is attached as a PDF.` : `<strong>${safeName}</strong> (${safeCarrier}) signed the Carrier Master Agreement (revision ${safeRevision}) on ${safeSignedAt}. The signed document is attached as a PDF. This mailbox received a copy for the records.`;
  const closing = copy === "carrier" ? "Please keep this email and the attached PDF for your records. If anything looks wrong, reply to this email or contact onboarding." : "No action is required. The signed PDF is stored in the documents bucket and referenced from the agreement record.";
  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <tr>
          <td align="center" bgcolor="#000000" style="background-color:#000000;padding:32px 32px 28px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:32px;font-weight:bold;color:#ffffff;">${esc(company.legalName)}</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Master Agreement \u2014 Signed</div>
          </td>
        </tr>
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">${copy === "carrier" ? `Dear ${safeCarrier},` : "our team records,"}</p>
            <p style="margin:0 0 16px;">${bodyLine}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#fffbeb;border-left:4px solid #d97706;margin:0 0 18px;">
              <tr>
                <td style="padding:12px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78350f;">
                  <strong style="color:#92400e;">SIGNATURE ON FILE:</strong> ${safeName} \xB7 ${safeSignedAt} \xB7 Revision ${safeRevision}
                </td>
              </tr>
            </table>
            <p style="margin:0;font-size:13px;line-height:20px;color:#4b5563;">${esc(closing)}</p>
          </td>
        </tr>
        <tr>
          <td style="border-top:1px solid #e5e5e5;padding:18px 32px 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:19px;color:#6b7280;">
            <div style="font-weight:bold;color:#111111;">${esc(company.legalName)}</div>
            <div>${esc(company.address)}</div>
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
  return { subject, html };
}

// kh-supabase/functions/_shared/send_signed_copy_email.ts
var BILLING_INBOX = mailboxFor("billing");
var ONBOARDING_INBOX = mailboxFor("onboarding");
var s4 = (value) => String(value ?? "").trim();
async function sendSignedCopyEmail(args) {
  const admin = args.admin ?? serviceClient();
  const table = args.relatedType === "ratecon" ? "ratecons" : "agreements";
  const selectCols = args.relatedType === "ratecon" ? "id, carrier_id, pro_number, revision, doc_id, field_snapshot, signed_at, signer_name, signed_pdf_path, status" : "id, carrier_id, field_snapshot, signed_at, signed_name, signed_pdf_path, status, revision";
  const { data: entity, error } = await admin.from(table).select(selectCols).eq("id", args.relatedId).maybeSingle();
  if (error) {
    await logTerminalFailure(admin, { type: "signed_copy_email", relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: `${table} lookup failed: ${error.message}`, actor: args.actor ?? null });
    return { kind: "failed", jobId: 0, error: sanitizeJobError(`${table} lookup failed: ${error.message}`) };
  }
  if (!entity) {
    await logTerminalFailure(admin, { type: "signed_copy_email", relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: `${args.relatedType} ${args.relatedId} not found.`, actor: args.actor ?? null });
    return { kind: "failed", jobId: 0, error: `${args.relatedType} ${args.relatedId} not found.` };
  }
  if (entity.status !== "signed") {
    await logTerminalFailure(admin, { type: "signed_copy_email", relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: `${args.relatedType} is ${entity.status} \u2014 only signed documents get a signed-copy email.`, actor: args.actor ?? null });
    return { kind: "failed", jobId: 0, error: `${args.relatedType} is ${entity.status} \u2014 only signed documents get a signed-copy email.` };
  }
  const signedPath = s4(entity.signed_pdf_path);
  if (!signedPath) {
    await logTerminalFailure(admin, { type: "signed_copy_email", relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: "The signed PDF path is missing from the record \u2014 cannot attach it.", actor: args.actor ?? null });
    return { kind: "failed", jobId: 0, error: "The signed PDF path is missing from the record \u2014 cannot attach it." };
  }
  const snapshot = entity.field_snapshot ?? {};
  let carrierName = sanitizeText(snapshot.carrier_name) || sanitizeText(snapshot.carrier_legal_name);
  let carrierEmail = sanitizeText(snapshot.carrier_email);
  if ((!carrierName || !carrierEmail) && entity.carrier_id) {
    const { data: carrier } = await admin.from("carriers").select("legal_name, email").eq("id", entity.carrier_id).maybeSingle();
    if (!carrierName) carrierName = s4(carrier?.legal_name);
    if (!carrierEmail) carrierEmail = s4(carrier?.email);
  }
  carrierName = carrierName || "Carrier";
  const variant = `rev${Number(entity.revision ?? 1)}`;
  const jobRecipient = s4(args.recipientOverride) || null;
  const inferCopy = (recipient2) => args.copyHint === "carrier" || args.copyHint === "billing" || args.copyHint === "owner" ? args.copyHint : recipient2.toLowerCase() === BILLING_INBOX ? "billing" : "carrier";
  const ownerInbox = args.relatedType === "ratecon" ? BILLING_INBOX : ONBOARDING_INBOX;
  const recipient = jobRecipient ?? (args.copyHint === "owner" ? ownerInbox : args.copyHint === "billing" ? BILLING_INBOX : carrierEmail);
  if (!recipient) {
    await logTerminalFailure(admin, { type: "signed_copy_email", relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, variant, error: "missing_recipient: the carrier has no email on file.", actor: args.actor ?? null, meta: { role: args.copyHint ?? "carrier" } });
    return { kind: "failed", jobId: 0, error: "missing_recipient: the carrier has no email on file." };
  }
  const copy = inferCopy(recipient);
  const company = await loadCompanyProfile(admin);
  const revision = Number(entity.revision ?? 1);
  const pro = s4(snapshot.pro_number) || s4(entity.pro_number);
  const docId = s4(entity.doc_id);
  const signerName = s4(args.signerName) || (args.relatedType === "ratecon" ? s4(entity.signer_name) : s4(entity.signed_name)) || "Carrier";
  const signedAtIso = s4(entity.signed_at) || (/* @__PURE__ */ new Date()).toISOString();
  const signedParts = confirmationParts(new Date(signedAtIso));
  const filename = (args.copyHint === "owner" || copy === "owner") && pro ? `Signed-${pro.replace(/[^A-Za-z0-9_-]+/g, "")}.pdf` : signedPath.split("/").pop() ?? `signed-${args.relatedType}.pdf`;
  return runEmailJob({
    admin,
    type: "signed_copy_email",
    relatedId: args.relatedId,
    relatedType: args.relatedType,
    recipient,
    variant,
    actor: args.actor ?? null,
    // MailChannels hard-blocks same-mailbox self-sends (550 5.7.1 [XM] on
    // movewithkhlogistics.com): an internal copy leaves from the sibling
    // mailbox while still landing on its desk. External (carrier) copies keep
    // the billing flow exactly as before.
    flow: recipient.toLowerCase() === BILLING_INBOX.toLowerCase() ? "onboarding" : "billing",
    profile: company,
    timing: args.timing,
    meta: { role: copy, filename, signed_pdf_path: signedPath, pro_number: pro || null, revision },
    buildMessage: async () => {
      let contentBase64 = args.pdf?.base64 ?? "";
      if (!contentBase64) {
        const { data: blob, error: downloadError } = await admin.storage.from("documents").download(signedPath);
        if (downloadError || !blob) {
          throw new Error(`signed_pdf_download_failed: ${downloadError?.message ?? "empty download"}`);
        }
        contentBase64 = bytesToBase64(await blob.arrayBuffer());
      }
      const built = args.relatedType === "ratecon" ? buildSignedConfirmationEmail({
        company,
        carrierName,
        pro,
        revision,
        docId,
        signerName,
        signedAtFull: signedParts.full,
        copy
      }) : buildAgreementSignedEmail({
        company,
        carrierName,
        revision,
        signerName,
        signedAtFull: signedParts.full,
        copy
      });
      return {
        to: [recipient],
        subject: built.subject,
        html: built.html,
        attachments: [{ filename, contentBase64, contentType: "application/pdf" }]
      };
    }
  });
}

// kh-supabase/functions/_shared/send_delivery_email.ts
var s5 = (value) => String(value ?? "").trim();
var BILLING_INBOX2 = mailboxFor("billing");
function buildDeliveryNotice(args) {
  const esc = escapeHtml;
  const pro = args.pro ? esc(args.pro) : null;
  const subject = `Delivered \u2014 ${args.loadName}${pro ? ` \xB7 PRO # ${args.pro}` : ""}`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background-color:#ffffff;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
      <tr><td bgcolor="#000000" style="background-color:#000000;padding:22px 28px;">
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:26px;font-weight:bold;color:#ffffff;">${esc(args.company.legalName)}</div>
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:16px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:6px;">Delivery Confirmation</div>
      </td></tr>
      <tr><td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:24px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
        <p style="margin:0 0 12px;">A load was marked <strong>Delivered</strong>:</p>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;line-height:22px;">
          <tr><td style="color:#6b7280;padding-right:14px;">Load</td><td><strong>${esc(args.loadName)}</strong></td></tr>
          ${pro ? `<tr><td style="color:#6b7280;padding-right:14px;">PRO #</td><td><strong>${pro}</strong></td></tr>` : ""}
          <tr><td style="color:#6b7280;padding-right:14px;">Carrier</td><td><strong>${esc(args.carrierName)}</strong></td></tr>
          <tr><td style="color:#6b7280;padding-right:14px;">Delivered</td><td><strong>${esc(args.deliveredAtFull)}</strong></td></tr>
        </table>
        <p style="margin:14px 0 0;font-size:12px;color:#4b5563;">Log proof of delivery (POD) on the load page and mark the paperwork reviewed.</p>
      </td></tr>
      <tr><td style="border-top:1px solid #e5e5e5;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:18px;color:#6b7280;">${esc(args.company.legalName)} \xB7 ${esc(args.company.address)}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
  return { subject, html };
}
async function sendDeliveryEmail(args) {
  const admin = args.admin ?? serviceClient();
  const { data: load, error } = await admin.from("loads").select("id, tracking_id, pro_number, carrier_id, updated_at").eq("id", args.loadId).maybeSingle();
  if (error) return { kind: "failed", jobId: 0, error: `loads lookup failed: ${error.message}` };
  if (!load) return { kind: "failed", jobId: 0, error: "Load not found." };
  let carrierName = "Carrier";
  if (load.carrier_id) {
    const { data: carrier } = await admin.from("carriers").select("legal_name").eq("id", load.carrier_id).maybeSingle();
    carrierName = s5(carrier?.legal_name) || "Carrier";
  }
  const company = await loadCompanyProfile(admin);
  const pro = s5(load.pro_number) || null;
  const deliveredAt = load.updated_at ? new Date(String(load.updated_at)) : /* @__PURE__ */ new Date();
  const deliveryZone = "America/Denver";
  const deliveryZoneTag = new Intl.DateTimeFormat("en-US", { timeZone: deliveryZone, timeZoneName: "short" }).formatToParts(deliveredAt).find((part) => part.type === "timeZoneName")?.value ?? "CT";
  const deliveredAtFull = `${deliveredAt.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric", timeZone: deliveryZone })} ${deliveredAt.toLocaleTimeString("en-US", { hour12: false, timeZone: deliveryZone })} (${deliveryZoneTag})`;
  const loadName = s5(load.tracking_id) || String(load.id);
  const recipient = s5(args.recipientOverride);
  if (!recipient) return { kind: "failed", jobId: 0, error: "missing_recipient: no staff recipient resolved." };
  return runEmailJob({
    admin,
    type: "delivery_email",
    relatedId: args.loadId,
    relatedType: "load",
    recipient,
    variant: "delivered",
    actor: args.actor ?? null,
    meta: { pro_number: pro, tracking_id: loadName, carrier: carrierName },
    buildMessage: async () => {
      const { subject, html } = buildDeliveryNotice({
        company: { legalName: company.legalName, address: company.address, phone: company.phone, email: company.email },
        loadName,
        pro,
        carrierName,
        deliveredAtFull
      });
      return { to: [recipient], subject, html };
    }
  });
}

// kh-supabase/functions/retry-email-job/index.ts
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
  const auth = await requireStaffRole(req, ["owner", "dispatch"]);
  if (auth instanceof Response) return auth;
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be JSON: { "job_id": <number> }' }, 400);
  }
  const jobId = Number(body.job_id);
  if (!Number.isInteger(jobId) || jobId <= 0) return json({ error: "job_id must be a positive integer" }, 400);
  let admin;
  try {
    admin = serviceClient();
  } catch (err) {
    return jsonError(err.message, 500);
  }
  const { data: job, error } = await admin.from("job_log").select("id, type, related_id, related_type, recipient, status, attempts, meta").eq("id", jobId).maybeSingle();
  if (error) return json({ error: `job_log lookup failed: ${error.message}` }, 500);
  if (!job) return json({ error: `Job #${jobId} not found` }, 404);
  if (job.status === "succeeded") {
    return json({ ok: true, outcome: "already_sent", message: "This job already succeeded \u2014 the email was NOT re-sent." });
  }
  if (job.status === "pending") {
    return json({ ok: false, outcome: "pending", message: "This job is marked pending (possibly in flight). Refresh and try again if it does not resolve." }, 409);
  }
  const recipient = typeof job.recipient === "string" ? job.recipient : null;
  if (!recipient) return json({ ok: false, outcome: "failed", message: "The job has no recipient on record \u2014 it cannot be retried." }, 422);
  let outcome = null;
  let failure = "Unsupported job type.";
  const relatedId = String(job.related_id ?? "");
  const relatedType = String(job.related_type ?? "").toLowerCase();
  switch (job.type) {
    case "ratecon_email": {
      if (!relatedId) break;
      const result = await sendRateconEmail({ admin, rateconId: relatedId, actor: auth.userId, recipientOverride: recipient });
      if (result.ok && result.kind === "sent") outcome = { kind: "sent", jobId, messageId: result.messageId };
      else if (result.ok) outcome = { kind: "duplicate", jobId };
      else if (result.missing_secret) outcome = { kind: "missing_secret", jobId, missing: [] };
      else outcome = { kind: "failed", jobId, error: result.error };
      break;
    }
    case "agreement_email": {
      if (!relatedId) break;
      const result = await sendAgreementEmail({ admin, agreementId: relatedId, actor: auth.userId, recipientOverride: recipient });
      outcome = result.outcome;
      break;
    }
    case "signed_copy_email": {
      if (!relatedId) break;
      const normalized = relatedType.startsWith("agreement") ? "agreement" : "ratecon";
      outcome = await sendSignedCopyEmail({ admin, relatedType: normalized, relatedId, recipientOverride: recipient, actor: auth.userId });
      break;
    }
    case "delivery_email": {
      if (!relatedId) break;
      outcome = await sendDeliveryEmail({ admin, loadId: relatedId, recipientOverride: recipient, actor: auth.userId });
      break;
    }
    default:
      break;
  }
  if (!outcome) return json({ ok: false, outcome: "failed", message: failure }, 422);
  const label = outcome.kind === "sent" ? "sent" : outcome.kind === "duplicate" ? "already_sent" : outcome.kind === "missing_secret" ? "missing_secret" : "failed";
  const message = label === "sent" ? "Email sent." : label === "already_sent" ? "This revision was already sent \u2014 no second email went out." : label === "missing_secret" ? "SMTP secrets are still missing \u2014 set SMTP_* in Supabase, then retry." : "error" in outcome ? outcome.error : "The retry failed.";
  return json({ ok: label === "sent" || label === "already_sent", outcome: label, message });
});
