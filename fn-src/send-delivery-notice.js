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

// ../kh-supabase/functions/_shared/render_core.ts
function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase env configuration");
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

// ../kh-supabase/functions/_shared/staff_auth.ts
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

// ../kh-supabase/functions/_shared/send_delivery_email.ts
var s = (value) => String(value ?? "").trim();
var BILLING_INBOX = mailboxFor("billing");
async function resolveDeliveryRecipients(admin) {
  const { data: roleRows, error } = await admin.from("user_roles").select("user_id, role").in("role", ["owner", "dispatch", "billing"]);
  if (error) {
    console.error("delivery-notice: user_roles lookup failed:", error.message);
    return [BILLING_INBOX];
  }
  const userIds = [...new Set((roleRows ?? []).map((row) => row.user_id))];
  if (userIds.length === 0) return [BILLING_INBOX];
  const { data: profiles, error: profileError } = await admin.from("profiles").select("id, email").in("id", userIds);
  if (profileError) {
    console.error("delivery-notice: profiles lookup failed:", profileError.message);
    return [BILLING_INBOX];
  }
  const emails = [...new Set((profiles ?? []).map((p) => s(p.email).toLowerCase()).filter(Boolean))];
  return emails.length > 0 ? emails : [BILLING_INBOX];
}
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
    carrierName = s(carrier?.legal_name) || "Carrier";
  }
  const company = await loadCompanyProfile(admin);
  const pro = s(load.pro_number) || null;
  const deliveredAt = load.updated_at ? new Date(String(load.updated_at)) : /* @__PURE__ */ new Date();
  const deliveryZone = "America/Denver";
  const deliveryZoneTag = new Intl.DateTimeFormat("en-US", { timeZone: deliveryZone, timeZoneName: "short" }).formatToParts(deliveredAt).find((part) => part.type === "timeZoneName")?.value ?? "CT";
  const deliveredAtFull = `${deliveredAt.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric", timeZone: deliveryZone })} ${deliveredAt.toLocaleTimeString("en-US", { hour12: false, timeZone: deliveryZone })} (${deliveryZoneTag})`;
  const loadName = s(load.tracking_id) || String(load.id);
  const recipient = s(args.recipientOverride);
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

// ../kh-supabase/functions/send-delivery-notice/index.ts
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
    return json({ error: 'Request body must be JSON: { "load_id": "<uuid>" }' }, 400);
  }
  const loadId = typeof body.load_id === "string" ? body.load_id.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(loadId)) return json({ error: "load_id must be a UUID" }, 400);
  let admin;
  try {
    admin = serviceClient();
  } catch (err) {
    return jsonError(err.message, 500);
  }
  const recipients = await resolveDeliveryRecipients(admin);
  const results = [];
  let sent = 0;
  for (const recipient of recipients) {
    const outcome = await sendDeliveryEmail({ admin, loadId, recipientOverride: recipient, actor: auth.userId });
    const label = outcome.kind === "sent" ? "sent" : outcome.kind === "duplicate" ? "already_sent" : outcome.kind === "missing_secret" ? "missing_secret" : "failed";
    if (label === "sent" || label === "already_sent") sent += 1;
    results.push({ recipient, outcome: label });
  }
  return json({ ok: true, recipients: recipients.length, sent, results });
});
