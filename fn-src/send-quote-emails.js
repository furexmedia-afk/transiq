// ../kh-supabase/functions/_shared/render_core.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
// ../kh-supabase/functions/_shared/template.ts
function escapeHtml(input) {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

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
var telHref = (phone) => {
  const digits = String(phone ?? "").replace(/[^\d]/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return `tel:+${digits}`;
  if (digits.length === 10) return `tel:+1${digits}`;
  return `tel:${digits}`;
};
var COMPANY_PHONES_LINE = COMPANY_PHONES.join(" \xB7 ");
var QUOTE_OWNER_EMAIL = "onboarding@movewithkhlogistics.com";
function quoteOwnerEmail(profile) {
  const looksLikeEmail2 = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
  const fromEnv = (Deno.env.get("QUOTE_OWNER_EMAIL") ?? "").trim();
  if (looksLikeEmail2(fromEnv)) return fromEnv;
  const fromProfile = (profile?.emailQuoteOwner ?? "").trim();
  if (looksLikeEmail2(fromProfile)) return fromProfile;
  return QUOTE_OWNER_EMAIL;
}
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

// ../kh-supabase/functions/_shared/mail_message.ts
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

// ../kh-supabase/functions/_shared/mail_routing.ts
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

// ../kh-supabase/functions/_shared/smtp_mail.ts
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
async function runEmailJobsInParallel(requests) {
  return await Promise.all(requests.map((request) => runEmailJob(request)));
}

// ../kh-supabase/functions/_shared/quote_email.ts
function formatSubmittedAt(date) {
  const datePart = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Denver",
    month: "long",
    day: "numeric",
    year: "numeric"
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Denver",
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
  return `${datePart} at ${timePart} (Brigham City)`;
}
var shell = (title, inner) => `
<div style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e6e6e8;border-radius:14px;overflow:hidden;">
    <div style="background:#b41211;padding:18px 24px;">
      <p style="margin:0;color:#ffffff;font-size:12px;letter-spacing:.18em;text-transform:uppercase;font-weight:700;">KH Logistics LLC</p>
      <h1 style="margin:6px 0 0;color:#ffffff;font-size:19px;line-height:1.3;font-weight:700;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;color:#1e1e1e;font-size:14px;line-height:1.65;">${inner}</div>
    <div style="padding:16px 24px;border-top:1px solid #ececee;color:#6b6b6b;font-size:12px;line-height:1.6;">
      ${escapeHtml(COMPANY_LEGAL_NAME)} &middot; ${escapeHtml(COMPANY_ADDRESS)}<br>
      ${escapeHtml(COMPANY_PHONES_LINE)} &middot; ${COMPANY_MC} &middot; U.S. DOT No. ${COMPANY_USDOT}
    </div>
  </div>
</div>`;
var row = (label, value, htmlValue = false) => `
  <tr>
    <td style="padding:9px 12px;border-bottom:1px solid #eeeef0;color:#6b6b6b;font-size:12px;text-transform:uppercase;letter-spacing:.08em;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td>
    <td style="padding:9px 12px;border-bottom:1px solid #eeeef0;color:#1e1e1e;font-size:14px;font-weight:600;vertical-align:top;">${htmlValue ? value : escapeHtml(value)}</td>
  </tr>`;
function ownerEmail(q, submittedAt) {
  const subject = `New Quote Request \u2013 ${q.name} \u2013 ${q.service}`;
  const inner = `
    <p style="margin:0 0 16px;">A new quote request came in from the website.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;border:1px solid #eeeef0;border-radius:10px;overflow:hidden;">
      ${row("Full name", q.name)}
      ${row("Email", `<a href="mailto:${escapeHtml(q.email)}" style="color:#b41211;text-decoration:none;font-weight:600;">${escapeHtml(q.email)}</a>`, true)}
      ${row("Phone", `<a href="tel:${escapeHtml(q.phone.replace(/[^\d+]/g, ""))}" style="color:#b41211;text-decoration:none;font-weight:600;">${escapeHtml(q.phone)}</a>`, true)}
      ${row("Service of interest", q.service)}
      ${row("Submitted", submittedAt)}
      ${row("Quote ID", q.id)}
    </table>
    <p style="margin:18px 0 6px;color:#6b6b6b;font-size:12px;text-transform:uppercase;letter-spacing:.08em;">Message</p>
    <div style="white-space:pre-wrap;background:#fafafa;border:1px solid #eeeef0;border-radius:10px;padding:14px;color:#1e1e1e;font-size:14px;line-height:1.6;">${escapeHtml(q.message)}</div>
    <p style="margin:18px 0 0;color:#6b6b6b;font-size:13px;">Reply to this email to answer ${escapeHtml(q.name)} directly \u2014 Reply-To is set to the customer.</p>`;
  return { subject, html: shell(`New quote request \u2014 ${q.name}`, inner) };
}
function customerEmail(q, submittedAt) {
  const subject = "We received your request \u2013 KH Logistics LLC";
  const inner = `
    <p style="margin:0 0 12px;">Hi ${escapeHtml(q.name.split(" ")[0] || q.name)},</p>
    <p style="margin:0 0 16px;">Thanks for reaching out to KH Logistics LLC. Your request is in \u2014 a specialist will get back to you <strong>within 24 hours</strong>.</p>
    <p style="margin:0 0 6px;color:#6b6b6b;font-size:12px;text-transform:uppercase;letter-spacing:.08em;">What you sent us</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;border:1px solid #eeeef0;border-radius:10px;overflow:hidden;">
      ${row("Full name", q.name)}
      ${row("Email", q.email)}
      ${row("Phone", q.phone)}
      ${row("Service of interest", q.service)}
      ${row("Submitted", submittedAt)}
    </table>
    <div style="white-space:pre-wrap;background:#fafafa;border:1px solid #eeeef0;border-radius:10px;padding:14px;margin-top:14px;color:#1e1e1e;font-size:14px;line-height:1.6;">${escapeHtml(q.message)}</div>
    <p style="margin:18px 0 0;">Need us sooner? Call <a href="${telHref(COMPANY_PHONE_PRIMARY)}" style="color:#b41211;font-weight:700;text-decoration:none;">${escapeHtml(COMPANY_PHONE_PRIMARY)}</a> \u2014 dispatchers answer during business hours.</p>
    <p style="margin:12px 0 0;color:#6b6b6b;font-size:13px;">${escapeHtml(COMPANY_LEGAL_NAME)} \xB7 ${escapeHtml(COMPANY_ADDRESS)}</p>`;
  return { subject, html: shell("We received your request", inner) };
}
async function sendQuoteEmails(admin, quote, ctx = {}) {
  try {
    const profile = await loadCompanyProfile(admin);
    const owner = quoteOwnerEmail({ emailQuoteOwner: profile.emailOnboarding });
    const submittedAt = formatSubmittedAt(new Date(quote.created_at));
    const ownerMessage = ownerEmail(quote, submittedAt);
    const customerMessage = customerEmail(quote, submittedAt);
    const results = await runEmailJobsInParallel([
      {
        admin,
        type: "quote_email",
        relatedId: quote.id,
        relatedType: "quote_request",
        recipient: owner,
        variant: "owner",
        flow: "onboarding",
        meta: { quote_id: quote.id, kind: "owner", received_ms: ctx.receivedMs ?? null, customer_email: quote.email },
        timing: { db_ms: ctx.dbMs ?? 0 },
        buildMessage: async () => ({
          to: [owner],
          subject: ownerMessage.subject,
          html: ownerMessage.html,
          // The owner answers the CUSTOMER by hitting Reply.
          replyTo: quote.email
        })
      },
      {
        admin,
        type: "quote_email",
        relatedId: quote.id,
        relatedType: "quote_request",
        recipient: quote.email,
        variant: "customer",
        flow: "onboarding",
        meta: { quote_id: quote.id, kind: "customer", received_ms: ctx.receivedMs ?? null },
        timing: { db_ms: ctx.dbMs ?? 0 },
        buildMessage: async () => ({
          to: [quote.email],
          subject: customerMessage.subject,
          html: customerMessage.html
        })
      }
    ]);
    for (const result of results) {
      if (result.kind === "failed") console.error("quote email failed:", result.error);
    }
    return { owner: results[0]?.kind ?? "unknown", customer: results[1]?.kind ?? "unknown" };
  } catch (err) {
    const message = err?.message ?? String(err);
    console.error("quote email dispatch failed:", message);
    await logTerminalFailure(admin, {
      type: "quote_email",
      relatedId: quote.id,
      relatedType: "quote_request",
      recipient: null,
      error: `dispatch_failed: ${message}`,
      meta: { quote_id: quote.id }
    });
    return { owner: "error", customer: "error" };
  }
}

// ../kh-supabase/functions/send-quote-emails/index.ts
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
globalThis.__fnHandler = (async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);
  const expected = `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""}`;
  if (!expected.endsWith("Bearer") && req.headers.get("authorization") !== expected) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }
  let payload;
  try {
    payload = await req.json();
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  const id = String(payload.id ?? "").trim();
  if (!id) return json({ ok: false, error: "Missing quote id." }, 400);
  const admin = serviceClient();
  const { data, error } = await admin.from("quote_requests").select("id, name, email, phone, service, message, created_at").eq("id", id).maybeSingle();
  if (error || !data) {
    console.error("send-quote-emails: quote not found", id, error?.message ?? "");
    return json({ ok: false, error: "Quote not found." }, 404);
  }
  const result = await sendQuoteEmails(admin, data, {
    receivedMs: Number(payload.received_ms ?? 0) || void 0,
    dbMs: Number(payload.db_ms ?? 0) || void 0
  });
  return json({ ok: true, ...result });
});
