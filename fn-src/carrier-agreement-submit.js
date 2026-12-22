// kh-supabase/functions/carrier-agreement-submit/index.ts
var {  rgb: rgb2  } = globalThis.__deps["npm:pdf-lib@1.17.1"]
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

// kh-supabase/functions/_shared/render_core.ts
function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env configuration");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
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
function ownerCopyFor(flow, profile) {
  return mailboxFor(flow, profile);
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

// kh-supabase/functions/_shared/agreement_doc.ts
var {  PDFDocument, rgb  } = globalThis.__deps["npm:pdf-lib@1.17.1"]
var fontkit = globalThis.__deps["npm:@pdf-lib/fontkit@1.1.1"].default
// kh-supabase/functions/_shared/assets/dejavu_condensed.ts
var DEJAVU_CONDENSED_B64 = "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JyUFKEEDJyUDJiULBSYPAyULAyT+AyP+AyIPAyEBEAUhEgMgZAMf+gMeHQ0FHmQDHQ0DHBFCBRz+Axv6AxpCAxkRQgUZ/gMYZAMXFhkFF/4DFgEQBRYZAxX+AxT+AxP+AxIRQgUS/gMRAi0FEUIDEH0DD2QDDv4DDQwWBQ3+AwwBEAUMFgML/gMKEAMJ/gMIAi0FCP4DBxQDBmQDBAEQBQT+A0AVAwItBQP+AwIBEAUCLQMBEAMA/gMBuAFkhY0BKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrACsrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysdATUAuADLAMsAwQCqAJwBpgC4AGYAAABxAMsAoAKyAIUAdQC4AMMBywGJAi0AywCmAPAA0wCqAIcAywOqBAABSgAzAMsAAADZBQIA9AFUALQAnAE5ARQBOQcGBAAETgS0BFIEuATnBM0ANwRzBM0EYARzATMDogVWBaYFVgU5A8UCEgDJAB8AuAHfAHMAugPpAzMDvAREBA4A3wPNA6oA5QOqBAQAAADLAI8ApAB7ALgAFAFvAH8CewJSAI8AxwXNAJoAmgBvAMsAzQGeAdMA8AC6AYMA1QCYAwQCSACeAdUAwQDLAPYAgwNUAn8AAAMzAmYA0wDHAKQAzQCPAJoAcwQABdUBCgD+AisApAC0AJwAAABiAJwAAAAdAy0F1QXVBdUF8AB/AHsAVACkBrgGFAcjAdMAuADLAKYBwwHsBpMAoADTA1wDcQPbAYUEIwSoBEgAjwE5ARQBOQNgAI8F1QGaBhQHIwZmAXkEYARgBGAEewCcAAACdwRgAaoA6QRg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AG4AcwBDAG8AbgBkAGUAbgBzAGUAZABEAGUAagBhAFYAdQAgAGYAbwBuAHQAcwAgAHQAZQBhAG0AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AEYAbwBuAHQAcwAgAGEAcgBlACAAKABjACkAIABCAGkAdABzAHQAcgBlAGEAbQAgACgAcwBlAGUAIABiAGUAbABvAHcAKQAuACAARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAC4AIABHAGwAeQBwAGgAcwAgAGkAbQBwAG8AcgB0AGUAZAAgAGYAcgBvAG0AIABBAHIAZQB2ACAAZgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAFQAYQB2AG0AagB1AG4AZwAgAEIAYQBoACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAAoACgBCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuACAAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAAaQBzAAoAYQAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbwBmACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnACAAYQAgAGMAbwBwAHkACgBvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkACAAYQBzAHMAbwBjAGkAYQB0AGUAZAAKAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUAIABhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAKAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsAAoAcAB1AGIAbABpAHMAaAAsACAAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvACAAdABoAGUACgBmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlACAAcwBoAGEAbABsAAoAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuACAAcABhAHIAdABpAGMAdQBsAGEAcgAKAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAKAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlACAARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMACgBhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAgAHQAaABlACAAdwBvAHIAZABzACAAIgBCAGkAdABzAHQAcgBlAGEAbQAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkAAoAIgBWAGUAcgBhACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzACAAbwByACAARgBvAG4AdAAKAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAAIgBCAGkAdABzAHQAcgBlAGEAbQAKAFYAZQByAGEAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0ACAAbgBvAAoAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5ACAAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsACAARQBYAFAAUgBFAFMAUwAKAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYAIABNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsAAoARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAgAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsAAoAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMACAAQgBJAFQAUwBUAFIARQBBAE0AIABPAFIAIABUAEgARQAgAEcATgBPAE0ARQAKAEYATwBVAE4ARABBAFQASQBPAE4AIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsACAASQBOAEMATABVAEQASQBOAEcACgBBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAgAEQAQQBNAEEARwBFAFMALAAKAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHACAARgBSAE8ATQAsACAATwBVAFQAIABPAEYACgBUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0AIABPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAKAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlAHMAIABvAGYAIABHAG4AbwBtAGUALAAgAHQAaABlACAARwBuAG8AbQBlAAoARgBvAHUAbgBkAGEAdABpAG8AbgAsACAAYQBuAGQAIABCAGkAdABzAHQAcgBlAGEAbQAgAEkAbgBjAC4ALAAgAHMAaABhAGwAbAAgAG4AbwB0ACAAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAKAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIAIABkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAgAGYAcgBvAG0AIAB0AGgAZQAgAEcAbgBvAG0AZQAgAEYAbwB1AG4AZABhAHQAaQBvAG4AIABvAHIAIABCAGkAdABzAHQAcgBlAGEAbQAKAEkAbgBjAC4ALAAgAHIAZQBzAHAAZQBjAHQAaQB2AGUAbAB5AC4AIABGAG8AcgAgAGYAdQByAHQAaABlAHIAIABpAG4AZgBvAHIAbQBhAHQAaQBvAG4ALAAgAGMAbwBuAHQAYQBjAHQAOgAgAGYAbwBuAHQAcwAgAGEAdAAgAGcAbgBvAG0AZQAgAGQAbwB0AAoAbwByAGcALgAgAAoACgBBAHIAZQB2ACAARgBvAG4AdABzACAAQwBvAHAAeQByAGkAZwBoAHQACgAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAKAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoACgBQAGUAcgBtAGkAcwBzAGkAbwBuACAAaQBzACAAaABlAHIAZQBiAHkAIABnAHIAYQBuAHQAZQBkACwAIABmAHIAZQBlACAAbwBmACAAYwBoAGEAcgBnAGUALAAgAHQAbwAgAGEAbgB5ACAAcABlAHIAcwBvAG4AIABvAGIAdABhAGkAbgBpAG4AZwAKAGEAIABjAG8AcAB5ACAAbwBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAGMAYwBvAG0AcABhAG4AeQBpAG4AZwAgAHQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAKAAiAEYAbwBuAHQAcwAiACkAIABhAG4AZAAKAGEAcwBzAG8AYwBpAGEAdABlAGQAIABkAG8AYwB1AG0AZQBuAHQAYQB0AGkAbwBuACAAZgBpAGwAZQBzACAAKAB0AGgAZQAgACIARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAiACkALAAgAHQAbwAgAHIAZQBwAHIAbwBkAHUAYwBlAAoAYQBuAGQAIABkAGkAcwB0AHIAaQBiAHUAdABlACAAdABoAGUAIABtAG8AZABpAGYAaQBjAGEAdABpAG8AbgBzACAAdABvACAAdABoAGUAIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwACgBpAG4AYwBsAHUAZABpAG4AZwAgAHcAaQB0AGgAbwB1AHQAIABsAGkAbQBpAHQAYQB0AGkAbwBuACAAdABoAGUAIAByAGkAZwBoAHQAcwAgAHQAbwAgAHUAcwBlACwAIABjAG8AcAB5ACwAIABtAGUAcgBnAGUALAAgAHAAdQBiAGwAaQBzAGgALAAKAGQAaQBzAHQAcgBpAGIAdQB0AGUALAAgAGEAbgBkAC8AbwByACAAcwBlAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABhAG4AZAAgAHQAbwAgAHAAZQByAG0AaQB0AAoAcABlAHIAcwBvAG4AcwAgAHQAbwAgAHcAaABvAG0AIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABmAHUAcgBuAGkAcwBoAGUAZAAgAHQAbwAgAGQAbwAgAHMAbwAsACAAcwB1AGIAagBlAGMAdAAgAHQAbwAKAHQAaABlACAAZgBvAGwAbABvAHcAaQBuAGcAIABjAG8AbgBkAGkAdABpAG8AbgBzADoACgAKAFQAaABlACAAYQBiAG8AdgBlACAAYwBvAHAAeQByAGkAZwBoAHQAIABhAG4AZAAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbgBvAHQAaQBjAGUAcwAgAGEAbgBkACAAdABoAGkAcwAgAHAAZQByAG0AaQBzAHMAaQBvAG4AIABuAG8AdABpAGMAZQAKAHMAaABhAGwAbAAgAGIAZQAgAGkAbgBjAGwAdQBkAGUAZAAgAGkAbgAgAGEAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUACgB0AHkAcABlAGYAYQBjAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAsACAAYQBsAHQAZQByAGUAZAAsACAAbwByACAAYQBkAGQAZQBkACAAdABvACwAIABhAG4AZAAgAGkAbgAKAHAAYQByAHQAaQBjAHUAbABhAHIAIAB0AGgAZQAgAGQAZQBzAGkAZwBuAHMAIABvAGYAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABpAG4AIAB0AGgAZQAgAEYAbwBuAHQAcwAgAG0AYQB5ACAAYgBlAAoAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABhAGQAZABpAHQAaQBvAG4AYQBsACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAbQBhAHkAIABiAGUAIABhAGQAZABlAGQAIAB0AG8AIAB0AGgAZQAKAEYAbwBuAHQAcwAsACAAbwBuAGwAeQAgAGkAZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQByAGUAIAByAGUAbgBhAG0AZQBkACAAdABvACAAbgBhAG0AZQBzACAAbgBvAHQAIABjAG8AbgB0AGEAaQBuAGkAbgBnACAAZQBpAHQAaABlAHIACgB0AGgAZQAgAHcAbwByAGQAcwAgACIAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIgAgAG8AcgAgAHQAaABlACAAdwBvAHIAZAAgACIAQQByAGUAdgAiAC4ACgAKAFQAaABpAHMAIABMAGkAYwBlAG4AcwBlACAAYgBlAGMAbwBtAGUAcwAgAG4AdQBsAGwAIABhAG4AZAAgAHYAbwBpAGQAIAB0AG8AIAB0AGgAZQAgAGUAeAB0AGUAbgB0ACAAYQBwAHAAbABpAGMAYQBiAGwAZQAgAHQAbwAgAEYAbwBuAHQAcwAKAG8AcgAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AGgAYQB0ACAAaABhAHMAIABiAGUAZQBuACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABpAHMAIABkAGkAcwB0AHIAaQBiAHUAdABlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgAAoAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAEEAcgBlAHYAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0AAoAbgBvACAAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5AAoAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsAAoARQBYAFAAUgBFAFMAUwAgAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYACgBNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsACAARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAKAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsACAAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMAAoAVABBAFYATQBKAE8ATgBHACAAQgBBAEgAIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsAAoASQBOAEMATABVAEQASQBOAEcAIABBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAKAEQAQQBNAEEARwBFAFMALAAgAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHAAoARgBSAE8ATQAsACAATwBVAFQAIABPAEYAIABUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0ACgBPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlACAAbwBmACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIABzAGgAYQBsAGwAIABuAG8AdAAKAGIAZQAgAHUAcwBlAGQAIABpAG4AIABhAGQAdgBlAHIAdABpAHMAaQBuAGcAIABvAHIAIABvAHQAaABlAHIAdwBpAHMAZQAgAHQAbwAgAHAAcgBvAG0AbwB0AGUAIAB0AGgAZQAgAHMAYQBsAGUALAAgAHUAcwBlACAAbwByACAAbwB0AGgAZQByAAoAZABlAGEAbABpAG4AZwBzACAAaQBuACAAdABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB3AGkAdABoAG8AdQB0ACAAcAByAGkAbwByACAAdwByAGkAdAB0AGUAbgAgAGEAdQB0AGgAbwByAGkAegBhAHQAaQBvAG4ACgBmAHIAbwBtACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAdABhAHYAbQBqAG8AbgBnACAAQAAgAGYAcgBlAGUACgAuACAAZgByAC4AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AC8AdwBpAGsAaQAvAGkAbgBkAGUAeAAuAHAAaABwAC8ATABpAGMAZQBuAHMAZQBEAGUAagBhAFYAdQAgAFMAYQBuAHMAQwBvAG4AZABlAG4AcwBlAGQAAwAAAAAAAP9+AFoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIACAAC//8AAwABAAAADAAAAAAAAAACAAkAAQC/AAEAwQDBAAEAxQDMAAEAzQDNAAIAzwDRAAIA0wDYAAIA2QDZAAEA2gDgAAIA5gDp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AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP9r/5AAAAAm/9wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/BAAAAAAAAAAAAAAAAAAAAAAAAAAD/a/+3AAD/ff9E/9wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/0//c/9MAAP/cAAAAAP/c/9P/3AAAAAAAAAAAAAD/yQAA/7cAAAAAAAAAAP/TAAD/0wAAAAAAVgAA/8n/Yf+QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/c/9wAAAAAAAAAAAAAAAAAAAAA/9wAAAAA/0T/kAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/3P/cAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/3AAA/8EAAAAAAAAAAAAA/8EAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/BAAD/wQAAAAAAAAAA/9z+3P9rAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/c/9wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/9z/3P/cAAD/3P/cAAAAAAAA/5AAAP+Q/9wAAP9rAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/9z/3AAA/9wAAAAAAJf/3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/t/+3/9z/3AAAAAD/3P/cAAAAAP9EAAD/Tv+Q/5D/HwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/c/9wAAP/cAAAAAAAA/9wAAAAAAAAAAAAAAAAAAAAA/9P/3P/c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AJhoYW5pAJhoZWJyAJhrYW5hAJhsYW8gAJhsYXRuAIZtYXRoAJhua28gAJhvZ2FtAJhydW5yAJh0Zm5nAJh0aGFpAJgABAAAAAD//wABAAEABAAAAAD//wAEAAAAAgADAAQAAAAAAAVhYWx0ACBkbGlnACZkbGlnACxsaWdhADJzYWx0ADgAAAABAAQAAAABAAIAAAABAAEAAAABAAAAAAABAAMABQAMAGYAhgEqAUwABAAAAAEACAABAEoAAgAKADgABQAMABQAHAAiACgA3wADAEcATQDeAAMARwBKAN0AAgBNANwAAgBKANsAAgBHAAIABgAMAN8AAgBNAN4AAgBKAAEAAgBHANsABAAAAAEACAABABIAAQAIAAEABADgAAIAVQABAAEAVAAEAAAAAQAIAAEAiAAIABYAKAA6AEYAUABaAGYAcgACAAYADADRAAIAIADNAAIAAgACAAYADADQAAIAAgDPAAIAIAABAAQA2gADACIAOQABAAQA0wACAFQAAQAEANcAAgAuAAEABADYAAMAJgAtAAEABADUAAMAEABEAAIABgAOANYAAwAQAFYA1QADABAAUAABAAgAAgAgACcAMwA0ADUAQgBEAAEAAAABAAgAAgAOAAQA6ADmAMEA5wABAAQAKgArAEIATQADAAAAAQAIAAEAJAAFABAAFAAYABwAIAABAOgAAQDmAAEAwQABAOcAAQDpAAEABQAqACsAQgBNAFoAAA==";
var DEJAVU_CONDENSED_BOLD_B64 = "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KysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKx0AAWYBMwFmALwA6QAAAT0AogD6Ax8AAgACAGYBZgACAAIArAFUAOwAvABiAWYBgQSFAVQBZgFtBKQAAgFmAH8EzQAAAAIBMwBiAHEAAAAlBKQBvAC6AOUAZgGBAY0FSAVaAWYBbQAAAAAAAgACAPYFwwHwBTkCOQBYBG0EPQSyBIEEsgFmAXUEZgSBALAEZgQ5AtEEnAR7BM8EewBYATMBZgFMAWYBTAACAKwAmgFKASMAmgKaAUQBGQFEAs0AwQAAAWYBPwGaATsFywXLANUA1QFQAKwArAB3AgoBxwHyAS8BWAGyASMA9gD2AR8BLwE1AjUB7gHnATMAmADRA1gFCgCaAI8BEgCYALwAzQDlAOUA8gBzBAABZgCPBdUCKwXVAMMA4QDXAOUAAABqAQIAAAAdAy0F1QXVBfAAqABqAOwA4QECBdUGFAchBGYC+ADsAYMCpgL4ASMBAgECARIBHwMfAF4DzQRgBMcEiQDsAbwAugECAzMDHwNCAzMDXAESAR8F1QGaAJoA4QZmAXkEYARgBGAEewAAAOwCwwK4As0AvgDdANUAAABqAlwCewKaAN0BrgG6ARIAAACFAa4EYAdiBBsAmgaaBFgA7gCaApoA0QLNAZoBUAXLBcsAiwCLBjEA9gQGAPADTAFgBKgAwQAAACUFwQEAASEHSgYSAJYBSgeDAKgAAAM3AHsAFAAAAMkBAAXBBcEFwQXBAQABCAYdAJYEJwOeAOwBAgJ9ATMAmADRA1gBeQDNAjkDYgCcAJwAnACTAbgAkwC4AHMAABQAAyYAAAAVABUALgBCAHsAzAEZAWgBdgGTAbAB1gHvAgACDgIcAioCWgJzAp4C2wL6AysDaQN9A8UEAgQXBC8ERARXBGsEogUXBTUFbAWaBccF4QX4BiwGRgZUBm0GiQaaBrkG0gcCBycHXAeNB8sH3wgCCBcINghXCG8IhwiZCKgIugjQCN0I7AkmCVYJgwmzCeYKBwpHCnAKhQqiCr4KzAsGCy4LXAuMC7wL3AwYDDsMZQx5DJgMtwzXDO8NIQ0vDWENkQ2RDaoN5w4TDl0OjA6hDv4PEA99D7sP2w/rD/kQbhB7EKoQyhDzES0ROxFuEYkRlxG4Ec4R/BIeEi4SPhJOEoUSkRKdEqoStxLEEv8TKBM0E0ATTBNYE2UTchN/E4wTmRPQE9wT6BP0FAAUDRQaFDwUhhSSFJ4UqxS4FMUU7RU0FUAVTBVYFWUVcRV+FdsV5xXzFf8WCxYYFiQWMBY9FkoWkRadFqkWtRbCFs8W3Bb4F0EXThdaF2cXdBeAF7AXvBfKF/oYDBgyGGEYbxh9GI8YoBi9GNoZAxkhGS4ZOxlHGVMZYBl7GeMaRBqSGuUbMxtiG4cbyRwEHDAcVByaHNgdUB1jHXEdph21Hccd4x35HhEeTAAAAAIAXP6WA/UFpAADAAcAABMRIRElIREhXAOZ/M4CzP00/pYHDvjycgYpAAIBAgAAAkYF1QAFAAkAAAEhEQMjAxEhESEBAgFELuguAUT+vAXV/cP+XgGi/cz+nAAAAgCwA6oDEQXVAAMABwAAAREjESMRIxEDEdW31QXV/dUCK/3VAisAAAIAfQAABYsFvgAbAB8AAAEDMxMzAzMVIQMhFSEDIxMjAyMTIzUhEyM1IRMBIwMzAzRW7VfHV/n+1z4BAP7RVsdW7VfIVvsBJz/+ATBWAS/uP+4Fvv5/AYH+f9X+7tf+gQF//oEBf9cBEtUBgf2q/u4AAAMAkP7TBIUGFAAjACoAMQAAASMDJiYnERYWFxEnJiY1NDY3NzMVFhYXFSYmJxEXFhYVFAYHAxEGBhUUFhMRNjY1NCYCzJIBcdJkZ9RtHte13M0Bklq0Wlq0WhzluNvekkBNR9hOTkj+0wEtBS4pAQY7PwQBNwYqtKmzyQnn4wgiG/4qLwX+4QYou7e4xQ4DQgEFBEU1O0P+sf7qAUJCREMAAAUAO//jBvwF8AALABcAGwAnADMAAAEiBhUUFjMyNjU0JicyFhUUBiMiJjU0NgEjATMhMhYVFAYjIiY1NDYXIgYVFBYzMjY1NCYFlEBGRkBBRUZAqMDAqKfCwv1uxwNIyPv+qMDAqKfAwKdARkZAQUZHAmh7cnN7e3Nye6jYvb3b27282fzTBg3Zvb3a2r292ah8cnN9fXNyfAACAG//4wX6BfAAJgAwAAABATY2NyEGAgcBIScGBiMiADU0NjcmJjU0NjMyFhcRJiYjIgYVFBYDBgYVFBYzMjY3As8BcDAxBQEYDmRZAQj+glhe0XXt/tyAkiYk5b5SsWBUl0hGTCyIOjyZazxpLQPf/j5Grm62/uRr/r5tRkQBFduS4Wo1ajqjxB0d/uowLjs2Ilf+0y93R3OiKSkAAAEAsAOqAYUF1QADAAABESMRAYXVBdX91QIrAAABAJ7+8gK3BhIADQAAASEmAjU0EjchBgIVFBICt/71ioSFiQELc3Rz/vL3Ab3b2wHB9e3+O93d/joAAQCU/vICrAYSAA0AABM2EjU0AichFhIVFAIHlHNzc3MBC4mEg4r+8u4Bxt3dAcXt9f4/29v+Q/cAAAEAJQI5A58F8AARAAABBQUHJREjEQUnJSU3BREzESUDn/7XASlE/tSZ/tNEAS3+00QBLZkBLATBra6NuP6oAVi4ja6tjbYBWP6otgABAMMAAAVFBQQACwAAAREhFSERIxEhNSERA28B1v4q1v4qAdYFBP307P30AgzsAgwAAAEAYv7dAgABgwAFAAATIREDIxO8AUTewFoBg/7P/osBdQABAGQBvAKZAt8AAwAAEyERIWQCNf3LAt/+3QAAAQC8AAACAAGDAAMAABMhESG8AUT+vAGD/n0AAAEAAP9CAqEF1QADAAABMwEjAdnI/ibHBdX5bQACAFj/4wSqBfAACwAXAAABECYjIgYREBYzMjYBEAAhIAAREAAhIAADUF9vcF9fcG5gAVr+4P74/vb+4AEgAQoBCAEgAuwBGOXl/uj+5ejoARj+jf5tAZMBcwF0AZP+bQABANAAAASEBdUACgAAEyERBRElIREhESHYATL+xgE4AUoBMvxUAQoDxUgBBkj7Nf72AAEAkgAABGIF8AAYAAABIREhEQE2NjU0JiMiBgcRNjYzMgQVFAYHAhMCT/wwAepCP39pUcFudeVu8QELcbYBG/7lARsB4UJ+RGmATUwBSCst7NN607EAAQB7/+MEcAXwACgAAAEWFhUUBCEiJicRFhYzMjY1NCYjIzUzMjY1NCYjIgYHETY2MyAEFRQGA1uHjv7O/tpn0GZhwF2KkpaTipKCgHxyVKpVZ8lhAQYBBHwDJSfBld7nJSUBKTY3amNmafhbXVZeKikBGiAgv8CDpwACAFMAAASuBdUAAgANAAABASEDIREzESMRIREhEQKn/oQBfDoBgcDA/rn9rASY/Y8DrvxS/un+8AEQAUoAAAEAjv/jBIIF1QAdAAATIREhFTY2MzIAFRQAISImJxEWFjMyNjU0JiMiBgfDA179tydQK/YBEv7W/vdy4G9uxVd+kZF+SqphBdX+5ecMDf7v9PL+7jEyAS9GRol1dogrLQAAAgBy/+MEoAXuAAsAJAAAASIGFRQWMzI2NTQmAREmJiMiBgc2NjMyEhUUACMgABEQACEyFgKbW1tbW1xbWwFQVZdIm60OO4tRz/3+5e7++v7hAVABJF2vAuGDg4ODg4ODgwLN/uwtK7+8MTH+9Nnw/t8BiQFpAXIBpyAAAAEAewAABHAF1QAGAAATIRUBIQEhewP1/fT+rgHw/XkF1dn7BAS6AAADAHD/4wSQBfAACwAjAC8AAAEiBhUUFjMyNjU0JiUmJjU0NjMyFhUUBgcWFhUUBCEgJDU0NhMUFjMyNjU0JiMiBgKCYmhoYmBnZ/6je3z+9vT9fXqJi/73/vv++v70jNpZU1FYWFFTWQKcdm5udXVub3V/Kap/vcbFvn+qKSq9kN7j496QvQFVWWBgWVlfYAACAF//4wSNBe4AGAAkAAA3ERYWMzI2NwYGIyICNTQAMyAAERAAISImATI2NTQmIyIGFRQWuFOXSputDz2LUc79ARrtAQcBIP6v/ttfrQFZW1xcW1tcXCEBFCsrv7wyMgEL2vEBIv52/pj+jv5ZHwLug4OChISCg4MAAAIAzgAAAhMEYAADAAcAABMhESERIREhzgFF/rsBRf67BGD+ff6m/n0AAAIAdP7dAhMEYAAFAAkAABMhEQMjExEhESHOAUXfwFoBRf67AYP+z/6LAXUEDv59AAEAwwA9BUUExwAGAAAJAhUBNQEFRfydA2P7fgSCA83+tP62+gHP7AHPAAIAwwEnBUUD2wADAAcAABMhFSEVIRUhwwSC+34Egvt+A9vr3O0AAQDDAD0FRQTHAAYAABM1ARUBNQHDBIL7fgNlA836/jHs/jH6AUoAAAIAfwAAA7YF8AAdACEAAAEhNTQ2Nzc2NjU0JiMiBgcRNjYzMhYVFAYHBwYGFQUhESECfv67PF86MzBXTUmpXG20VNvnR1Q6PSb+uwFF/rsB+DFSf2I6NFwuRk9DQgE6KijHv2KbWTk+Sy3B/pwAAgB6/pwGsQWgAAsATQAAARQWMzI2NTQmIyIGAQYGIyImNTQ2MzIWFzUzETY2NTQmJyYkIyIGBwYCFRQSFxYWMzI2NxcGBCMiJCcmAjU0Ejc2JDMyBBcWFhUQACEjAuxeUVFfYFFQXgFxG3hQm8HCmlB4G7xwfzQ1Vf7/lWm/UIaUYFta6YRy41Bgcf73iab+2HNzeHpxcgEtosoBSW9DRv7a/vUjAht7jo96eY2N/lpHT/nIyPpQR4P9SxPJnWSvSXqEPTti/sm1lf77ZGJnXlCiYWeDfX0BSb22AUp9fIiroWLlfv7x/tQAAgAJAAAFigXVAAcACgAAASEDIQEhASEBIQMD2f3iVv6kAfIBnQHy/qP95AFwtwEQ/vAF1forAiUCUgAAAwCpAAAE+wXVAAgAEQAgAAABMjY1NCYjIxETMjY1NCYjIxEBFhYVFAQhIREhIBYVFAYCw1JVVVK/y2lpaWnLAg1wev75/vT9wQIIARj7WwOTUE5NUf7E/XNiY2Fh/nkCGSTCjdjUBdW8z22ZAAABAFz/4wTTBfAAGQAAJQYGIyAAERAAITIWFxEmJiMiAhUUEjMyNjcE02DPcP6w/ngBiAFQcM9gYbtnutTUume7YVI3OAGhAWUBZgGhODf+y0lE/vjo5/74REkAAAIAqQAABZoF1QAIABcAAAERMzI2NTQmIwEhIAQXFhIVFAIHBgQhIQIEfNTg39X+KQFuATIBK2tfXFxfbP7S/tL+kgSy/HHq397oASNhdGX++Kep/vdldGEAAAEAqQAABGQF1QALAAATIREhESERIREhESGpA6f9tAIp/dcCYPxFBdX+3f7q/t3+qv7dAAABAKkAAARQBdUACQAAEyERIREhESERIakDp/20Ain91/6lBdX+3f7q/t39hwAAAQBc/+MFYQXwAB0AACUGBCMgABEQACEyFhcRJiYjIgIVFBIzMjY3ESMRIQVhgv7plP6w/ngBjwFchvZtcd5wz+DYxzZdJNMCHG9GRgGhAWUBaQGeODf+y0dG/v/v7f7+DxABIgECAAABAKkAAAVdBdUACwAAEyERIREhESERIREhqQFbAf8BWv6m/gH+pQXV/ccCOforAnn9hwAAAQCpAAACBAXVAAMAABMhESGpAVv+pQXV+isAAAH/mP5mAgQF1QALAAATIREQACEjETMyNjWpAVv+7/7sRzZsbwXV+rz+6f7sASOGggAAAQCpAAAFzAXVAAoAABMhEQEhAQEhAREhqQFbAfMBk/14Asr+Tv3q/qUF1f3fAiH9PfzuAkz9tAABAKkAAARkBdUABQAAEyERIREhqQFbAmD8RQXV+07+3QAAAQCpAAAGgAXVAAwAABMhAQEhESERASMBESGpAbkBMgE0Abj+uP7L3P7L/rcF1fzhAx/6KwRE/NsDJfu8AAABAKkAAAVdBdUACQAAEyEBESERIQERIakBgwHpAUj+ff4Y/rcF1fwABAD6KwQA/AAAAAIAXP/jBcIF8AALABcAAAEiAhUUEjMyEjU0AgMgABEQACEgABEQAAMPnq+vnp+vr58BRAFv/pH+vP69/pABcATZ/vzs6/78AQTr7AEEARf+ZP6V/pb+ZAGcAWoBawGcAAIAqQAABPsF1QAKABMAABMhIAQVFAQhIxEhAREzMjY1NCYjqQI/AQEBEv7u/v/k/qUBW79lbm5lBdX96uv9/foEvv5fbWRkbAAAAgBc/tUFwgXwAA8AGwAABSMgABEQACEgABEUAgcBIQEiAhUUFjMyEjU0AgM0G/60/o8BcAFDAUcBbMG2AQ/+tv7/nq+rop+vrxsBmAFsAWsBnP5o/pH8/pRc/rAGBP787PD/AQTr7AEEAAIAqQAABWYF1QAIABwAAAEyNjU0JiMjGQIhESEgFhUUBgcWFhcTIQMmJiMClmxfX2yS/qUCEQEK94CCR3E5vP6PozJmVAM/WmdmWP6B/vb9ywXVxtaUvi0Sf4H+WAFzcFIAAQCE/+MEqAXwACcAAAERJiYjIgYVFBYXFxYWFRQEISIkJxEWFjMyNjU0JicnJiY1NCQzMhYEUG7TXnx3UGqT4bz++f7xgP7/gYHwcHF5UnuGybsBBPJv6gWm/sQ3OExQPEMYITLMvPfxNjUBRUxNVE5GTB4hMNKy3/AlAAEACQAABN8F1QAHAAATIREhESERIQkE1v5D/qX+QgXV/t37TgSyAAABAKn/4wUwBdUAEQAAEyERFBYzMjY1ESEREAAhIAARqQFbbXt8bQFb/uH+2/7b/uIF1fyBuZ+fuQN//IH+w/7KATYBPQAAAQAJAAAFigXVAAYAABMhAQEhASEJAVwBZQFjAV3+Dv5jBdX7sgRO+isAAQA3AAAHuAXVAAwAABMhExMhExMhASEDAyE3AUzo5wFO5ugBSv7D/nD08f5wBdX7wwQ9+8MEPforBG/7kQABACMAAAVoBdUACwAAAQEhAQEhAQEhAQEhA5YB0v6X/sb+yf6VAdL+QAFqASYBJgFrAvr9BgH+/gIC+gLb/h8B4QAB/+4AAAVJBdUACAAAAyEBASEBESEREgF7ATIBMgF8/gD+pQXV/ewCFPyg/YsCdQABAFMAAATmBdUACQAAEyEVASERITUBIWgEaf0vAub7bQLR/UQF1en8N/7d6QPJAAABAJ7+8gLNBhQABwAAEyEVIxEzFSGeAi/9/f3RBhTh+qDhAAABAAD/QgKhBdUAAwAABQEzAQHZ/ifHAdq+BpP5bQABAH3+8gKsBhQABwAAASE1MxEjNSECrP3R/f0CL/7y4QVg4QABALoDqAVOBdUABgAAAQEjAQEjAQNzAdvZ/o/+kNoB3AXV/dMBLf7TAi0AAAEAAP4dA5r+2wADAAABFSE1A5r8Zv7bvr4AAQBVBO4CUQZmAAMAAAETIwEBU/6w/rQGZv6IAXgAAgBP/+MESwR7AAoAJQAAASIGFRQWMzI2NTUlESE1BgYjIiY1NDYhMzU0JiMiBgcRNjYzIBYCX2VmUklbfAFF/rtBonSdw/QBBb55f2iyTWjRaAER8gH4TEpETZFtKYf9gaZmXcuixbgcVU8uLgERHB3vAAACAJv/4wTVBhQACwAcAAAlMjY1NCYjIgYVFBYDNjYzMhIREAIjIiYnFSERIQKzaG1taGdvb29Domm68PC6aaJD/r4BQueooKCoqZ+fqQLVYl3+t/79/v3+t11iogYUAAABAE//4wPJBHsAGQAAAREmJiMiBhUUFjMyNjcRBgYjIAAREAAhMhYDyUGFR4eWlodMiDlLnE7+7/7MATQBEU+aBD3+3DIwr52drzIx/tsfHwE3ARUBFQE3HwACAFP/4wSNBhQAEAAcAAABESERITUGBiMiAhEQEjMyFgMyNjU0JiMiBhUUFgNJAUT+vEOgarrv77ppoZJobW1oZm1tA7wCWPnsomNcAUkBAwEDAUld/MmooKCoqKCgqAACAE//4wSJBHsAFAAbAAABFSEWFjMyNjcRBgYjIAAREAAhMgAFNCYjIgYHBIn9DwuNfmbVcHLlcv7u/tEBKgEF7gEd/rVrV111DwIzZn5+Q0T+7DAxATUBFwESATr+wpNmfXVuAAABACMAAAMyBhQAEwAAARUjIgYVFSERIREhESMRMzU0NjMDMrJENgET/u3+vaCguMEGFOs3RE7/APygA2ABAE63rwACAFP+RgSNBHkAHAAoAAAlBgYjIgI1NBIzMhYXNSEREAAhIiYnERYWMzI2NQMiBhUUFjMyNjU0JgNJQ6BquPHxuGqgQwFE/s3+3F6xWVWiUp6U1WRvbGdlcHC+YlwBQ/r7AUFcY6b8Ef7y/uMgIQEXNjWapAMGpJaan6SVlqQAAAEAmwAABJAGFAAXAAABESE1ETQmJyYmIyIGFREhESERNjYzMhYEkP68DA4TQSllc/6+AUJJpGOutQKq/VZvAZmTbhojJ62Z/dkGFP2oYl3uAAACAJsAAAHdBhQAAwAHAAATIREhESERIZsBQv6+AUL+vgRg+6AGFP7cAAAC/8P+RgHdBhQACwAPAAATIREUBiMjNTMyNjURIREhmwFCwrmfOFtFAUL+vgRg+7Th7etchwYA/twAAQCbAAAE7QYUAAoAABMhEQEhAQEhAREhmwFCAXMBdv4UAhP+ef53/r4GFPyxAZv9/v2iAdP+LQABAJsAAAHdBhQAAwAAEyERIZsBQv6+BhT57AAAAQCZAAAG7wR7ACUAAAE2NjMyFhURIRE2NjU0JiMiBgcRIRE0JiMiBhURIREhFTY2MzIWBEE9qGWutv68AQE/R1tkAv68OkpcZf68AUQ7ml1ooQOmaG3u4/1WAkgNHBp3a6if/doCSLprqZ392QRgpF9gcAABAJsAAASQBHsAFwAAAREhNRE0JicmJiMiBhURIREhFTY2MzIWBJD+vAwOE0EpZXP+vgFCSaRjrrUCqv1WbwGbkW4aIyetmf3ZBGCkYl3uAAIAT//jBKMEewALABcAAAEiBhUUFjMyNjU0JgMgABEQACEgABEQAAJ6a3Bwa2pvb2oBBQEk/tz++/78/tkBJwN7q6Ghq6uhoasBAP7I/uz+7P7IATgBFAEUATgAAgCb/lYE1QR7ABAAHAAAJREhESEVNjYzMhIREAIjIiYTIgYVFBYzMjY1NCYB3f6+AUJDomm68PC6aaKTZ29vZ2htbaL9tAYKpGJd/rf+/f79/rddAzepn5+pqKCgqAAAAgBT/lYEjQR5AAsAHAAAASIGFRQWMzI2NTQmEwYGIyICERASMzIWFzUhESECdGZtbWZobW1tQ6Bquu/vumqgQwFE/rwDd6igoKiooKCo/StjXAFJAQMBAwFHXGOm+fYAAQCbAAADiAR7ABEAAAEmJiMiBhURIREhFTY2MzIWFwOIK1MrfIb+vgFCPqFxECYkAy8WFbGl/fwEYLhuZQMFAAEAX//jA/IEewAnAAABESYmIyIGFRQWFxcWFhUUBiMiJicRFhYzMjY1NCYnJyYmNTQ2MzIWA65nwVVcWUNYOPir7uxk1XBgy2heYEJiOdet3ONZxAQ9/vAwMDM1Ky4LCSOgq7O0IyMBEDQ0OjkwLw0IHqKlsqweAAEAGAAAA0cFngATAAABESERIREUFjMzESEiJjURIxEzEQH7AUz+tDdTpv7sv6CgoAWe/sL/AP4lTjf/ALHUAdsBAAE+AAABAJD/4wSFBGAAGQAAExEhFRQCFRQWFxYWMzI2NREhESE1BgYjIiaQAUQCDQ8UQCllcwFC/r5Jo2KutwG0AqxwW/7tLod3GyMmrJkCKfugomJd7gABABwAAASWBGAABgAAEyETEyEBIRwBQvv6AUP+dP6eBGD8+gMG+6AAAQBBAAAGZwRgAAwAABMhExMhExMhASEDAyFBATmpqgENqqoBOf72/qGrqf6gBGD8/AME/QQC/PugAwL8/gABABwAAASJBGAACwAAAQEhExMhAQEhAwMhAZr+lAFVztEBVf6UAX7+q+Pg/qsCPQIj/rQBTP3f/cEBYv6eAAEAFv5GBJAEYAAPAAATIQETIQEGBiMjNTMyNjc3FgFDAQ/mAUL+WECqi7tlUksVCQRg/QgC+Ps2u5XrOksfAAABAFMAAAPZBGAACQAAEyEVASERITUBIWkDcP3tAhP8egIT/gMEYPr9mv8A+gJmAAABAOb+sgQ6BhQAJAAABRUjIiY1NTQmIyM1MzI2NTU0NjMzFSMiBhUVFAYHFhYVFRQWMwQ6xMS0YYA3N4BhtMTEPn9NUWNkUE1/beGwwcCWdd90ls3Br+FXjqadjhkbjpymj1cAAQDq/h0BtgYdAAMAAAERIxEBtswGHfgACAAAAAEA5v6yBDoGFAAkAAAXMzI2NTU0NjcmJjU1NCYjIzUzMhYVFRQWMzMVIyIGFRUUBiMj5j9+TVFkZFFNfj/ExLRhgDc3gGG0xMRtV4+mnI4bGY6dpo5X4a/BzZZ033WWwMGwAAABAMMBsgVFA1IAHQAAARUGBiMiJyYnJicmIyIGBzU2NjMyFxYXFhcWMzI2BUVfoVdggQwIBg2MVFCaWWGgVmCBDgYGDotVTZgDUvRQRToGAwMGPU1T9FBFOgYDAwY9SwACAQIAAAJGBdUABQAJAAAhERMzExEBESERAQIu6C7+vAFEAj0Bov5e/cMEcQFk/pwAAAIAnf7HBBUFmAAGACMAAAEGBhUUFhcBESYmIyMRNjY3EQYGIyMRIxEmAhE0EjcRMxEWFgJ4RkZGRgGdQ4A7DVCIM0uDNAmS7O/z6JJAhQNaLJNsbZQqAzn+3DAy/WkBMi/+2x4g/uQBICgBLgEC9AEjIwEf/uEDHQAAAQBwAAAEagXwABsAAAERJiYjIgYVFSEVIREhESERMxEjNTM1EDYzMhYEXz+GRWpmAVD+sAHl/AbNr6/k+FOjBbr+4icmfYOq7/66/vYBCgFG76oBD/gbAAIAQwA9BFQExQAjAC8AAAEHJzcmJjU0NjcnNxc2NjMyFhc3FwcWFhUUBgcXBycGBiMiJjcyNjU0JiMiBhUUFgGHu4m6GRocGryKuixhNzBiM7qJuhoZGhu6irspYDg0YpZSc3NSUnNxAQzPms8xaz8/bC7Nms8eHRscz5rPN242P2kvz5nOHh0btn9cXH9/XF1+AAABABYAAATtBdUAGAAAASERIREhNSE1JyE1IQEhAQEhASEVIQcVIQTG/mf+qf5nAZks/pMBB/7SAWgBBAEDAWj+0QEI/pMsAZkBoP5gAaDCQlbAAhv+MwHN/eXAVkIAAgDq/qIBtgWYAAMABwAAAREjERMRIxEBtszMzAWY/QoC9vwA/QoC9gAAAgAN/z0DkgXwADMAPwAAARUmJiMiBhUUFxYXFhYVFAYHFhYVFAYjIiYnNRYWMzI2NTQnJicmJjU0NjcmJjU0NjMyFgEGBhUUFhc2NjU0JgMcWY4zRESpGAu9j2VqRkPav02jW2ekMztGoiERtpBjZkM7zrVMov6+PjxvpDo/fAW24ycnMS9DTwsFWa19dZ8wKXFJkacdHe0pKzIoRkoOCFezgmiaMzNvS5CiHf2FHEwyQ2JCF080Q2oAAgCxBTsC6AYxAAMABwAAEzMVIyUzFSOx1NQBZNPTBjH29vYAAwD/AAAGNAXNABkAMQBJAAABFSYmIyIGFRQWMzI2NxUGBiMiJjU0NjMyFiciBgcGBhUUFhcWFjMyNjc2NjU0JicmJicyFhcWEhUUAgcGBiMiJicmAjU0Ejc2NgSnNGM0ZnJyZjpnKjt2OL3l5b0/c9Ztu09OTk5OTrxtbrpOTk9PTk+7bIjtYmJhYWJi7YiJ7WJiYWFiYu0EZtclI4Byc34kI9UWF+rCw+kVt1dXV896ec9XVlZVV1fPeXrPV1hWmm5tbf76mpj++21tbm5tbQEFmJoBBm1tbgADAI4BdQOFBfAAAwAOACkAABMhFSEBIgYVFBYzMjY1NTcRIzUGBiMiJjU0NjMzNTQmIyIGBzU2NjMyFp4C3P0kAaV4Xjw0UGfx3TF+VYKUvcx7UE1OlUhTmETJwwI9yALEND4zOnJXFlT+QH9MSIZ0jYQUODsjI7QcHK8AAgCOAIkD+QQnAAYADQAAARUFBRUBNQEVBQUVATUCSv74AQj+RANr/vkBB/5EBCfy3d3yAXG6AXPy3d3yAXG6AAEAwwEfBUUDjQAFAAATIREjESHDBILT/FEDjf2SAYEAAQBkAbwCmQLfAAMAABMhESFkAjX9ywLf/t0AAAQA/wAABjQFzQAXACAANABMAAABIgYHBgYVFBYXFhYzMjY3NjY1NCYnJiYDIxUzMjY1NCYnMhYVFAYHFhYXFyMnJiYjIxEjEQEyFhcWEhUUAgcGBiMiJicmAjU0Ejc2NgOabbtPTk5OTk68bW66Tk5PT05Pu6AfH0ZIRiaenV9WJT8bY85gIjQaC8ABE4jtYmJhYWJi7YiJ7WJiYWFiYu0FM1dXV896ec9XVlZVV1fPeXrPV1hW/tnPNTQ0Mop3eVZwERZQOt3VTkH+nANEATdubW3++pqY/vttbW5ubW0BBZiaAQZtbW4AAAEAsQVYAugGFAADAAATIRUhsQI3/ckGFLwAAgCgA2QC+AX+AAsAHQAAASIGFRQWMzI2NTQmJzIWFxYWFRQGBwYGIyImNTQ2Ac1BWllCQVpbQDtuKyssLCkrcD1/rK4FXGRISGJjR0hkojMvMHhEQ3ktMDO/jY3BAAIAwwAABUUFBAALAA8AAAERIRUhESMRITUhEQEhFSEDbwHW/irW/ioB1v4qBIL7fgUE/p7s/p4BYuwBYvvq7gABAGICnALABfAAGAAAASEVITUBNjY1NCYjIgYHNTY2MzIWFRQGBwFzAU39ogEaNy9CNTiAS06SRI6iQFsDRKiZAQo1UCgyPi0vuhsbgW9IeVYAAQBRAo0CwwXwACgAAAEWFhUUBiMiJic1FhYzMjY1NCYjIzUzMjY1NCYjIgYHNTY2MzIWFRQGAhVTW7K1SYU9O3Q2VV5hZkNMWFFGSC9vPzuITpagUQRgEm5RgYEXFq4kJUA7QD2JLzMtLRobphEScGlFYAABAUgE7gNFBmYAAwAAATMBIwJG//60sQZm/ogAAQCd/lQFEgRgACAAABMRIREUFjMyNjURIREUFjMyNjcVBgYjIiYnBgYjIiYnEZ0BRVpbXVoBRB4jEB4RMFQoUGYfK3lQQ14a/lQGDP11dHFxdAKL/RNHOAoM+hcWS1NPTy8w/hIAAQB0/zsD9AXVAA0AAAEhESMRIxEjESYmNTQ2AiAB1KurqrjI6gXV+WYGB/n5A04Z27K+6AAAAQC8AgYCAAOJAAMAABMhESG8AUT+vAOJ/n0AAAEA7P5vAoQAAAATAAAhFhYVFAYjIiYnJxYWMzI2NTQmJwIeNDJvcytbLwEtSx00OycoPmovX1sNDZgQDy4oGlI8AAEAbwKcAsAF3wAKAAATMxEHNTczETMVIX+6ys7LuP2/AzkCCTSgMf1anQAAAwBpAXUDpgXwAAsADwAbAAABMhYVFAYjIiY1NDYDIRUhASIGFRQWMzI2NTQmAgjA3t3BwN/fswLl/RsBc0tSUktLUlIF8N6+vtzcvr7e/E3IA9F+dHR8fHR0fgACAK4AiQQYBCcABgANAAABARUBNS0CARUBNSUlAl0Bu/5FAQf++f5RAbr+RgEG/voEJ/6Nuv6P8t3d8v6Nuv6P8t3d//8AWv/jBuQF8BAnANIEB/1kECcAzgM6AAAQBgB56wD//wBa/+MHGwXwECcAzgM6AAAQJwByBFv9ZBAGAHnrAP//AF7/4wbkBfAQJwDSBAf9ZBAnAM4DOgAAEAYAcw0AAAIAf//jA7YF1QAdACEAAAEhFRQGBwcGBhUUFjMyNjcRBgYjIiY1NDY3NzY2NSUhESEBtgFFOmI6Mi9WTkirW2y2U9zmRlU5PSYBRf67AUUD2zFRfmQ6M1wvRlBEQv7GKijHvmObWDo9TC3DAWT//wAJAAAFigdrEiYAIgAAEAcA5ASAAXX//wAJAAAFigdrEiYAIgAAEAcA4gSAAXX//wAJAAAFigdrEiYAIgAAEQcA5QSWAXUAAP//AAkAAAWKB3MSJgAiAAARBwDjBJYBewAA//8ACQAABYoHaxImACIAABEHAOEEkAF1AAAAAwAJAAAFigdtABIAHgAhAAABASEDIQMhASYmNTQ2MzIWFRQGJRQWMzI2NTQmIyIGAyEDA6EB6f6jVP3iVv6kAekVFJdqaJcT/p5FMTBGRy8xRUMBcLcFuPpIARD+8AW4IksrdaiodS9MezZNTTY2TU37nwJSAAIAAAAAB0oF1QADABMAAAEDIREBIREhESERIREhESERIQMhAyLmAVP+owUD/bQCKf3XAmH8Rf5DhP6yBNX9ngJiAQD+3f7q/t3+qv7dAV7+ov//AFz+bwTTBfASJgAkAAAQBwB4AU4AAP//AKkAAARkB2sSJgAmAAAQBwDkBDwBdf//AKkAAARkB2sSJgAmAAAQBwDiBDwBdf//AKkAAARkB2sSJgAmAAAQBwDlBDwBdf//AKkAAARkB2sSJgAmAAARBwDhBDwBdQAA//8AFAAAAgQHaxImACoAABEHAOQDDQF1AAD//wCpAAACbQdrEiYAKgAAEQcA4gMNAXUAAP//AAMAAAKpB2sSJgAqAAARBwDlAyMBdQAA//8AOwAAAnIHaxImACoAABEHAOEDIwF1AAAAAgAeAAAFqwXVAAwAHwAAAREzESMRMzI2NTQmIwEhIAQXFhIVFAIHBgQhIREjETMCFdPTe9Th4NX+KgFtATMBKmxeXV1ebP7R/tL+k5ycBLL+v/78/rbq397oASNhdGX++Kep/vdldGECbQEEAP//AKkAAAVdB20SJgAvAAAQBwDjBLABdf//AFz/4wXCB2sSJgAwAAAQBwDkBMYBdf//AFz/4wXCB2sSJgAwAAAQBwDiBMYBdf//AFz/4wXCB2sSJgAwAAAQBwDlBMYBdf//AFz/4wXCB20SJgAwAAARBwDjBN0BdQAA//8AXP/jBcIHaxImADAAABEHAOEE3AF1AAAAAQDmACkFIgTbAAsAAAkCBwEBJwEBNwEBBSL+eQGHl/55/nqYAYf+eZgBhgGHBDP+Tv5QqAGw/lCoAbABsqj+TgGyAAADACj/tgXtBh8ACQATACsAAAEWFjMyEjU0JicnJiYjIgIVFBYXAyYmNRAAITIWFzcXBxYWFRAAISImJwcnAiAudkufrw4ORS51Sp6vDQz6Q0IBcAFDi99cs2W1RkT+kf68iuVctmYBcz47AQTrRHUxkzo5/vzsQHEu/upk+pcBawGcS03Hc8dj/5r+lv5kT0/LcQD//wCp/+MFMAdrEiYANgAAEAcA5ASjAXX//wCp/+MFMAdrEiYANgAAEAcA4gSjAXX//wCp/+MFMAdrEiYANgAAEQcA5QS6AXUAAP//AKn/4wUwB2sSJgA2AAARBwDhBLoBdQAA////7gAABUkHaxImADoAABEHAOIEUgF1AAAAAgCpAAAE+wXVAAwAFQAAAREhESERMyAEFRQEIQMRMzI2NTQmIwIE/qUBW+QBAQES/u7+/+S/ZW5uZQEC/v4F1f78/evq/QK6/l1tY2VuAAABAJv/4wTeBhQAMAAAEzQ2MzIWFRUGBhUUFhcXFhYVFAYjIiYnNRYWMzI2NTQmJycmJjU0NjcmJiMiBhURIZvz9uvxh4IsVD5oYc7QO3xDM2cxQU8yWD9PTH2DAVZSW1z+vgRa3tzg2kcKTkolOTQlQKl1vbwZGPQbHEg5L0Q3JzGHWnSeMlVZbm37tAD//wBP/+MESwZmEiYAQgAAEAcAQQCnAAD//wBP/+MESwZmEiYAQgAAEAcAdACnAAD//wBP/+MESwZmEiYAQgAAEAcAwgCnAAD//wBP/+MESwY5EiYAQgAAEQcAxACnAAAAAP//AE//4wRLBjESJgBCAAAQBwBoAKcAAP//AE//4wRLBxsSJgBCAAARBwDDAKcAAAAAAAMAT//jBzMEewAGABEAPgAAATQmIyIGBwUiBhUUFjMyNjU1ATY2MzIWFzY2MzIAERUhFhYzMjY3EQYGIyImJwYGIyImNTQ2ITM1NCYjIgYHBedrVl1zD/4YZWZSSVt8/aFryVeIw0BFuG3vAR39Dg2Lf2bVcXPlcqHuQVvJfa7M9AEFvnl/aLJNAqpmfXVuskxKRE2RbSkCShwdTU9NT/7C/vZmfn5DRP7sMDFrZGtkxajFuBxVTy4u//8AT/5vA8kEexImAEQAABAHAHgApgAA//8AT//jBIkGZhImAEYAABAHAEEAwwAA//8AT//jBIkGZhImAEYAABAHAHQAwwAA//8AT//jBIkGZhImAEYAABAHAMIAwwAA//8AT//jBIkGMRImAEYAABEHAGgAwwAAAAD////aAAAB3QZmEiYAwAAAEQYAQYUAAAD//wCbAAACygZmEiYAwAAAEQYAdIUAAAD////oAAACjgZmEiYAwAAAEQcAwv9uAAAAAP//AB8AAAJWBjESJgDAAAARBwBo/24AAAAAAAIAT//jBKMGFAAOACgAAAEmJiMiBhUUFjMyNjU0JhMWEhUQACEgABE0ADMyFhcnBSclJyEXJRcFAzwyYS9pcnVmam8Lkmpf/tz++/78/tkBD+4pRiGr/rAhARSpAT1kAVIf/uUC5xsbhXmUqKuhLVwBlIj+/5T+7P7IATgBFOcBCQ0O23eBYcp0coFgAP//AJsAAASQBjkSJgBPAAAQBwDEANoAAP//AE//4wSjBmYSJgBQAAAQBwBBAMIAAP//AE//4wSjBmYSJgBQAAAQBwB0AMIAAP//AE//4wSjBmYSJgBQAAARBwDCAKwAAAAA//8AT//jBKMGORImAFAAABEHAMQAqwAAAAD//wBP/+MEowYxEiYAUAAAEQcAaACrAAAAAAADAMMAVgVFBK4AAwAHAAsAAAEhESERIREhBSEVIQJ6ARX+6wEV/uv+SQSC+34Bi/7LBFj+y4HsAAMARv+iBKUEwQAJABMAKwAAASYmIyIGFRQWFxcWFjMyNjU0JicBJiY1EAAhMhYXNxcHFhYVEAAhIiYnBycDAhpDK2twBgdAHEcram8GBv2CPT0BJwEEYKFDhWJ/Pz7+3P77YaNGhWUDRBwbq6EpQRuLHh6roStDHf3kTsh7ARQBOCwsnmWVUMp+/uz+yC0tm17//wCQ/+MEhQZmEiYAVgAAEQcAQQDaAAAAAP//AJD/4wSFBmYSJgBWAAAQBwB0ANoAAP//AJD/4wSFBmYSJgBWAAARBwDCAL8AAAAA//8AkP/jBIUGMRImAFYAABEHAGgAvwAAAAD//wAW/kYEkAZmEiYAWgAAEAcAdACMAAAAAgCb/lYE1QYUABAAHAAAJREhESERNjYzMhIREAIjIiYTIgYVFBYzMjY1NCYB3f6+AUJDomm68PC6aaKTZ29vZ2htbaL9tAe+/ahiXf63/v3+/f63XQM3qZ+fqaigoKj//wAW/kYEkAYxEiYAWgAAEAcAaACMAAAAAQCbAAAB3QRgAAMAABMhESGbAUL+vgRg+6AAAAIAU//jBI0EewAQABwAAAE1IREhNQYGIyICERASMzIWAzI2NTQmIyIGFRQWA0kBRP68Q6Bquu/vummhkmhtbWhmbW0DvKT7oKJjXAFJAQMBAwFJXfzJqKCgqKigoKgAAAEAegTuAyAGZgAGAAABMxMjJwcjAWDa5qCzs6AGZv6I4eEAAAIAzAThAs0HGwALABcAAAEUFjMyNjU0JiMiBgc0NjMyFhUUBiMiJgFXRTExRUYwMkSLl2pqlpZqapcF/jdMTTY2TU02dqendnanpwABAJQFGwMGBjkAHgAAAScmJyYjIgYVFSM0NjMyFhcXFhYzMjY1NTMUBiMiJgHPMgMGKhcgIn1cVCBCJTcUIQ0hJH1dUyE8BVQlAgQfPjsIiJQbHisPEEA5CIiUGAAAAQBjAbADNwKyAAMAABMhESFjAtT9LAKy/v4AAAEAYwGwBtACsgADAAATIREhYwZt+ZMCsv7+AAABAL4DWAJKBdUABQAAASEREzMDAfD+zszAWgNYAR0BYP6gAAABAHQDWAIABdUABQAAEyERAyMTzgEyzMBaBdX+4/6gAWAAAgC+A1gEEQXVAAUACwAAASEREzMDASEREzMDA7f+zs2/Wv45/s7MwFoDWAEbAWL+nv7lAR0BYP6gAAIAqQNYA/4F1QAFAAsAAAEhEQMjEwEhEQMjEwEEATLNwFsByAEyzr9bBdX+4/6gAWABHf7h/qIBXgABAQoBkQORBGAAFwAAATQ2NzY2MzIWFxYWFRQGBwYGIyImJyYmAQovLjB1QkF2LS8wMS4udkJCdS4tMAL6SoIyMzU2MjSBSUqDMzM2NjMzgwAAAwCSAAAGoQGDAAMABwALAAABIREhASERIQEhESEFXQFE/rz7NQFE/rwCZgFE/rwBg/59AYP+fQGD/n3//wB/AAAEBAXVECcAAv99AAAQBwACAb4AAAAB/pH/4wKjBfAAAwAAByMBM6bJA0jKHQYN//8AQAAABywF8BAmACDBABAHACADdgAA//8AfwAABXgF8BAmACAAABAHAAIDMgAA//8AfwAABXkF8BAnAAL/fQAAEAcAIAHDAAAAAgAyApwC3QXfAAIADQAAAQMzAzMRMxUjFSM1ITUBktfXEN98fM/+oAUc/r0CBv36m6KiqAAAAgCp/+MIVQXVAAgARgAAATI2NTQmIyMRARUhAyYmIyMRIREhIBYVFAYHFhYXFxYXFjMyNjU0JicnJiY1NDYzMhYXESYmIyIGFRQWFxcWFhUUBiMiJyYClmxfX2ySA2L+j6MyZlRi/qUCEQEK94CCR3E5NFtfZWhfX0JiOdes2+NZxHRowVVcWUNYOPir7utkaiQDP1pnZlj+gfzDAgFzcFL9ywXVxtaUvi0Sf4F2LxgaOjkwLw0IHqKlsqweIP7wMDAzNSsuCwkjoKuztBIGAAQAJf/PB80GBAAKACUAKQBBAAABIgYVFBYzMjY1NSURITUGBiMiJjU0NjMzNTQmIyIGBxE2NjMyFhMjATMTESYmIyIGFBYzMjY3EQYGIyImEDYzMhYBx0Q9MC05UgEh/t8JhF6AnsXMeEtZSn9ZXqBQ1sMj/ANe/P1UWzFbZWVbNF5OSHk+1/Pz1z54A8ouLiwtX0sLef4NRQ9MpYGdlQE2MSE2AQEaFsD6uwY1/Tf+7EAhdt52I0L+6R0Y9QGu9hgABAAl/88HqQYEABcAGwAnADEAAAERJiYjIgYUFjMyNjcRBgYjIiYQNjMyFhMjATMDIgYVFBYzMjY1NCYnMhYQBiMiJhA2Au5UXDBbZWVbNF1PSHo91/Pz1z15C/wDX/waREtLREFLS0HN5+fNz+npBZ/+7EAhdt52I0L+6R4Y9gGu9hj6EwY1/IRxdHNycnN0cej3/lT29gGs9wAAAwAl/88ICgYEABkAMQA1AAABESEVFAYVFBYXFhYzMjY1ESERITUGBiMiJgERJiYjIgYUFjMyNjcRBgYjIiYQNjMyFhMjATME5QEgAQgKDCUZP0wBH/7hEINQkJP+CVRcMFtlZVs0XU9Iej3X8/PXPXkL/ANf/AFHAhVoRM8iZFURFRZybQGz/JFKFkm/BQj+7EAhdt52I0L+6R4Y9gGu9hj6EwY1AAIA6wONBbUF2gAnADQAAAEVJiYjIgYVFBYXFxYWFRQGIyImJzUWFjMyNjU0JicnJiY1NDYzMhY3MxMTMxEjEQcjJxEjAqxKVCQtKRwnP2ZWeX05ckFTXy0nKh0uOVxVd3AyZqzdcnTcr2N7YrAFu4YhFBcgGRQIDBVRRFliFheKKxsZIB0XCg0TVEBQYQ4B/vcBCf3IAU3h4f6zAAMABwAACP0EYAAFABEAGQAAATMRIRUhASEVIRUhFSEVIRUhASEVIREhESEGhuUBkv2J/TkCaf57AW7+kgGS/Yr8SAOh/rH+/f6xA4H9L68Df6+nrs2vBGDa/HoDhgACAQoDkwWwBdUADAAUAAABFzczESMRAyMDESMRIxUjESMRIzUEDmtrzJl7RHybZZ2bmgXV4+P9vgG1/wABAP5LAkKP/k0Bs48AAAQAfwAACbsEYAALABMAFgAgAAABASMDAyMBATMTEzMBIQcjASEBIwEzAwEhFSEVIRUhESEIiAEz7s/O7wE0/tjvwsHw+2z+mjjmAUgBEQFJ5v6b83n8FwK9/kcBn/5h/vwByf43ATL+zgHJAbf+3wEh/SOjA4D8gAFJAWUBstrR2v4lAAEAIwAABeUGFAAnAAABFSMiBwYVFSE1NDc2MzMVIyIHBhUVIREhESERIREhESMRMzU0NzYzAzKyRBwaAXBcXMH2skQbGwET/u3+vf6Q/r2goFxcwQYU6xscRE5Ot1dY6xscRE7/APygA2D8oANgAQBOt1dYAAACACcAAAS7BhQAAwAZAAABIREhAxUjIgYVFSERIREhESERIxEzNTQ2MwN2AUX+u0KyRDQCsf67/pT+u56euMAGFP7cASTrN0RO+6ADYPygA2ABAE63rwAAAQAjAAAEuwYUABUAAAEhESERIyIGFRUzESMRIREjETM1NDYCPAJ//rv2RDb8/P69oKC4BhT57AUpN0RO/wD8oANgAQBOt68AAgAjAAAHbQYUACoALgAAARUjIgcGFRUhNTQ3NjMzFSMiBwYVFSERIREhESMhESERIREjETM1NDc2MyEhESEDMrJEHBoBcFxcwfayQxobArL+u/6TAv69/pD+vaCgXFzBA+wBRf67BhTrGxxETk63V1jrGxxETvugA2D8oANg/KADYAEATrdXWP7cAAABACMAAAdvBhQAKQAAARUjIgcGFRUhNTQ3NjMhESERIyIHBhUVMxEjESERIREhESMRMzU0NzYzAzKyRBwaAXBcXMECgP6790QbG/39/r3+kP69oKBcXMEGFOsbHEROTrdXWPnsBSkbHERO/wD8oANg/KADYAEATrdXWAAAAQBf/+MHLQXvAFUAAAEmNTQ3NjMyFxYVFSERIREUFxYzMxEhIicmNREjETM1NCcmIyIHBhUUFxEmJiMiBwYVFBcWFxcWFxYVFAYjIicmJxEWFxYzMjY1NCcmJycmJjU0NjMyApAFdHHOsnp2AU3+tBwcUqb+7L9PUKGhJyQ+NS0pI2fBVVwsLSIhWDj9UFbu7GRrY3dgZWZoXmAhHGc5163c4zkEdRsch19dX1yITP8A/iVOGxz/AFhZ1AHbAQA/MCYkKSY4MCX+8DAwGRo1KxcXCwkoS1Crs7QRECUBEDQaGjo5MBgWDggeoqWyrAAAAv0YBQD/TwX2AAMABwAAATMVIyUzFSP9GNPTAWPU1AX29vb2AAAB/a8E7v9gBfYAAwAAATMBI/5h//7/sAX2/vgAAfz6BO7/bAX4ACMAAAEnJicmIyIGFRUjNDY1NDYzMhYXFxYWMzI2NTMUBhUUBiMiJv41MgMGKRkdJH0CYE4iQiM1EyMPISN9AWFOIj8FHyMCBBo8MgYFFAVqghkYJw4PPDkGFAVqgRYAAAH9BwTu/rgF9gADAAABEyMB/gWzsf8ABfb++AEIAAH84ATu/4YF9gAGAAABIRMjJwcj/akBFcigs7OgBfb++KGhAAEAAP/jAykF1QAPAAA1ERYWMzI2NREhERAGIyImQpVMWVMBWs7tVbtKAXJYXHR/A9r8Cv7v6zQAAQCbAAAChAYUAAsAABMhERQWMzMVIyImNZsBQkRcB265wgYU+7qHXOvt4QABAHcAAAM6BdUACwAAExEhESMRMxEhETMRdwLDtrb9PbQEsgEj/t38cf7dASMDjwABAJD+RgSFBGAAJQAAJQYGIyImNREhFRQCFRQWFxYWMzI2NREhERAAISImJxEWFjMyNjUDQ0mjYq63AUQCDQ8UQCllcwFC/s3+3V+wWVWiUZ+VomJd7uMCrHBb/u0uh3cbIyasmQIp/BH+8v7jICEBFzY1mqQAAAANAKIAAwABBAkAAAEwAAAAAwABBAkAAQAqATAAAwABBAkAAgAIAVoAAwABBAkAAwA0AWIAAwABBAkABAA0AWIAAwABBAkABQAYAZYAAwABBAkABgAwAa4AAwABBAkACAAiAd4AAwABBAkACwA6AgAAAwABBAkADSU6AjoAAwABBAkADgBoJ3QAAwABBAkAEAAWJ9wAAwABBAkAEQAcJ/IAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADMAIABiAHkAIABCAGkAdABzAHQAcgBlAGEAbQAsACAASQBuAGMALgAgAEEAbABsACAAUgBpAGcAaAB0AHMAIABSAGUAcwBlAHIAdgBlAGQALgAKAEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAA2ACAAYgB5ACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgALgAgAEEAbABsACAAUgBpAGcAaAB0AHMAIABSAGUAcwBlAHIAdgBlAGQALgAKAEQAZQBqAGEAVgB1ACAAYwBoAGEAbgBnAGUAcwAgAGEAcgBlACAAaQBuACAAcAB1AGIAbABpAGMAIABkAG8AbQBhAGkAbgAKAEQAZQBqAGEAVgB1ACAAUwBhAG4AcwAgAEMAbwBuAGQAZQBuAHMAZQBkAEIAbwBsAGQARABlAGoAYQBWAHUAIABTAGEAbgBzACAAQwBvAG4AZABlAG4AcwBlAGQAIABCAG8AbABkAFYAZQByAHMAaQBvAG4AIAAyAC4AMwAzAEQAZQBqAGEAVgB1AFMAYQBuAHMAQwBvAG4AZABlAG4AcwBlAGQALQBCAG8AbABkAEQAZQBqAGEAVgB1ACAAZgBvAG4AdABzACAAdABlAGEAbQBoAHQAdABwADoALwAvAGQAZQBqAGEAdgB1AC4AcwBvAHUAcgBjAGUAZgBvAHIAZwBlAC4AbgBlAHQARgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAEIAaQB0AHMAdAByAGUAYQBtACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAC4AIABEAGUAagBhAFYAdQAgAGMAaABhAG4AZwBlAHMAIABhAHIAZQAgAGkAbgAgAHAAdQBiAGwAaQBjACAAZABvAG0AYQBpAG4ALgAgAEcAbAB5AHAAaABzACAAaQBtAHAAbwByAHQAZQBkACAAZgByAG8AbQAgAEEAcgBlAHYAIABmAG8AbgB0AHMAIABhAHIAZQAgACgAYwApACAAVABhAHYAbQBqAHUAbgBnACAAQgBhAGgAIAAoAHMAZQBlACAAYgBlAGwAbwB3ACkACgAKAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAEYAbwBuAHQAcwAgAEMAbwBwAHkAcgBpAGcAaAB0AAoALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ACgAKAEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAAzACAAYgB5ACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4AIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABpAHMACgBhACAAdAByAGEAZABlAG0AYQByAGsAIABvAGYAIABCAGkAdABzAHQAcgBlAGEAbQAsACAASQBuAGMALgAKAAoAUABlAHIAbQBpAHMAcwBpAG8AbgAgAGkAcwAgAGgAZQByAGUAYgB5ACAAZwByAGEAbgB0AGUAZAAsACAAZgByAGUAZQAgAG8AZgAgAGMAaABhAHIAZwBlACwAIAB0AG8AIABhAG4AeQAgAHAAZQByAHMAbwBuACAAbwBiAHQAYQBpAG4AaQBuAGcAIABhACAAYwBvAHAAeQAKAG8AZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQBjAGMAbwBtAHAAYQBuAHkAaQBuAGcAIAB0AGgAaQBzACAAbABpAGMAZQBuAHMAZQAgACgAIgBGAG8AbgB0AHMAIgApACAAYQBuAGQAIABhAHMAcwBvAGMAaQBhAHQAZQBkAAoAZABvAGMAdQBtAGUAbgB0AGEAdABpAG8AbgAgAGYAaQBsAGUAcwAgACgAdABoAGUAIAAiAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIgApACwAIAB0AG8AIAByAGUAcAByAG8AZAB1AGMAZQAgAGEAbgBkACAAZABpAHMAdAByAGkAYgB1AHQAZQAgAHQAaABlAAoARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsACAAaQBuAGMAbAB1AGQAaQBuAGcAIAB3AGkAdABoAG8AdQB0ACAAbABpAG0AaQB0AGEAdABpAG8AbgAgAHQAaABlACAAcgBpAGcAaAB0AHMAIAB0AG8AIAB1AHMAZQAsACAAYwBvAHAAeQAsACAAbQBlAHIAZwBlACwACgBwAHUAYgBsAGkAcwBoACwAIABkAGkAcwB0AHIAaQBiAHUAdABlACwAIABhAG4AZAAvAG8AcgAgAHMAZQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsACAAYQBuAGQAIAB0AG8AIABwAGUAcgBtAGkAdAAKAHAAZQByAHMAbwBuAHMAIAB0AG8AIAB3AGgAbwBtACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAaQBzACAAZgB1AHIAbgBpAHMAaABlAGQAIAB0AG8AIABkAG8AIABzAG8ALAAgAHMAdQBiAGoAZQBjAHQAIAB0AG8AIAB0AGgAZQAKAGYAbwBsAGwAbwB3AGkAbgBnACAAYwBvAG4AZABpAHQAaQBvAG4AcwA6AAoACgBUAGgAZQAgAGEAYgBvAHYAZQAgAGMAbwBwAHkAcgBpAGcAaAB0ACAAYQBuAGQAIAB0AHIAYQBkAGUAbQBhAHIAawAgAG4AbwB0AGkAYwBlAHMAIABhAG4AZAAgAHQAaABpAHMAIABwAGUAcgBtAGkAcwBzAGkAbwBuACAAbgBvAHQAaQBjAGUAIABzAGgAYQBsAGwACgBiAGUAIABpAG4AYwBsAHUAZABlAGQAIABpAG4AIABhAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMALgAKAAoAVABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQALAAgAGEAbAB0AGUAcgBlAGQALAAgAG8AcgAgAGEAZABkAGUAZAAgAHQAbwAsACAAYQBuAGQAIABpAG4AIABwAGEAcgB0AGkAYwB1AGwAYQByAAoAdABoAGUAIABkAGUAcwBpAGcAbgBzACAAbwBmACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAaQBuACAAdABoAGUAIABGAG8AbgB0AHMAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkAAoAYQBkAGQAaQB0AGkAbwBuAGEAbAAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAG0AYQB5ACAAYgBlACAAYQBkAGQAZQBkACAAdABvACAAdABoAGUAIABGAG8AbgB0AHMALAAgAG8AbgBsAHkAIABpAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAKAGEAcgBlACAAcgBlAG4AYQBtAGUAZAAgAHQAbwAgAG4AYQBtAGUAcwAgAG4AbwB0ACAAYwBvAG4AdABhAGkAbgBpAG4AZwAgAGUAaQB0AGgAZQByACAAdABoAGUAIAB3AG8AcgBkAHMAIAAiAEIAaQB0AHMAdAByAGUAYQBtACIAIABvAHIAIAB0AGgAZQAgAHcAbwByAGQACgAiAFYAZQByAGEAIgAuAAoACgBUAGgAaQBzACAATABpAGMAZQBuAHMAZQAgAGIAZQBjAG8AbQBlAHMAIABuAHUAbABsACAAYQBuAGQAIAB2AG8AaQBkACAAdABvACAAdABoAGUAIABlAHgAdABlAG4AdAAgAGEAcABwAGwAaQBjAGEAYgBsAGUAIAB0AG8AIABGAG8AbgB0AHMAIABvAHIAIABGAG8AbgB0AAoAUwBvAGYAdAB3AGEAcgBlACAAdABoAGEAdAAgAGgAYQBzACAAYgBlAGUAbgAgAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkACAAaQBzACAAZABpAHMAdAByAGkAYgB1AHQAZQBkACAAdQBuAGQAZQByACAAdABoAGUAIAAiAEIAaQB0AHMAdAByAGUAYQBtAAoAVgBlAHIAYQAiACAAbgBhAG0AZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGEAcwAgAHAAYQByAHQAIABvAGYAIABhACAAbABhAHIAZwBlAHIAIABzAG8AZgB0AHcAYQByAGUAIABwAGEAYwBrAGEAZwBlACAAYgB1AHQAIABuAG8ACgBjAG8AcAB5ACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABiAHkAIABpAHQAcwBlAGwAZgAuAAoACgBUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABJAFMAIABQAFIATwBWAEkARABFAEQAIAAiAEEAUwAgAEkAUwAiACwAIABXAEkAVABIAE8AVQBUACAAVwBBAFIAUgBBAE4AVABZACAATwBGACAAQQBOAFkAIABLAEkATgBEACwAIABFAFgAUABSAEUAUwBTAAoATwBSACAASQBNAFAATABJAEUARAAsACAASQBOAEMATABVAEQASQBOAEcAIABCAFUAVAAgAE4ATwBUACAATABJAE0ASQBUAEUARAAgAFQATwAgAEEATgBZACAAVwBBAFIAUgBBAE4AVABJAEUAUwAgAE8ARgAgAE0ARQBSAEMASABBAE4AVABBAEIASQBMAEkAVABZACwACgBGAEkAVABOAEUAUwBTACAARgBPAFIAIABBACAAUABBAFIAVABJAEMAVQBMAEEAUgAgAFAAVQBSAFAATwBTAEUAIABBAE4ARAAgAE4ATwBOAEkATgBGAFIASQBOAEcARQBNAEUATgBUACAATwBGACAAQwBPAFAAWQBSAEkARwBIAFQALAAgAFAAQQBUAEUATgBUACwACgBUAFIAQQBEAEUATQBBAFIASwAsACAATwBSACAATwBUAEgARQBSACAAUgBJAEcASABUAC4AIABJAE4AIABOAE8AIABFAFYARQBOAFQAIABTAEgAQQBMAEwAIABCAEkAVABTAFQAUgBFAEEATQAgAE8AUgAgAFQASABFACAARwBOAE8ATQBFAAoARgBPAFUATgBEAEEAVABJAE8ATgAgAEIARQAgAEwASQBBAEIATABFACAARgBPAFIAIABBAE4AWQAgAEMATABBAEkATQAsACAARABBAE0AQQBHAEUAUwAgAE8AUgAgAE8AVABIAEUAUgAgAEwASQBBAEIASQBMAEkAVABZACwAIABJAE4AQwBMAFUARABJAE4ARwAKAEEATgBZACAARwBFAE4ARQBSAEEATAAsACAAUwBQAEUAQwBJAEEATAAsACAASQBOAEQASQBSAEUAQwBUACwAIABJAE4AQwBJAEQARQBOAFQAQQBMACwAIABPAFIAIABDAE8ATgBTAEUAUQBVAEUATgBUAEkAQQBMACAARABBAE0AQQBHAEUAUwAsAAoAVwBIAEUAVABIAEUAUgAgAEkATgAgAEEATgAgAEEAQwBUAEkATwBOACAATwBGACAAQwBPAE4AVABSAEEAQwBUACwAIABUAE8AUgBUACAATwBSACAATwBUAEgARQBSAFcASQBTAEUALAAgAEEAUgBJAFMASQBOAEcAIABGAFIATwBNACwAIABPAFUAVAAgAE8ARgAKAFQASABFACAAVQBTAEUAIABPAFIAIABJAE4AQQBCAEkATABJAFQAWQAgAFQATwAgAFUAUwBFACAAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAATwBSACAARgBSAE8ATQAgAE8AVABIAEUAUgAgAEQARQBBAEwASQBOAEcAUwAgAEkATgAgAFQASABFAAoARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAuAAoACgBFAHgAYwBlAHAAdAAgAGEAcwAgAGMAbwBuAHQAYQBpAG4AZQBkACAAaQBuACAAdABoAGkAcwAgAG4AbwB0AGkAYwBlACwAIAB0AGgAZQAgAG4AYQBtAGUAcwAgAG8AZgAgAEcAbgBvAG0AZQAsACAAdABoAGUAIABHAG4AbwBtAGUACgBGAG8AdQBuAGQAYQB0AGkAbwBuACwAIABhAG4AZAAgAEIAaQB0AHMAdAByAGUAYQBtACAASQBuAGMALgAsACAAcwBoAGEAbABsACAAbgBvAHQAIABiAGUAIAB1AHMAZQBkACAAaQBuACAAYQBkAHYAZQByAHQAaQBzAGkAbgBnACAAbwByAAoAbwB0AGgAZQByAHcAaQBzAGUAIAB0AG8AIABwAHIAbwBtAG8AdABlACAAdABoAGUAIABzAGEAbABlACwAIAB1AHMAZQAgAG8AcgAgAG8AdABoAGUAcgAgAGQAZQBhAGwAaQBuAGcAcwAgAGkAbgAgAHQAaABpAHMAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlAAoAdwBpAHQAaABvAHUAdAAgAHAAcgBpAG8AcgAgAHcAcgBpAHQAdABlAG4AIABhAHUAdABoAG8AcgBpAHoAYQB0AGkAbwBuACAAZgByAG8AbQAgAHQAaABlACAARwBuAG8AbQBlACAARgBvAHUAbgBkAGEAdABpAG8AbgAgAG8AcgAgAEIAaQB0AHMAdAByAGUAYQBtAAoASQBuAGMALgAsACAAcgBlAHMAcABlAGMAdABpAHYAZQBsAHkALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAZgBvAG4AdABzACAAYQB0ACAAZwBuAG8AbQBlACAAZABvAHQACgBvAHIAZwAuACAACgAKAEEAcgBlAHYAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAANgAgAGIAeQAgAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnAAoAYQAgAGMAbwBwAHkAIABvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkAAoAYQBzAHMAbwBjAGkAYQB0AGUAZAAgAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUACgBhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAgAG0AbwBkAGkAZgBpAGMAYQB0AGkAbwBuAHMAIAB0AG8AIAB0AGgAZQAgAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAKAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsACAAcAB1AGIAbABpAHMAaAAsAAoAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvAAoAdABoAGUAIABmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlAAoAcwBoAGEAbABsACAAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuAAoAcABhAHIAdABpAGMAdQBsAGEAcgAgAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUACgBtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlAAoARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAKAHQAaABlACAAdwBvAHIAZABzACAAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkACAAIgBBAHIAZQB2ACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzAAoAbwByACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAACgAiAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoACAAQQByAGUAdgAiACAAbgBhAG0AZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGEAcwAgAHAAYQByAHQAIABvAGYAIABhACAAbABhAHIAZwBlAHIAIABzAG8AZgB0AHcAYQByAGUAIABwAGEAYwBrAGEAZwBlACAAYgB1AHQACgBuAG8AIABjAG8AcAB5ACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABiAHkACgBpAHQAcwBlAGwAZgAuAAoACgBUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABJAFMAIABQAFIATwBWAEkARABFAEQAIAAiAEEAUwAgAEkAUwAiACwAIABXAEkAVABIAE8AVQBUACAAVwBBAFIAUgBBAE4AVABZACAATwBGACAAQQBOAFkAIABLAEkATgBEACwACgBFAFgAUABSAEUAUwBTACAATwBSACAASQBNAFAATABJAEUARAAsACAASQBOAEMATABVAEQASQBOAEcAIABCAFUAVAAgAE4ATwBUACAATABJAE0ASQBUAEUARAAgAFQATwAgAEEATgBZACAAVwBBAFIAUgBBAE4AVABJAEUAUwAgAE8ARgAKAE0ARQBSAEMASABBAE4AVABBAEIASQBMAEkAVABZACwAIABGAEkAVABOAEUAUwBTACAARgBPAFIAIABBACAAUABBAFIAVABJAEMAVQBMAEEAUgAgAFAAVQBSAFAATwBTAEUAIABBAE4ARAAgAE4ATwBOAEkATgBGAFIASQBOAEcARQBNAEUATgBUAAoATwBGACAAQwBPAFAAWQBSAEkARwBIAFQALAAgAFAAQQBUAEUATgBUACwAIABUAFIAQQBEAEUATQBBAFIASwAsACAATwBSACAATwBUAEgARQBSACAAUgBJAEcASABUAC4AIABJAE4AIABOAE8AIABFAFYARQBOAFQAIABTAEgAQQBMAEwACgBUAEEAVgBNAEoATwBOAEcAIABCAEEASAAgAEIARQAgAEwASQBBAEIATABFACAARgBPAFIAIABBAE4AWQAgAEMATABBAEkATQAsACAARABBAE0AQQBHAEUAUwAgAE8AUgAgAE8AVABIAEUAUgAgAEwASQBBAEIASQBMAEkAVABZACwACgBJAE4AQwBMAFUARABJAE4ARwAgAEEATgBZACAARwBFAE4ARQBSAEEATAAsACAAUwBQAEUAQwBJAEEATAAsACAASQBOAEQASQBSAEUAQwBUACwAIABJAE4AQwBJAEQARQBOAFQAQQBMACwAIABPAFIAIABDAE8ATgBTAEUAUQBVAEUATgBUAEkAQQBMAAoARABBAE0AQQBHAEUAUwAsACAAVwBIAEUAVABIAEUAUgAgAEkATgAgAEEATgAgAEEAQwBUAEkATwBOACAATwBGACAAQwBPAE4AVABSAEEAQwBUACwAIABUAE8AUgBUACAATwBSACAATwBUAEgARQBSAFcASQBTAEUALAAgAEEAUgBJAFMASQBOAEcACgBGAFIATwBNACwAIABPAFUAVAAgAE8ARgAgAFQASABFACAAVQBTAEUAIABPAFIAIABJAE4AQQBCAEkATABJAFQAWQAgAFQATwAgAFUAUwBFACAAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAATwBSACAARgBSAE8ATQAKAE8AVABIAEUAUgAgAEQARQBBAEwASQBOAEcAUwAgAEkATgAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAuAAoACgBFAHgAYwBlAHAAdAAgAGEAcwAgAGMAbwBuAHQAYQBpAG4AZQBkACAAaQBuACAAdABoAGkAcwAgAG4AbwB0AGkAYwBlACwAIAB0AGgAZQAgAG4AYQBtAGUAIABvAGYAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAHMAaABhAGwAbAAgAG4AbwB0AAoAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAgAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIACgBkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAKAGYAcgBvAG0AIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAARgBvAHIAIABmAHUAcgB0AGgAZQByACAAaQBuAGYAbwByAG0AYQB0AGkAbwBuACwAIABjAG8AbgB0AGEAYwB0ADoAIAB0AGEAdgBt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AAAAAAAAAAAAAAAAAAAAAAAA/7cAAAAA/8kAAAAAAAAAAAAAAAD+rf7T/q3/Tv88/7cAAP+3AAAAAAAAAAAAAAAAAAD/RAAA/0QAAAAA/0QAAAAA/2sAAAAAAAAAAP/c/0T/RP9E/0T/RP9rAAAAAAAAAAD/3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/wQAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/kP/c/5AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAI0AVgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/JAAAAAP/JAAAAAAAAAAAAAAAAAAAAAAAAAAD/yf/J/9MAAAAAAAAAAP7TAAD+3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVgAmAAD/WQAA/1kAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/30AAP99AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP9hAAD/RAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/0wAm/9MAAP/cAAAAAAAAAAAAAAAA/9wAAP+3/9wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/FQAA/6QAAAAAAAAAAAAmAAAAAABLAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/vgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/vgAAP+kAAAAAAAAAAAAAAAAAAAAJgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP7TAAAAAAAAAAAAAAAAAAAAAAAAAAEAOQAOACIAIwAkACUAJwAoACwALQAwADEAMgAzADQANQA2ADcAOAA5ADoAOwBCAEcATABTAFcAWABaAIAAgQCCAIMAhACGAIcAkACSAJMAlACVAJYAmACZAJoAmwCcAJ0AoAChAKIAowCkAKUAvQC/AMcAyQACACgAIgAiAAEAIwAjAAIAJAAkAAMAJQAlAAQAJwAnAAUAKAAoAAYALAAsAAcALQAtAAgAMAAwAAkAMQAxAAoAMgAyAAsAMwAzAAwANAA0AA0ANQA1AA4ANgA2AA8ANwA3ABAAOAA4ABEAOQA5ABIAOgA6ABMAOwA7ABQAQgBCABUARwBHABYATABMABcAUwBTABgAVwBXABkAWABYABoAWgBaABsAgACEAAEAhgCGABQAhwCHAAMAkACQAAQAkgCWAAkAmACYABwAmQCcAA8AnQCdABMAoAClABUAvQC9ABsAvwC/ABsAxwDHAB0AyQDJAB4AAgA1AA0ADQABAA4ADgACAA8ADwADABsAHAAEACIAIgAFACQAJAAGACsAKwAHADAAMAAIADQANAAJADUANQAKADYANgALADcANwAMADgAOAANADkAOQAOADoAOgAPAEIAQgAQAEQARAARAEYARgASAEoASgATAE0ATQAUAFAAUAAVAFMAUwAWAFQAVAAXAFYAVgAYAFcAVwAZAFgAWAAaAFoAWgAbAIAAhAAFAIYAhgAcAIcAhwAGAJIAlgAIAJgAmAAdAJkAnAALAJ0AnQAPAKAAoAAeAKEAoQAQAKIApQAeAKYApgAfAKcApwARAKgAqAAgAKkAqQASAKoAqwAgALIAsgAhALMAswAVALQAtgAhALgAuAAiALkAuQAjALoAugAYALsAvAAjAL0AvQAbAL8AvwAbAMgAyAAkAMoAygAlAAEAAAAKAKYA5AAUREZMVAB6YXJhYgCYYXJtbgCYYnJhaQCYY2FucwCYY2hlcgCYY3lybACYZ2VvcgCYZ3JlawCYaGFuaQCYaGVicgCYa2FuYQCYbGFvIACYbGF0bgCGbWF0aACYbmtvIACYb2dhbQCYcnVucgCYdGZuZwCYdGhhaQCYAAQAAAAA//8AAQABAAQAAAAA//8ABAAAAAIAAwAEAAAAAAAFYWFsdAAgZGxpZwAmZGxpZwAsbGlnYQAyc2FsdAA4AAAAAQAEAAAAAQACAAAAAQABAAAAAQAAAAAAAQADAAUADABmAIYBKgFMAAQAAAABAAgAAQBKAAIACgA4AAUADAAUABwAIgAoAN8AAwBHAE0A3gADAEcASgDdAAIATQDcAAIASgDbAAIARwACAAYADADfAAIATQDeAAIASgABAAIARwDbAAQAAAABAAgAAQASAAEACAABAAQA4AACAFUAAQABAFQABAAAAAEACAABAIgACAAWACgAOgBGAFAAWgBmAHIAAgAGAAwA0QACACAAzQACAAIAAgAGAAwA0AACAAIAzwACACAAAQAEANoAAwAiADkAAQAEANMAAgBUAAEABADXAAIALgABAAQA2AADACYALQABAAQA1AADABAARAACAAYADgDWAAMAEABWANUAAwAQAFAAAQAIAAIAIAAnADMANAA1AEIARAABAAAAAQAIAAIADgAEAOgA5gDBAOcAAQAEACoAKwBCAE0AAwAAAAEACAABACQABQAQABQAGAAcACAAAQDoAAEA5gABAMEAAQDnAAEA6QABAAUAKgArAEIATQBaAAA=";
var DEJAVU_SERIF_BI_B64 = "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FBgDEw4QBRMhAxIRLQUSfQMRCR0FES0DEA8cBRD+Aw8OEAUPHAMOEAMOgAQNDAsFDfoDDAsDDEAECw8DCgkdBQq7AwkdAwgHEwUIuwMHEwMGBQoFBhQDBQoDBUAEBAMSBQQXAwSABAMBDwUDEgMDQAQCAQ8FAv4DAQ8DAYAEAA4DAbgBZIWNASsrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKwArKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysrKysdAAACAAIBewACAAIAAgBgAPYBEABqAHkAAAACAFYAAgFcAWIAeQCHAWIAjwBgAXsBmAF7AE4AXAA9AIUA8gCHAYEAAgACAR8BgQGBAawAAAAAAL4AAgC+AAAAAAC+AR8BrABWAAAAVABxAIEAmAACAAIAxwRcBGYEewRmAWIBiwGLAAIA3QCBAJgELQQtBCkAAACBAAAAewFiAWIAAACBAT8BPwEpAGYARAApAKIAAAD2AIEAeQCaAQoFzQBWAMUBJQBoAL4BTgC+AaQBBgEIAAIB1QEOAmYBDAAAAHMEAAAAAB0AAgF7BdUAagB1AHkBCgXVBdUF1QXwAGoAZAB5BdUGFAL2AXsBSAB5AQYEYADlAHkAcQBxAQoBMwMzAvgAAgFOAHkAiQC+AAIBqgACA2oAAARgBGAEJwQnBCcERABiAGoApgB5AHkAnAJiAjMEJwGqAAIBYgAAAD0A2wC2AEQAKQBmAJEAAABSAKoAAABSAAAD/ADTAzUBZgBWAFYAAAAZBcEAVgdKASEGDgEvB38AVAAABh0AgQJmAB8DRABzAAAUAAAAABUAFQA2AEoAhgDeATABmwGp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AGIAbABpAGMAIABkAG8AbQBhAGkAbgAKAEQAZQBqAGEAVgB1ACAAUwBlAHIAaQBmAEIAbwBsAGQAIABJAHQAYQBsAGkAYwBEAGUAagBhAFYAdQAgAFMAZQByAGkAZgAgAEIAbwBsAGQAIABJAHQAYQBsAGkAYwBWAGUAcgBzAGkAbwBuACAAMgAuADMANQBEAGUAagBhAFYAdQBTAGUAcgBpAGYALQBCAG8AbABkAEkAdABhAGwAaQBjAEQAZQBqAGEAVgB1ACAAZgBvAG4AdABzACAAdABlAGEAbQBoAHQAdABwADoALwAvAGQAZQBqAGEAdgB1AC4AcwBvAHUAcgBjAGUAZgBvAHIAZwBlAC4AbgBlAHQARgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAEIAaQB0AHMAdAByAGUAYQBtACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAC4AIABEAGUAagBhAFYAdQAgAGMAaABhAG4AZwBlAHMAIABhAHIAZQAgAGkAbgAgAHAAdQBiAGwAaQBjACAAZABvAG0AYQBpAG4ALgAKAAoAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAARgBvAG4AdABzACAAQwBvAHAAeQByAGkAZwBoAHQACgAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAKAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADMAIABiAHkAIABCAGkAdABzAHQAcgBlAGEAbQAsACAASQBuAGMALgAgAEEAbABsACAAUgBpAGcAaAB0AHMAIABSAGUAcwBlAHIAdgBlAGQALgAgAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAGkAcwAgAGEAIAB0AHIAYQBkAGUAbQBhAHIAawAgAG8AZgAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuAAoACgBQAGUAcgBtAGkAcwBzAGkAbwBuACAAaQBzACAAaABlAHIAZQBiAHkAIABnAHIAYQBuAHQAZQBkACwAIABmAHIAZQBlACAAbwBmACAAYwBoAGEAcgBnAGUALAAgAHQAbwAgAGEAbgB5ACAAcABlAHIAcwBvAG4AIABvAGIAdABhAGkAbgBpAG4AZwAgAGEAIABjAG8AcAB5ACAAbwBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAGMAYwBvAG0AcABhAG4AeQBpAG4AZwAgAHQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAKAAiAEYAbwBuAHQAcwAiACkAIABhAG4AZAAgAGEAcwBzAG8AYwBpAGEAdABlAGQAIABkAG8AYwB1AG0AZQBuAHQAYQB0AGkAbwBuACAAZgBpAGwAZQBzACAAKAB0AGgAZQAgACIARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAiACkALAAgAHQAbwAgAHIAZQBwAHIAbwBkAHUAYwBlACAAYQBuAGQAIABkAGkAcwB0AHIAaQBiAHUAdABlACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABpAG4AYwBsAHUAZABpAG4AZwAgAHcAaQB0AGgAbwB1AHQAIABsAGkAbQBpAHQAYQB0AGkAbwBuACAAdABoAGUAIAByAGkAZwBoAHQAcwAgAHQAbwAgAHUAcwBlACwAIABjAG8AcAB5ACwAIABtAGUAcgBnAGUALAAgAHAAdQBiAGwAaQBzAGgALAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUALAAgAGEAbgBkAC8AbwByACAAcwBlAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABhAG4AZAAgAHQAbwAgAHAAZQByAG0AaQB0ACAAcABlAHIAcwBvAG4AcwAgAHQAbwAgAHcAaABvAG0AIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABmAHUAcgBuAGkAcwBoAGUAZAAgAHQAbwAgAGQAbwAgAHMAbwAsACAAcwB1AGIAagBlAGMAdAAgAHQAbwAgAHQAaABlACAAZgBvAGwAbABvAHcAaQBuAGcAIABjAG8AbgBkAGkAdABpAG8AbgBzADoACgAKAFQAaABlACAAYQBiAG8AdgBlACAAYwBvAHAAeQByAGkAZwBoAHQAIABhAG4AZAAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbgBvAHQAaQBjAGUAcwAgAGEAbgBkACAAdABoAGkAcwAgAHAAZQByAG0AaQBzAHMAaQBvAG4AIABuAG8AdABpAGMAZQAgAHMAaABhAGwAbAAgAGIAZQAgAGkAbgBjAGwAdQBkAGUAZAAgAGkAbgAgAGEAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AHkAcABlAGYAYQBjAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAsACAAYQBsAHQAZQByAGUAZAAsACAAbwByACAAYQBkAGQAZQBkACAAdABvACwAIABhAG4AZAAgAGkAbgAgAHAAYQByAHQAaQBjAHUAbABhAHIAIAB0AGgAZQAgAGQAZQBzAGkAZwBuAHMAIABvAGYAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABpAG4AIAB0AGgAZQAgAEYAbwBuAHQAcwAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABhAGQAZABpAHQAaQBvAG4AYQBsACAAZwBsAHkAcABoAHMAIABvAHIAIAAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlACAARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAgAHQAaABlACAAdwBvAHIAZABzACAAIgBCAGkAdABzAHQAcgBlAGEAbQAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkACAAIgBWAGUAcgBhACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzACAAbwByACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAAIgBCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0ACAAbgBvACAAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5ACAAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsACAARQBYAFAAUgBFAFMAUwAgAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYAIABNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsACAARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAgAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsACAAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMACAAQgBJAFQAUwBUAFIARQBBAE0AIABPAFIAIABUAEgARQAgAEcATgBPAE0ARQAgAEYATwBVAE4ARABBAFQASQBPAE4AIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsACAASQBOAEMATABVAEQASQBOAEcAIABBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAgAEQAQQBNAEEARwBFAFMALAAgAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHACAARgBSAE8ATQAsACAATwBVAFQAIABPAEYAIABUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0AIABPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlAHMAIABvAGYAIABHAG4AbwBtAGUALAAgAHQAaABlACAARwBuAG8AbQBlACAARgBvAHUAbgBkAGEAdABpAG8AbgAsACAAYQBuAGQAIABCAGkAdABzAHQAcgBlAGEAbQAgAEkAbgBjAC4ALAAgAHMAaABhAGwAbAAgAG4AbwB0ACAAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAgAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIAIABkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAgAGYAcgBvAG0AIAB0AGgAZQAgAEcAbgBvAG0AZQAgAEYAbwB1AG4AZABhAHQAaQBvAG4AIABvAHIAIABCAGkAdABzAHQAcgBlAGEAbQAgAEkAbgBjAC4ALAAgAHIAZQBzAHAAZQBjAHQAaQB2AGUAbAB5AC4AIABGAG8AcgAgAGYAdQByAHQAaABlAHIAIABpAG4AZgBvAHIAbQBhAHQAaQBvAG4ALAAgAGMAbwBuAHQAYQBjAHQAOgAgAGYAbwBuAHQAcwAgAGEAdAAgAGcAbgBvAG0AZQAgAGQAbwB0ACAAbwByAGcALgAgAAoAaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AC8AdwBpAGsAaQAvAGkAbgBkAGUAeAAuAHAAaABwAC8ATABpAGMAZQBuAHMAZQADAAD/9QAA/34AWgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAIAAL//wADAAEAAAAMAAAAAAAAAAIABQABAL8AAQDEAMsAAQDOAM4AAQDPANQAAgDaAN0AAQAAAAEAAAAKADAAPgAEREZMVAAaY3lybAAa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AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJcAQQCXAAAAAP+tAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/2sAAP9EAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABLAEsASwBLAAD/WQAA/zIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEsASwBLAEsAAAAA/9wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/zwAAP8VAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABLAEsASwBLAAAAAAAAAAAAAAAAAAAAAP+3AAAAAP9rAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP+3AEv/twAA/9wAAAAAAAAAAAAAAAAAAP/cAAAAAP/cAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/vgAJv7TAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/3AAA/5oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/uYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/AwAAAAAAAAAAAAAAAAAAAAAAAAAAAAD+5gAAAAAAAAAAAAAAAAAAADkAOQA5ADkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8DAAAAAAAAAAAAAAAAAAIAFQAOAA4AAAAiACgAAQArAC0ACAAvADsACwBHAEcAGABMAEwAGQBQAFAAGgBTAFMAGwBXAFoAHABrAGsAIAB7AHsAIQCAAIQAIgCGAIsAJwCQAJYALQCYAJ4ANACwALAAOwCyALYAPAC4ALgAQQC9AL8AQgDGAMYARQDIAMgARgACADMAIgAiAAEAIwAjAAIAJAAkAAMAJQAlAAQAJgAmAAUAJwAnAAYAKAAoAAcAKwArAAgALAAsAAkALQAtAAoALwAvAAsAMAAwAAwAMQAxAA0AMgAyAA4AMwAzAA8ANAA0ABAANQA1ABEANgA2ABIANwA3ABMAOAA4ABQAOQA5ABUAOgA6ABYAOwA7AAMARwBHABcATABMABgAUABQABkAUwBTABoAVwBYABsAWQBZABwAWgBaAB0AawBrAB4AewB7AB4AgACEAAEAhgCGAAUAhwCHAAMAiACLAAUAkACQAB8AkQCRAAsAkgCWAAwAmACYAAwAmQCcABIAnQCdABYAngCeACAAsACwABkAsgC2ABkAuAC4ABkAvQC9AB0AvgC+ACEAvwC/AB0AxgDGACIAyADIACMAAgA1AA0ADQABAA4ADgACAA8ADwADABsAHAAEACIAIgAFACQAJAAGACgAKAAHACsAKwAIADAAMAAJADQANAAKADUANQALADYANgAMADcANwANADgAOAAOADkAOQAPADoAOgAQAEIAQgARAEQARAASAEYARgATAEcARwAUAEoASgAVAE0ATQAWAFAAUAATAFMAUwAXAFQAVAAYAFUAVQAUAFYAVgAZAFcAVwAaAFgAWAAbAFoAWgAcAGsAawAdAHsAewAdAIAAhAAFAIYAhgAeAIcAhwAGAJIAlgAJAJgAmAAJAJkAnAAMAJ0AnQAQAKAApQARAKYApgAfAKcApwASAKgAqwATALIAtgATALgAuAAgALkAvAAZAL0AvQAcAL8AvwAcAMYAxgAhAMcAxwAiAMgAyAAjAMkAyQAkANAA0QAUAAEAAAAKANABHAAEREZMVAAaY3lybAAeZ3JlawAebGF0bgAiAHgAAACMAAAAcAASQVpFIACWQ0FUIACAQ1JUIACWRVNQIACAR0FHIACWR0FMIACASVNNIACIS0FaIACWS1JLIACWS1NNIACITFNNIACITU9MIACITlNNIACIUk9NIACIU0tTIACIU1NNIACIVEFUIACWVFJLIACWAAD//wAFAAAAAQACAAMABQAA//8AAQABAAD//wAEAAAAAgADAAUAAP//AAQAAAACAAQABQAGYWFsdAAmY2FzZQAsZGxpZwAybGlnYQA4bGlnYQBAc2FsdABGAAAAAQAEAAAAAQAFAAAAAQACAAAAAgAAAAEAAAABAAAAAAABAAMABgAOADoAZACEAJYAuAAEAAAAAQAIAAEASAABAAgAAwAIABAAFgDTAAMARwBNANEAAgBNAM8AAgBHAAQAAAABAAgAAQAcAAEACAACAAYADgDSAAMARwBKANAAAgBKAAEAAQBHAAQAAAABAAgAAQASAAEACAABAAQA1AACAFUAAQABAFQAAQAAAAEACAACACQAAgDbANoAAwAAAAEACAABABIAAgAKAA4AAQDbAAEA2gABAAIASACmAAEAAAABAAgAAgAKAAIA3ADdAAEAAgBhAH8AAA==";

// kh-supabase/functions/_shared/assets/fmcsa_marks.ts
var DOT_SEAL_PNG_B64 = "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";
var FMCSA_SIG_PNG_B64 = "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";

// kh-supabase/functions/_shared/carrier_agreement_variants.ts
var AGREEMENT_VARIANTS = {
  standard: { id: "standard", depositAmount: 500, adminLabel: "Standard \u2013 $500", adminShort: "Standard" },
  v2: { id: "v2", depositAmount: 1e3, adminLabel: "V2 \u2013 $1,000", adminShort: "V2" },
  v3: { id: "v3", depositAmount: 0, adminLabel: "Agreement 3 \u2013 $0 deposit", adminShort: "Agreement 3" }
};
function resolveAgreementVariant(raw) {
  const key = String(raw ?? "").trim().toLowerCase();
  if (key === "v2") return "v2";
  if (key === "v3") return "v3";
  return "standard";
}
function resolveDepositAmount(variant, tier) {
  if (variant === "v3") return 0;
  return tier === "option_new_authority" ? AGREEMENT_VARIANTS[variant].depositAmount : 0;
}
function formatUsd(amount) {
  return `$${Math.max(0, Math.round(amount)).toLocaleString("en-US")}`;
}

// kh-supabase/functions/_shared/agreement_doc.ts
var PAGE_W = 595.28;
var PAGE_H = 841.89;
var L = 39.7;
var R = 555.6;
var W = R - L;
var ASC = 0.925;
var FOOT_RULE_TOP = 805.9;
var FOOT_TOP = 812.48;
var FOOT_SIZE = 8.5;
var baseline = (top, size) => PAGE_H - top - ASC * size;
var INK = rgb(15 / 255, 23 / 255, 42 / 255);
var BODY = rgb(51 / 255, 65 / 255, 85 / 255);
var MUTED = rgb(71 / 255, 85 / 255, 105 / 255);
var LABEL = rgb(100 / 255, 116 / 255, 139 / 255);
var SOFT = rgb(148 / 255, 163 / 255, 184 / 255);
var GRID = rgb(0.796, 0.835, 0.882);
var HAIR = rgb(0.886, 0.91, 0.941);
var SIG_BLUE = rgb(30 / 255, 64 / 255, 175 / 255);
var CERT_INK = rgb(30 / 255, 41 / 255, 59 / 255);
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
  pageNo = 0;
  totalPages = 3;
  legalName = COMPANY_LEGAL_NAME;
  async init() {
    this.doc = await PDFDocument.create();
    this.doc.registerFontkit(fontkit);
    const [reg, bold, italic, script] = await Promise.all([
      this.doc.embedFont(decode(DEJAVU_CONDENSED_B64), { subset: true }),
      this.doc.embedFont(decode(DEJAVU_CONDENSED_BOLD_B64), { subset: true }),
      this.doc.embedFont(decode(DEJAVU_CONDENSED_B64), { subset: true }),
      this.doc.embedFont(decode(DEJAVU_SERIF_BI_B64), { subset: true })
    ]);
    this.fonts = { reg, bold, italic, script };
    this.doc.setTitle(`${COMPANY_LEGAL_NAME} \u2014 Trucking Service Agreement`);
    this.doc.setAuthor(COMPANY_LEGAL_NAME);
    this.doc.setSubject("Carrier Trucking Service Agreement");
  }
  newPage() {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pageNo += 1;
    this.footer();
  }
  footer() {
    const { reg } = this.fonts;
    this.page.drawLine({
      start: { x: 40.1, y: baseline(FOOT_RULE_TOP, 0) },
      end: { x: 555.2, y: baseline(FOOT_RULE_TOP, 0) },
      thickness: 0.75,
      color: HAIR
    });
    const name = this.legalName.replace(/\b\w+/g, (w2) => w2[0] + w2.slice(1).toLowerCase());
    this.page.drawText(`${name} \u2014 Trucking Service Agreement`, {
      x: 42,
      y: baseline(FOOT_TOP, FOOT_SIZE),
      size: FOOT_SIZE,
      font: reg,
      color: SOFT
    });
    const label = `Page ${this.pageNo} of ${this.totalPages}`;
    const w = reg.widthOfTextAtSize(label, FOOT_SIZE);
    this.page.drawText(label, { x: 555.2 - w, y: baseline(FOOT_TOP, FOOT_SIZE), size: FOOT_SIZE, font: reg, color: SOFT });
  }
  /** One line of text, positioned by the top of its line box. */
  text(t, x, top, size, font, color = INK) {
    if (!t) return;
    this.page.drawText(t, { x, y: baseline(top, size), size, font, color });
  }
  /** Right-aligned line. */
  rtext(t, right, top, size, font, color = INK) {
    if (!t) return;
    this.text(t, right - font.widthOfTextAtSize(t, size), top, size, font, color);
  }
  /** Centre-aligned line (default centre = middle of the print area). */
  ctext(t, top, size, font, color = INK, cx = 297.64) {
    if (!t) return;
    this.text(t, cx - font.widthOfTextAtSize(t, size) / 2, top, size, font, color);
  }
  /** Horizontal rule positioned by its top-of-page distance. */
  rule(top, thickness, color = INK, x0 = L, x1 = R) {
    const y = PAGE_H - top;
    this.page.drawLine({ start: { x: x0, y }, end: { x: x1, y }, thickness, color });
  }
  /** Rectangle outline positioned by top-of-page values. */
  box(x0, top0, x1, top1, color = GRID, thickness = 0.75) {
    this.page.drawRectangle({
      x: x0,
      y: PAGE_H - top1,
      width: x1 - x0,
      height: top1 - top0,
      borderColor: color,
      borderWidth: thickness
    });
  }
  /** A filled dot (the bullet glyph of section 2). */
  dot(cx, top, r = 1.8, color = BODY) {
    this.page.drawCircle({ x: cx, y: PAGE_H - top, size: r, color });
  }
  /**
   * Word-wrapped paragraph made of mixed-font runs. Wraps at `width`; wrapped
   * lines start back at `x`. Returns the top of the next line.
   */
  para(segs, x, top, width, size, leading, color = BODY) {
    const tokens = [];
    for (const [text, font] of segs) {
      for (const word of txt(text).split(" ")) {
        if (!word) continue;
        if (tokens.length > 0 && !/^[,.;:)\]}"'%—–]/.test(word)) tokens.push([" ", font]);
        tokens.push([word, font]);
      }
    }
    let cx = x;
    let ct = top;
    for (const [word, font] of tokens) {
      const w = font.widthOfTextAtSize(word, size);
      const atLineStart = cx === x;
      if (word === " " && atLineStart) continue;
      if (cx + w > x + width + 0.01 && !atLineStart) {
        ct += leading;
        cx = x;
        if (word === " ") continue;
      }
      this.page.drawText(word, { x: cx, y: baseline(ct, size), size, font, color });
      cx += w;
    }
    return ct + leading;
  }
  /** Shrink a single line until it fits `width`. */
  fitSize(t, font, size, width) {
    let s2 = size;
    while (s2 > 5 && font.widthOfTextAtSize(t, s2) > width) s2 -= 0.1;
    return s2;
  }
  async save() {
    return await this.doc.save();
  }
};
var monthDayYear = (d) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Denver" });
var upper = (s2) => s2.toUpperCase();
async function renderAgreementDocument(input) {
  const variant = input.variant === "v2" ? "v2" : input.variant === "v3" ? "v3" : "standard";
  const setupFee = AGREEMENT_VARIANTS[variant].depositAmount;
  const d = new Doc();
  await d.init();
  const { reg, bold } = d.fonts;
  const company = COMPANY_LEGAL_NAME;
  const companyTitle = company.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase());
  const dateLong = monthDayYear(input.executedAt);
  d.newPage();
  const headName = d.fitSize(company, reg, 19, 300);
  d.text(company, 40.6, 35.31, headName, reg, INK);
  d.text("TRUCKING SERVICE AGREEMENT", 40.6, 57.96, 10.5, bold, INK);
  d.rtext(`MC #: ${COMPANY_MC} | DOT #: ${COMPANY_USDOT}`, R, 36.83, 8.5, bold, INK);
  d.rtext(upper(COMPANY_ADDRESS), R, 48.31, 8.5, reg, MUTED);
  d.rtext("Email: onboarding@movewithkhlogistics.com", R, 59.78, 8.5, reg, MUTED);
  d.rule(78.1, 1.5, INK);
  let t = d.para(
    [
      ["This Agreement is made and entered into on ", reg],
      [dateLong, bold],
      [", by and between ", reg],
      [companyTitle, bold],
      [" and the Carrier specified below.", reg]
    ],
    L,
    90.91,
    W,
    9.5,
    14.25,
    INK
  );
  void t;
  d.text("1. CARRIER INFORMATION", L, 131.58, 10.5, bold, INK);
  d.rule(148.4, 1.125, INK);
  {
    const labelSize = 9.5;
    const valueSize = 9.5;
    const rows = [
      ["Carrier Full Name", input.carrierName, "Driving License No", input.licenseNumber],
      ["Company Name", input.companyName, "Phone Number", input.phone],
      ["MC Number", input.carrierMc, "Email Address", input.email],
      ["DOT Number", input.carrierDot, "", ""]
    ];
    rows.forEach(([l1, v1, l2, v2], i) => {
      const top = 158.86 + i * 17.4;
      d.text(`${l1}:`, L, top, labelSize, reg, LABEL);
      const v = txt(v1) || "\u2014";
      d.text(v, 142.9, top, d.fitSize(v, bold, valueSize, 288 - 142.9), bold, INK);
      if (l2) {
        d.text(`${l2}:`, 297.6, top, labelSize, reg, LABEL);
        const v2s = txt(v2) || "\u2014";
        d.text(v2s, 416.3, top, d.fitSize(v2s, bold, valueSize, R - 416.3), bold, INK);
      }
    });
  }
  d.text("2. PURPOSE OF AGREEMENT & SELECTED SERVICES", L, 237.56, 10.5, bold, INK);
  d.rule(254.4, 1.125, INK);
  {
    const next = d.para(
      [["This Agreement outlines the terms and conditions under which the Company provides setup and logistics services to the Client, including:", reg]],
      L,
      263.26,
      W,
      9.5,
      14.25,
      BODY
    );
    const services = [
      "Dedicated freight lanes & dispatch assistance",
      "Trailer rental & TWIC card application support",
      "Commercial insurance setup & factoring registration",
      "Access to high-paying loads through partnered shippers including Amazon & government contracts"
    ];
    services.forEach((s2, i) => {
      const top = 295.27 + i * 13.775;
      d.dot(44.4, top + 5.53);
      d.text(s2, 51.7, top, 9.5, reg, BODY);
    });
    void next;
  }
  {
    const cols = [40.1, 235.8, 328.5, 555.2];
    const headTop = 356.9;
    const headBot = 379.1;
    const bodyBot = 414.9;
    d.box(cols[0], headTop, cols[3], headBot);
    d.box(cols[0], headBot, cols[3], bodyBot);
    d.rule(headBot, 1.125, INK, 40.2, 555);
    for (let i = 1; i < 3; i++) {
      d.page.drawLine({
        start: { x: cols[i], y: PAGE_H - headBot },
        end: { x: cols[i], y: PAGE_H - bodyBot },
        thickness: 0.75,
        color: GRID
      });
    }
    const established = input.tier !== "option_new_authority";
    const money = input.depositAmount.toLocaleString("en-US");
    const fee = established ? variant === "v3" ? "$0" : "$0 (No Deposit)" : `$${money} (Refundable)`;
    const terms = established ? variant === "v3" ? "" : "No security deposit required based on verified operating history and compliance record." : `A refundable $${money} deposit applies; it is returned after the first 3 completed deliveries.`;
    const optionTitle = variant === "v3" ? "All Carrier Setup" : established ? "Established Carrier Setup" : "New Authority Setup";
    const optionSub = variant === "v3" ? "(New and Established Carriers)" : established ? "(2+ Years Operating History)" : "(Under 2 Years / New MC)";
    ["Selected Setup Option / Service", "Fee", "Terms"].forEach(
      (h, i) => d.text(h, [47.9, 243.7, 336.4][i], 362.68, 9, bold, INK)
    );
    d.text(optionTitle, 47.9, 385.1, 9, bold, INK);
    d.text(optionSub, 47.9, 395.89, 8, reg, LABEL);
    d.text(fee, 243.7, 385.1, d.fitSize(fee, bold, 9, cols[2] - 243.7 - 10), bold, INK);
    d.para([[terms, reg]], 336.4, 385.78, cols[3] - 336.4 - 8, 9, 12.15, BODY);
  }
  {
    const halves = [
      [41.4, "3. PAYMENT TERMS", 40.6],
      [316.2, "4. REFUND POLICY", 315.5]
    ];
    for (const [x, heading, cellX] of halves) {
      d.text(heading, x, 426.88, 10.5, bold, INK);
      const cellRight = x + bold.widthOfTextAtSize(heading, 10.5) + 4.2;
      d.box(cellX, 426.5, cellRight, 439.7);
      d.rule(439.7, 1.125, INK, cellX, cellRight);
    }
    const method = txt(input.paymentMethod) || "\u2014";
    const methodLabel = "Selected Method:";
    d.text(methodLabel, 40.6, 439.46, 9.5, bold, INK);
    const methodX = 40.6 + bold.widthOfTextAtSize(methodLabel, 9.5) + 2.7;
    d.text(method, methodX, 439.46, 9.5, bold, INK);
    d.box(40.6, 439.1, methodX + bold.widthOfTextAtSize(method, 9.5) + 1.9, 450.9);
    const payBullets = [
      "\u2022 Payment is due prior to service activation.",
      "\u2022 Payments may be processed via third-party accounts to enable same-day service.",
      "\u2022 A digital receipt will be issued upon payment."
    ];
    let pt = 450.85;
    for (const b of payBullets) pt = d.para([[b, reg]], 40.6, pt, 236, 9, 10.8, BODY);
    const feeLabel = `$${setupFee.toLocaleString("en-US")}`;
    const refund = [
      ...variant === "v3" ? [] : [{
        segs: [
          [`\u2022 The ${feeLabel} dedicated lane setup fee is refundable after the Client completes their first 3 successful deliveries arranged by `, reg],
          [companyTitle, bold],
          [".", reg]
        ]
      }],
      {
        segs: [
          ["\u2022 Other service fees are ", reg],
          ["non-refundable", bold],
          [" once service begins due to time-sensitive administrative work.", reg]
        ]
      },
      ...variant === "v3" ? [] : [{ segs: [["\u2022 Refunds are issued via original payment method within 5\u20137 business days.", reg]] }]
    ];
    let rt = 439.45;
    for (const item of refund) rt = d.para(item.segs, 315.5, rt, 232, 9, 10.8, BODY);
  }
  d.newPage();
  d.text("5. TERMS & LEGAL PROVISIONS", L, 35.78, 10.5, bold, INK);
  d.rule(52.6, 1.125, INK);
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
      `${companyTitle} is not liable for loss of income due to delays, market rates, or missed loads; legal/regulatory penalties due to false information provided by Client; or broker cancellations and third-party payment delays.`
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
  {
    let top = 65.47;
    for (const [lead, rest] of clauses) {
      top = d.para(
        [
          [lead, bold],
          [` ${rest}`, reg]
        ],
        L,
        top,
        W,
        9.5,
        14.72,
        BODY
      );
      top += 9.76;
    }
  }
  d.text("CARRIER SIGN-OFF", 41.4, 304.47, 10, bold, INK);
  d.text("SERVICE PROVIDER", 303.8, 304.47, 10, bold, INK);
  {
    const sigRule = { x0: 88.4, x1: 191.5, top: 331.1 };
    const signature = txt(input.signature) || txt(input.carrierName) || "\u2014";
    d.text("Signature:", 40.6, 318.89, 9.5, reg, MUTED);
    const sigSize = d.fitSize(signature, d.fonts.script, 12, 145);
    d.text(signature, 89.2, 316.44, sigSize, d.fonts.script, SIG_BLUE);
    d.rule(sigRule.top, 1.125, SOFT, sigRule.x0, sigRule.x1);
    d.text("Print Name:", 40.6, 330.86, 9.5, reg, MUTED);
    d.text(txt(input.printName) || txt(input.carrierName) || "\u2014", 94, 330.86, 9.5, bold, INK);
    d.text("Date:", 40.6, 342.26, 9.5, reg, MUTED);
    d.text(dateLong, 66.7, 342.26, 9.5, bold, INK);
  }
  {
    const sigRule = { x0: 350.9, x1: 515.3, top: 353.9 };
    const signature = `${companyTitle} \u2014 Signatory`;
    d.text("Company:", 303.1, 316.46, 9.5, reg, MUTED);
    d.text(companyTitle, 349.3, 316.46, 9.5, bold, INK);
    d.text("Representative:", 303.1, 327.86, 9.5, reg, MUTED);
    d.text("Authorized Signatory", 373.9, 327.86, 9.5, bold, INK);
    d.text("Signature:", 303.1, 341.69, 9.5, reg, MUTED);
    const sigSize = d.fitSize(signature, d.fonts.script, 12, 200);
    d.text(signature, 351.6, 339.24, sigSize, d.fonts.script, INK);
    d.rule(sigRule.top, 1.125, SOFT, sigRule.x0, sigRule.x1);
    d.text("Date:", 303.1, 353.66, 9.5, reg, MUTED);
    d.text(dateLong, 329.1, 353.66, 9.5, bold, INK);
  }
  d.newPage();
  const seal = await d.doc.embedPng(decode(DOT_SEAL_PNG_B64));
  const sigImg = await d.doc.embedPng(decode(FMCSA_SIG_PNG_B64));
  const frame = { x0: 40.4, top0: 34.8, x1: 554.8, top1: 572.7 };
  d.box(frame.x0, frame.top0, frame.x1, frame.top1, LABEL, 1.5);
  d.page.drawImage(seal, { x: 62.6, y: PAGE_H - 104.9, width: 39, height: 46.5 });
  d.text("U.S. Department of Transportation", 111.5, 68.4, 13, bold, INK);
  d.text("Federal Motor Carrier Safety Administration", 111.5, 83.9, 9.5, reg, MUTED);
  d.rtext("1200 New Jersey Ave., S.E.", 533, 59.5, 8.5, reg, MUTED);
  d.rtext("Washington, DC 20590", 533, 71, 8.5, reg, MUTED);
  d.rtext("SERVICE DATE", 533, 82.5, 8.5, bold, INK);
  d.rtext(dateLong, 533, 93.9, 8.5, bold, INK);
  const CERT_CX = 289.5;
  d.ctext("CERTIFICATE", 128.9, 20, reg, INK, CERT_CX);
  d.ctext(COMPANY_MC, 162.4, 14, bold, INK, CERT_CX);
  d.ctext(`U.S. DOT No. ${COMPANY_USDOT}`, 185.1, 10.5, reg, MUTED, 297.6);
  d.ctext(company, 209.1, 15, reg, INK, CERT_CX);
  d.ctext(`Address: ${upper(COMPANY_ADDRESS)}`, 233.7, 9.5, reg, LABEL, CERT_CX);
  {
    let top = d.para(
      [[
        "This License is evidence of the applicant's authority to engage in operations, in interstate or foreign commerce, as a broker, arranging for transportation of freight (except household goods) by Motor Vehicle.",
        reg
      ]],
      60.7,
      265.2,
      472.3,
      9.8,
      16.2,
      CERT_INK
    );
    top += 11.9;
    top = d.para(
      [
        [
          "This authority will be effective as long as the broker maintains insurance coverage for the protection of the public (49 CFR 387) and the designation of agents upon whom process may be served (49 CFR 366). The applicant shall also render reasonably continuous and adequate service to the public. Failure to maintain compliance will constitute sufficient grounds for revocation of this authority.",
          reg
        ]
      ],
      60.7,
      top,
      472.3,
      9.8,
      16.2,
      CERT_INK
    );
    void top;
  }
  d.page.drawImage(sigImg, { x: 243.3, y: PAGE_H - 429.4, width: 108.7, height: 39.6 });
  d.ctext("Jeffrey L. Secrist, Chief", 434.3, 11, bold, INK, CERT_CX);
  d.ctext("Information Technology Operations Division", 450.5, 9, reg, MUTED, 297.7);
  {
    const noteTop = 477.8;
    d.box(61.1, noteTop, 534.2, 550.6);
    d.text("NOTE:", 73.4, 488.7, 9, bold, INK);
    const next = d.para(
      [
        [
          "Willful and persistent noncompliance with applicable safety fitness regulations as evidenced by a DOT safety fitness rating of Unsatisfactory or by other indicators, could result in a proceeding requiring the holder of this certificate or permit to show cause why this authority should not be suspended or revoked.",
          reg
        ]
      ],
      73.4,
      504.4,
      447,
      8.5,
      12.7,
      MUTED
    );
    void next;
  }
  const bytes = await d.save();
  return { bytes, pageCount: d.pageNo };
}

// kh-supabase/functions/_shared/agreement_email_doc.ts
var esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var OWNER_HEADING = "New Carrier Agreement Executed";
function agreementOwnerSubject(carrierName) {
  return `${OWNER_HEADING} \u2013 ${String(carrierName ?? "").trim()}`;
}
function agreementClientSubject() {
  return "Your Executed Carrier Agreement \u2013 KH Logistics LLC";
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
      `If you have any questions, contact our Brigham City office at ${esc(brand.phonePrimary)}${brand.onboardingEmail ? ` or email ${esc(brand.onboardingEmail)}` : ""}.`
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

// kh-supabase/functions/carrier-agreement-submit/index.ts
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
var MARGIN = 54;
var CONTENT_W = PAGE_W2 - MARGIN * 2;
var INK2 = rgb2(0.09, 0.09, 0.1);
var MUTED2 = rgb2(0.42, 0.45, 0.5);
var RULE = rgb2(0.8, 0.8, 0.82);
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
  const variant = resolveAgreementVariant(body.variant);
  const tier = variant === "v3" ? "option_established" : body.tier === "option_new_authority" ? "option_new_authority" : "option_established";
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
  const filename = `${COMPANY_FILE_NAME}_Trucking_Agreement_${sanitizeFilename(carrierName)}_${Math.floor(Date.now() / 1e3)}.pdf`;
  const pdfPath = `carrier-agreements/${filename}`;
  const finishInBackground = async () => {
    const started = Date.now();
    const company = await loadCompanyProfile(admin);
    const esc2 = escapeHtml;
    const selectedOption = variant === "v3" ? "All Carriers \u2013 $0 Deposit" : tier === "option_new_authority" ? `New-Limited Operating History \u2013 ${formatUsd(depositAmount)} refundable deposit` : "Established Carrier \u2013 No Deposit";
    const executedAtLong = submission.executedAt.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "America/Denver"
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
        // Owner copy: delivered TO the onboarding desk as required. It leaves
        // from billing@ — MailChannels hard-blocks same-mailbox self-sends
        // (550 5.7.1 [XM] on movewithkhlogistics.com), so the internal copy
        // always sends from the sibling mailbox. Destination unchanged.
        flow: "billing",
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
        // Owner copy — identical design to the client's. No external Reply-To
        // here: Hostinger's filter spam-rejects internal mail that answers to
        // an outside address (measured 554s); replies go to the sending desk.
        buildMessage: async () => ({
          to: [ownerMailbox],
          subject: ownerMail.subject,
          html: ownerMail.html,
          text: ownerMail.text,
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
