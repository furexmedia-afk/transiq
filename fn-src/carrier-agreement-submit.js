// carrier-agreement-submit/index.ts
var { rgb as rgb2 } = globalThis.__deps["npm:pdf-lib@1.17.1"]
// _shared/render_core.ts
var { createClient } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
// _shared/template.ts
function escapeHtml(input) {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// _shared/company.ts
var COMPANY_NAME = "United World Express";
var COMPANY_LEGAL_NAME = "UNITED WORLD EXPRESS INC";
var COMPANY_ADDRESS = "64 Tamarron Cliffs St., Las Vegas, NV 89148";
var COMPANY_ADDRESS_UPPER = COMPANY_ADDRESS.toUpperCase();
var COMPANY_MC = "MC-627440";
var COMPANY_USDOT = "2240914";
var AUTHORITY_LINE = `${COMPANY_MC} \u2022 U.S. DOT No. ${COMPANY_USDOT}`;
var COMPANY_PHONES = ["(702) 495-6260", "(702) 508-6178", "(702) 495-6204", "(702) 508-9784"];
var COMPANY_PHONE_PRIMARY = COMPANY_PHONES[0];
var AUTHORITY_PHONE_LINE = `${AUTHORITY_LINE} \u2022 ${COMPANY_PHONE_PRIMARY}`;
var COMPANY_PHONES_LINE = COMPANY_PHONES.join(" \xB7 ");
var LEGACY_IDENTITY_RE = /iq\s*freight|iqfreightinc/i;
function displayIdentity(value) {
  const s2 = String(value ?? "").trim();
  if (!s2) return "";
  if (s2.includes("@")) return s2;
  if (LEGACY_IDENTITY_RE.test(s2)) return "";
  return s2;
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
      const s2 = String(v ?? "").trim();
      return s2 || fallback;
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

// _shared/render_core.ts
function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env configuration");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

// _shared/public_rate_limit.ts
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

// _shared/mail_message.ts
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

// _shared/mail_routing.ts
var FLOW_MAILBOX = {
  billing: "billing@unitedworldexpressinc.com",
  onboarding: "onboarding@unitedworldexpressinc.com",
  support: "support@unitedworldexpressinc.com",
  /**
   * notifications@ — the SENDER for owner copies (round 15). Owner mail used to
   * leave the same mailbox it was delivered to (onboarding@ → onboarding@),
   * which Gmail/Hostinger treat as a self-send and push to Spam. Client mail
   * keeps its flow mailbox; owner copies leave from notifications@ with
   * Reply-To = client. Needs SMTP_PASS_NOTIFICATIONS in Supabase once the
   * mailbox exists in hPanel.
   */
  notifications: "notifications@unitedworldexpressinc.com"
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
function ownerCopyFor(flow, profile) {
  return mailboxFor(flow, profile);
}

// _shared/smtp_mail.ts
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

// _shared/email_jobs.ts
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

// _shared/agreement_doc.ts
var { PDFDocument, rgb } = globalThis.__deps["npm:pdf-lib@1.17.1"]
var fontkit = (globalThis.__deps["npm:@pdf-lib/fontkit@1.1.1"]).default
// _shared/assets/dejavu.ts
var DEJAVU_SANS_B64 = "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ArIBBAUXAQAGtADZAosAAAM1ATUFFwCsBRcAgQUXAF4FFwBSArIBBAQAAFwEAADXCAABGwPFAHME5QCeBrQA2QLjAGQIAAEbBAAA1QQAAMMGtADZAzUAXgM1AGIEAAFzBRcArgUXAJ4CiwDbBAABIwM1AIkDxQBgBOUAwQfBAIkHwQCJB8EAYgQ/AI8FeQAQBXkAEAV5ABAFeQAQBXkAEAV5ABAHywAIBZYAcwUOAMkFDgDJBQ4AyQUOAMkCXAA7AlwAogJc//4CXAAGBjMACgX8AMkGTABzBkwAcwZMAHMGTABzBkwAcwa0ARkGTABmBdsAsgXbALIF2wCyBdsAsgTj//wE1wDJBQoAugTnAHsE5wB7BOcAewTnAHsE5wB7BOcAewfbAHsEZgBxBOwAcQTsAHEE7ABxBOwAcQI5/8cCOQCQAjn/3gI5//QE5QBxBRIAugTlAHEE5QBxBOUAcQTlAHEE5QBxBrQA2QTlAEgFEgCuBRIArgUSAK4FEgCuBLwAPQUUALoEvAA9BXkAEATnAHsFeQAQBOcAewV5ABAE5wB7BZYAcwRmAHEFlgBzBGYAcQWWAHMEZgBxBZYAcwRmAHEGKQDJBRQAcQYzAAoFFABxBQ4AyQTsAHEFDgDJBOwAcQUOAMkE7ABxBQ4AyQTsAHEFDgDJBOwAcQYzAHMFFABxBjMAcwUUAHEGMwBzBRQAcQYzAHMFFABxBgQAyQUS/+UHVADJBY8AeAJc/+QCOf/TAlwAAwI5//ICXP/1Ajn/5AJcALACOQCWAlwAyQI5AMEEuADJBHIAwQJc/5YCOf/bBT8AyQSiALoEogC6BHUAyQI5AMEEdQDJAjkAiAR1AMkDAADBBHUAyQK8AMEEf//yAkYAAgX8AMkFEgC6BfwAyQUSALoF/ADJBRIAugaCAM0F/ADJBRIAugZMAHME5QBxBkwAcwTlAHEGTABzBOUAcQiPAHMILwBxBY8AyQNKALoFjwDJA0oAggWPAMkDSgC6BRQAhwQrAG8FFACHBCsAbwUUAIcEKwBvBRQAhwQrAG8E4//6AyMANwTj//oDIwA3BOP/+gMjADcF2wCyBRIArgXbALIFEgCuBdsAsgUSAK4F2wCyBRIArgXbALIFEgCuBdsAsgUSAK4H6QBEBosAVgTj//wEvAA9BOP//AV7AFwEMwBYBXsAXAQzAFgFewBcBDMAWALRAC8COf/bAosAsgQAAMEEAADBBAAAxwQAAO4EAAFMBAAAtgQAAPAAAP2iAAD8xQAA/h8AAP1qBAAAZAgAAGQCiwCuAosAsgQlAK4EJQCuBLgBMwgAAOwB0QAoAv0AKAFW/okDNQA/CAABJwa0AHUEAACwBAAAsAQAALAEAACwBAACjQQAALAEAACwBAAAsAQAALAEAACwBAACjQQAALAGAAKjBgAAqAYAAqMGAAKjBgAAqAYAAqMGAACoBrQBMwa0AO0LeAB1AAD/ufzX/XP8tv0M/M/8z/zH/Zr85gAAAAEAAAdt/h0AAA7+99b6UQ5ZAAEAAAAAAAAAAAAAAAAAAAFyAAEEDgGQAAUAAAUzBZkAAAEeBTMFmQAAA9cAZgISAAACCwYDAwgEAgIEgAAABwAAgCgAAAAAAAAAAFBmRWQAQAAgJxQGFP4UAZoHbQHjAAAAkwAAAAAAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQAcAAAABgAEAADAAgAfgF/IBQgGSAdICIgJiAzISIhkicU//8AAAAgAKAgEyAYIBwgIiAmIDIhIiGSJxP////h/8DhOuE34TXhMeEu4SPgN9/I2lsAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA0AogADAAEECQAAATAAAAADAAEECQABABYBMAADAAEECQACAAgBRgADAAEECQADABYBMAADAAEECQAEABYBMAADAAEECQAFABgBTgADAAEECQAGABQBZgADAAEECQAIACIBegADAAEECQALADoBnAADAAEECQANJToB1gADAAEECQAOAGgnEAADAAEECQAQABYBMAADAAEECQARAAgBRgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAAoARABlAGoAYQBWAHUAIABTAGEAbgBzAEIAbwBvAGsAVgBlAHIAcwBpAG8AbgAgADIALgAzADcARABlAGoAYQBWAHUAUwBhAG4AcwBEAGUAagBhAFYAdQAgAGYAbwBuAHQAcwAgAHQAZQBhAG0AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AEYAbwBuAHQAcwAgAGEAcgBlACAAKABjACkAIABCAGkAdABzAHQAcgBlAGEAbQAgACgAcwBlAGUAIABiAGUAbABvAHcAKQAuACAARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAC4AIABHAGwAeQBwAGgAcwAgAGkAbQBwAG8AcgB0AGUAZAAgAGYAcgBvAG0AIABBAHIAZQB2ACAAZgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAFQAYQB2AG0AagB1AG4AZwAgAEIAYQBoACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAAoACgBCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuACAAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAAaQBzAAoAYQAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbwBmACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnACAAYQAgAGMAbwBwAHkACgBvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkACAAYQBzAHMAbwBjAGkAYQB0AGUAZAAKAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUAIABhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAKAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsAAoAcAB1AGIAbABpAHMAaAAsACAAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvACAAdABoAGUACgBmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlACAAcwBoAGEAbABsAAoAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuACAAcABhAHIAdABpAGMAdQBsAGEAcgAKAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAKAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlACAARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMACgBhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAgAHQAaABlACAAdwBvAHIAZABzACAAIgBCAGkAdABzAHQAcgBlAGEAbQAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkAAoAIgBWAGUAcgBhACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzACAAbwByACAARgBvAG4AdAAKAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAAIgBCAGkAdABzAHQAcgBlAGEAbQAKAFYAZQByAGEAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0ACAAbgBvAAoAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5ACAAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsACAARQBYAFAAUgBFAFMAUwAKAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYAIABNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsAAoARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAgAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsAAoAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMACAAQgBJAFQAUwBUAFIARQBBAE0AIABPAFIAIABUAEgARQAgAEcATgBPAE0ARQAKAEYATwBVAE4ARABBAFQASQBPAE4AIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsACAASQBOAEMATABVAEQASQBOAEcACgBBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAgAEQAQQBNAEEARwBFAFMALAAKAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHACAARgBSAE8ATQAsACAATwBVAFQAIABPAEYACgBUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0AIABPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAKAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlAHMAIABvAGYAIABHAG4AbwBtAGUALAAgAHQAaABlACAARwBuAG8AbQBlAAoARgBvAHUAbgBkAGEAdABpAG8AbgAsACAAYQBuAGQAIABCAGkAdABzAHQAcgBlAGEAbQAgAEkAbgBjAC4ALAAgAHMAaABhAGwAbAAgAG4AbwB0ACAAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAKAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIAIABkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAgAGYAcgBvAG0AIAB0AGgAZQAgAEcAbgBvAG0AZQAgAEYAbwB1AG4AZABhAHQAaQBvAG4AIABvAHIAIABCAGkAdABzAHQAcgBlAGEAbQAKAEkAbgBjAC4ALAAgAHIAZQBzAHAAZQBjAHQAaQB2AGUAbAB5AC4AIABGAG8AcgAgAGYAdQByAHQAaABlAHIAIABpAG4AZgBvAHIAbQBhAHQAaQBvAG4ALAAgAGMAbwBuAHQAYQBjAHQAOgAgAGYAbwBuAHQAcwAgAGEAdAAgAGcAbgBvAG0AZQAgAGQAbwB0AAoAbwByAGcALgAgAAoACgBBAHIAZQB2ACAARgBvAG4AdABzACAAQwBvAHAAeQByAGkAZwBoAHQACgAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAKAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoACgBQAGUAcgBtAGkAcwBzAGkAbwBuACAAaQBzACAAaABlAHIAZQBiAHkAIABnAHIAYQBuAHQAZQBkACwAIABmAHIAZQBlACAAbwBmACAAYwBoAGEAcgBnAGUALAAgAHQAbwAgAGEAbgB5ACAAcABlAHIAcwBvAG4AIABvAGIAdABhAGkAbgBpAG4AZwAKAGEAIABjAG8AcAB5ACAAbwBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAGMAYwBvAG0AcABhAG4AeQBpAG4AZwAgAHQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAKAAiAEYAbwBuAHQAcwAiACkAIABhAG4AZAAKAGEAcwBzAG8AYwBpAGEAdABlAGQAIABkAG8AYwB1AG0AZQBuAHQAYQB0AGkAbwBuACAAZgBpAGwAZQBzACAAKAB0AGgAZQAgACIARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAiACkALAAgAHQAbwAgAHIAZQBwAHIAbwBkAHUAYwBlAAoAYQBuAGQAIABkAGkAcwB0AHIAaQBiAHUAdABlACAAdABoAGUAIABtAG8AZABpAGYAaQBjAGEAdABpAG8AbgBzACAAdABvACAAdABoAGUAIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwACgBpAG4AYwBsAHUAZABpAG4AZwAgAHcAaQB0AGgAbwB1AHQAIABsAGkAbQBpAHQAYQB0AGkAbwBuACAAdABoAGUAIAByAGkAZwBoAHQAcwAgAHQAbwAgAHUAcwBlACwAIABjAG8AcAB5ACwAIABtAGUAcgBnAGUALAAgAHAAdQBiAGwAaQBzAGgALAAKAGQAaQBzAHQAcgBpAGIAdQB0AGUALAAgAGEAbgBkAC8AbwByACAAcwBlAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABhAG4AZAAgAHQAbwAgAHAAZQByAG0AaQB0AAoAcABlAHIAcwBvAG4AcwAgAHQAbwAgAHcAaABvAG0AIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABmAHUAcgBuAGkAcwBoAGUAZAAgAHQAbwAgAGQAbwAgAHMAbwAsACAAcwB1AGIAagBlAGMAdAAgAHQAbwAKAHQAaABlACAAZgBvAGwAbABvAHcAaQBuAGcAIABjAG8AbgBkAGkAdABpAG8AbgBzADoACgAKAFQAaABlACAAYQBiAG8AdgBlACAAYwBvAHAAeQByAGkAZwBoAHQAIABhAG4AZAAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbgBvAHQAaQBjAGUAcwAgAGEAbgBkACAAdABoAGkAcwAgAHAAZQByAG0AaQBzAHMAaQBvAG4AIABuAG8AdABpAGMAZQAKAHMAaABhAGwAbAAgAGIAZQAgAGkAbgBjAGwAdQBkAGUAZAAgAGkAbgAgAGEAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUACgB0AHkAcABlAGYAYQBjAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAsACAAYQBsAHQAZQByAGUAZAAsACAAbwByACAAYQBkAGQAZQBkACAAdABvACwAIABhAG4AZAAgAGkAbgAKAHAAYQByAHQAaQBjAHUAbABhAHIAIAB0AGgAZQAgAGQAZQBzAGkAZwBuAHMAIABvAGYAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABpAG4AIAB0AGgAZQAgAEYAbwBuAHQAcwAgAG0AYQB5ACAAYgBlAAoAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABhAGQAZABpAHQAaQBvAG4AYQBsACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAbQBhAHkAIABiAGUAIABhAGQAZABlAGQAIAB0AG8AIAB0AGgAZQAKAEYAbwBuAHQAcwAsACAAbwBuAGwAeQAgAGkAZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQByAGUAIAByAGUAbgBhAG0AZQBkACAAdABvACAAbgBhAG0AZQBzACAAbgBvAHQAIABjAG8AbgB0AGEAaQBuAGkAbgBnACAAZQBpAHQAaABlAHIACgB0AGgAZQAgAHcAbwByAGQAcwAgACIAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIgAgAG8AcgAgAHQAaABlACAAdwBvAHIAZAAgACIAQQByAGUAdgAiAC4ACgAKAFQAaABpAHMAIABMAGkAYwBlAG4AcwBlACAAYgBlAGMAbwBtAGUAcwAgAG4AdQBsAGwAIABhAG4AZAAgAHYAbwBpAGQAIAB0AG8AIAB0AGgAZQAgAGUAeAB0AGUAbgB0ACAAYQBwAHAAbABpAGMAYQBiAGwAZQAgAHQAbwAgAEYAbwBuAHQAcwAKAG8AcgAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AGgAYQB0ACAAaABhAHMAIABiAGUAZQBuACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABpAHMAIABkAGkAcwB0AHIAaQBiAHUAdABlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgAAoAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAEEAcgBlAHYAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0AAoAbgBvACAAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5AAoAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsAAoARQBYAFAAUgBFAFMAUwAgAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYACgBNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsACAARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAKAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsACAAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMAAoAVABBAFYATQBKAE8ATgBHACAAQgBBAEgAIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsAAoASQBOAEMATABVAEQASQBOAEcAIABBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAKAEQAQQBNAEEARwBFAFMALAAgAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHAAoARgBSAE8ATQAsACAATwBVAFQAIABPAEYAIABUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0ACgBPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlACAAbwBmACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIABzAGgAYQBsAGwAIABuAG8AdAAKAGIAZQAgAHUAcwBlAGQAIABpAG4AIABhAGQAdgBlAHIAdABpAHMAaQBuAGcAIABvAHIAIABvAHQAaABlAHIAdwBpAHMAZQAgAHQAbwAgAHAAcgBvAG0AbwB0AGUAIAB0AGgAZQAgAHMAYQBsAGUALAAgAHUAcwBlACAAbwByACAAbwB0AGgAZQByAAoAZABlAGEAbABpAG4AZwBzACAAaQBuACAAdABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB3AGkAdABoAG8AdQB0ACAAcAByAGkAbwByACAAdwByAGkAdAB0AGUAbgAgAGEAdQB0AGgAbwByAGkAegBhAHQAaQBvAG4ACgBmAHIAbwBtACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAdABhAHYAbQBqAG8AbgBnACAAQAAgAGYAcgBlAGUACgAuACAAZgByAC4AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AC8AdwBpAGsAaQAvAGkAbgBkAGUAeAAuAHAAaABwAC8ATABpAGMAZQBuAHMAZQAAAAMAAAAAAAD/2ABaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAgAAv//AAMAAQAAAAwAAAAAAAAAAgADAAEBPwABAU0BVgABAVkBcAABAAAAAQAAAAoA4ADoAFAAPAwAB90AAAAAAoIAAARgAAAF1QAAAAAAAARgAAAAAAAAAAAAAAAAAAAEYAAAAAAAAAFoAAAEYAAAAFUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQ4AAAJ2AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABaAAABDgAAAFoAAABaAAABDgAAAAAAAAAAAAABDgAAAFoAAABaAAABDgAAAFoAAABaAAAAWgAAAXIAAABaAAAAWgAAAjgAAPuPAAAAPAAAAAAAAAAAACgAIAAyAAcABAA+AGYAjgC2AN4BGgE4AXQBkgGwAc4AAQAHAAkACgA8AD4AXABdAF4AAQAEAB4AQABvAVoABAAAAAAAAAADAV0AAAAoCXUAAAFcACgAKAmNAAEBWwAoAAAJlgAAAAQAAAAAAAAAAwFgAAAAKAl1AAABXwAoACgJjQABAV4AKAAACZYAAAAEAAAAAAAAAAMBYwAAACgJdQAAAWIAKAAoCY0AAQFhACgAAAlxAAAABAAAAAAAAAADAWYAAAAoCWYAAAFlACgAKAl+AAEBZAAoAAAJcQAAAAQAAAAAAAAABQFpAAAAKAlyAAABagAoACgJmAABAWgAKAAoCYoAAAFqACgAKAmYAAEBZwAoAAAJgwAAAAQAAAAAAAAAAgBdAAAAKAgAAAAAXQAoAAAIAAABAAQAAAAAAAAABQFtAAAAKAlyAAABagAoACgJmAABAWwAKAAoCYoAAAFqACgAKAmYAAEBawAoAAAJgwAAAAQAAAAAAAAAAgAeAAAAKAUCAAAAHgAoAAAFAgABAAQAAAAAAAAAAgBAAAAAKAQoAAAAQAAoAAAEKAABAAQAAAAAAAAAAgBvAAAAKAJWAAAAbwAoAAACVgABAAAAAgFaBdwBcAqgAAA=";
var DEJAVU_SANS_BOLD_B64 = "AAEAAAAMAIAAAwBAR0RFRgLBA+wAAHjUAAAAIk9TLzLr5BiGAABPiAAAAFZjbWFwikqvdQAAT+AAAACEZ2FzcAAHAAcAAHjIAAAADGdseWYG9RQNAAAAzAAAReRoZWFkKGpMPAAASaAAAAA2aGhlYQ6vCM8AAE9kAAAAJGhtdHgU6omBAABJ2AAABYpsb2NhUGRiUQAARtAAAALQbWF4cAGnA8sAAEawAAAAIG5hbWWB+aUKAABQZAAAKERwb3N0/9sAWgAAeKgAAAAgAAIBHwAAAocF1QAFAAkAAAEhEQMhAxEhESEBHwFoM/7+MwFo/pgF1f3D/l4Bov3M/pwAAgDDA6oDaAXVAAMABwAAAREjESMRIxEDaO3L7QXV/dUCK/3VAisAAAIAiwAABikFvgAbAB8AAAEDIRMzAyEVIQMhFSEDIxMhAyMTITUhEyE1IRMBIQMhA49gAQhh3WEBFf62RQEc/rBg3WD++GDfYP7pAUhG/uUBUmABUP74RgEIBb7+fwGB/n/V/u7X/oEBf/6BAX/XARLVAYH9qv7uAAMAoP7TBQYGFAAjACoAMQAAASMDLgEnER4BFxEnLgE1NDY/ATMVHgEXFS4BJxEXHgEVFAYHAxEOARUUFhMRPgE1NCYDG6IBfepvc+t5Ie/J9eMBomTIZWTIZSD+zfT3okdVTvBXV1D+0wEtBS4pAQY7PwQBNwYqtKmzyQnn4wgiG/4qLwX+4QYou7e4xQ4DQgEFBEU1O0P+sf7qAUJCREMAAAUAQv/jB8MF8AALABcAGwAnADMAAAEiBhUUFjMyNjU0JicyFhUUBiMiJjU0NgEjATMhMhYVFAYjIiY1NDYXIgYVFBYzMjY1NCYGM0dOTUhITE1HutbWurrX1/0l3QOl3vuNutXVurrV1bpITk5ISE1OAmh7cnN7e3Nye6jYvb3b27282fzTBg3Zvb3a2r292ah8cnN9fXNyfAACAHv/4wakBfAAJgAwAAAJAT4BNyEGAgcBIScOASMgADU0NjcuATU0NjMyFhcRLgEjIgYVFBYDDgEVFBYzMjY3Ax8BmTU3BQE3D29jASX+WGJp6IL++f67j6IqKP7TW8VrXqhQTVUxl0FCqndDdDID3/4+Rq5utv7ka/6+bUZEARXbkuFqNWo6o8QdHf7qMC47NiJX/tMvd0dzoikpAAEAwwOqAbAF1QADAAABESMRAbDtBdX91QIrAAABALD+8gMEBhIADQAAASEmAjU0EjchBgIVFBIDBP7XmZKTmAEpgIB//vL3Ab3b2wHB9e3+O93d/joAAQCk/vIC+AYSAA0AABM2EjU0AichFhIVFAIHpICAgIABKZiTkpn+8u4Bxt3dAcXt9f4/29v+Q/cAAAEAKQI5BAYF8AARAAABDQEHJREjEQUnLQE3BREzESUEBv62AUpM/rOq/rJMAU7+skwBTqoBTQTBra6NuP6oAVi4ja6tjbYBWP6otgABANkAAAXbBQQACwAAAREhFSERIxEhNSERA9ECCv327v32AgoFBP307P30AgzsAgwAAAEAbf7dAjkBgwAFAAATIREDIxPRAWj31WQBg/7P/osBdQABAG8BvALjAt8AAwAAEyERIW8CdP2MAt/+3QAAAQDRAAACOQGDAAMAABMhESHRAWj+mAGD/n0AAAEAAP9CAuwF1QADAAABMwEjAg7e/fHdBdX5bQACAGL/4wUvBfAACwAXAAABECYjIgYREBYzMjYBEAAhIAAREAAhIAADrml8fGpqfHtqAYH+wP7a/tn+wAFAAScBJgFAAuwBGOXl/uj+5ejoARj+jf5tAZMBcwF0AZP+bQABAOcAAAUEBdUACgAAEyERBRElIREhESHwAVT+owFbAW4BVPvsAQoDxUgBBkj7Nf72AAEAogAABN8F8AAYAAABIREhEQE+ATU0JiMiBgcRPgEzIAQVFAYHAk4CkfvDAiFJRo11WtZ6gv56AQwBKX7KARv+5QEbAeFCfkRpgE1MAUgrLezTetOxAAABAIn/4wTuBfAAKAAAAR4BFRQEISImJxEeATMyNjU0JisBNTMyNjU0JiMiBgcRPgEzIAQVFAYDuped/qz+unPncWzVZ5mjp6OaopGOin5dvl5y4GwBIwEhigMlJ8GV3uclJQEpNjdqY2Zp+FtdVl4qKQEaICC/wIOnAAIAXAAABTMF1QACAA0AAAkBIQMhETMRIxEhESERAvL+WgGmQAGs1dX+lP1qBJj9jwOu/FL+6f7wARABSgAAAQCe/+MFAgXVAB0AABMhESEVPgEzIAAVFAAhIiYnER4BMzI2NTQmIyIGB9kDvf12LFkwAREBMP61/tp/+Xt622GMoaGMU7xsBdX+5ecMDf7v9PL+7jEyAS9GRol1dogrLQACAH//4wUjBe4ACwAkAAABIgYVFBYzMjY1NCYBES4BIyIGBz4BMzIAFRQAISAAERAAITIWAuVlZWVlZmVlAXZfqFCswBBCmlvlARn+xv74/t3+wQF1AUVnwgLhg4ODg4ODg4MCzf7sLSu/vDEx/vTZ8P7fAYkBaQFyAacgAAABAIkAAATuBdUABgAAEyEVASEBIYkEZf26/okCJ/0xBdXZ+wQEugAAAwB9/+MFEgXwAAsAIwAvAAABIgYVFBYzMjY1NCYlLgE1NCQhIAQVFAYHHgEVFAQhICQ1NDYTFBYzMjY1NCYjIgYCyWx0dGxrcnL+fIiKARoBEQEPARqLiJib/tn+3v7d/teb8mNcWmJiWlxjApx2bm51dW5vdX8pqn+9xsW+f6opKr2Q3uPj3pC9AVVZYGBZWV9gAAIAav/jBQ4F7gAYACQAADcRHgEzMjY3DgEjIgA1NAAhIAAREAAhIiYBMjY1NCYjIgYVFBbNXKhSrMARRJpa5f7nATkBBwEkAUD+iv66acABf2VmZmVlZmYhARQrK7+8MjIBC9rxASL+dv6Y/o7+WR8C7oODgoSEgoODAAACAOUAAAJOBGAAAwAHAAATIREhESERIeUBaf6XAWn+lwRg/n3+pv59AAACAIH+3QJOBGAABQAJAAATIREDIxMRIREh5QFp+NVkAWn+lwGD/s/+iwF1BA7+fQABANkAPQXbBMcABgAACQIVATUBBdv8PAPE+v4FAgPN/rT+tvoBz+wBzwACANkBJwXbA9sAAwAHAAATIRUhFSEVIdkFAvr+BQL6/gPb69ztAAEA2QA9BdsExwAGAAATNQEVATUB2QUC+v4DxQPN+v4x7P4x+gFKAAACAI0AAAQfBfAAHQAhAAABITU0Nj8BPgE1NCYjIgYHET4BMzIEFRQGDwEOARUFIREhAsX+l0JqQDk1YFZRvGZ5yF30AQBOXkBEKv6XAWn+lwH4MVJ/Yjo0XC5GT0NCAToqKMe/YptZOT5LLcH+nAAAAgCH/pwHbwWgAAsATQAAARQWMzI2NTQmIyIGAQ4BIyImNTQ2MzIWFzUzET4BNTQmJyYkIyIGBwYCFRQSFxYEMzI2NxcGBCMiJCcmAjU0Ejc2JDMyBBceARUQACEjAz9pWllqa1pYaQGaHoVZrNfYq1mFHtF8jjo7X/7jpnTUWpSla2VkAQOTfvxZa33+2Zi5/riAgIaIfn4BT7TgAW57S03+uv7XJwIbe46PenmNjf5aR0/5yMj6UEeD/UsTyZ1kr0l6hD07Yv7JtZX++2RiZ15QomFng319AUm9tgFKfXyIq6Fi5X7+8f7UAAACAAoAAAYnBdUABwAKAAABIQMhASEBIQEhAwRG/aZf/n0CKQHLAin+ff2oAZnMARD+8AXV+isCJQJSAAADALwAAAWJBdUACAARACAAAAEyNjU0JisBERMyNjU0JisBEQEeARUUBCkBESEgBBUUBgMSW15eW9XidHV0deICSHyI/tz+1v2BAkIBNwEXZgOTUE5NUf7E/XNiY2Fh/nkCGSTCjdjUBdW8z22ZAAEAZv/jBVwF8AAZAAAlDgEjIAAREAAhMhYXES4BIyICFRQSMzI2NwVcauZ9/ov+TAG0AXV95mpr0HPO7OzOc9BrUjc4AaEBZQFmAaE4N/7LSUT++Ojn/vhESQAAAgC8AAAGOQXVAAgAFwAAAREzMjY1NCYjASEgBBcWEhUUAgcGBCkBAj2K7Pn47f31AZYBVAFNd2lmZml4/rD+sP5qBLL8cerf3ugBI2F0Zf74p6n+92V0YQAAAQC8AAAE4QXVAAsAABMhESERIREhESERIbwED/1yAmf9mQKk+9sF1f7d/ur+3f6q/t0AAAEAvAAABMsF1QAJAAATIREhESERIREhvAQP/XICZ/2Z/n8F1f7d/ur+3f2HAAABAGb/4wX6BfAAHQAAJQYEIyAAERAAITIEFxEuASMiAhUUEjMyNjcRIxEhBfqQ/sql/ov+TAG8AYKVARF5ffd85vnw3TxnKesCWG9GRgGhAWUBaQGeODf+y0dG/v/v7f7+DxABIgECAAEAvAAABfYF1QALAAATIREhESERIREhESG8AYECOAGB/n/9yP5/BdX9xwI5+isCef2HAAABALwAAAI9BdUAAwAAEyERIbwBgf5/BdX6KwAAAf+N/mYCPQXVAAsAABMhERAAISMRMzI2NbwBgf7R/s1OPHh7BdX6vP7p/uwBI4aCAAABALwAAAZxBdUACgAAEyERASEJASEBESG8AYECKwG//TEDGf4e/a7+fwXV/d8CIf09/O4CTP20AAEAvAAABOEF1QAFAAATIREhESG8AYECpPvbBdX7Tv7dAAABALwAAAc5BdUADAAAEyEJASERIREBIwERIbwB6gFUAVYB6f6U/qj0/qj+kwXV/OEDH/orBET82wMl+7wAAAEAvAAABfYF1QAJAAATIQERIREhAREhvAGuAh8Bbf5S/eH+kwXV/AAEAPorBAD8AAAAAgBm/+MGZgXwAAsAFwAAASICFRQSMzISNTQCAyAAERAAISAAERAAA2awwsKwscLCsQFoAZj+aP6Y/pn+ZwGZBNn+/Ozr/vwBBOvsAQQBF/5k/pX+lv5kAZwBagFrAZwAAgC8AAAFiQXVAAoAEwAAEyEgBBUUBCEjESEBETMyNjU0JiO8An8BHQEx/s/+4/7+fwGB1XB6enAF1f3q6/39+gS+/l9tZGRsAAACAGb+1QZmBfAADwAbAAAFIyAAERAAISAAERQCBwEhASICFRQWMzISNTQCA48e/o/+ZgGZAWcBawGV18oBLf6R/uOwwr60scLCGwGYAWwBawGc/mj+kfz+lFz+sAYE/vzs8P8BBOvsAQQAAgC8AAAGAAXVAAgAHAAAATI2NTQmKwEZAiERISAEFRQGBx4BFxMhAy4BIwLfeWlpeaL+fwJMAScBE4+QT31A0f5mtjdxXgM/WmdmWP6B/vb9ywXVxtaUvi0Sf4H+WAFzcFIAAAEAk//jBS0F8AAnAAABES4BIyIGFRQWHwEeARUUBCEiJCcRFgQzMjY1NCYvAS4BNTQkITIEBMt76miKhFl1pPnS/tv+047+4o+PAQt8foZbiJXgzwEgAQ57AQQFpv7ENzhMUDxDGCEyzLz38TY1AUVMTVRORkweITDSst/wJQAAAQAKAAAFagXVAAcAABMhESERIREhCgVg/hH+f/4QBdX+3ftOBLIAAAEAvP/jBcMF1QARAAATIREUFjMyNjURIREQACEgABG8AYF5iYp5AYH+wv66/rv+wgXV/IG5n5+5A3/8gf7D/soBNgE9AAABAAoAAAYnBdUABgAAEyEJASEBIQoBgwGMAYsBg/3X/jUF1fuyBE76KwABAD0AAAiTBdUADAAAEyEJASEJASEBIQkBIT0BcQECAQABcwEAAQIBbv6g/kT+8f70/kQF1fvDBD37wwQ9+isEb/uRAAEAJwAABgIF1QALAAAJASEJASEJASEJASED/AIG/m/+o/6m/m0CBv4OAZIBRwFGAZQC+v0GAf7+AgL6Atv+HwHhAAH/7AAABd8F1QAIAAADIQkBIQERIREUAaUBVAFUAab9x/5/BdX97AIU/KD9iwJ1AAEAXAAABXEF1QAJAAATIRUBIREhNQEhcwTn/N8DOPrrAyH89gXV6fw3/t3pA8kAAAEAsP7yAx0GFAAHAAATIRUhESEVIbACbf7nARn9kwYU4fqg4QAAAQAA/0IC7AXVAAMAAAUBMwECDv3y3QIPvgaT+W0AAQCL/vIC+AYUAAcAAAEhNSERITUhAvj9kwEZ/ucCbf7y4QVg4QABAM8DqAXlBdUABgAACQEjCQEjAQPVAhDx/mb+Z/ICEAXV/dMBLf7TAi0AAAEAAP4dBAD+2wADAAABFSE1BAD8AP7bvr4AAQBeBO4CkwZmAAMAAAkBIwEBeQEaxP6PBmb+iAF4AAACAFj/4wTFBHsACgAlAAABIgYVFBYzMjY9ASURITUOASMiJjU0JCEzNTQmIyIGBxE+ATMgBAKicHFbUWWKAWn+l0i0ga7ZAQ8BItOGjnPGVXPodAEvAQ0B+ExKRE2RbSmH/YGmZl3LosW4HFVPLi4BERwd7wAAAgCs/+MFXgYUAAsAHAAAJTI2NTQmIyIGFRQWAz4BMzIAERAAIyImJxUhESEDAHN5eXNze3t7SrR1zwEK/vbPdbRK/poBZueooKCoqZ+fqQLVYl3+t/79/v3+t11iogYUAAABAFj/4wQ1BHsAGQAAAREuASMiBhUUFjMyNjcRDgEjIAAREAAhMhYENUmTT5anp5ZUl0BUrVf+0f6qAVYBL1irBD3+3DIwr52drzIx/tsfHwE3ARUBFQE3HwACAFz/4wUOBhQAEAAcAAABESERITUOASMiABEQADMyFgMyNjU0JiMiBhUUFgOmAWj+mEqydc/+9gEKz3SzonN5eXNyeXkDvAJY+eyiY1wBSQEDAQMBSV38yaigoKiooKCoAAIAWP/jBQoEewAUABsAAAEVIR4BMzI2NxEOASMgABEQACEgAAU0JiMiBgcFCvy7DZyMce19f/5//tD+rwFLASIBCAE9/pB3YGiCEAIzZn5+Q0T+7DAxATUBFwESATr+wpNmfXVuAAEAJwAAA40GFAATAAABFSMiBh0BIREhESERIxEzNTQ2MwONxkw8ATL+zv6asrLM1gYU6zdETv8A/KADYAEATrevAAIAXP5GBQ4EeQAcACgAACUOASMiADU0ADMyFhc1IREQACEiJicRHgEzMjY1AyIGFRQWMzI2NTQmA6ZKsnXN/vQBDM11skoBaP6r/rxpxGNetFuwpOxvfHhzcHx8vmJcAUP6+wFBXGOm/BH+8v7jICEBFzY1mqQDBqSWmp+klZakAAABAKwAAAUSBhQAFwAAAREhNRE0JicuASMiBhURIREhET4BMzIWBRL+mA0QFUgucID+mgFmUbZuwskCqv1WbwGZk24aIyetmf3ZBhT9qGJd7gAAAgCsAAACEgYUAAMABwAAEyERIREhESGsAWb+mgFm/poEYPugBhT+3AAAAv+8/kYCEgYUAAsADwAAEyERFAYrATUzMjY1ESERIawBZtjNsT5mTAFm/poEYPu04e3rXIcGAP7cAAEArAAABXkGFAAKAAATIREBIQkBIQERIawBZgGcAaD93QJO/k7+S/6aBhT8sQGb/f79ogHT/i0AAQCsAAACEgYUAAMAABMhESGsAWb+mgYU+ewAAAEAqgAAB7QEewAlAAABPgEzMhYVESERPgE1NCYjIgYHESERNCYjIgYVESERIRU+ATMyFgS6RLtwwcr+mAEBRk5mbwL+mEBSZ3D+mAFoQqtndLIDpmht7uP9VgJIDRwad2uon/3aAki6a6md/dkEYKRfYHAAAQCsAAAFEgR7ABcAAAERITURNCYnLgEjIgYVESERIRU+ATMyFgUS/pgNEBVILnCA/poBZlG2bsLJAqr9Vm8Bm5FuGiMnrZn92QRgpGJd7gACAFj/4wUnBHsACwAXAAABIgYVFBYzMjY1NCYDIAAREAAhIAAREAACwXd9fXd1fHx1ASEBRf67/t/+3v65AUcDe6uhoauroaGrAQD+yP7s/uz+yAE4ARQBFAE4AAIArP5WBV4EewAQABwAACURIREhFT4BMzIAERAAIyImEyIGFRQWMzI2NTQmAhL+mgFmSrR1zwEK/vbPdbSkc3t7c3N5eaL9tAYKpGJd/rf+/f79/rddAzepn5+pqKCgqAAAAgBc/lYFDgR5AAsAHAAAASIGFRQWMzI2NTQmEw4BIyIAERAAMzIWFzUhESECunJ5eXJzeXl5SrJ1z/72AQrPdbJKAWj+mAN3qKCgqKigoKj9K2NcAUkBAwEDAUdcY6b59gABAKwAAAPsBHsAEQAAAS4BIyIGFREhESEVPgEzMhYXA+wvXS+Klf6aAWZFs30SKigDLxYVsaX9/ARguG5lAwUAAQBq/+MEYgR7ACcAAAERLgEjIgYVFBYfAQQWFRQEISImJxEeATMyNjU0Ji8BLgE1NDYzMhYEF3PWX2ZjS2E/ARO+/vj++m/tfWvhdGlqSW0/78D0/GPaBD3+8DAwMzUrLgsJI6Crs7QjIwEQNDQ6OTAvDQgeoqWyrB4AAAEAGwAAA6QFngATAAABESERIREUFjsBESEiJjURIxEzEQIzAXH+jz5cuP7N1LGysgWe/sL/AP4lTjf/ALHUAdsBAAE+AAABAKD/4wUGBGAAGQAAExEhFRQCFRQWFx4BMzI2NREhESE1DgEjIiagAWgCDhEWRy5wgAFm/ppRtW3CywG0AqxwW/7tLod3GyMmrJkCKfugomJd7gABAB8AAAUZBGAABgAAEyEJASEBIR8BZgEXARYBZ/5H/ncEYPz6Awb7oAABAEgAAAcdBGAADAAAEyEbASEbASEBIQsBIUgBXLy9ASu8vQFc/tn+eb28/nkEYPz8AwT9BAL8+6ADAvz+AAEAHwAABQoEYAALAAAJASEbASEJASELASEBx/5sAXvl6AF7/mwBqP6F/Pn+hQI9AiP+tAFM/d/9wQFi/p4AAQAZ/kYFEgRgAA8AABMhCQEhAQ4BKwE1MzI2PwEZAWYBLQEAAWb+KUe9m89wW1MXCgRg/QgC+Ps2u5XrOksfAAEAXAAABEYEYAAJAAATIRUBIREhNQEhdQPR/bICTvwWAk79ywRg+v2a/wD6AmYAAAEBAP6yBLIGFAAkAAAFFSMiJj0BNCYrATUzMjY9ATQ2OwEVIyIGHQEUBgceAR0BFBYzBLLZ2shsjj09jmzI2tlFjVVabm9ZVY1t4bDBwJZ133SWzcGv4VeOpp2OGRuOnKaPVwABAQT+HQHnBh0AAwAAAREjEQHn4wYd+AAIAAAAAQEA/rIEsgYUACQAAAUzMjY9ATQ2Ny4BPQE0JisBNTMyFh0BFBY7ARUjIgYdARQGKwEBAEaMVVpvb1pVjEbZ2shsjj09jmzI2tltV4+mnI4bGY6dpo5X4a/BzZZ033WWwMGwAAEA2QGyBdsDUgAdAAABFQ4BIyInJicmJyYjIgYHNT4BMzIXFhcWFxYzMjYF22qzYGuPDggHD5teWKxia7Jga48PBwcPm15WqQNS9FBFOgYDAwY9TVP0UEU6BgMDBj1LAAIBH/6LAocEYAAFAAkAAAEREyETEQERIREBHzMBAjP+mAFo/osCPQGi/l79wwRxAWT+nAACAK7+xwSJBZgABgAjAAABDgEVFBYXAREuASsBET4BNxEOASsBESMRJAARNAAlETMTHgECvk5NTU4By0qPQQ9ZlzlTkjoKov76/vYBDgECogFHkwNaLJNsbZQqAzn+3DAy/WkBMi/+2x4g/uQBICgBLgEC9AEjIwEf/uEDHQABAH0AAATnBfAAGwAAAREuASMiBh0BIRUhESERIREzESM1MzUQNiEyFgTbRpRNdnEBdf6LAhr7luPCwv4BE1y1Bbr+4icmfYOq7/66/vYBCgFG76oBD/gbAAACAEoAPQTPBMUAIwAvAAABByc3LgE1NDY3JzcXPgEzMhYXNxcHHgEVFAYHFwcnDgEjIiY3MjY1NCYjIgYVFBYBss+ZzxwcHh7Rmc8wbD02bDnPmM8dHB0ez5rPLmo/OmymW4B/XFuAfgEMz5rPMWs/P2wuzZrPHh0bHM+azzduNj9pL8+Zzh4dG7Z/XFx/f1xdfgAAAQAZAAAFeQXVABgAAAEhESERITUhNSchNSEBIQkBIQEhFSEHFSEFTv45/oP+OgHGMf5rAST+sQGPASEBIAGQ/rABJf5qMQHHAaD+YAGgwkJWwAIb/jMBzf3lwFZCAAIBBP6iAecFmAADAAcAAAERIxETESMRAefj4+MFmP0KAvb8AP0KAvYAAAIADv89A/gF8AAzAD8AAAEVLgEjIgYVFBcWFx4BFRQGBx4BFRQGIyImJzUeATMyNjU0JyYnLgE1NDY3LgE1NDYzMhYBDgEVFBYXPgE1NCYDdWOeOUtMvBoN0p9xdU1L8tVVtWZztjlBTrQkE8ugb3FLQeXJVLT+mkRDe7ZBRooFtuMnJzEvQ08LBVmtfXWfMClxSZGnHR3tKSsyKEZKDghXs4JomjMzb0uQoh39hRxMMkNiQhdPNENqAAIAxQU7AzsGMQADAAcAABMzFSMlMxUjxevrAYvr6wYx9vb2AAMBGwAABuUFzQAZADEASQAAARUuASMiBhUUFjMyNjcVDgEjIiY1NDYzMhYnIgYHDgEVFBYXHgEzMjY3PgE1NCYnLgEnMgQXFhIVFAIHBgQjIiQnJgI1NBI3NiQFKzlvOXF/fnJAcy5Bgz7T/v7TRYDuedBXV1dXV1bReXvOV1dXV1dYz3mYAQdtbWxsbW3++ZiY/vltbWxsbW0BBwRm1yUjgHJzfiQj1RYX6sLD6RW3V1dXz3p5z1dWVlVXV895es9XWFaabm1t/vqamP77bW1ubm1tAQWYmgEGbW1uAAMAngF1A+kF8AADAA4AKQAAEyEVIQEiBhUUFjMyNj0BJREjNQ4BIyImNTQ2OwE1NCYjIgYHNT4BMzIWsAMt/NMB04VoQjpZcgEM9TeMXpGk0uKJWVVXpk9cqUvg2AI9yALEND4zOnJXFlT+QH9MSIZ0jYQUODsjI7QcHK8AAAIAngCJBGoEJwAGAA0AAAEVDQEVATUBFQ0BFQE1Aov+2wEl/hMDzP7cAST+EwQn8t3d8gFxugFz8t3d8gFxugABANkBHwXbA40ABQAAEyERIxEh2QUC6/vpA439kgGBAAEAbwG8AuMC3wADAAATIREhbwJ0/YwC3/7dAAAEARsAAAblBc0AFwAgADQATAAAASIGBw4BFRQWFx4BMzI2Nz4BNTQmJy4BAyMVMzI2NTQmJzIWFRQGBx4BHwEjJy4BKwERIxEBMgQXFhIVFAIHBgQjIiQnJgI1NBI3NiQEAHnQV1dXV1dW0Xl7zldXV1dXWM+yIyNOT00rsK5pYClHHW/layY6HQzVATGYAQdtbWxsbW3++ZiY/vltbWxsbW0BBwUzV1dXz3p5z1dWVlVXV895es9XWFb+2c81NDQyind5VnARFlA63dVOQf6cA0QBN25tbf76mpj++21tbm5tbQEFmJoBBm1tbgAAAQDFBVgDOwYUAAMAABMhFSHFAnb9igYUvAACALIDZANMBf4ACwAdAAABIgYVFBYzMjY1NCYnMhYXHgEVFAYHDgEjIiY1NDYCAEhkY0lIZGVHQnowLzExLTB8RI2/wQVcZEhIYmNHSGSiMy8weERDeS0wM7+NjcEAAgDZAAAF2wUEAAsADwAAAREhFSERIxEhNSERASEVIQPRAgr99u799gIK/fYFAvr+BQT+nuz+ngFi7AFi++ruAAEAbQKcAw4F8AAYAAABIRUhNQE+ATU0JiMiBgc1PgEzMhYVFAYHAZwBcv1fATk9NEk7Po5UV6NLnrRHZQNEqJkBCjVQKDI+LS+6GxuBb0h5VgABAFoCjQMSBfAAKAAAAR4BFRQGIyImJzUeATMyNjU0JisBNTMyNjU0JiMiBgc1PgEzMhYVFAYCUFxmxslRlERCgDxfaGtySlRiWk5QNHtGQZdXp7FaBGASblGBgRcWriQlQDtAPYkvMy0tGhumERJwaUVgAAEBbQTuA6IGZgADAAABIQEjAocBG/6PxAZm/ogAAAEArv5UBaIEYAAgAAATESERFBYzMjY1ESERFBYzMjY3FQ4BIyImJw4BIyImJxGuAWlkZmdkAWghJxIhEzVdLVlxIy+HWUpoHv5UBgz9dXRxcXQCi/0TRzgKDPoXFktTT08vMP4SAAEAgf87BGQF1QANAAABIREjESMRIxEuATU0JAJcAgi+vb7M3gEEBdX5ZgYH+fkDThnbsr7oAAEA0QIGAjkDiQADAAATIREh0QFo/pgDif59AAABAQb+bwLLAAAAEwAAIR4BFRQGIyImLwEeATMyNjU0JicCWjo3e38wZjQBMlMhOkErLT5qL19bDQ2YEA8uKBpSPAABAHsCnAMOBd8ACgAAEzMRBzU3MxEzFSGNz+Hl4sz9fwM5Agk0oDH9Wp0AAAMAdQF1BA4F8AALAA8AGwAAATIWFRQGIyImNTQ2AyEVIQEiBhUUFjMyNjU0JgJC1ff21tb398YDN/zJAZxUW1tUU1tbBfDevr7c3L6+3vxNyAPRfnR0fHx0dH4AAgDBAIkEjQQnAAYADQAACQEVATUtAgEVATUtAQKgAe3+EwEl/tv+IQHr/hUBJP7cBCf+jbr+j/Ld3fL+jbr+j/Ld3f//AGT/4weoBfAQJwFYBHr9ZBAnAVcDlgAAEAYAeekA//8AZP/jB+UF8BAnAVcDlgAAECcAcgTX/WQQBgB56QD//wBo/+MHqAXwECcBWAR6/WQQJwFXA5YAABAGAHMOAAACAI3+bgQfBGAAHQAhAAABIRUUBg8BDgEVFBYzMjY3EQ4BIyIkNTQ2PwE+ATUlIREhAecBaUFtQDg0YFZRvWV3y1z0/wBOXkBEKgFp/pcBaQJmMVF+ZDozXC9GUERC/sYqKMe+Y5tYOj1MLcMBZAD//wAKAAAGJwdrEiYAIgAAEAcBYQUAAXX//wAKAAAGJwdrEiYAIgAAEAcBXwUAAXX//wAKAAAGJwdrEiYAIgAAEAcBYgUYAXX//wAKAAAGJwdzEiYAIgAAEAcBYAUYAXv//wAKAAAGJwdrEiYAIgAAEAcBXgUSAXUAAwAKAAAGJwdtABIAHgAhAAAJASEDIQMhAS4BNTQ2MzIWFRQGJRQWMzI2NTQmIyIGAyEDBAgCH/59Xv2mX/59Ah8XFqd2dKgW/ndNNjZNTjU2TUoBmcwFuPpIARD+8AW4IksrdaiodS9MezZNTTY2TU37nwJSAAIAAAAACBkF1QADABMAAAkBIREBIREhESERIREhESERIQMhA3v/AAF5/n0Fkf1zAmb9mgKk+9v+EpP+jQTV/Z4CYgEA/t3+6v7d/qr+3QFe/qIA//8AZv5vBVwF8BImACQAABAHAHgBcwAA//8AvAAABOEHaxImACYAABAHAWEEtAF1//8AvAAABOEHaxImACYAABAHAV8EtAF1//8AvAAABOEHaxImACYAABAHAWIEtAF1//8AvAAABOEHaxImACYAABAHAV4EtAF1//8AFgAAAj0HaxImACoAABAHAWEDZAF1//8AvAAAArIHaxImACoAABAHAV8DZAF1//8AAwAAAvUHaxImACoAABAHAWIDfAF1//8AQQAAArcHaxImACoAABAHAV4DfAF1AAIAIQAABkwF1QAMAB8AAAERMxEjETMyNjU0JiMBISAEFxYSFRQCBwYEKQERIxEzAlDr64ns+fjt/fYBlQFVAUx4aGdnaHn+sP6w/muurgSy/r/+/P626t/e6AEjYXRl/vinqf73ZXRhAm0BBAD//wC8AAAF9gdtEiYALwAAEAcBYAU1AXX//wBm/+MGZgdrEiYAMAAAEAcBYQVOAXX//wBm/+MGZgdrEiYAMAAAEAcBXwVOAXX//wBm/+MGZgdrEiYAMAAAEAcBYgVOAXX//wBm/+MGZgdtEiYAMAAAEAcBYAVnAXX//wBm/+MGZgdrEiYAMAAAEAcBXgVmAXUAAQEAACkFtATbAAsAAAkCBwkBJwkBNwkBBbT+TgGyqP5O/k6oAbL+TqgBsgGyBDP+Tv5QqAGw/lCoAbABsqj+TgGyAAADAC3/tgaWBh8ACQATACsAAAEeATMyEjU0Ji8BLgEjIgIVFBYXAS4BNRAAITIWFzcXBx4BFRAAISImJwcnAlw0g1Oxwg8QTTOCUrDCDg7+6kpKAZkBZ5r4ZsdxyU1M/mj+mJn/ZspxAXM+OwEE60R1MZM6Of787EBxLv7qZPqXAWsBnEtNx3PHY/+a/pb+ZE9Py3H//wC8/+MFwwdrEiYANgAAEAcBYQUnAXX//wC8/+MFwwdrEiYANgAAEAcBXwUnAXX//wC8/+MFwwdrEiYANgAAEAcBYgVAAXX//wC8/+MFwwdrEiYANgAAEAcBXgVAAXX////sAAAF3wdrEiYAOgAAEAcBXwTNAXUAAgC8AAAFiQXVAAwAFQAAAREhESERMyAEFRQEIQMRMzI2NTQmIwI9/n8Bgf4BHQEx/s/+4/7VcHp6cAEC/v4F1f78/evq/QK6/l1tY2VuAAABAKz/4wVoBhQAMAAAEzQkISAEHQEOARUUFh8BHgEVFAYjIiYnNR4BMzI2NTQmLwEuATU0NjcuASMiBhURIawBDgERAQYBDJeQMV1FdGvl50GKSjhzNkhYN2JGWFSLkQFgW2Vm/poEWt7c4NpHCk5KJTk0JUCpdb28GRj0GxxIOS9ENycxh1p0njJVWW5t+7QA//8AWP/jBMUGZhImAEIAABAHAEEAugAA//8AWP/jBMUGZhImAEIAABAHAHQAugAA//8AWP/jBMUGZhImAEIAABAHAUIAugAA//8AWP/jBMUGORImAEIAABAHAUcAugAA//8AWP/jBMUGMRImAEIAABAHAGgAugAA//8AWP/jBMUHGxImAEIAABAHAUUAugAAAAMAWP/jCAAEewAGABEAPgAAATQmIyIGBwUiBhUUFjMyNj0BAT4BMzIWFz4BMyAAERUhHgEzMjY3EQ4BIyIkJw4BIyImNTQkITM1NCYjIgYHBo93YGeAEP3hcHFbUWWK/V5332GW2UdNzHoBCQE9/LoOm41x7X1//36z/vdIZd+LwuIBDwEi04aOc8ZVAqpmfXVuskxKRE2RbSkCShwdTU9NT/7C/vZmfn5DRP7sMDFrZGtkxajFuBxVTy4uAP//AFj+bwQ1BHsSJgBEAAAQBwB4ALgAAP//AFj/4wUKBmYSJgBGAAAQBwBBANkAAP//AFj/4wUKBmYSJgBGAAAQBwB0ANkAAP//AFj/4wUKBmYSJgBGAAAQBwFCANkAAP//AFj/4wUKBjESJgBGAAAQBwBoANkAAP///9UAAAISBmYSJgDxAAAQBwBB/3cAAP//AKwAAAMZBmYSJgDxAAAQBwB0/3cAAP///+UAAALXBmYSJgDxAAAQBwFC/14AAP//ACMAAAKZBjESJgDxAAAQBwBo/14AAAACAFj/4wUnBhQADgAoAAABLgEjIgYVFBYzMjY1NCYTFhIVEAAhIAARNAAhMhYXJwUnJSchFyUXBQOYN2w0dX+CcnV8DaN1av67/t/+3v65AS0BCC5OJL7+iyUBM7wBYG8BeCP+xQLnGxuFeZSoq6EtXAGUiP7/lP7s/sgBOAEU5wEJDQ7bd4FhynRygWD//wCsAAAFEgY5EiYATwAAEAcBRwDyAAD//wBY/+MFJwZmEiYAUAAAEAcAQQDXAAD//wBY/+MFJwZmEiYAUAAAEAcAdADXAAD//wBY/+MFJwZmEiYAUAAAEAcBQgC/AAD//wBY/+MFJwY5EiYAUAAAEAcBRwC+AAD//wBY/+MFJwYxEiYAUAAAEAcAaAC+AAAAAwDZAFYF2wSuAAMABwALAAABIREhESERIQUhFSECwQEz/s0BM/7N/hgFAvr+AYv+ywRY/suB7AADAE7/ogUpBMEACQATACsAAAEuASMiBhUUFh8BHgEzMjY1NCYnAS4BNRAAITIWFzcXBx4BFRAAISImJwcnA1gdSy93fQcHSB9PMHV8Bwf9O0NEAUcBImqzS5NtjUZF/rv+32y2TZRwA0QcG6uhKUEbix4eq6ErQx395E7IewEUATgsLJ5llVDKfv7s/sgtLZte//8AoP/jBQYGZhImAFYAABAHAEEA8gAA//8AoP/jBQYGZhImAFYAABAHAHQA8gAA//8AoP/jBQYGZhImAFYAABAHAUIA1AAA//8AoP/jBQYGMRImAFYAABAHAGgA1AAA//8AGf5GBRIGZhImAFoAABAHAHQAnAAAAAIArP5WBV4GFAAQABwAACURIREhET4BMzIAERAAIyImEyIGFRQWMzI2NTQmAhL+mgFmSrR1zwEK/vbPdbSkc3t7c3N5eaL9tAe+/ahiXf63/v3+/f63XQM3qZ+fqaigoKj//wAZ/kYFEgYxEiYAWgAAEAcAaACcAAD//wAKAAAGJwdPECcAbwEYATsSBgAiAAD//wBY/+MExQYaECcAbwCJAAYSBgBCAAD//wAKAAAGJwd6ECcBRAEVATQSBgAiAAD//wBY/+MExQY9ECcBRADa//cSBgBCAAD//wAK/m8GJwXVECcBRgLfAAASBgAiAAD//wBY/m8ExQR7ECcBRgGcAAASBgBCAAD//wBm/+MFXAdrEiYAJAAAEAcBXwVmAXX//wBY/+MEdQZmEiYARAAAEAcAdADTAAD//wBm/+MFXAdrECcBYgWPAXUSBgAkAAD//wBY/+MEVgZmECcBQgDdAAASBgBEAAD//wBm/+MFXAdrECcBZQWPAXUSBgAkAAD//wBY/+MENQYUECcBSQTfAAASBgBEAAD//wBm/+MFXAdrEiYAJAAAEAcBYwVmAXX//wBY/+METAZmEiYARAAAEAcBQwDTAAD//wC8AAAGOQdrEiYAJQAAEAcBYwULAXX//wBc/+MG+AYUECYARQAAEAcBXQgg/6z//wAhAAAGTAXVEAYAkAAAAAIAXP/jBagGFAAYACQAAAERITUhNSEVMxUjESE1DgEjIgAREAAzMhYDMjY1NCYjIgYVFBYDpv66AUYBaJqa/phKsnXP/vYBCs90s6JzeXlzcnl5A7wBGc1ycs37K6JjXAFJAQMBAwFJXfzJqKCgqKigoKj//wC8AAAE4QdPECcAbwDEATsSBgAmAAD//wBY/+MFCgYbECcAbwCtAAcSBgBGAAD//wC8AAAE4QdrECcBZAS0AXUSBgAmAAD//wBY/+MFCgZGECcBRADZAAASBgBGAAD//wC8AAAE4QdrECcBZQS0AXUSBgAmAAD//wBY/+MFCgYUECcBSQTbAAASBgBGAAD//wC8/m8E4gXVECcBRgHgAAASBgAmAAD//wBY/m8FCgR7ECcBRgGYAAASBgBGAAD//wC8AAAE4QdrEiYAJgAAEAcBYwTJAXX//wBY/+MFCgZmEiYARgAAEAcBQwDTAAD//wBm/+MF+gdrECcBYgWkAXUSBgAoAAD//wBc/kYFDgZmECcBQgC6AAASBgBIAAD//wBm/+MF+gdrEiYAKAAAEAcBZAUxAXX//wBc/kYFDgZGEiYASAAAEAcBRADdAAD//wBm/+MF+gdrECcBZQWkAXUSBgAoAAD//wBc/kYFDgYUECcBSQS8AAASBgBIAAD//wBm/jYF+gXwECcBTAVfAB8SBgAoAAD//wBc/kYFDgYfECcBSwRKAZ0SBgBIAAD//wC8AAAF9gdrECcBYgVZAXUSBgApAAD////tAAAFEgdrECcBYgNmAXUSBgBJAAAAAgC8AAAHDgXVABMAFwAAASEVITUhFTMVIxEhESERIREjNTMFFSE1AUgBgQI4AYGMjP5//cj+f4yMAYECOAXVu7u7wvuoAnn9hwRYwsK8vAABAKYAAAWsBhQAHwAAAREhNRE0JicuASMiBhURIREjNTM1IRUhFSERPgEzMhYFrP6YDRAVSC5wgP6aoKABZgFr/pVRtm7CyQKq/VZvAZmTbhojJ62Z/dkE58Jra8L+1WJd7gD//wAgAAAC2AdtECcBYAN8AXUSBgAqAAD//wADAAACuwY5ECcBR/9fAAASBgDxAAD//wBBAAACtwdPECcAb/98ATsSBgAqAAD//wAkAAACmgYbECcAb/9fAAcSBgDxAAD//wAsAAACzAdrECcBZAN8AXUSBgAqAAD//wAPAAACrwZGECcBRP9fAAASBgDxAAD//wC8/m8C7QXVECYBRusAEgYAKgAA//8ArP5vAsIGFBAmAUbAABIGAEoAAP//ALwAAAI9B2sSJgAqAAAQBwFlA4ABdQABAKwAAAISBGAAAwAAEyERIawBZv6aBGD7oAD//wC8/mYFNgXVECcAKwL5AAAQBgAqAAD//wCs/kYE0AYUECcASwK+AAAQBgBKAAD///+N/mYC9QdrECcBYgN8AXUSBgArAAD///+8/kYC2AZmECcBQv9fAAASBgFAAAD//wC8/lMGcQXVECcBTAVmADwSBgAsAAD//wCs/lMFeQYUECcBTATiADwSBgBMAAAAAQCsAAAFeQRgAAoAABMhEQEhCQEhAREhrAFmAZwBoP3dAk7+Tv5L/poEYP5lAZv9/v2iAdP+Lf//ALwAAAThB2wQJwFfA78BdhIGAC0AAP//AKwAAALbB2wQJwFfA40BdhIGAE0AAP//ALz+UwThBdUQJwFMBJ4APBIGAC0AAP//AJH+UwIvBhQQJwFMAy8APBIGAE0AAP//ALwAAAThBdUQJwFdBgb/bxIGAC0AAP//AKwAAAPWBhQQJwFdBP7/rRAGAE0AAP//ALwAAAThBdUQJwB3AoIAuhIGAC0AAP//AKwAAAPfBhQQJwB3AaYAthAGAE0AAAAB/6QAAATsBdUADQAAEyERNxcBESERIREHJyXHAYH+j/5zAqT725SPASMF1f5gucH+8P4G/t0CDGq+xQAB/9sAAAMfBhQACwAAEyERNxcHESERByc3xwFogW/w/ph9b+wGFP4LWJqk/McCgVaaowD//wC8AAAF9gdsECcBXwUrAXYSBgAvAAD//wCsAAAFEgZtECYAdH0HEgYATwAA//8AvP5TBfYF1RAnAUwFKQA8EgYALwAA//8ArP5TBRIEexAnAUwErwA8EgYATwAA//8AvAAABfYHaxImAC8AABAHAWMFcQF1//8ArAAABRIGZhImAE8AABAHAUMAqQAA//8AaQAAByEF1RAnAE8CDwAAEAYBQegAAAEArP5mBdgF8AAdAAAlEAcGISMRMzI2NREQJyYjIgYVESERIRU+ATMyEhEF2ISX/s1OPHh/MUKRnbL+kAF0b+iR4+2R/td4igEjin4CIgE2RVzmyv0mBdXjh3f+xP7TAAEArP5GBRIEewAkAAABERQHBiMhNTMyNjURNCcmJyYnJiMiBwYVESERIRU2NzYzMhcWBRJubM3+56ZmTAYHEBUkJC5wQED+mgFmUVtbbsJlZAKq/WrfeXbrXIcB9pE3NxojFBNXVpn92QRgpGIuL3d3//8AZv/jBmYHTxAnAG8BZgE7EgYAMAAA//8AWP/jBScGGxAnAG8AwQAHEgYAUAAA//8AZv/jBmYHaxAnAWQFYAF1EgYAMAAA//8AWP/jBScGTBAnAUQAvwAGEgYAUAAA//8AZv/jBmYHaxAnAWYFTgF1EgYAMAAA//8AWP/jBScGZhAnAUgA1wAAEgYAUAAAAAIAZv/+CMEF1wAIAB8AAAEjIAQVFAQhMwMhESERIREhESERISIGIyAAERAAITIWBJxp/t/+4gEfASBpWgRo/XMCZv2aAqT7gQ0vDP5G/iYB2gG6CzAEsuLk5eQEsv7d/ur+3f6q/t0CAYUBaQFoAYMCAAMAWP/jCF4EewAGACcAMwAAATQmIyIGBwUVIR4BMzI2NxEGBCMiJicOASMgABEQACEyFhc+ATMgACUiBhUUFjMyNjU0Jgbud2BoghADQfy7DZyMce19fv8AfqXWSFLVgv7e/rkBRwEihs5RUseHARYBQvpjd319d3V8fAKqZn11bndmfn5DRP7sMDFRV1RUATgBFAEUAThSVldR/sY6q6Ghq6uhoasA//8AvAAABgAHbBAnAV8EuQF2EgYAMwAA//8ArAAABB8GbRAmAHR9BxIGAFMAAP//ALz+UwYABdUQJwFMBS4APBIGADMAAP//AJH+UwPsBHsQJwFMAy8APBIGAFMAAP//ALwAAAYAB2sSJgAzAAAQBwFjBMkBdf//AKwAAAPsBmYSJgBTAAAQBgFDVQD//wCT/+MFLQdsECcBXwS5AXYSBgA0AAD//wBq/+MEYgZtECYAdH0HEgYAVAAA//8Ak//jBS0HaxAnAWIEwQF1EgYANAAA//8Aav/jBGIGZhAmAUJaABIGAFQAAP//AJP+bwUtBfASJgA0AAAQBwB4AN0AAP//AGr+bwRiBHsSJgBUAAAQBgB4YgD//wCT/+MFLQdrEiYANAAAEAcBYwTJAXX//wBq/+MEYgZmECcBSgRcAAASBgBUAAD//wAK/m8FagXVECcAeAC9AAASBgA1AAD//wAb/m8DpAWeECYAeAAAEgYAVQAA//8ACgAABWoHcRImADUAABAHAWMEtwF7//8AGwAABA8GgxImAFUAABAHAV0FNwAdAAEACgAABWoF1QAPAAATIREhETMRIxEhESMRMxEhCgVg/hH39/5/9/f+EAXV/t3+S/78/gcB+QEEAbUAAAEAGwAAA6QFngAdAAABESERIRUhESEVFBcWOwERISInJj0BIxEzNSMRMxECMwFx/o8Bcf6PHx9cuP7N1FhZsrKysgWe/sL/AI7/AE1OGxz/AFhZ1E0BAI4BAAE+AP//ALz/4wXDB20QJwFgBT8BdRIGADYAAP//AKD/4wUGBjkQJwFHAPIAABIGAFYAAP//ALz/4wXDB08QJwBvAUABOxIGADYAAP//AKD/4wUGBhoQJwBvANMABhIGAFYAAP//ALz/4wXDB2sQJwFkBUABdRIGADYAAP//AKD/4wUGBkYQJwFEAPIAABIGAFYAAP//ALz/4wXDB24SJgA2AAAQBwFFAUQAU///AKD/4wUGBw0SJgBWAAAQBwFFANz/8v//ALz/4wXDB2sQJwFmBScBdRIGADYAAP//AKD/4wUGBmYQJwFIAPIAABIGAFYAAP//ALz+bwXDBdUSJgA2AAAQBwFGATQAAP//AKD+bwW6BGASJgBWAAAQBwFGArgAAP//AD0AAAiTB3IQJwFiBmgBfBIGADgAAP//AEgAAAcdBmYQJwFCAbIAABIGAFgAAP///+wAAAXfB3IQJwFiBOUBfBIGADoAAP//ABn+RgUSBmYQJwFCAJUAABIGAFoAAP///+wAAAXfB2sSJgA6AAAQBwFeBOUBdf//AFwAAAVxB2wQJwFfBLkBdhIGADsAAP//AFwAAARGBm0QJgB0fQcSBgBbAAD//wBcAAAFcQdvECcBZQTSAXkSBgA7AAD//wBcAAAERgYUECcBSQRWAAASBgBbAAD//wBcAAAFcQdrEiYAOwAAEAcBYwTPAXX//wBcAAAERgZmEiYAWwAAEAYBQ1QAAAEAJwAAA40GFAAQAAApAREjETM1NDYzIRUjIgcGFQI//pqysszWARLGTB4eA2ABAE63r+sbHUMAAf+8/kYCEgRgAAsAABMhERQGKwE1MzI2NawBZtjNsT5mTARg+7Th7etch///AIEDWAI5BdUQBgFQAAAAAQCHBO4DeQZmAAYAAAEzASMnByMBh/IBALLHx7IGZv6I4eEAAQCHBO4DeQZmAAYAAAkBMxc3MwEBh/8AssfHsv8ABO4BeOPj/ogAAAEAsAUdA1AGRgANAAATMx4BMzI2NzMOASMiJrCPC2NTU2MLjwaunJyuBkZGSkpGkJmZAAACAOME4QMdBxsACwAXAAABFBYzMjY1NCYjIgYHNDYzMhYVFAYjIiYBfU02N0xNNjdMmqd2dqendnanBf43TE02Nk1NNnanp3Z2p6cAAQFW/m8DAgAAABMAACEzDgEVFBYzMjY3FQ4BIyImNTQ2AcWNMiY7MSdNKDdeKXN7NkNJGicxDxCcCwtcVjVtAAEApAUbA1wGOQAeAAABJyYnJiMiBh0BIzQ2MzIWHwEeATMyNj0BMxQGIyImAgI3BAYvGSQmi2ddJEkpPRYlDyQoi2ddJEMFVCUCBB8+OwiIlBseKw8QQDkIiJQYAAACAMEE7gPVBmYAAwAHAAABMwMjATMBIwGD2fijAi3n/vCuBmb+iAF4/ogAAAH9SwTw/rEGFAADAAABIREh/UsBZv6aBhT+3P///IUE7v93BmYQBwFD+/4AAAAB/dQDWP9yBIIAAwAAAyETM+j+vN7AA1gBKgAAAf1i/hf/AP9BAAMAAAUhAyP9vAFE3sC//tYAAAEAbgGwA5ICsgADAAATIREhbgMk/NwCsv7+AAABAG4BsAeSArIAAwAAEyERIW4HJPjcArL+/gAAAQDTA1gCiwXVAAUAAAEhERMzAwIn/qzj1WQDWAEdAWD+oAAAAQCBA1gCOQXVAAUAABMhEQMjE+UBVOPVZAXV/uP+oAFgAAIA0wNYBIUF1QAFAAsAAAEhERMzAwEhERMzAwQh/qzj1WT+Bv6s49VkA1gBGwFi/p7+5QEdAWD+oAACALwDWARvBdUABQALAAABIREDIxMBIREDIxMBIQFU5NVlAfoBVOTVZQXV/uP+oAFgAR3+4f6iAV4AAQEnAZED9gRgABcAAAE0Njc+ATMyFhceARUUBgcOASMiJicuAQEnNTM1gklJgzI0NTYzM4NKSYIzMjYC+kqCMjM1NjI0gUlKgzMzNjYzM4MAAAMAogAAB14BgwADAAcACwAAASERIQEhESEBIREhBfYBaP6Y+qwBaP6YAqoBaP6YAYP+fQGD/n0Bg/59AAEAKARgAesF1QADAAAbASEBKK0BFv7fBGABdf6L//8AKARgA2IF1RAmAVUAABAHAVUBdwAAAAH+aP/jAu4F8AADAAAHIwEzuOADpuAdBg0AAgA4ApwDLgXfAAMADwAAATADMwMwMxEzFSMVIzUhNQG/7+8S+ImJ5v55BRz+vQIG/fqboqKoAAACAScDkwZSBdUADAAUAAABFzczESMRAyMDESMRIxUjESMRIzUEgXd346qJTImsca6srAXV4+P9vgG1/wABAP5LAkKP/k0Bs48AAAEAdQCzBlAEUQAJAAABFQEnNyE1ISc3BlD+d5HG+3kEh8aRAsiM/neRxvDGkQABATMAxgVXBQoAHAAAATIXFjMyNwATNjMyFhUUBwABBiMiJyYnJjU0NzYBxScUKBENDgEZ7z6HIBYh/n7+thdHSA0iLjRGKwKOQHgUAcIBFkgMCQ4p/jD9/CQGD4qZJyonGAAAAQDtALIFxQUMAB0AAAEyFxY3MjcANzYzMhcWFRQHAAcGIyInJicmNTQ3NgHFJxQoEQ0OARnvZWB/GgsX/X17KpgyNxc5SEZiAxpAeQEUAZ2vSggDFhIb/R7eTBoMjbKGMSAtAAH9bQTu/tgGZgADAAABIQMj/b0BG6fEBmb+iAAC/MUFAP87BfYAAwAHAAABMxUjJTMVI/zF6+sBi+vrBfb29vYAAAH9bQTu/04F9gADAAABIQEj/jMBG/7jxAX2/vgAAAH8pATu/1wF+AAjAAABJyYnJiMiBh0BIzQ2NTQ2MzIWHwEeATMyNjUzFAYVFAYjIib+AjgDBy0cICiLAmtXJUonOxUnECUniwJrVyZGBR8jAgQaPDIGBRQFaoIZGCcODzw5BhQFaoEWAAAB/LIE7v6TBfYAAwAAARMjAf3NxsT+4wX2/vgBCAAB/IcE7v95BfYABgAAASETIycHI/1mATTfssfHsgX2/vihoQAB/IcE7v95BfYABgAAAQMzFzczA/1m37LHx7LfBO4BCKKi/vgAAAH8sATu/1AF9gANAAABMx4BMzI2NzMOASMiJvywjxVgTExgFY8QrJSUrAX2PTw8PYGHhwAB/XcFAP6JBfYAAwAAASEVIf13ARL+7gX29gAAAvygBO7/+AX2AAMABwAAASEBIwMhASP+3QEb/uPEsQEb/uPEBfb++AEI/vgAAAEAAAFnA04AKwB4AAwAAQAAAAAAAAAAAAAAAAAIAAQAAAAAAAAAGQAtAGkAugEHAVYBZAGBAZ4BxAHdAe4B/AIKAhgCSAJhAo0CygLpAxoDWQNtA7cD9QQKBCIENwRKBF4ElgUMBSoFYQWPBbwF1gXtBiEGOwZJBmIGfgaPBq4Gxwb3BxwHUQeDB8MH1wf6CA8IMQhSCGoIggiVCKQItwjNCNoI6gklCVYJgwm0CecKCApJCnIKhwqkCsAKzgsICzALXguPC8AL4AweDEEMawyADJ8MvgzeDPYNKA02DWgNmA2YDbIN8Q4eDmgOlw6sDwkPGw+KD8kP6Q/5EAcQfhCLELoQ2hEDET0RTBF/EZoRqBHJEd8SDRIvEj8STxJfEpcSoxKvErsSxxLTEw4TOBNEE1ATXBNoE3QTgBOME5gTpBPbE+cT8xP/FAsUFxQjFEUUjxSbFKcUsxS/FMsU8xU8FUgVVBVgFWwVeBWEFeMV7xX7FgcWExYfFisWNxZDFk8WlhaiFq4WuhbGFtIW3hb6F0MXTxdbF2cXcxd/F7AXvBfIF9QX4BfsF/gYBBgQGBwYKBg0GEAYTBhYGGQYcBh8GIQYvhjKGNYY4hjuGPoZBhkSGR4ZKhk2GUIZThlaGWYZchl+GYoZlhmiGa4Z1hoIGhQaIBosGjgaRBpQGlsaZhpyGoAajBqYGqQasBq8Gsga5BrwGvwbCBsUGyAbLBs4G0QbYht8G4gbkxufG6sbtxvDG88b/xw4HEQcUBxcHGgcdByAHLkdDR0ZHSQdMB08HUgdUx1fHWoddh2BHY0dmB2kHbAdvB3HHdMd3x39HiweOB5EHlAeXB5oHnQegB6MHpgepB6wHrweyB7UHuAe7B74HwQfDx8bHycfMx8+H1ofcB94H4ofnh+4H94f/iAtIEMgUSBaIGggdiCEIJIgpCC1INIg7yEYITYhRSFRIV4heiGfIbYh6CIaIigiOyJKIn8ijiKgIrMizSLbIvIAAQAAAAJeuLdNHOtfDzz1AB8IAAAAAADg+tE5AAAAAOD60Tn3cvyuD80JZwABAAgAAgAAAAAAAATNAGYCyQAAA6YBHwQrAMMGtACLBZEAoAgEAEIG+gB7AnMAwwOoALADqACkBC8AKQa0ANkDCgBtA1IAbwMKANEC7AAABZEAYgWRAOcFkQCiBZEAiQWRAFwFkQCeBZEAfwWRAIkFkQB9BZEAagMzAOUDMwCBBrQA2Qa0ANkGtADZBKQAjQgAAIcGMQAKBhkAvAXfAGYGpAC8BXcAvAV3ALwGkQBmBrIAvAL6ALwC+v+NBjMAvAUZALwH9gC8BrIAvAbNAGYF3QC8Bs0AZgYpALwFwwCTBXUACgZ/ALwGMQAKCNMAPQYrACcFy//sBc0AXAOoALAC7AAAA6gAiwa0AM8EAAAABAAAXgVmAFgFugCsBL4AWAW6AFwFbQBYA3sAJwW6AFwFsgCsAr4ArAK+/7wFUgCsAr4ArAhWAKoFsgCsBX8AWAW6AKwFugBcA/IArATDAGoD0wAbBbIAoAU3AB8HZABIBSkAHwU3ABkEqABcBbIBAALsAQQFsgEABrQA2QLJAAADpgEfBZEArgWRAH0FFwBKBZEAGQLsAQQEAAAOBAAAxQgAARsEgwCeBSsAnga0ANkDUgBvCAABGwQAAMUEAACyBrQA2QOBAG0DgQBaBAABbQXjAK4FFwCBAwoA0QQAAQYDgQB7BIMAdQUrAMEISABkCEgAZAhIAGgEpACNBjEACgYxAAoGMQAKBjEACgYxAAoGMQAKCK4AAAXfAGYFdwC8BXcAvAV3ALwFdwC8AvoAFgL6ALwC+gADAvoAQQa0ACEGsgC8Bs0AZgbNAGYGzQBmBs0AZgbNAGYGtAEABs0ALQZ/ALwGfwC8Bn8AvAZ/ALwFy//sBecAvAXBAKwFZgBYBWYAWAVmAFgFZgBYBWYAWAVmAFgIYgBYBL4AWAVtAFgFbQBYBW0AWAVtAFgCvv/VAr4ArAK+/+UCvgAjBX8AWAWyAKwFfwBYBX8AWAV/AFgFfwBYBX8AWAa0ANkFfwBOBbIAoAWyAKAFsgCgBbIAoAU3ABkFugCsBTcAGQYxAAoFZgBYBjEACgVmAFgGMQAKBWYAWAXfAGYEvgBYBd8AZgS+AFgF3wBmBL4AWAXfAGYEvgBYBqQAvAW6AFwGtAAhBboAXAV3ALwFbQBYBXcAvAVtAFgFdwC8BW0AWAV3ALwFbQBYBXcAvAVtAFgGkQBmBboAXAaRAGYFugBcBpEAZgW6AFwGkQBmBboAXAayALwFsv/tB8oAvAZSAKYC+gAgAr4AAwL6AEECvgAkAvoALAK+AA8C+gC8Ar4ArAL6ALwCvgCsBfQAvAV8AKwC+v+NAr7/vAYzALwFUgCsBVIArAUZALwCvgCsBRkAvAK+AJEFGQC8A9YArAUZALwEdACsBSP/pAL4/9sGsgC8BbIArAayALwFsgCsBrIAvAWyAKwH3QBpBrIArAWyAKwGzQBmBX8AWAbNAGYFfwBYBs0AZgV/AFgJVgBmCMEAWAYpALwD8gCsBikAvAPyAJEGKQC8A/IArAXDAJMEwwBqBcMAkwTDAGoFwwCTBMMAagXDAJMEwwBqBXUACgPTABsFdQAKA9MAGwV1AAoD0wAbBn8AvAWyAKAGfwC8BbIAoAZ/ALwFsgCgBn8AvAWyAKAGfwC8BbIAoAZ/ALwFsgCgCNMAPQdkAEgFy//sBTcAGQXL/+wFzQBcBKgAXAXNAFwEqABcBc0AXASoAFwDewAnAr7/vAMKAIEEAACHBAAAhwQAALAEAADjBAABVgQAAKQEAADBAAD9SwAA/IUAAP3UAAD9YgQAAG4IAABuAwoA0wMKAIEFQgDTBUIAvAUdAScIAACiAhwAKAOTACgBVv5oA4EAOAgAAScGtAB1BrQBMwa0AO0AAP1t/MX9bfyk/LL8h/yH/LD9d/ygAAAAAQAAB23+HQAAECH3cvkyD80AAQAAAAAAAAAAAAAAAAAAAV4AAQSVArwABQAABTMFmQAAAR4FMwWZAAAD1wBmAhIAAAILCAMDBgQCAgSAAAAHAACAKAAAAAAAAAAAUGZFZAAgACAnFAYU/hQBmgdtAeMAAACTAAAAAAAAAAAAAgAAAAMAAAAUAAMAAQAAABQABABwAAAAGAAQAAMACAB+AX8gFCAZIB0gIiAmIDMhIiGSJxT//wAAACAAoCATIBggHCAiICYgMiEiIZInE////+H/wOE64TfhNeEx4S7hI+A338jaSAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADQCiAAMAAQQJAAABMAAAAAMAAQQJAAEAFgEwAAMAAQQJAAIACAFGAAMAAQQJAAMAIAFOAAMAAQQJAAQAIAFOAAMAAQQJAAUAGAFuAAMAAQQJAAYAHgGGAAMAAQQJAAgAIgGkAAMAAQQJAAsAOgHGAAMAAQQJAA0lOgIAAAMAAQQJAA4AaCc6AAMAAQQJABAAFgEwAAMAAQQJABEACAFGAEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAAzACAAYgB5ACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4ACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAANgAgAGIAeQAgAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4ACgBEAGUAagBhAFYAdQAgAGMAaABhAG4AZwBlAHMAIABhAHIAZQAgAGkAbgAgAHAAdQBiAGwAaQBjACAAZABvAG0AYQBpAG4ACgBEAGUAagBhAFYAdQAgAFMAYQBuAHMAQgBvAGwAZABEAGUAagBhAFYAdQAgAFMAYQBuAHMAIABCAG8AbABkAFYAZQByAHMAaQBvAG4AIAAyAC4AMwA3AEQAZQBqAGEAVgB1AFMAYQBuAHMALQBCAG8AbABkAEQAZQBqAGEAVgB1ACAAZgBvAG4AdABzACAAdABlAGEAbQBoAHQAdABwADoALwAvAGQAZQBqAGEAdgB1AC4AcwBvAHUAcgBjAGUAZgBvAHIAZwBlAC4AbgBlAHQARgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAEIAaQB0AHMAdAByAGUAYQBtACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAC4AIABEAGUAagBhAFYAdQAgAGMAaABhAG4AZwBlAHMAIABhAHIAZQAgAGkAbgAgAHAAdQBiAGwAaQBjACAAZABvAG0AYQBpAG4ALgAgAEcAbAB5AHAAaABzACAAaQBtAHAAbwByAHQAZQBkACAAZgByAG8AbQAgAEEAcgBlAHYAIABmAG8AbgB0AHMAIABhAHIAZQAgACgAYwApACAAVABhAHYAbQBqAHUAbgBnACAAQgBhAGgAIAAoAHMAZQBlACAAYgBlAGwAbwB3ACkACgAKAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAEYAbwBuAHQAcwAgAEMAbwBwAHkAcgBpAGcAaAB0AAoALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ACgAKAEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAAzACAAYgB5ACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4AIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABpAHMACgBhACAAdAByAGEAZABlAG0AYQByAGsAIABvAGYAIABCAGkAdABzAHQAcgBlAGEAbQAsACAASQBuAGMALgAKAAoAUABlAHIAbQBpAHMAcwBpAG8AbgAgAGkAcwAgAGgAZQByAGUAYgB5ACAAZwByAGEAbgB0AGUAZAAsACAAZgByAGUAZQAgAG8AZgAgAGMAaABhAHIAZwBlACwAIAB0AG8AIABhAG4AeQAgAHAAZQByAHMAbwBuACAAbwBiAHQAYQBpAG4AaQBuAGcAIABhACAAYwBvAHAAeQAKAG8AZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQBjAGMAbwBtAHAAYQBuAHkAaQBuAGcAIAB0AGgAaQBzACAAbABpAGMAZQBuAHMAZQAgACgAIgBGAG8AbgB0AHMAIgApACAAYQBuAGQAIABhAHMAcwBvAGMAaQBhAHQAZQBkAAoAZABvAGMAdQBtAGUAbgB0AGEAdABpAG8AbgAgAGYAaQBsAGUAcwAgACgAdABoAGUAIAAiAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIgApACwAIAB0AG8AIAByAGUAcAByAG8AZAB1AGMAZQAgAGEAbgBkACAAZABpAHMAdAByAGkAYgB1AHQAZQAgAHQAaABlAAoARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsACAAaQBuAGMAbAB1AGQAaQBuAGcAIAB3AGkAdABoAG8AdQB0ACAAbABpAG0AaQB0AGEAdABpAG8AbgAgAHQAaABlACAAcgBpAGcAaAB0AHMAIAB0AG8AIAB1AHMAZQAsACAAYwBvAHAAeQAsACAAbQBlAHIAZwBlACwACgBwAHUAYgBsAGkAcwBoACwAIABkAGkAcwB0AHIAaQBiAHUAdABlACwAIABhAG4AZAAvAG8AcgAgAHMAZQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsACAAYQBuAGQAIAB0AG8AIABwAGUAcgBtAGkAdAAKAHAAZQByAHMAbwBuAHMAIAB0AG8AIAB3AGgAbwBtACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAaQBzACAAZgB1AHIAbgBpAHMAaABlAGQAIAB0AG8AIABkAG8AIABzAG8ALAAgAHMAdQBiAGoAZQBjAHQAIAB0AG8AIAB0AGgAZQAKAGYAbwBsAGwAbwB3AGkAbgBnACAAYwBvAG4AZABpAHQAaQBvAG4AcwA6AAoACgBUAGgAZQAgAGEAYgBvAHYAZQAgAGMAbwBwAHkAcgBpAGcAaAB0ACAAYQBuAGQAIAB0AHIAYQBkAGUAbQBhAHIAawAgAG4AbwB0AGkAYwBlAHMAIABhAG4AZAAgAHQAaABpAHMAIABwAGUAcgBtAGkAcwBzAGkAbwBuACAAbgBvAHQAaQBjAGUAIABzAGgAYQBsAGwACgBiAGUAIABpAG4AYwBsAHUAZABlAGQAIABpAG4AIABhAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMALgAKAAoAVABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQALAAgAGEAbAB0AGUAcgBlAGQALAAgAG8AcgAgAGEAZABkAGUAZAAgAHQAbwAsACAAYQBuAGQAIABpAG4AIABwAGEAcgB0AGkAYwB1AGwAYQByAAoAdABoAGUAIABkAGUAcwBpAGcAbgBzACAAbwBmACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAaQBuACAAdABoAGUAIABGAG8AbgB0AHMAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkAAoAYQBkAGQAaQB0AGkAbwBuAGEAbAAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAG0AYQB5ACAAYgBlACAAYQBkAGQAZQBkACAAdABvACAAdABoAGUAIABGAG8AbgB0AHMALAAgAG8AbgBsAHkAIABpAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAKAGEAcgBlACAAcgBlAG4AYQBtAGUAZAAgAHQAbwAgAG4AYQBtAGUAcwAgAG4AbwB0ACAAYwBvAG4AdABhAGkAbgBpAG4AZwAgAGUAaQB0AGgAZQByACAAdABoAGUAIAB3AG8AcgBkAHMAIAAiAEIAaQB0AHMAdAByAGUAYQBtACIAIABvAHIAIAB0AGgAZQAgAHcAbwByAGQACgAiAFYAZQByAGEAIgAuAAoACgBUAGgAaQBzACAATABpAGMAZQBuAHMAZQAgAGIAZQBjAG8AbQBlAHMAIABuAHUAbABsACAAYQBuAGQAIAB2AG8AaQBkACAAdABvACAAdABoAGUAIABlAHgAdABlAG4AdAAgAGEAcABwAGwAaQBjAGEAYgBsAGUAIAB0AG8AIABGAG8AbgB0AHMAIABvAHIAIABGAG8AbgB0AAoAUwBvAGYAdAB3AGEAcgBlACAAdABoAGEAdAAgAGgAYQBzACAAYgBlAGUAbgAgAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkACAAaQBzACAAZABpAHMAdAByAGkAYgB1AHQAZQBkACAAdQBuAGQAZQByACAAdABoAGUAIAAiAEIAaQB0AHMAdAByAGUAYQBtAAoAVgBlAHIAYQAiACAAbgBhAG0AZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGEAcwAgAHAAYQByAHQAIABvAGYAIABhACAAbABhAHIAZwBlAHIAIABzAG8AZgB0AHcAYQByAGUAIABwAGEAYwBrAGEAZwBlACAAYgB1AHQAIABuAG8ACgBjAG8AcAB5ACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABiAHkAIABpAHQAcwBlAGwAZgAuAAoACgBUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABJAFMAIABQAFIATwBWAEkARABFAEQAIAAiAEEAUwAgAEkAUwAiACwAIABXAEkAVABIAE8AVQBUACAAVwBBAFIAUgBBAE4AVABZACAATwBGACAAQQBOAFkAIABLAEkATgBEACwAIABFAFgAUABSAEUAUwBTAAoATwBSACAASQBNAFAATABJAEUARAAsACAASQBOAEMATABVAEQASQBOAEcAIABCAFUAVAAgAE4ATwBUACAATABJAE0ASQBUAEUARAAgAFQATwAgAEEATgBZACAAVwBBAFIAUgBBAE4AVABJAEUAUwAgAE8ARgAgAE0ARQBSAEMASABBAE4AVABBAEIASQBMAEkAVABZACwACgBGAEkAVABOAEUAUwBTACAARgBPAFIAIABBACAAUABBAFIAVABJAEMAVQBMAEEAUgAgAFAAVQBSAFAATwBTAEUAIABBAE4ARAAgAE4ATwBOAEkATgBGAFIASQBOAEcARQBNAEUATgBUACAATwBGACAAQwBPAFAAWQBSAEkARwBIAFQALAAgAFAAQQBUAEUATgBUACwACgBUAFIAQQBEAEUATQBBAFIASwAsACAATwBSACAATwBUAEgARQBSACAAUgBJAEcASABUAC4AIABJAE4AIABOAE8AIABFAFYARQBOAFQAIABTAEgAQQBMAEwAIABCAEkAVABTAFQAUgBFAEEATQAgAE8AUgAgAFQASABFACAARwBOAE8ATQBFAAoARgBPAFUATgBEAEEAVABJAE8ATgAgAEIARQAgAEwASQBBAEIATABFACAARgBPAFIAIABBAE4AWQAgAEMATABBAEkATQAsACAARABBAE0AQQBHAEUAUwAgAE8AUgAgAE8AVABIAEUAUgAgAEwASQBBAEIASQBMAEkAVABZACwAIABJAE4AQwBMAFUARABJAE4ARwAKAEEATgBZACAARwBFAE4ARQBSAEEATAAsACAAUwBQAEUAQwBJAEEATAAsACAASQBOAEQASQBSAEUAQwBUACwAIABJAE4AQwBJAEQARQBOAFQAQQBMACwAIABPAFIAIABDAE8ATgBTAEUAUQBVAEUATgBUAEkAQQBMACAARABBAE0AQQBHAEUAUwAsAAoAVwBIAEUAVABIAEUAUgAgAEkATgAgAEEATgAgAEEAQwBUAEkATwBOACAATwBGACAAQwBPAE4AVABSAEEAQwBUACwAIABUAE8AUgBUACAATwBSACAATwBUAEgARQBSAFcASQBTAEUALAAgAEEAUgBJAFMASQBOAEcAIABGAFIATwBNACwAIABPAFUAVAAgAE8ARgAKAFQASABFACAAVQBTAEUAIABPAFIAIABJAE4AQQBCAEkATABJAFQAWQAgAFQATwAgAFUAUwBFACAAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAATwBSACAARgBSAE8ATQAgAE8AVABIAEUAUgAgAEQARQBBAEwASQBOAEcAUwAgAEkATgAgAFQASABFAAoARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAuAAoACgBFAHgAYwBlAHAAdAAgAGEAcwAgAGMAbwBuAHQAYQBpAG4AZQBkACAAaQBuACAAdABoAGkAcwAgAG4AbwB0AGkAYwBlACwAIAB0AGgAZQAgAG4AYQBtAGUAcwAgAG8AZgAgAEcAbgBvAG0AZQAsACAAdABoAGUAIABHAG4AbwBtAGUACgBGAG8AdQBuAGQAYQB0AGkAbwBuACwAIABhAG4AZAAgAEIAaQB0AHMAdAByAGUAYQBtACAASQBuAGMALgAsACAAcwBoAGEAbABsACAAbgBvAHQAIABiAGUAIAB1AHMAZQBkACAAaQBuACAAYQBkAHYAZQByAHQAaQBzAGkAbgBnACAAbwByAAoAbwB0AGgAZQByAHcAaQBzAGUAIAB0AG8AIABwAHIAbwBtAG8AdABlACAAdABoAGUAIABzAGEAbABlACwAIAB1AHMAZQAgAG8AcgAgAG8AdABoAGUAcgAgAGQAZQBhAGwAaQBuAGcAcwAgAGkAbgAgAHQAaABpAHMAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlAAoAdwBpAHQAaABvAHUAdAAgAHAAcgBpAG8AcgAgAHcAcgBpAHQAdABlAG4AIABhAHUAdABoAG8AcgBpAHoAYQB0AGkAbwBuACAAZgByAG8AbQAgAHQAaABlACAARwBuAG8AbQBlACAARgBvAHUAbgBkAGEAdABpAG8AbgAgAG8AcgAgAEIAaQB0AHMAdAByAGUAYQBtAAoASQBuAGMALgAsACAAcgBlAHMAcABlAGMAdABpAHYAZQBsAHkALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAZgBvAG4AdABzACAAYQB0ACAAZwBuAG8AbQBlACAAZABvAHQACgBvAHIAZwAuACAACgAKAEEAcgBlAHYAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAANgAgAGIAeQAgAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnAAoAYQAgAGMAbwBwAHkAIABvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkAAoAYQBzAHMAbwBjAGkAYQB0AGUAZAAgAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUACgBhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAgAG0AbwBkAGkAZgBpAGMAYQB0AGkAbwBuAHMAIAB0AG8AIAB0AGgAZQAgAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAKAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsACAAcAB1AGIAbABpAHMAaAAsAAoAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvAAoAdABoAGUAIABmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlAAoAcwBoAGEAbABsACAAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuAAoAcABhAHIAdABpAGMAdQBsAGEAcgAgAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUACgBtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlAAoARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAKAHQAaABlACAAdwBvAHIAZABzACAAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkACAAIgBBAHIAZQB2ACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzAAoAbwByACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAACgAiAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoACAAQQByAGUAdgAiACAAbgBhAG0AZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGEAcwAgAHAAYQByAHQAIABvAGYAIABhACAAbABhAHIAZwBlAHIAIABzAG8AZgB0AHcAYQByAGUAIABwAGEAYwBrAGEAZwBlACAAYgB1AHQACgBuAG8AIABjAG8AcAB5ACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABiAHkACgBpAHQAcwBlAGwAZgAuAAoACgBUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABJAFMAIABQAFIATwBWAEkARABFAEQAIAAiAEEAUwAgAEkAUwAiACwAIABXAEkAVABIAE8AVQBUACAAVwBBAFIAUgBBAE4AVABZACAATwBGACAAQQBOAFkAIABLAEkATgBEACwACgBFAFgAUABSAEUAUwBTACAATwBSACAASQBNAFAATABJAEUARAAsACAASQBOAEMATABVAEQASQBOAEcAIABCAFUAVAAgAE4ATwBUACAATABJAE0ASQBUAEUARAAgAFQATwAgAEEATgBZACAAVwBBAFIAUgBBAE4AVABJAEUAUwAgAE8ARgAKAE0ARQBSAEMASABBAE4AVABBAEIASQBMAEkAVABZACwAIABGAEkAVABOAEUAUwBTACAARgBPAFIAIABBACAAUABBAFIAVABJAEMAVQBMAEEAUgAgAFAAVQBSAFAATwBTAEUAIABBAE4ARAAgAE4ATwBOAEkATgBGAFIASQBOAEcARQBNAEUATgBUAAoATwBGACAAQwBPAFAAWQBSAEkARwBIAFQALAAgAFAAQQBUAEUATgBUACwAIABUAFIAQQBEAEUATQBBAFIASwAsACAATwBSACAATwBUAEgARQBSACAAUgBJAEcASABUAC4AIABJAE4AIABOAE8AIABFAFYARQBOAFQAIABTAEgAQQBMAEwACgBUAEEAVgBNAEoATwBOAEcAIABCAEEASAAgAEIARQAgAEwASQBBAEIATABFACAARgBPAFIAIABBAE4AWQAgAEMATABBAEkATQAsACAARABBAE0AQQBHAEUAUwAgAE8AUgAgAE8AVABIAEUAUgAgAEwASQBBAEIASQBMAEkAVABZACwACgBJAE4AQwBMAFUARABJAE4ARwAgAEEATgBZACAARwBFAE4ARQBSAEEATAAsACAAUwBQAEUAQwBJAEEATAAsACAASQBOAEQASQBSAEUAQwBUACwAIABJAE4AQwBJAEQARQBOAFQAQQBMACwAIABPAFIAIABDAE8ATgBTAEUAUQBVAEUATgBUAEkAQQBMAAoARABBAE0AQQBHAEUAUwAsACAAVwBIAEUAVABIAEUAUgAgAEkATgAgAEEATgAgAEEAQwBUAEkATwBOACAATwBGACAAQwBPAE4AVABSAEEAQwBUACwAIABUAE8AUgBUACAATwBSACAATwBUAEgARQBSAFcASQBTAEUALAAgAEEAUgBJAFMASQBOAEcACgBGAFIATwBNACwAIABPAFUAVAAgAE8ARgAgAFQASABFACAAVQBTAEUAIABPAFIAIABJAE4AQQBCAEkATABJAFQAWQAgAFQATwAgAFUAUwBFACAAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAATwBSACAARgBSAE8ATQAKAE8AVABIAEUAUgAgAEQARQBBAEwASQBOAEcAUwAgAEkATgAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAuAAoACgBFAHgAYwBlAHAAdAAgAGEAcwAgAGMAbwBuAHQAYQBpAG4AZQBkACAAaQBuACAAdABoAGkAcwAgAG4AbwB0AGkAYwBlACwAIAB0AGgAZQAgAG4AYQBtAGUAIABvAGYAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAHMAaABhAGwAbAAgAG4AbwB0AAoAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAgAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIACgBkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAKAGYAcgBvAG0AIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAARgBvAHIAIABmAHUAcgB0AGgAZQByACAAaQBuAGYAbwByAG0AYQB0AGkAbwBuACwAIABjAG8AbgB0AGEAYwB0ADoAIAB0AGEAdgBtAGoAbwBuAGcAIABAACAAZgByAGUAZQAKAC4AIABmAHIALgBoAHQAdABwADoALwAvAGQAZQBqAGEAdgB1AC4AcwBvAHUAcgBjAGUAZgBvAHIAZwBlAC4AbgBlAHQALwB3AGkAawBpAC8AaQBuAGQAZQB4AC4AcABoAHAALwBMAGkAYwBlAG4AcwBlAAMAAAAAAAD/2ABaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAgAAv//AAMAAQAAAAwAAAAAAAAAAgADAAEBPwABAU0BVgABAVkBXAABAAA=";
var DEJAVU_SANS_OBLIQUE_B64 = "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BHUANwbnADcF/AA3BkwAUgTTADcGTABUBY8ANwUUAAwE4wBYBdsAdwV5AKAH6QDFBXv/qATjAIEFe//TAx8AUgKyAK4DH/+yBrQA2QQA/+wEAAGFBOcAVAUUAEoEZgBeBRQAXgTsAF4C0QCLBRQAQgUSAEgCOQBIAjn/GQSiAEgCOQBIB8sASAUSAEgE5QBeBRT/+gUUAF4DSgBIBCsAFwMjAIMFEgB1BLwAkwaLAK4EvP/LBLz/zQQz//oFFwD4ArIBBAUXAA4GtADZAosAAAM1AK4FFwCYBRcAMQUXAF4FFwBcArIBBAQAABkEAAF5CAABGwPFAFIE8AB/BrQA2QLjAFwIAAEbBAABfQQAAMMGtADZAzUASgM1ACEEAAIEBRf/5QUXAKACiwDpBAAAZAM1AIcDxQBSBPAAfwfBAIcHwQCHB8EAIQQ/AEwFef+TBXn/kwV5/5MFef+TBXn/kwV5/5MHy/+kBZYAVgUOADcFDgA3BQ4ANwUOADcCXAA3AlwANwJcADcCXAA3BjMAAAX8ADcGTABSBkwAUgZMAFIGTABSBkwAUga0ARkGTP+6BdsAdwXbAHcF2wB3BdsAdwTjAIEE3QA3BQoAYATnAFQE5wBUBOcAVATnAFQE5wBUBOcAVAf2AFQEZgBeBOwAXgTsAF4E7ABeBOwAXgI5AEgCOQBIAjkASAI5AEgE5QBcBRIASATlAF4E5QBeBOUAXgTlAF4E5QBeBrQA2QTl/+MFEgB1BRIAdQUSAHUFEgB1BLz/zQUU//oEvP/NBXn/kwTnAFQFef+TBOcAVAV5/5ME5wBUBZYAVgRmAF4FlgBWBGYAXgWWAFYEZgBeBZYAVgRmAF4GKQA3BRQAXgYzAAAFFABeBQ4ANwTsAF4FDgA3BOwAXgUOADcE7ABeBQ4ANwTsAF4FDgA3BOwAXgYzAFwFFABCBjMAXAUUAEIGMwBcBRQAQgYzAFwFFABCBgQANwUSAEgHVADgBY8AXgJcADcCOQBIAlwANwI5AEgCXAA3AjkASAJc//ICOf/wAlwANwI5AEgEuAA3BHIASAJc/rACOf8ZBT8ANwSiAEgEogBNBHUANwI5AEgEdQA3AjkAKAR1ADcCOQBIBHUANwI5AEgEf//XAkwAIwX8ADcFEgBIBfwANwUSAEgF/AA3BRIASAaCAJkF/ABeBRIASAZMAFIE5QBeBkwAUgTlAF4GTABSBOUAXgiPAF4IOQBeBY8ANwNKAEgFjwA3A0oAKAWPADcDSgBIBRQADAQrABcFFAAMBCsAFwUUAAwEKwAXBRQADAQrABcE4wBYAyMAfwTjAFgDIwCDBOMAagMjACAF2wB3BRIAdQXbAHcFEgB1BdsAdwUSAHUF2wB3BRIAdQXbAHcFEgB1BdsAdwUSAHUH6QDFBosArgTjAIEEvP/NBOMAgQV7/9MEM//6BXv/0wQz//oFe//TBDP/+gLRAIsCOf8ZAosAfgQAAVIEAAGaBAABmgQAAawEAADJBAABUAQAAYEAAP6lAAD+fQAA/UsEAABWCAAAVgKLAQwCiwEUBCUBDAQlARQEuAEzCAAAhQHRAAQC/QAEAVb95wM1AFQIAAEnBrQAdQa0ATMGtADtAAD+BP1v/gT9TP3R/VL9kf2F/jH9zwAAAAEAAAdt/h0AAA2F9+D5uQ1GAGQAEwAAAAAAAAAAAAAAAAFdAAEEDgGQAAUAAAUzBZkANgEeBTMFmf9FA9cAZgISAAACCwYDAwMECwIEgAAABwAAgCgAAAAAAAAAAFBmRWQAAQAgJxQGFP4UAZoHbQHjAAAAkwAAAAAAAAAAAAMAAAADAAAAHAAAAAoAAACMAAMAAQAAABwABABwAAAAGAAQAAMACAB+AX8gFCAZIB0gIiAmIDMhIiGSJxT//wAAACAAoCATIBggHCAiICYgMiEiIZInE////+H/wOE54TbhNOEw4S3hIuA238faRwABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAJQAAAAAAAAACwAAACAAAAB+AAAAAQAAAKAAAAF/AAAAYAAAIBMAACAUAAABTAAAIBgAACAZAAABTgAAIBwAACAdAAABUAAAICIAACAiAAABUgAAICYAACAmAAABUwAAIDIAACAzAAABVAAAISIAACEiAAABWAAAIZIAACGSAAABWQAAJxMAACcUAAABWgAAAA0AogADAAEECQAAATAAAAADAAEECQABABYBMAADAAEECQACAA4BRgADAAEECQADACYBVAADAAEECQAEACYBVAADAAEECQAFABgBegADAAEECQAGACQBkgADAAEECQAIACIBtgADAAEECQALADoB2AADAAEECQANJToCEgADAAEECQAOAGgnTAADAAEECQAQABYBMAADAAEECQARAA4BRgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAAoARABlAGoAYQBWAHUAIABTAGEAbgBzAE8AYgBsAGkAcQB1AGUARABlAGoAYQBWAHUAIABTAGEAbgBzACAATwBiAGwAaQBxAHUAZQBWAGUAcgBzAGkAbwBuACAAMgAuADMANQBEAGUAagBhAFYAdQBTAGEAbgBzAC0ATwBiAGwAaQBxAHUAZQBEAGUAagBhAFYAdQAgAGYAbwBuAHQAcwAgAHQAZQBhAG0AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AEYAbwBuAHQAcwAgAGEAcgBlACAAKABjACkAIABCAGkAdABzAHQAcgBlAGEAbQAgACgAcwBlAGUAIABiAGUAbABvAHcAKQAuACAARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAC4AIABHAGwAeQBwAGgAcwAgAGkAbQBwAG8AcgB0AGUAZAAgAGYAcgBvAG0AIABBAHIAZQB2ACAAZgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAFQAYQB2AG0AagB1AG4AZwAgAEIAYQBoACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAAoACgBCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuACAAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAAaQBzAAoAYQAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbwBmACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnACAAYQAgAGMAbwBwAHkACgBvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkACAAYQBzAHMAbwBjAGkAYQB0AGUAZAAKAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUAIABhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAKAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsAAoAcAB1AGIAbABpAHMAaAAsACAAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvACAAdABoAGUACgBmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlACAAcwBoAGEAbABsAAoAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuACAAcABhAHIAdABpAGMAdQBsAGEAcgAKAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAKAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlACAARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMACgBhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAgAHQAaABlACAAdwBvAHIAZABzACAAIgBCAGkAdABzAHQAcgBlAGEAbQAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkAAoAIgBWAGUAcgBhACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzACAAbwByACAARgBvAG4AdAAKAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAAIgBCAGkAdABzAHQAcgBlAGEAbQAKAFYAZQByAGEAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0ACAAbgBvAAoAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5ACAAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsACAARQBYAFAAUgBFAFMAUwAKAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYAIABNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsAAoARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAgAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsAAoAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMACAAQgBJAFQAUwBUAFIARQBBAE0AIABPAFIAIABUAEgARQAgAEcATgBPAE0ARQAKAEYATwBVAE4ARABBAFQASQBPAE4AIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsACAASQBOAEMATABVAEQASQBOAEcACgBBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAgAEQAQQBNAEEARwBFAFMALAAKAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHACAARgBSAE8ATQAsACAATwBVAFQAIABPAEYACgBUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0AIABPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAKAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlAHMAIABvAGYAIABHAG4AbwBtAGUALAAgAHQAaABlACAARwBuAG8AbQBlAAoARgBvAHUAbgBkAGEAdABpAG8AbgAsACAAYQBuAGQAIABCAGkAdABzAHQAcgBlAGEAbQAgAEkAbgBjAC4ALAAgAHMAaABhAGwAbAAgAG4AbwB0ACAAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAKAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIAIABkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAgAGYAcgBvAG0AIAB0AGgAZQAgAEcAbgBvAG0AZQAgAEYAbwB1AG4AZABhAHQAaQBvAG4AIABvAHIAIABCAGkAdABzAHQAcgBlAGEAbQAKAEkAbgBjAC4ALAAgAHIAZQBzAHAAZQBjAHQAaQB2AGUAbAB5AC4AIABGAG8AcgAgAGYAdQByAHQAaABlAHIAIABpAG4AZgBvAHIAbQBhAHQAaQBvAG4ALAAgAGMAbwBuAHQAYQBjAHQAOgAgAGYAbwBuAHQAcwAgAGEAdAAgAGcAbgBvAG0AZQAgAGQAbwB0AAoAbwByAGcALgAgAAoACgBBAHIAZQB2ACAARgBvAG4AdABzACAAQwBvAHAAeQByAGkAZwBoAHQACgAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAKAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoACgBQAGUAcgBtAGkAcwBzAGkAbwBuACAAaQBzACAAaABlAHIAZQBiAHkAIABnAHIAYQBuAHQAZQBkACwAIABmAHIAZQBlACAAbwBmACAAYwBoAGEAcgBnAGUALAAgAHQAbwAgAGEAbgB5ACAAcABlAHIAcwBvAG4AIABvAGIAdABhAGkAbgBpAG4AZwAKAGEAIABjAG8AcAB5ACAAbwBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAGMAYwBvAG0AcABhAG4AeQBpAG4AZwAgAHQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAKAAiAEYAbwBuAHQAcwAiACkAIABhAG4AZAAKAGEAcwBzAG8AYwBpAGEAdABlAGQAIABkAG8AYwB1AG0AZQBuAHQAYQB0AGkAbwBuACAAZgBpAGwAZQBzACAAKAB0AGgAZQAgACIARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAiACkALAAgAHQAbwAgAHIAZQBwAHIAbwBkAHUAYwBlAAoAYQBuAGQAIABkAGkAcwB0AHIAaQBiAHUAdABlACAAdABoAGUAIABtAG8AZABpAGYAaQBjAGEAdABpAG8AbgBzACAAdABvACAAdABoAGUAIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwACgBpAG4AYwBsAHUAZABpAG4AZwAgAHcAaQB0AGgAbwB1AHQAIABsAGkAbQBpAHQAYQB0AGkAbwBuACAAdABoAGUAIAByAGkAZwBoAHQAcwAgAHQAbwAgAHUAcwBlACwAIABjAG8AcAB5ACwAIABtAGUAcgBnAGUALAAgAHAAdQBiAGwAaQBzAGgALAAKAGQAaQBzAHQAcgBpAGIAdQB0AGUALAAgAGEAbgBkAC8AbwByACAAcwBlAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABhAG4AZAAgAHQAbwAgAHAAZQByAG0AaQB0AAoAcABlAHIAcwBvAG4AcwAgAHQAbwAgAHcAaABvAG0AIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABmAHUAcgBuAGkAcwBoAGUAZAAgAHQAbwAgAGQAbwAgAHMAbwAsACAAcwB1AGIAagBlAGMAdAAgAHQAbwAKAHQAaABlACAAZgBvAGwAbABvAHcAaQBuAGcAIABjAG8AbgBkAGkAdABpAG8AbgBzADoACgAKAFQAaABlACAAYQBiAG8AdgBlACAAYwBvAHAAeQByAGkAZwBoAHQAIABhAG4AZAAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbgBvAHQAaQBjAGUAcwAgAGEAbgBkACAAdABoAGkAcwAgAHAAZQByAG0AaQBzAHMAaQBvAG4AIABuAG8AdABpAGMAZQAKAHMAaABhAGwAbAAgAGIAZQAgAGkAbgBjAGwAdQBkAGUAZAAgAGkAbgAgAGEAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUACgB0AHkAcABlAGYAYQBjAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAsACAAYQBsAHQAZQByAGUAZAAsACAAbwByACAAYQBkAGQAZQBkACAAdABvACwAIABhAG4AZAAgAGkAbgAKAHAAYQByAHQAaQBjAHUAbABhAHIAIAB0AGgAZQAgAGQAZQBzAGkAZwBuAHMAIABvAGYAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABpAG4AIAB0AGgAZQAgAEYAbwBuAHQAcwAgAG0AYQB5ACAAYgBlAAoAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABhAGQAZABpAHQAaQBvAG4AYQBsACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAbQBhAHkAIABiAGUAIABhAGQAZABlAGQAIAB0AG8AIAB0AGgAZQAKAEYAbwBuAHQAcwAsACAAbwBuAGwAeQAgAGkAZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQByAGUAIAByAGUAbgBhAG0AZQBkACAAdABvACAAbgBhAG0AZQBzACAAbgBvAHQAIABjAG8AbgB0AGEAaQBuAGkAbgBnACAAZQBpAHQAaABlAHIACgB0AGgAZQAgAHcAbwByAGQAcwAgACIAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIgAgAG8AcgAgAHQAaABlACAAdwBvAHIAZAAgACIAQQByAGUAdgAiAC4ACgAKAFQAaABpAHMAIABMAGkAYwBlAG4AcwBlACAAYgBlAGMAbwBtAGUAcwAgAG4AdQBsAGwAIABhAG4AZAAgAHYAbwBpAGQAIAB0AG8AIAB0AGgAZQAgAGUAeAB0AGUAbgB0ACAAYQBwAHAAbABpAGMAYQBiAGwAZQAgAHQAbwAgAEYAbwBuAHQAcwAKAG8AcgAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AGgAYQB0ACAAaABhAHMAIABiAGUAZQBuACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABpAHMAIABkAGkAcwB0AHIAaQBiAHUAdABlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgAAoAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAEEAcgBlAHYAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0AAoAbgBvACAAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5AAoAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsAAoARQBYAFAAUgBFAFMAUwAgAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYACgBNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsACAARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAKAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsACAAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMAAoAVABBAFYATQBKAE8ATgBHACAAQgBBAEgAIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsAAoASQBOAEMATABVAEQASQBOAEcAIABBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAKAEQAQQBNAEEARwBFAFMALAAgAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHAAoARgBSAE8ATQAsACAATwBVAFQAIABPAEYAIABUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0ACgBPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlACAAbwBmACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIABzAGgAYQBsAGwAIABuAG8AdAAKAGIAZQAgAHUAcwBlAGQAIABpAG4AIABhAGQAdgBlAHIAdABpAHMAaQBuAGcAIABvAHIAIABvAHQAaABlAHIAdwBpAHMAZQAgAHQAbwAgAHAAcgBvAG0AbwB0AGUAIAB0AGgAZQAgAHMAYQBsAGUALAAgAHUAcwBlACAAbwByACAAbwB0AGgAZQByAAoAZABlAGEAbABpAG4AZwBzACAAaQBuACAAdABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB3AGkAdABoAG8AdQB0ACAAcAByAGkAbwByACAAdwByAGkAdAB0AGUAbgAgAGEAdQB0AGgAbwByAGkAegBhAHQAaQBvAG4ACgBmAHIAbwBtACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAdABhAHYAbQBqAG8AbgBnACAAQAAgAGYAcgBlAGUACgAuACAAZgByAC4AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AC8AdwBpAGsAaQAvAGkAbgBkAGUAeAAuAHAAaABwAC8ATABpAGMAZQBuAHMAZQAAAAMAAP/1AAD/fgBaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAgAAv//AAMAAQAAAAwAAAAAAAAAAgADAAEBPwABAUwBVQABAVgBWwABAAA=";

// _shared/assets/great_vibes.ts
var GREAT_VIBES_B64 = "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AAEECQAGACQBlgADAAEECQAIACQBugADAAEECQAJAIwB3gADAAEECQALACICagADAAEECQAMACICagADAAEECQANASICjAADAAEECQAOADYDrgBDAG8AcAB5AHIAaQBnAGgAdAAgADIAMAAxADAAIABUAGgAZQAgAEcAcgBlAGEAdAAgAFYAaQBiAGUAcwAgAFAAcgBvACAAUAByAG8AagBlAGMAdAAgAEEAdQB0AGgAbwByAHMAIAAoAGgAdAB0AHAAcwA6AC8ALwBnAGkAdABoAHUAYgAuAGMAbwBtAC8AZwBvAG8AZwBsAGUAZgBvAG4AdABzAC8AZwByAGUAYQB0AC0AdgBpAGIAZQBzACkARwByAGUAYQB0ACAAVgBpAGIAZQBzAFIAZQBnAHUAbABhAHIAMQAuADEAMAAzADsARwBPAE8ARwA7AEcAcgBlAGEAdABWAGkAYgBlAHMALQBSAGUAZwB1AGwAYQByAEcAcgBlAGEAdAAgAFYAaQBiAGUAcwAgAFIAZQBnAHUAbABhAHIAVgBlAHIAcwBpAG8AbgAgADEALgAxADAAMwA7ACAAdAB0AGYAYQB1AHQAbwBoAGkAbgB0ACAAKAB2ADEALgA4AC4ANAAuADcALQA1AGQANQBiACkARwByAGUAYQB0AFYAaQBiAGUAcwAtAFIAZQBnAHUAbABhAHIAUgBvAGIAZQByAHQAIABFAC4AIABMAGUAdQBzAGMAaABrAGUAUgBvAGIAZQByAHQAIABFAC4AIABMAGUAdQBzAGMAaABrAGUALAAgAFYAaQBrAHQAbwByAGkAeQBhACAARwByAGEAYgBvAHcAcwBrAGEALAAgAFYAaQB2AGkAYQBuAGEAIABNAG8AbgBzAGEAbAB2AGUALAAgAEUAYgBlAG4AIABTAG8AcgBrAGkAbgB3AHcAdwAuAHQAeQBwAGUAcwBlAHQAaQB0AC4AYwBvAG0AVABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABsAGkAYwBlAG4AcwBlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgAFMASQBMACAATwBwAGUAbgAgAEYAbwBuAHQAIABMAGkAYwBlAG4AcwBlACwAIABWAGUAcgBzAGkAbwBuACAAMQAuADEALgAgAFQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAaQBzACAAYQB2AGEAaQBsAGEAYgBsAGUAIAB3AGkAdABoACAAYQAgAEYAQQBRACAAYQB0ADoAIABoAHQAdABwAHMAOgAvAC8AbwBwAGUAbgBmAG8AbgB0AGwAaQBjAGUAbgBzAGUALgBvAHIAZwBoAHQAdABwAHMAOgAvAC8AbwBwAGUAbgBmAG8AbgB0AGwAaQBjAGUAbgBzAGUALgBvAHIAZwAAAAMAAAAAAAD/oQAjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAB//8ADwABAAAADAAAAAAAAAACAAoAAQA9AAEAPwBRAAEAVAB3AAEAeQCtAAEArwCxAAEAswDLAAEAzgDWAAEA2ADyAAEBGgEaAAEBaQFpAAE=";

// _shared/carrier_agreement_variants.ts
var AGREEMENT_VARIANTS = {
  standard: { id: "standard", depositAmount: 500, adminLabel: "Standard \u2013 $500", adminShort: "Standard" },
  v2: { id: "v2", depositAmount: 1e3, adminLabel: "V2 \u2013 $1,000", adminShort: "V2" }
};
function resolveAgreementVariant(raw) {
  return String(raw ?? "").trim().toLowerCase() === "v2" ? "v2" : "standard";
}
function resolveDepositAmount(variant, tier) {
  return tier === "option_new_authority" ? AGREEMENT_VARIANTS[variant].depositAmount : 0;
}
function formatUsd(amount) {
  return `$${Math.max(0, Math.round(amount)).toLocaleString("en-US")}`;
}

// _shared/agreement_doc.ts
var PAGE_W = 595.28;
var PAGE_H = 841.89;
var MARGIN = 42;
var CONTENT_W = PAGE_W - MARGIN * 2;
var FOOTER_Y = 34;
var INK = rgb(0.13, 0.13, 0.14);
var BODY = rgb(0.2, 0.2, 0.22);
var MUTED = rgb(0.42, 0.45, 0.5);
var RULE = rgb(0.11, 0.11, 0.12);
var HAIR = rgb(0.87, 0.88, 0.9);
var BLUE = rgb(0.09, 0.18, 0.71);
var SIGN_BLUE = rgb(0.13, 0.16, 0.42);
var decode = (b64) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};
var txt = (v) => String(v ?? "").replace(/[\u0000-\u001f\t]/g, " ").replace(/\s+/g, " ").trim();
var Doc = class {
  doc;
  fonts;
  page;
  y = 0;
  pageNo = 0;
  totalPages = 3;
  legalName = COMPANY_LEGAL_NAME;
  async init() {
    this.doc = await PDFDocument.create();
    this.doc.registerFontkit(fontkit);
    const [reg, bold, italic, script] = await Promise.all([
      this.doc.embedFont(decode(DEJAVU_SANS_B64), { subset: true }),
      this.doc.embedFont(decode(DEJAVU_SANS_BOLD_B64), { subset: true }),
      this.doc.embedFont(decode(DEJAVU_SANS_OBLIQUE_B64), { subset: true }),
      this.doc.embedFont(decode(GREAT_VIBES_B64), { subset: true })
    ]);
    this.fonts = { reg, bold, italic, script };
    this.doc.setTitle(`${COMPANY_LEGAL_NAME} \u2014 Trucking Service Agreement`);
    this.doc.setAuthor(COMPANY_LEGAL_NAME);
    this.doc.setSubject("Carrier Trucking Service Agreement");
  }
  /** Start a page and paint its footer. */
  newPage(chrome = true) {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pageNo += 1;
    if (chrome) this.footer();
    this.y = PAGE_H - MARGIN;
  }
  footer() {
    const { reg } = this.fonts;
    this.page.drawLine({
      start: { x: MARGIN, y: FOOTER_Y + 12 },
      end: { x: PAGE_W - MARGIN, y: FOOTER_Y + 12 },
      thickness: 0.6,
      color: HAIR
    });
    this.page.drawText(`${this.legalName.replace(/\b\w+/g, (w2) => w2[0] + w2.slice(1).toLowerCase())} \u2014 Trucking Service Agreement`, {
      x: MARGIN,
      y: FOOTER_Y,
      size: 7.6,
      font: reg,
      color: MUTED
    });
    const label = `Page ${this.pageNo} of ${this.totalPages}`;
    const w = reg.widthOfTextAtSize(label, 7.6);
    this.page.drawText(label, { x: PAGE_W - MARGIN - w, y: FOOTER_Y, size: 7.6, font: reg, color: MUTED });
  }
  /** Word-wrapped paragraph; returns the y below the last line. */
  para(text, opts = {}) {
    const size = opts.size ?? 9.2;
    const font = opts.font ?? this.fonts.reg;
    const color = opts.color ?? BODY;
    const leading = opts.leading ?? size * 1.5;
    const width = opts.width ?? CONTENT_W;
    const x = opts.x ?? MARGIN;
    const words = txt(text).split(" ");
    let line = "";
    for (const word of words) {
      const attempt = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(attempt, size) > width && line) {
        this.page.drawText(line, { x, y: this.y, size, font, color });
        this.y -= leading;
        line = word;
      } else {
        line = attempt;
      }
    }
    if (line) {
      this.page.drawText(line, { x, y: this.y, size, font, color });
      this.y -= leading;
    }
    return this.y;
  }
  /** Section heading: bold caps + a rule underneath, exactly like the original. */
  section(title, size = 10.5) {
    this.y -= 4;
    this.page.drawText(title, { x: MARGIN, y: this.y, size, font: this.fonts.bold, color: INK });
    this.y -= 5;
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: PAGE_W - MARGIN, y: this.y },
      thickness: 1.1,
      color: RULE
    });
    this.y -= 12;
  }
  /** Grey label + bold value, used by the carrier-information grid. */
  field(label, value, x, width) {
    const { reg, bold } = this.fonts;
    this.page.drawText(label, { x, y: this.y, size: 9, font: reg, color: MUTED });
    const labelW = reg.widthOfTextAtSize(label, 9);
    this.page.drawText(txt(value) || "\u2014", {
      x: x + Math.min(labelW + 10, width * 0.42),
      y: this.y,
      size: 9,
      font: bold,
      color: INK,
      maxWidth: width * 0.55
    });
  }
  /** Word-wrap across mixed-font segments (bold inline emphasis). */
  paraSegments(segments, opts = {}) {
    const size = opts.size ?? 9.2;
    const color = opts.color ?? INK;
    const leading = opts.leading ?? size * 1.5;
    const width = opts.width ?? CONTENT_W;
    const tokens = [];
    for (const [text, font] of segments) {
      const words = text.split(/\s+/).filter((w) => w !== "");
      for (const w of words) {
        if (tokens.length > 0 && !/^[,.;:)\]}%]/.test(w)) tokens.push([" ", font]);
        tokens.push([w, font]);
      }
    }
    const startX = opts.x ?? MARGIN;
    let x = startX;
    for (const [word, font] of tokens) {
      const w = font.widthOfTextAtSize(word, size);
      const atLineStart = x === startX;
      if (word === " " && atLineStart) continue;
      if (x + w > startX + width && !atLineStart) {
        this.y -= leading;
        x = startX;
        if (word === " ") continue;
      }
      this.page.drawText(word, { x, y: this.y, size, font, color });
      x += w;
    }
    this.y -= leading;
  }
  bullet(text, x = MARGIN + 4) {
    const { reg } = this.fonts;
    this.page.drawCircle({ x: x + 2, y: this.y + 3.2, size: 1.6, color: INK });
    this.para(text, { x: x + 12, width: CONTENT_W - 16 });
  }
  rule(y = this.y, thickness = 0.8, color = HAIR, x = MARGIN, width = CONTENT_W) {
    this.page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness, color });
  }
  /** Handwriting signature centred on a baselined underline. */
  signatureScript(name, x, width, size = 13) {
    const { script } = this.fonts;
    const label = txt(name) || "\u2014";
    const w = Math.min(script.widthOfTextAtSize(label, size), width - 4);
    const scale = w / script.widthOfTextAtSize(label, size);
    this.page.drawText(label, {
      x,
      y: this.y + 1,
      size: size * Math.min(1, scale),
      font: script,
      color: SIGN_BLUE
    });
  }
  async save() {
    return await this.doc.save();
  }
};
var monthDayYear = (d) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
var upper = (s2) => s2.toUpperCase();
async function renderAgreementDocument(input) {
  const variant = input.variant === "v2" ? "v2" : "standard";
  const setupFee = AGREEMENT_VARIANTS[variant].depositAmount;
  const d = new Doc();
  await d.init();
  const { reg, bold } = d.fonts;
  const company = COMPANY_LEGAL_NAME;
  const dateLong = monthDayYear(input.executedAt);
  d.newPage();
  const headTop = d.y;
  d.page.drawText(company, { x: MARGIN, y: headTop - 2, size: 17, font: reg, color: INK });
  d.page.drawText("TRUCKING SERVICE AGREEMENT", { x: MARGIN, y: headTop - 20, size: 10.5, font: bold, color: INK });
  const rightX = PAGE_W - MARGIN;
  const right = (text, y, size, font, color = MUTED) => {
    const w = font.widthOfTextAtSize(text, size);
    d.page.drawText(text, { x: rightX - w, y, size, font, color });
  };
  right(`MC #: ${COMPANY_MC} | DOT #: ${COMPANY_USDOT}`, headTop - 2, 8.2, bold, INK);
  right(upper(COMPANY_ADDRESS), headTop - 13, 8.2, reg);
  right("Email: onboarding@unitedworldexpressinc.com", headTop - 24, 8.2, reg);
  d.y = headTop - 38;
  d.rule(d.y, 1.4, RULE);
  d.y -= 20;
  d.paraSegments(
    [
      ["This Agreement is made and entered into on ", reg],
      [dateLong, bold],
      [", by and between ", reg],
      [company.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()), bold],
      [" and the Carrier specified below.", reg]
    ],
    { size: 9.2, leading: 15 }
  );
  d.y -= 6;
  d.section("1. CARRIER INFORMATION");
  const colW = CONTENT_W / 2 - 8;
  const rightColX = MARGIN + CONTENT_W / 2 + 4;
  const row = (l1, v1, l2, v2) => {
    d.field(`${l1}:`, v1, MARGIN, colW);
    if (l2) d.field(`${l2}:`, v2, rightColX, colW);
    d.y -= 15;
  };
  row("Carrier Full Name", input.carrierName, "Driving License No", input.licenseNumber);
  row("Company Name", input.companyName, "Phone Number", input.phone);
  row("MC Number", input.carrierMc, "Email Address", input.email);
  row("DOT Number", input.carrierDot, "", "");
  d.y -= 4;
  d.section("2. PURPOSE OF AGREEMENT & SELECTED SERVICES");
  d.para(
    "This Agreement outlines the terms and conditions under which the Company provides setup and logistics services to the Client, including:",
    { size: 9.2 }
  );
  d.y -= 2;
  for (const item of [
    "Dedicated freight lanes & dispatch assistance",
    "Trailer rental & TWIC card application support",
    "Commercial insurance setup & factoring registration",
    "Access to high-paying loads through partnered shippers including Amazon & government contracts"
  ]) {
    d.bullet(item);
    d.y -= 1;
  }
  d.y -= 10;
  {
    const cols = [CONTENT_W * 0.34, CONTENT_W * 0.24, CONTENT_W * 0.42];
    const xs = [MARGIN, MARGIN + cols[0], MARGIN + cols[0] + cols[1]];
    const headH = 20;
    const rowH = 40;
    const top = d.y - 4;
    d.page.drawRectangle({
      x: MARGIN,
      y: top - headH,
      width: CONTENT_W,
      height: headH,
      color: rgb(0.975, 0.978, 0.982),
      borderColor: HAIR,
      borderWidth: 0.6
    });
    ["Selected Setup Option / Service", "Fee", "Terms"].forEach(
      (h, i) => d.page.drawText(h, { x: xs[i] + 6, y: top - headH + 6.5, size: 8.6, font: bold, color: INK })
    );
    d.page.drawLine({ start: { x: MARGIN, y: top - headH }, end: { x: MARGIN + CONTENT_W, y: top - headH }, thickness: 0.9, color: RULE });
    const bodyTop = top - headH;
    const bodyBottom = bodyTop - rowH;
    d.page.drawRectangle({ x: MARGIN, y: bodyBottom, width: CONTENT_W, height: rowH, borderColor: HAIR, borderWidth: 0.6 });
    for (let i = 1; i < 3; i++) {
      d.page.drawLine({ start: { x: xs[i], y: bodyBottom }, end: { x: xs[i], y: bodyTop }, thickness: 0.6, color: HAIR });
    }
    const established = input.tier !== "option_new_authority";
    const money = input.depositAmount.toLocaleString("en-US");
    const fee = established ? "$0 (No Deposit)" : `$${money} (Refundable)`;
    const terms = established ? "No security deposit required based on verified operating history and compliance record." : `A refundable $${money} deposit applies; it is returned after the first 3 completed deliveries.`;
    const optionTitle = established ? "Established Carrier Setup" : "New Authority Setup";
    const optionSub = established ? "(2+ Years Operating History)" : "(Under 2 Years / New MC)";
    d.page.drawText(optionTitle, { x: xs[0] + 6, y: bodyTop - 15, size: 8.7, font: bold, color: INK });
    d.page.drawText(optionSub, { x: xs[0] + 6, y: bodyTop - 26, size: 7.5, font: reg, color: MUTED });
    let feeSize = 8.7;
    while (feeSize > 6.5 && bold.widthOfTextAtSize(fee, feeSize) > cols[1] - 12) feeSize -= 0.2;
    d.page.drawText(fee, { x: xs[1] + 6, y: bodyTop - 15, size: feeSize, font: bold, color: INK });
    {
      const saved = d.y;
      const savedX = d.page;
      d.y = bodyTop - 13;
      const words = txt(terms).split(" ");
      let line = "";
      let x = xs[2] + 6;
      for (const word of words) {
        const attempt = line ? `${line} ${word}` : word;
        if (reg.widthOfTextAtSize(attempt, 8) > cols[2] - 12 && line) {
          d.page.drawText(line, { x, y: d.y, size: 8, font: reg, color: BODY });
          d.y -= 10.5;
          line = word;
        } else {
          line = attempt;
        }
      }
      if (line) d.page.drawText(line, { x, y: d.y, size: 8, font: reg, color: BODY });
      d.y = saved;
      void savedX;
    }
    d.y = bodyBottom - 18;
  }
  {
    const half = CONTENT_W / 2 - 10;
    const leftX = MARGIN;
    const rightX2 = MARGIN + CONTENT_W / 2 + 6;
    const startY = d.y;
    let yl = startY;
    let yr = startY;
    d.page.drawText("3. PAYMENT TERMS", { x: leftX, y: yl, size: 9.6, font: bold, color: INK });
    d.page.drawText("4. REFUND POLICY", { x: rightX2, y: yr, size: 9.6, font: bold, color: INK });
    yl -= 13;
    yr -= 13;
    d.page.drawText(`Selected Method: ${txt(input.paymentMethod) || "\u2014"}`, { x: leftX, y: yl, size: 8.8, font: bold, color: INK });
    yl -= 12;
    const bullets = [
      "Payment is due prior to service activation.",
      "Payments may be processed via third-party accounts to enable same-day service.",
      "A digital receipt will be issued upon payment."
    ];
    for (const b of bullets) {
      d.page.drawCircle({ x: leftX + 2, y: yl + 3, size: 1.4, color: INK });
      d.y = yl;
      yl = d.para(b, { size: 8.3, width: half - 12, x: leftX + 10, leading: 11 });
    }
    const feeLabel = `$${setupFee.toLocaleString("en-US")}`;
    const refund = [
      { lead: `The ${feeLabel} dedicated lane setup fee is refundable after the Client completes their first 3 successful deliveries arranged by ${company}.`, bold: `${feeLabel} dedicated lane setup fee` },
      { lead: "Other service fees are non-refundable once service begins due to time-sensitive administrative work.", bold: "non-refundable" },
      { lead: "Refunds are issued via original payment method within 5\u20137 business days.", bold: "" }
    ];
    for (const item of refund) {
      d.page.drawCircle({ x: rightX2 + 2, y: yr + 3, size: 1.4, color: INK });
      d.y = yr;
      const parts = item.bold ? item.lead.split(item.bold) : [item.lead];
      d.y = yr;
      const segs = [];
      if (parts.length === 2) {
        if (parts[0]) segs.push([parts[0], reg]);
        segs.push([item.bold, bold]);
        if (parts[1]) segs.push([parts[1], reg]);
      } else {
        segs.push([item.lead, reg]);
      }
      d.paraSegments(segs, { size: 8.3, leading: 11, width: half - 12, x: rightX2 + 10 });
      yr = d.y;
    }
    d.y = Math.min(yl, yr) - 6;
  }
  d.newPage();
  d.section("5. TERMS & LEGAL PROVISIONS", 10);
  const clauses = [
    [
      "Client Responsibilities:",
      "The Client agrees to provide accurate legal business/driver info; maintain active authority (MC/DOT) and valid insurance (unless Company is assisting with setup); communicate professionally; and refrain from fraud, chargebacks, or misrepresentation."
    ],
    [
      "No Employer-Employee Relationship:",
      "This Agreement does not create an employment relationship. The Client is an independent carrier and assumes all responsibility for tax, insurance, regulatory compliance, and FMCSA obligations."
    ],
    [
      "Limitation of Liability:",
      `${company} is not liable for loss of income due to delays, market rates, or missed loads; legal/regulatory penalties due to false information provided by Client; or broker cancellations and third-party payment delays.`
    ],
    [
      "Term & Termination:",
      "Effective upon payment and remains active until service completion. Either party may terminate in writing at any time. Refund terms apply per Section 4."
    ],
    [
      "Entire Agreement:",
      "Contains the entire understanding between both parties and supersedes all prior written or oral agreements."
    ]
  ];
  for (const [lead, rest] of clauses) {
    const size = 9.1;
    const leading = 13.2;
    const leadW = bold.widthOfTextAtSize(lead, size);
    d.page.drawText(lead, { x: MARGIN, y: d.y, size, font: bold, color: INK });
    const words = txt(rest).split(" ");
    let x = MARGIN + leadW + 4;
    let line = "";
    for (const word of words) {
      const attempt = line ? `${line} ${word}` : word;
      if (x + reg.widthOfTextAtSize(attempt, size) > MARGIN + CONTENT_W && line) {
        d.page.drawText(line, { x, y: d.y, size, font: reg, color: BODY });
        d.y -= leading;
        x = MARGIN;
        line = word;
      } else {
        line = attempt;
      }
    }
    if (line) {
      d.page.drawText(line, { x, y: d.y, size, font: reg, color: BODY });
      d.y -= leading;
    }
    d.y -= 7;
  }
  d.y -= 22;
  const blockY = d.y;
  const blockW = CONTENT_W / 2 - 12;
  const rightBlockX = MARGIN + CONTENT_W / 2 + 8;
  d.page.drawText("CARRIER SIGN-OFF", { x: MARGIN, y: blockY, size: 9.6, font: bold, color: INK });
  d.page.drawText("SERVICE PROVIDER", { x: rightBlockX, y: blockY, size: 9.6, font: bold, color: INK });
  const lineItem = (x, y, label, value, opts = {}) => {
    const size = 8.8;
    d.page.drawText(label, { x, y, size, font: reg, color: MUTED });
    const lw = reg.widthOfTextAtSize(label, size);
    if (opts.script) {
      const vx = x + lw + 6;
      d.y = y;
      d.signatureScript(value, vx, blockW - lw - 6, 12.5);
      const vw = Math.min(d.fonts.script.widthOfTextAtSize(txt(value) || "\u2014", 12.5), blockW - lw - 6);
      d.page.drawLine({ start: { x: vx, y: y - 3 }, end: { x: vx + Math.max(vw, 60) + 2, y: y - 3 }, thickness: 0.7, color: MUTED });
    } else {
      d.page.drawText(txt(value) || "\u2014", { x: x + lw + 6, y, size, font: bold, color: INK });
    }
  };
  let yLeft = blockY - 16;
  lineItem(MARGIN, yLeft, "Signature:", input.signature || input.carrierName, { script: true });
  yLeft -= 16;
  lineItem(MARGIN, yLeft, "Print Name:", input.printName || input.carrierName);
  yLeft -= 16;
  lineItem(MARGIN, yLeft, "Date:", dateLong);
  let yRight = blockY - 16;
  lineItem(rightBlockX, yRight, "Company:", company);
  yRight -= 16;
  lineItem(rightBlockX, yRight, "Representative:", "Authorized Signatory");
  yRight -= 16;
  lineItem(rightBlockX, yRight, "Signature:", company.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()), { script: true });
  yRight -= 16;
  lineItem(rightBlockX, yRight, "Date:", dateLong);
  d.y = Math.min(yLeft, yRight) - 26;
  d.para(
    "Executed electronically under the U.S. ESIGN Act (15 U.S.C. \xA7 7001). A digital record of this signature, the submission time and the submitting IP address is retained by the Company.",
    { size: 7.8, color: MUTED, leading: 11 }
  );
  d.newPage();
  const boxTop = d.y - 4;
  let boxBottom = FOOTER_Y + 34;
  const innerX = MARGIN + 8;
  let y3 = boxTop - 24;
  const sealX = innerX + 14;
  const sealY = y3 - 6;
  d.page.drawCircle({ x: sealX, y: sealY, size: 13, color: BLUE });
  d.page.drawCircle({ x: sealX, y: sealY, size: 6.5, color: rgb(1, 1, 1) });
  d.page.drawCircle({ x: sealX, y: sealY, size: 4.6, color: BLUE });
  d.page.drawRectangle({ x: sealX - 13, y: sealY - 1.6, width: 13, height: 3.2, color: BLUE });
  d.page.drawText("U.S. Department of Transportation", { x: innerX + 38, y: y3, size: 11.5, font: bold, color: INK });
  d.page.drawText("Federal Motor Carrier Safety Administration", { x: innerX + 38, y: y3 - 13, size: 8.6, font: reg, color: BODY });
  const rx = PAGE_W - MARGIN - 22;
  const rline = (t, y, size, font, color = MUTED) => {
    const w = font.widthOfTextAtSize(t, size);
    d.page.drawText(t, { x: rx - w, y, size, font, color });
  };
  rline("1200 New Jersey Ave., S.E.", y3 + 6, 7.8, reg);
  rline("Washington, DC 20590", y3 - 3, 7.8, reg);
  rline("SERVICE DATE", y3 - 13, 8.2, bold, INK);
  rline(dateLong, y3 - 22, 8.2, bold, INK);
  y3 -= 62;
  const centered = (text, size, font, color, gap) => {
    const w = font.widthOfTextAtSize(text, size);
    d.page.drawText(text, { x: (PAGE_W - w) / 2, y: y3, size, font, color });
    y3 -= gap;
  };
  centered("CERTIFICATE", 19, reg, INK, 34);
  centered(COMPANY_MC, 14, bold, INK, 18);
  centered(`U.S. DOT No. ${COMPANY_USDOT}`, 10, reg, BODY, 22);
  centered(company, 14, reg, INK, 20);
  centered(`Address: ${upper(COMPANY_ADDRESS)}`, 8.8, reg, MUTED, 30);
  d.y = y3;
  d.para(
    "This License is evidence of the applicant's authority to engage in operations, in interstate or foreign commerce, as a broker, arranging for transportation of freight (except household goods) by Motor Vehicle.",
    { size: 9.1, leading: 13.4 }
  );
  d.y -= 6;
  d.para(
    "This authority will be effective as long as the broker maintains insurance coverage for the protection of the public (49 CFR 387) and the designation of agents upon whom process may be served (49 CFR 366). The applicant shall also render reasonably continuous and adequate service to the public. Failure to maintain compliance will constitute sufficient grounds for revocation of this authority.",
    { size: 9.1, leading: 13.4 }
  );
  d.y -= 26;
  {
    const sig = "Jeffrey L. Secrist";
    const w = d.fonts.script.widthOfTextAtSize(sig, 15);
    d.page.drawText(sig, { x: (PAGE_W - w) / 2, y: d.y, size: 15, font: d.fonts.script, color: SIGN_BLUE });
    d.y -= 22;
    const chief = "Jeffrey L. Secrist, Chief";
    const cw = bold.widthOfTextAtSize(chief, 10);
    d.page.drawText(chief, { x: (PAGE_W - cw) / 2, y: d.y, size: 10, font: bold, color: INK });
    d.y -= 13;
    const div = "Information Technology Operations Division";
    const dw = reg.widthOfTextAtSize(div, 8.4);
    d.page.drawText(div, { x: (PAGE_W - dw) / 2, y: d.y, size: 8.4, font: reg, color: MUTED });
    d.y -= 26;
  }
  {
    const noteTop = d.y;
    const noteW = CONTENT_W - 40;
    const noteX = MARGIN + 20;
    let y = noteTop - 16;
    d.page.drawText("NOTE:", { x: noteX + 10, y, size: 8.6, font: bold, color: INK });
    y -= 12;
    const words = txt(
      "Willful and persistent noncompliance with applicable safety fitness regulations as evidenced by a DOT safety fitness rating of Unsatisfactory or by other indicators, could result in a proceeding requiring the holder of this certificate or permit to show cause why this authority should not be suspended or revoked."
    ).split(" ");
    let line = "";
    let lineY = y;
    for (const word of words) {
      const attempt = line ? `${line} ${word}` : word;
      if (reg.widthOfTextAtSize(attempt, 7.9) > noteW - 20) {
        d.page.drawText(line, { x: noteX + 10, y: lineY, size: 7.9, font: reg, color: BODY });
        lineY -= 10.5;
        line = word;
      } else {
        line = attempt;
      }
    }
    if (line) {
      d.page.drawText(line, { x: noteX + 10, y: lineY, size: 7.9, font: reg, color: BODY });
      lineY -= 10.5;
    }
    d.page.drawRectangle({
      x: noteX,
      y: lineY + 2,
      width: noteW,
      height: noteTop - lineY - 4,
      borderColor: HAIR,
      borderWidth: 0.8
    });
    boxBottom = lineY - 14;
  }
  d.page.drawRectangle({
    x: MARGIN - 8,
    y: boxBottom,
    width: CONTENT_W + 16,
    height: boxTop - boxBottom,
    borderColor: rgb(0.32, 0.36, 0.45),
    borderWidth: 1.1
  });
  const bytes = await d.save();
  return { bytes, pageCount: d.pageNo };
}

// _shared/agreement_email_doc.ts
var esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var OWNER_HEADING = "New Carrier Agreement Executed";
function agreementOwnerSubject(carrierName) {
  return `${OWNER_HEADING} \u2013 ${String(carrierName ?? "").trim()}`;
}
function agreementClientSubject() {
  return "Your Executed Carrier Agreement \u2013 United World Express";
}
function buildAgreementOwnerEmail(details) {
  const rows = [
    ["Carrier Name", details.carrierName],
    ["Company", details.companyName],
    ["MC Number", details.carrierMc],
    ["DOT Number", details.carrierDot],
    ["Phone", details.phone],
    ["Email", details.email],
    ["Payment Method", details.paymentMethod],
    ["Execution Date", details.executedAtLong]
  ];
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(OWNER_HEADING)}</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;">
  <div style="padding:22px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:26px;color:#111111;">
    <h1 style="margin:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:24px;line-height:32px;font-weight:bold;color:#111111;">${esc(OWNER_HEADING)}</h1>
${rows.map(
    ([label, value]) => `    <p style="margin:0 0 13px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:26px;color:#111111;"><strong>${esc(label)}:</strong> ${esc(value || "\u2014")}</p>`
  ).join("\n")}
  </div>
</body>
</html>`;
  const text = [
    OWNER_HEADING,
    "",
    ...rows.map(([label, value]) => `${label}: ${value || "\u2014"}`)
  ].join("\n");
  return { subject: agreementOwnerSubject(details.carrierName), html, text };
}
function buildAgreementClientEmail(details, brand) {
  const subject = agreementClientSubject();
  const p = (html2) => `<p style="margin:0 0 14px;font-size:14px;line-height:22px;color:#111111;">${html2}</p>`;
  const inner = [
    p(`Dear ${esc(details.carrierName)},`),
    p(`Thank you for submitting your Trucking Service Agreement with ${esc(brand.legalName)}.`),
    p("Your agreement has been executed and is attached to this email for your records."),
    `<p style="margin:18px 0 8px;font-size:14px;line-height:22px;color:#111111;"><strong>Agreement Summary:</strong></p>
         <ul style="margin:0 0 18px;padding-left:20px;font-size:14px;line-height:24px;color:#111111;">
           <li>Carrier Name: ${esc(details.carrierName)}</li>
           <li>Company Name: ${esc(details.companyName || "\u2014")}</li>
           <li>MC Number: ${esc(details.carrierMc || "\u2014")}</li>
           <li>DOT Number: ${esc(details.carrierDot || "\u2014")}</li>
           <li>Selected Option: ${esc(details.selectedOption || "\u2014")}</li>
           <li>Date: ${esc(details.executedAtLong)}</li>
         </ul>`,
    p(
      `If you have any questions, contact our Las Vegas office at ${esc(brand.phonePrimary)}${brand.onboardingEmail ? ` or email ${esc(brand.onboardingEmail)}` : ""}.`
    ),
    p(
      `Best regards,<br />${esc(brand.legalName)}<br />${esc(brand.address)}<br />${esc(brand.authorityLine)}<br />${esc(
        brand.phonesLine || brand.phonePrimary
      )}`
    )
  ].join("\n");
  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
  <html lang="en" xmlns="http://www.w3.org/1999/xhtml">
  <head><meta charset="utf-8"><title>${esc(subject)}</title></head>
  <body style="margin:0;padding:0;background-color:#ffffff;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <tr><td bgcolor="#000000" style="background-color:#000000;padding:26px 32px;text-align:center;">
          <div style="font-size:24px;line-height:30px;font-weight:bold;color:#ffffff;">${esc(brand.legalName)}</div>
          <div style="font-size:12px;line-height:18px;color:#d4d4d4;padding-top:6px;">${esc(brand.authorityLine)}</div>
        </td></tr>
        <tr><td style="padding:28px 32px;border:1px solid #e5e5e5;border-top:0;">${inner}</td></tr>
        <tr><td style="border-top:1px solid #e5e5e5;padding:16px 32px;font-size:11px;line-height:18px;color:#6b7280;">
          <div style="font-weight:bold;color:#111111;">${esc(brand.legalName)}</div>
          <div>${esc(brand.address)}</div>
          <div>${esc(brand.authorityLine)}${brand.phonePrimary ? ` \xB7 ${esc(brand.phonePrimary)}` : ""}</div>
          ${brand.onboardingEmail ? `<div><strong style="color:#374151;">Onboarding:</strong> ${esc(brand.onboardingEmail)}</div>` : ""}
        </td></tr>
      </table>
    </td></tr>
  </table>
  </body>
  </html>`;
  const text = [
    `Dear ${details.carrierName},`,
    "",
    `Thank you for submitting your Trucking Service Agreement with ${brand.legalName}.`,
    "Your agreement has been executed and attached to this email for your records.",
    "",
    "Agreement Summary:",
    `- Carrier Name: ${details.carrierName}`,
    `- Company Name: ${details.companyName || "\u2014"}`,
    `- MC Number: ${details.carrierMc || "\u2014"}`,
    `- DOT Number: ${details.carrierDot || "\u2014"}`,
    `- Selected Option: ${details.selectedOption || "\u2014"}`,
    `- Date: ${details.executedAtLong}`,
    "",
    `Best regards,`,
    brand.legalName,
    brand.address,
    brand.authorityLine,
    brand.phonePrimary
  ].join("\n");
  return { subject, html, text };
}

// carrier-agreement-submit/index.ts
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
var EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
var CTRL_RE = /[\u0000-\u001f\u007f]/g;
var s = (v, max = 200) => String(v ?? "").replace(CTRL_RE, " ").trim().slice(0, max);
var pdfSafe = (v) => v.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, " ").replace(/\s+/g, " ").trim();
var PAGE_W2 = 612;
var MARGIN2 = 54;
var CONTENT_W2 = PAGE_W2 - MARGIN2 * 2;
var INK2 = rgb2(0.09, 0.09, 0.1);
var MUTED2 = rgb2(0.42, 0.45, 0.5);
var RULE2 = rgb2(0.8, 0.8, 0.82);
var PANEL = rgb2(0.965, 0.965, 0.97);
async function renderAgreementPdf(sub, company) {
  void company;
  const { bytes } = await renderAgreementDocument({
    carrierName: sub.carrierName,
    companyName: sub.companyName,
    licenseNumber: sub.licenseNumber,
    phone: sub.phone,
    carrierMc: sub.carrierMc,
    email: sub.email,
    carrierDot: sub.carrierDot,
    paymentMethod: sub.paymentMethod,
    executedAt: sub.executedAt,
    tier: sub.tier,
    depositAmount: sub.depositAmount,
    signature: sub.signature || sub.carrierName,
    printName: sub.printName || sub.carrierName,
    services: sub.services,
    variant: sub.variant
  });
  return bytes;
}
var sanitizeFilename = (name) => pdfSafe(name).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "Carrier";
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = clientIp(req);
  if (!await withinRateLimit(ip)) {
    return json({ error: "Too many attempts. Please wait a minute and try again." }, 429);
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be JSON." }, 400);
  }
  if (s(body.dispatchCompany, 200) !== "") {
    return json({ ok: true });
  }
  const carrierName = s(body.carrierName, 120);
  const email = s(body.email, 254).toLowerCase();
  const signature = s(body.signature, 120);
  const printName = s(body.printName, 120);
  if (carrierName.length < 2) return json({ error: "Carrier name is required." }, 400);
  if (!EMAIL_RE.test(email)) return json({ error: "A valid email address is required." }, 400);
  if (signature.length < 2) return json({ error: "Please type your full name to sign." }, 400);
  if (printName.length < 2) return json({ error: "Print legal name is required." }, 400);
  const tier = body.tier === "option_new_authority" ? "option_new_authority" : "option_established";
  const variant = resolveAgreementVariant(body.variant);
  const depositAmount = resolveDepositAmount(variant, tier);
  const services = Array.isArray(body.services) ? body.services.map((v) => s(v, 200)).filter((v) => v.length > 0).slice(0, 12) : [];
  const submission = {
    carrierName,
    companyName: s(body.companyName, 160),
    carrierMc: s(body.carrierMc, 60),
    carrierDot: s(body.carrierDot, 60),
    licenseNumber: s(body.licenseNumber, 80),
    truckNumber: s(body.truckNumber, 60),
    phone: s(body.phone, 60),
    email,
    signature,
    printName,
    tier,
    variant,
    depositAmount,
    services,
    paymentMethod: s(body.paymentMethod, 120) || "Factoring",
    executedAt: /* @__PURE__ */ new Date()
  };
  let admin;
  try {
    admin = serviceClient();
  } catch (err) {
    return json({ error: err.message }, 500);
  }
  const dbStarted = Date.now();
  const { data: recordRow, error: recordError } = await admin.from("carrier_agreement_submissions").insert({
    executed_at: submission.executedAt.toISOString(),
    agreement_variant: variant,
    deposit_amount: depositAmount,
    tier,
    carrier_name: carrierName,
    company_name: submission.companyName || null,
    carrier_mc: submission.carrierMc || null,
    carrier_dot: submission.carrierDot || null,
    license_number: submission.licenseNumber || null,
    truck_number: submission.truckNumber || null,
    phone: submission.phone || null,
    email,
    payment_method: submission.paymentMethod,
    services: submission.services,
    signature,
    print_name: printName,
    pdf_path: null,
    pdf_filename: null,
    email_status: "queued",
    submitted_ip: clientIp(req)
  }).select("id").single();
  if (recordError) console.error("carrier-agreement-submit record insert failed:", recordError.message);
  const submissionId = recordRow?.id ?? null;
  const dbMs = Date.now() - dbStarted;
  const filename = `United_World_Express_Inc_Trucking_Agreement_${sanitizeFilename(carrierName)}_${Math.floor(Date.now() / 1e3)}.pdf`;
  const pdfPath = `carrier-agreements/${filename}`;
  const finishInBackground = async () => {
    const started = Date.now();
    const company = await loadCompanyProfile(admin);
    const esc2 = escapeHtml;
    const selectedOption = tier === "option_new_authority" ? `New-Limited Operating History \u2013 ${formatUsd(depositAmount)} refundable deposit` : "Established Carrier \u2013 No Deposit";
    const executedAtLong = submission.executedAt.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "America/Chicago"
    });
    const brand = {
      legalName: company.legalName || COMPANY_LEGAL_NAME,
      address: COMPANY_ADDRESS,
      authorityLine: AUTHORITY_LINE,
      phonePrimary: company.emailPhone1 || COMPANY_PHONE_PRIMARY,
      phonesLine: COMPANY_PHONES_LINE,
      onboardingEmail: company.emailOnboarding || INSURANCE_OWNER_EMAIL
    };
    const emailDetails = {
      carrierName,
      companyName: submission.companyName,
      carrierMc: submission.carrierMc,
      carrierDot: submission.carrierDot,
      phone: submission.phone,
      email,
      paymentMethod: submission.paymentMethod,
      executedAtLong,
      selectedOption
    };
    const clientMail = buildAgreementClientEmail(emailDetails, brand);
    const ownerMail = buildAgreementOwnerEmail(emailDetails);
    let pdfBytes;
    const pdfStarted = Date.now();
    try {
      pdfBytes = await renderAgreementPdf(submission, company);
    } catch (err) {
      console.error("carrier-agreement-submit render failed", err);
      if (submissionId) await admin.from("carrier_agreement_submissions").update({ email_status: "failed" }).eq("id", submissionId);
      return;
    }
    const pdfMs = Date.now() - pdfStarted;
    const uploadStarted = Date.now();
    const { error: uploadError } = await admin.storage.from("documents").upload(pdfPath, pdfBytes, {
      contentType: "application/pdf",
      upsert: true
    });
    if (uploadError) console.error("carrier-agreement-submit storage upload failed (email still sent):", uploadError.message);
    const uploadMs = Date.now() - uploadStarted;
    const storedPath = uploadError ? null : pdfPath;
    if (submissionId) {
      await admin.from("carrier_agreement_submissions").update({ pdf_path: storedPath, pdf_filename: filename, email_status: "sent" }).eq("id", submissionId);
    }
    const attachment = { filename, contentBase64: bytesToBase64(pdfBytes), contentType: "application/pdf" };
    const timing = { pdf_ms: pdfMs, upload_ms: uploadMs, db_ms: dbMs };
    const ownerMailbox = ownerCopyFor("onboarding", company);
    const outcomes = await runEmailJobsSequentially([
      {
        admin,
        type: "agreement_email",
        relatedId: submissionId,
        relatedType: "carrier_agreement",
        recipient: email,
        variant: "executed",
        actor: null,
        flow: "onboarding",
        profile: company,
        timing,
        meta: {
          carrier: carrierName,
          company: submission.companyName,
          filename,
          pdf_path: storedPath,
          tier,
          variant,
          deposit_amount: depositAmount,
          payment: submission.paymentMethod,
          submission_id: submissionId
        },
        buildMessage: async () => ({
          to: [email],
          subject: clientMail.subject,
          html: clientMail.html,
          text: clientMail.text,
          attachments: [attachment]
        })
      },
      {
        admin,
        type: "agreement_email",
        relatedId: submissionId,
        relatedType: "carrier_agreement",
        recipient: ownerMailbox,
        variant: "onboarding_copy",
        actor: null,
        flow: "notifications",
        profile: company,
        timing,
        meta: {
          carrier: carrierName,
          company: submission.companyName,
          filename,
          pdf_path: storedPath,
          tier,
          variant,
          deposit_amount: depositAmount,
          payment: submission.paymentMethod,
          submission_id: submissionId
        },
        buildMessage: async () => ({
          to: [ownerMailbox],
          subject: ownerMail.subject,
          html: ownerMail.html,
          text: ownerMail.text,
          replyTo: email,
          attachments: [attachment]
        })
      }
    ]);
    const emailStatus = outcomes.every((o) => o.kind === "sent" || o.kind === "duplicate") ? "sent" : outcomes.some((o) => o.kind === "missing_secret") ? "missing_secret" : "failed";
    if (submissionId) await admin.from("carrier_agreement_submissions").update({ email_status: emailStatus }).eq("id", submissionId);
    console.log(
      `carrier-agreement-submit background done in ${Date.now() - started}ms (db ${dbMs}ms, pdf ${pdfMs}ms, upload ${uploadMs}ms, recipients ${outcomes.length})`
    );
  };
  const edgeRuntime = globalThis.EdgeRuntime;
  if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(finishInBackground());
  else await finishInBackground();
  return json({
    ok: true,
    email: "queued",
    variant,
    deposit_amount: depositAmount,
    submission_id: submissionId,
    response_ms: Date.now() - dbStarted,
    ...recordError ? { record_warning: "submission_not_recorded" } : {}
  });
});
