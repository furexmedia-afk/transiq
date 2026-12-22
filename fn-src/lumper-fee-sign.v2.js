// kh-supabase/functions/_shared/render_core.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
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

// kh-supabase/functions/_shared/render_core.ts
function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env configuration");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

// kh-supabase/functions/_shared/lumper_fee_pdf.ts
var {  PDFDocument  } = globalThis.__deps["npm:pdf-lib@1.17.1"]
var fontkit = globalThis.__deps["npm:@pdf-lib/fontkit@1.1.1"].default
async function stampLumperSignature(unsignedPdf, sig) {
  const doc = await PDFDocument.load(unsignedPdf);
  doc.registerFontkit(fontkit);
  const page = doc.getPage(2);
  const box = page.getMediaBox();
  const png = await doc.embedPng(sig.pngBytes);
  const area = { x: 302, y: 652.5, w: 222, h: 40 };
  const scale = Math.min(area.w / png.width, area.h / png.height);
  const w = png.width * scale;
  const h = png.height * scale;
  page.drawImage(png, {
    x: area.x + box.x + (area.w - w) / 2,
    y: area.y + box.y + (area.h - h) / 2,
    width: w,
    height: h
  });
  return await doc.save();
}

// kh-supabase/functions/_shared/lumper_fee_email.ts
var esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var telHref = (p) => `tel:${p.replace(/[^0-9+]/g, "")}`;
function buildLumperFeeEmail(args) {
  const { company, agreementRef, carrierName, origin, destination, primaryRoute } = args;
  const signed = args.signed === true;
  const signLink = (args.signLink ?? "").trim();
  const safeLink = esc(signLink);
  const phone1 = company.emailPhone1.trim();
  const phone2 = company.emailPhone2.trim();
  const dispatchPhone = company.dispatchPhone.trim();
  const dispatchEmail = company.dispatchEmail.trim();
  const footerPhones = [
    phone1 ? `<a href="${telHref(phone1)}" style="color:#6b7280;text-decoration:none;">${esc(phone1)}</a>` : "",
    phone2 ? `<a href="${telHref(phone2)}" style="color:#6b7280;text-decoration:none;">${esc(phone2)}</a>` : ""
  ].filter(Boolean).join(" | ");
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(company.address)}`;
  const subject = `${signed ? "Signed " : ""}Lumper Fee Setup - ${agreementRef}`;
  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;word-spacing:normal;background-color:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Please find attached your Lumper Fee Agreement for ${esc(agreementRef)}.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <!-- 1 \xB7 black header -->
        <tr>
          <td align="center" bgcolor="#000000" style="background-color:#000000;padding:32px 32px 28px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(company.legalName)}</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Lumper Fee Setup</div>
          </td>
        </tr>
        <!-- 2 \xB7 light gray content -->
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">Dear ${esc(carrierName)},</p>
            <p style="margin:0 0 20px;">${signed ? `Please find attached your fully signed <strong>Lumper Fee Agreement</strong> \u2014 Ref # <strong>${esc(agreementRef)}</strong>. A copy is on file with our billing team.` : `Please find attached your <strong>Lumper Fee Agreement</strong> \u2014 Ref # <strong>${esc(agreementRef)}</strong>.`}</p>
            <!-- Agreement Details box -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;border:1px solid #e2e2e2;margin:0 0 18px;">
              <tr>
                <td style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;">
                  <div style="font-size:14px;line-height:20px;font-weight:bold;color:#111111;margin:0 0 10px;">Agreement Details:</div>
                  <div style="font-size:13px;line-height:21px;color:#1f2937;">
                    <div><strong>Origin:</strong> ${esc(origin)}</div>
                    <div><strong>Destination:</strong> ${esc(destination)}</div>
                    <div><strong>Primary Route:</strong> ${esc(primaryRoute)}</div>
                    <div style="margin-top:8px;"><strong>Agreed Base Rate:</strong> ${esc(args.baseRate)}</div>
                    <div><strong>Lumper / Parking Fee:</strong> ${esc(args.lumperFee)}</div>
                    <div style="margin-top:8px;"><strong>Effective Date:</strong> ${esc(args.effectiveDate)}</div>
                    <div><strong>Contract Term:</strong> ${esc(args.contractTerm)} <span style="color:#4b5563;">(beginning ${esc(args.termStart)})</span></div>
                  </div>
                </td>
              </tr>
            </table>
            <!-- IMPORTANT box -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#fffbeb;border-left:4px solid #d97706;margin:0 0 24px;">
              <tr>
                <td style="padding:12px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78350f;">
                  <strong style="color:#92400e;">IMPORTANT:</strong> Please review the attached Lumper Fee Agreement carefully. All terms and conditions apply.
                </td>
              </tr>
            </table>
            <!-- Sign button (both copies \u2014 the owner's rule) -->
            ${signLink ? `
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 14px;">
              <tr>
                <td align="center" bgcolor="#000000" style="background-color:#000000;border-radius:10px;">
                  <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${safeLink}" arcsize="15%" stroke="false" fillcolor="#000000" style="height:46px;v-text-anchor:middle;width:340px;"><center style="color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;"><![endif]-->
                  <a href="${safeLink}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:18px;font-weight:bold;color:#ffffff;background-color:#000000;text-decoration:none;border-radius:10px;">Click here to sign the Lumper Fee Agreement</a>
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
  return { subject, html };
}

// kh-supabase/functions/_shared/filenames.ts
var sanitizeFilename = (name) => String(name ?? "").replace(/[^A-Za-z0-9._ -]/g, "").replace(/\s+/g, "_").replace(/_{2,}/g, "_").replace(/^[._]+|[._]+$/g, "").slice(0, 80);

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

// kh-supabase/functions/_shared/email_jobs.ts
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
async function runEmailJobsSequentially(requests, gapMs = 800) {
  const outcomes = [];
  for (const [index, request] of requests.entries()) {
    if (index > 0 && gapMs > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
    outcomes.push(await runEmailJob(request));
  }
  return outcomes;
}

// kh-supabase/functions/_shared/public_rate_limit.ts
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

// kh-supabase/functions/lumper-fee-sign/index.ts
var corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
var TOKEN_RE = /^[a-f0-9]{64}$/;
var PNG_PREFIX = "data:image/png;base64,";
var MAX_PNG_BYTES = 400 * 1024;
var MAX_NAME = 120;
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
async function sha256Hex2(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
var SELECT_COLS = "id, agreement_ref, carrier_name, carrier_email, origin, destination, base_rate, lumper_fee, effective_date, contract_term, term_start, pdf_path, status, field_snapshot, sign_token, token_expires_at, signed_at, signer_name, signed_pdf_path";
async function fetchByToken(token) {
  const admin = serviceClient();
  const { data, error } = await admin.from("lumper_fees").select(SELECT_COLS).eq("sign_token", token).maybeSingle();
  if (error) throw new Error(error.message);
  return data ?? null;
}
function usableError(row) {
  if (row.status === "voided") return json({ error: "This agreement was voided. Please contact our onboarding team." }, 410);
  if (row.status !== "sent") return json({ error: "This agreement is not out for signature." }, 409);
  if (row.token_expires_at && new Date(row.token_expires_at).getTime() < Date.now()) {
    return json({ error: "This signing link has expired. Ask us to re-send it." }, 410);
  }
  return null;
}
var snapshotText = (row, key) => {
  const fromSnapshot = row.field_snapshot?.[key];
  return String(fromSnapshot ?? "").trim();
};
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = clientIp(req);
  if (!await withinRateLimit(ip)) {
    return json({ error: "Too many attempts. Please wait a minute and try again." }, 429);
  }
  if (req.method === "GET") {
    const params = new URL(req.url).searchParams;
    const token2 = (params.get("token") ?? "").trim().toLowerCase();
    const action = params.get("action") === "download" ? "download" : "info";
    if (!TOKEN_RE.test(token2)) return json({ error: "This signing link is not valid." }, 404);
    let row2;
    try {
      row2 = await fetchByToken(token2);
    } catch {
      return json({ error: "Signing is temporarily unavailable" }, 503);
    }
    if (!row2) return json({ error: "This signing link is not valid." }, 404);
    if (action === "download") {
      const path = row2.signed_pdf_path || row2.pdf_path;
      if (!path) return json({ error: "The agreement PDF is missing \u2014 ask us to re-send." }, 503);
      const admin2 = serviceClient();
      const { data: blob, error: downloadError2 } = await admin2.storage.from("documents").download(path);
      if (downloadError2 || !blob) {
        return json({ error: `The stored PDF could not be read: ${downloadError2?.message ?? "empty file"}` }, 500);
      }
      const filename = path.split("/").pop() ?? "LumperFeeSetup.pdf";
      return new Response(blob, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store"
        }
      });
    }
    if (row2.signed_at) {
      return json({ ok: true, already_signed: true, signed_at: row2.signed_at, signed_name: row2.signer_name });
    }
    const unusable2 = usableError(row2);
    if (unusable2) return unusable2;
    return json({
      ok: true,
      agreement: {
        agreement_ref: row2.agreement_ref ?? "",
        carrier_name: row2.carrier_name ?? "Carrier",
        rep_name: snapshotText(row2, "repName") || row2.carrier_name || "Carrier",
        origin: row2.origin ?? snapshotText(row2, "origin"),
        destination: row2.destination ?? snapshotText(row2, "destination"),
        base_rate: row2.base_rate ?? snapshotText(row2, "baseRate"),
        lumper_fee: row2.lumper_fee ?? snapshotText(row2, "lumperFee"),
        effective_date: row2.effective_date ?? snapshotText(row2, "effectiveDate"),
        contract_term: row2.contract_term ?? snapshotText(row2, "contractTerm"),
        term_start: row2.term_start ?? snapshotText(row2, "termStart"),
        expires_at: row2.token_expires_at
      }
    });
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be JSON" }, 400);
  }
  const token = typeof body.token === "string" ? body.token.trim().toLowerCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const pngField = typeof body.signature_png === "string" ? body.signature_png : "";
  if (!TOKEN_RE.test(token)) return json({ error: "This signing link is not valid." }, 404);
  if (body.agreed !== true) return json({ error: "You must tick \u201CI agree\u201D to sign." }, 400);
  if (name.length < 2 || name.length > MAX_NAME) return json({ error: `Name must be 2\u2013${MAX_NAME} characters.` }, 400);
  if (!pngField.startsWith(PNG_PREFIX)) return json({ error: "signature_png must be a base64 PNG data URL." }, 400);
  let pngBytes;
  try {
    pngBytes = Uint8Array.from(atob(pngField.slice(PNG_PREFIX.length)), (c) => c.charCodeAt(0));
  } catch {
    return json({ error: "signature_png is not valid base64." }, 400);
  }
  if (pngBytes.length === 0 || pngBytes.length > MAX_PNG_BYTES) {
    return json({ error: "Signature image is empty or too large (max 400 KB)." }, 400);
  }
  let row;
  try {
    row = await fetchByToken(token);
  } catch {
    return json({ error: "Signing is temporarily unavailable" }, 503);
  }
  if (!row) return json({ error: "This signing link is not valid." }, 404);
  if (row.signed_at) {
    return json({ ok: true, already_signed: true, signed_at: row.signed_at, signed_name: row.signer_name });
  }
  const unusable = usableError(row);
  if (unusable) return unusable;
  if (!row.pdf_path) return json({ error: "The agreement PDF is missing \u2014 ask us to re-send." }, 503);
  const admin = serviceClient();
  const { data: file, error: downloadError } = await admin.storage.from("documents").download(row.pdf_path);
  if (downloadError || !file) {
    console.error("lumper-fee-sign download failed", downloadError?.message);
    return json({ error: "The agreement PDF is unavailable \u2014 ask us to re-send." }, 503);
  }
  const unsignedBytes = new Uint8Array(await file.arrayBuffer());
  const sha256Unsigned = await sha256Hex2(unsignedBytes);
  let signedBytes;
  try {
    signedBytes = await stampLumperSignature(unsignedBytes, { pngBytes });
  } catch (err) {
    console.error("lumper-fee-sign stamp failed", String(err));
    return json({ error: "Could not apply the signature \u2014 please try again." }, 500);
  }
  const baseName = sanitizeFilename(row.carrier_name ?? "Carrier") || "Carrier";
  const refToken = (row.agreement_ref ?? "agreement").replace(/[^A-Za-z0-9]+/g, "");
  const signedFilename = `LumperFeeSetup_signed_${baseName}_${refToken}.pdf`;
  const signedPathValue = `lumper-agreements/signed/${signedFilename}`;
  const { error: uploadError } = await admin.storage.from("documents").upload(signedPathValue, signedBytes, {
    contentType: "application/pdf",
    upsert: true
  });
  if (uploadError) {
    console.error("lumper-fee-sign upload failed", uploadError.message);
    return json({ error: "Could not store the signed PDF \u2014 please try again." }, 503);
  }
  const signedAtUtc = (/* @__PURE__ */ new Date()).toISOString();
  const { data: transitioned, error: updateError } = await admin.from("lumper_fees").update({
    status: "signed",
    signer_name: name,
    signed_at: signedAtUtc,
    signed_sha256: sha256Unsigned,
    signed_pdf_path: signedPathValue
  }).eq("id", row.id).eq("status", "sent").is("signed_at", null).select("id, signed_at");
  if (updateError) {
    console.error("lumper-fee-sign transition failed", updateError.message);
    return json({ error: "Signed, but the agreement status could not be updated. Ask us to check this agreement." }, 500);
  }
  if (!transitioned || transitioned.length === 0) {
    const { data: current } = await admin.from("lumper_fees").select("status, signed_at, signer_name").eq("id", row.id).maybeSingle();
    if (current?.signed_at) {
      return json({ ok: true, already_signed: true, signed_at: current.signed_at, signed_name: current.signer_name });
    }
    return json({ error: "This agreement is no longer available for signature." }, 409);
  }
  let company;
  try {
    company = await loadCompanyProfile(admin);
  } catch {
    company = {};
  }
  const mail = buildLumperFeeEmail({
    company,
    agreementRef: row.agreement_ref ?? "",
    carrierName: row.carrier_name ?? "Carrier",
    origin: row.origin ?? snapshotText(row, "origin"),
    destination: row.destination ?? snapshotText(row, "destination"),
    primaryRoute: [row.origin, row.destination].filter(Boolean).join(" | "),
    effectiveDate: row.effective_date ?? snapshotText(row, "effectiveDate"),
    contractTerm: row.contract_term ?? snapshotText(row, "contractTerm"),
    termStart: row.term_start ?? snapshotText(row, "termStart"),
    baseRate: row.base_rate ?? snapshotText(row, "baseRate"),
    lumperFee: row.lumper_fee ?? snapshotText(row, "lumperFee"),
    signed: true
  });
  const attachment = { filename: signedFilename, contentBase64: bytesToBase64(signedBytes), contentType: "application/pdf" };
  const carrierEmail = (row.carrier_email ?? "").toLowerCase();
  const deskAddress = (company.emailBilling || "billing@movewithkhlogistics.com").toLowerCase();
  const jobs = [];
  if (carrierEmail) {
    jobs.push({
      admin,
      type: "lumper_fee_email",
      relatedId: row.id,
      relatedType: "lumper_fee",
      recipient: carrierEmail,
      variant: "signed_client_copy",
      actor: null,
      flow: "billing",
      profile: company,
      timing: { pdf_ms: 0, upload_ms: 0, db_ms: 0 },
      meta: { agreement_ref: row.agreement_ref, carrier: row.carrier_name, filename: signedFilename, pdf_path: signedPathValue, recipients: "client", stage: "signed_copy" },
      buildMessage: async () => ({ to: [carrierEmail], subject: mail.subject, html: mail.html, attachments: [attachment] })
    });
  }
  jobs.push({
    admin,
    type: "lumper_fee_email",
    relatedId: row.id,
    relatedType: "lumper_fee",
    recipient: deskAddress,
    variant: "signed_owner_copy",
    actor: null,
    flow: "onboarding",
    profile: company,
    timing: { pdf_ms: 0, upload_ms: 0, db_ms: 0 },
    meta: { agreement_ref: row.agreement_ref, carrier: row.carrier_name, filename: signedFilename, pdf_path: signedPathValue, recipients: "owner", stage: "signed_copy" },
    buildMessage: async () => ({ to: [deskAddress], subject: mail.subject, html: mail.html, attachments: [attachment] })
  });
  const outcomes = await runEmailJobsSequentially(jobs);
  const outcome = (o) => o.kind === "sent" ? "sent" : o.kind === "duplicate" ? "already_sent" : o.kind === "missing_secret" ? "missing_secret" : "error" in o && o.error.startsWith("missing_recipient") ? "no_recipient" : "failed";
  return json({
    ok: true,
    signed_at: signedAtUtc,
    emails: {
      carrier: carrierEmail ? outcome(outcomes[0]) : "no_recipient",
      billing: outcome(outcomes[carrierEmail ? 1 : 0])
    }
  });
});
