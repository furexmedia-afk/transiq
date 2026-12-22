var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};

// ../kh-supabase/functions/_shared/agreement_pdf.ts
var {  PDFDocument, StandardFonts, rgb  } = globalThis.__deps["npm:pdf-lib@1.17.1"]
async function makeFonts(doc) {
  const [regular, bold, italic, boldItalic, mono] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
    doc.embedFont(StandardFonts.HelveticaOblique),
    doc.embedFont(StandardFonts.HelveticaBoldOblique),
    doc.embedFont(StandardFonts.Courier)
  ]);
  return { regular, bold, italic, boldItalic, mono };
}
function stampPageChrome(page, pageIndex, fonts, refLine, companyName) {
  page.drawText(`${companyName.toUpperCase()} \u2014 CARRIER MASTER AGREEMENT`, {
    x: MARGIN,
    y: PAGE_H - 34,
    size: 6.6,
    font: fonts.bold,
    color: MUTED
  });
  const conf = "CONFIDENTIAL";
  page.drawText(conf, {
    x: PAGE_W - MARGIN - fonts.bold.widthOfTextAtSize(conf, 6.6),
    y: PAGE_H - 34,
    size: 6.6,
    font: fonts.bold,
    color: MUTED
  });
  page.drawLine({ start: { x: MARGIN, y: PAGE_H - 42 }, end: { x: PAGE_W - MARGIN, y: PAGE_H - 42 }, thickness: 0.6, color: RULE });
  page.drawLine({ start: { x: MARGIN, y: 46 }, end: { x: PAGE_W - MARGIN, y: 46 }, thickness: 0.6, color: RULE });
  page.drawText(refLine, { x: MARGIN, y: 32, size: 6.6, font: fonts.regular, color: MUTED });
  const pageLabel = `Page ${pageIndex + 1}`;
  page.drawText(pageLabel, {
    x: PAGE_W - MARGIN - fonts.regular.widthOfTextAtSize(pageLabel, 6.6),
    y: 32,
    size: 6.6,
    font: fonts.regular,
    color: MUTED
  });
}
function refLineFor(meta) {
  return `Agreement ${meta.agreementId.slice(0, 8)} \xB7 Rev ${meta.revision} \xB7 Template: ${sanitize(meta.templateName)} v${meta.templateVersion}`;
}
async function stampAndCertify(unsignedBytes, meta, sig) {
  const doc = await PDFDocument.load(unsignedBytes);
  const fonts = await makeFonts(doc);
  const total = doc.getPageCount();
  const execPage = doc.getPage(total - 1);
  const png = await doc.embedPng(sig.pngBytes);
  const scale = Math.min(EXEC_LAYOUT.sigImgMaxW / png.width, EXEC_LAYOUT.sigImgMaxH / png.height, 1);
  execPage.drawImage(png, {
    x: EXEC_LAYOUT.sigImgX,
    y: EXEC_LAYOUT.sigImgY,
    width: png.width * scale,
    height: png.height * scale
  });
  execPage.drawText(sanitize(sig.name), { x: EXEC_LAYOUT.nameLineX1 + 2, y: EXEC_LAYOUT.nameTextY, size: 11, font: fonts.italic, color: INK });
  execPage.drawText(sanitize(sig.title), { x: EXEC_LAYOUT.titleLineX1 + 2, y: EXEC_LAYOUT.titleTextY, size: 9, font: fonts.regular, color: INK });
  execPage.drawText(sig.signedAtUtc.slice(0, 10), { x: EXEC_LAYOUT.dateLineX1 + 2, y: EXEC_LAYOUT.dateTextY, size: 9, font: fonts.regular, color: INK });
  const cert = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - 96;
  const line = (label, value, opts = {}) => {
    cert.drawText(label.toUpperCase(), { x: MARGIN, y, size: 6.6, font: fonts.bold, color: MUTED });
    y -= 12;
    const font = opts.mono ? fonts.mono : fonts.regular;
    const size = opts.size ?? 8.2;
    const chunkWidth = PAGE_W - MARGIN * 2;
    const charsPerLine = Math.max(1, Math.floor(chunkWidth / (size * 0.6)));
    for (let i = 0; i < value.length; i += charsPerLine) {
      cert.drawText(value.slice(i, i + charsPerLine), { x: MARGIN, y, size, font, color: INK });
      y -= size + 3.5;
    }
    y -= opts.gap ?? 10;
  };
  cert.drawText("Electronic Signature Certificate", { x: MARGIN, y, size: 15, font: fonts.bold, color: INK });
  y -= 8;
  cert.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.7, color: RULE });
  y -= 22;
  line("Agreement ID", meta.agreementId, { mono: true });
  line("Document", `${meta.companyName} Carrier Master Agreement \xB7 Revision ${meta.revision}`);
  line("Template", `${meta.templateName} \xB7 v${meta.templateVersion}`);
  line("Signer", `${sig.name} \u2014 ${sig.title}`);
  line("Carrier", meta.carrierLegalName);
  line("Method", "Drawn signature via secure, single-use, expiring link (ESIGN / UETA)");
  line("Signed at (UTC)", sig.signedAtUtc);
  line("Signer IP address", sig.ip);
  line("Signer user agent", sig.userAgent, { size: 6.8 });
  line("Signing link token (masked)", sig.signTokenMasked, { mono: true });
  line("SHA-256 of document prior to signing", sig.sha256Hex, { mono: true, size: 6.8 });
  y -= 6;
  cert.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.7, color: RULE });
  y -= 16;
  for (const paragraph of [
    "This certificate is embedded in the signed document at the time of signature and cannot be altered without invalidating the embedded SHA-256 checksum above.",
    `Verification: ${meta.companyName} can always re-hash the pre-signature document and compare it against the value above. Any mismatch indicates tampering.`,
    `Retention: ${meta.companyName} retains the signed document and this certificate for the life of the carrier relationship plus seven (7) years, per company retention policy.`
  ]) {
    const words = paragraph.split(" ");
    let lineText = "";
    for (const word of words) {
      if (fonts.italic.widthOfTextAtSize(lineText + " " + word, 7.6) > PAGE_W - MARGIN * 2) {
        cert.drawText(lineText, { x: MARGIN, y, size: 7.6, font: fonts.italic, color: MUTED });
        y -= 11;
        lineText = word;
      } else {
        lineText = lineText ? lineText + " " + word : word;
      }
    }
    if (lineText) {
      cert.drawText(lineText, { x: MARGIN, y, size: 7.6, font: fonts.italic, color: MUTED });
      y -= 14;
    }
  }
  stampPageChrome(cert, doc.getPageCount() - 1, fonts, refLineFor(meta), meta.companyName);
  return await doc.save();
}
var EXEC_LAYOUT, PAGE_W, PAGE_H, MARGIN, CONTENT_TOP, RULE, INK, MUTED, WINANSI_SAFE, sanitize;
var init_agreement_pdf = __esm({
  "../kh-supabase/functions/_shared/agreement_pdf.ts"() {
    EXEC_LAYOUT = {
      sigLineX1: 76,
      sigLineX2: 519,
      sigLineY: 420,
      sigImgX: 82,
      sigImgY: 425,
      sigImgMaxW: 240,
      sigImgMaxH: 62,
      nameLineX1: 76,
      nameLineX2: 519,
      nameLineY: 352,
      nameTextY: 358.5,
      titleLineX1: 76,
      titleLineX2: 286,
      titleLineY: 286,
      titleTextY: 292.5,
      dateLineX1: 310,
      dateLineX2: 519,
      dateLineY: 286,
      dateTextY: 292.5
    };
    PAGE_W = 595.276;
    PAGE_H = 841.89;
    MARGIN = 56;
    CONTENT_TOP = PAGE_H - 72;
    RULE = rgb(0.82, 0.82, 0.84);
    INK = rgb(0.1, 0.1, 0.11);
    MUTED = rgb(0.42, 0.45, 0.5);
    WINANSI_SAFE = /[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u00A7]/g;
    sanitize = (s2) => s2.replace(WINANSI_SAFE, " ").replace(/\s+/g, " ").trim();
  }
});

// ../kh-supabase/functions/_shared/template.ts
function escapeHtml(input) {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function renderTemplate(html, values) {
  return html.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, (raw, key) => {
    const value = values[key];
    if (value == null || value === "") return value === "" ? "" : raw;
    return escapeHtml(value);
  });
}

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
function snapshotValues(agreement) {
  const raw = agreement.field_snapshot ?? {};
  const values = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith("_")) continue;
    if (value == null) continue;
    values[key] = String(value);
  }
  return values;
}
function metaFor(agreement, templateName, companyName = "the company.") {
  const values = snapshotValues(agreement);
  return {
    agreementId: agreement.id,
    revision: agreement.revision,
    carrierLegalName: values.carrier_legal_name ?? "Carrier",
    templateName,
    templateVersion: agreement.template_version,
    effectiveDate: values.effective_date ?? "\u2014",
    companyName
  };
}
function signedPath(agreement) {
  return `agreements/${agreement.id}/v${agreement.revision}-signed.pdf`;
}

// ../kh-supabase/functions/agreement-sign/index.ts
init_agreement_pdf();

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

// ../kh-supabase/functions/_shared/ratecon_pdf.ts
var {  PDFDocument: PDFDocument2, rgb: rgb2  } = globalThis.__deps["npm:pdf-lib@1.17.1"]
var fontkit = globalThis.__deps["npm:@pdf-lib/fontkit@1.1.1"].default
var PAGE_W2 = 612;
var PAGE_H2 = 792;
var MARGIN2 = 29;
var CONTENT_W = PAGE_W2 - MARGIN2 * 2;
var CONTENT_TOP2 = PAGE_H2 - 46;
var INK2 = rgb2(0.08, 0.08, 0.08);
var BAR = rgb2(0.2, 0.2, 0.2);
var LABEL_BG = rgb2(0.925, 0.925, 0.925);
var YELLOW = rgb2(0.992, 0.945, 0.769);
var YELLOW_EDGE = rgb2(0.35, 0.35, 0.35);
var BLUE = rgb2(0.902, 0.941, 0.98);
var BLUE_EDGE = rgb2(0.45, 0.56, 0.67);
var SUPPLEMENT_BG = rgb2(1, 1, 1);
var SUPPLEMENT_EDGE = rgb2(0.4, 0.4, 0.4);
var GOLD = rgb2(0.42, 0.36, 0.05);
var HIGHLIGHT = rgb2(0.98, 0.92, 0.62);
var GRAY = rgb2(0.42, 0.42, 0.42);
var HAIRLINE = rgb2(0.55, 0.55, 0.55);
var ROW_LINE = rgb2(0.35, 0.35, 0.35);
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

// ../kh-supabase/functions/_shared/ratecon_signed_email.ts
var telHref = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;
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
  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()].filter(Boolean).map((p) => `<a href="${telHref(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`).join(" | ");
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

// ../kh-supabase/functions/_shared/agreement_signed_email.ts
var telHref2 = (phone) => `tel:${phone.replace(/[^\d+]/g, "")}`;
function buildAgreementSignedEmail(args) {
  const { company, copy } = args;
  const esc = escapeHtml;
  const safeName = esc(args.signerName);
  const safeCarrier = esc(args.carrierName);
  const safeSignedAt = esc(args.signedAtFull);
  const safeRevision = esc(String(args.revision));
  const subject = copy === "carrier" ? `Master Agreement \u2014 Signed` : `SIGNED: Master Agreement (${args.carrierName})`;
  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()].filter(Boolean).map((p) => `<a href="${telHref2(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`).join(" | ");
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
function bytesToBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  const CHUNK = 32768;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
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

// ../kh-supabase/functions/_shared/send_signed_copy_email.ts
var BILLING_INBOX = mailboxFor("billing");
var ONBOARDING_INBOX = mailboxFor("onboarding");
var s = (value) => String(value ?? "").trim();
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
  const signedPath2 = s(entity.signed_pdf_path);
  if (!signedPath2) {
    await logTerminalFailure(admin, { type: "signed_copy_email", relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: "The signed PDF path is missing from the record \u2014 cannot attach it.", actor: args.actor ?? null });
    return { kind: "failed", jobId: 0, error: "The signed PDF path is missing from the record \u2014 cannot attach it." };
  }
  const snapshot = entity.field_snapshot ?? {};
  let carrierName = sanitizeText(snapshot.carrier_name) || sanitizeText(snapshot.carrier_legal_name);
  let carrierEmail = sanitizeText(snapshot.carrier_email);
  if ((!carrierName || !carrierEmail) && entity.carrier_id) {
    const { data: carrier } = await admin.from("carriers").select("legal_name, email").eq("id", entity.carrier_id).maybeSingle();
    if (!carrierName) carrierName = s(carrier?.legal_name);
    if (!carrierEmail) carrierEmail = s(carrier?.email);
  }
  carrierName = carrierName || "Carrier";
  const variant = `rev${Number(entity.revision ?? 1)}`;
  const jobRecipient = s(args.recipientOverride) || null;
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
  const pro = s(snapshot.pro_number) || s(entity.pro_number);
  const docId = s(entity.doc_id);
  const signerName = s(args.signerName) || (args.relatedType === "ratecon" ? s(entity.signer_name) : s(entity.signed_name)) || "Carrier";
  const signedAtIso = s(entity.signed_at) || (/* @__PURE__ */ new Date()).toISOString();
  const signedParts = confirmationParts(new Date(signedAtIso));
  const filename = (args.copyHint === "owner" || copy === "owner") && pro ? `Signed-${pro.replace(/[^A-Za-z0-9_-]+/g, "")}.pdf` : signedPath2.split("/").pop() ?? `signed-${args.relatedType}.pdf`;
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
    meta: { role: copy, filename, signed_pdf_path: signedPath2, pro_number: pro || null, revision },
    buildMessage: async () => {
      let contentBase64 = args.pdf?.base64 ?? "";
      if (!contentBase64) {
        const { data: blob, error: downloadError } = await admin.storage.from("documents").download(signedPath2);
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

// ../kh-supabase/functions/agreement-sign/index.ts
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
async function fetchAgreementByToken(token) {
  const admin = serviceClient();
  const { data, error } = await admin.from("agreements").select("id, carrier_id, template_id, template_version, field_snapshot, status, sign_token, token_expires_at, pdf_path, signed_pdf_path, revision, created_at, signed_at, signed_name").eq("sign_token", token).maybeSingle();
  if (error) return json({ error: "Signing is temporarily unavailable" }, 503);
  return data ?? null;
}
function checkUsable(agreement) {
  if (agreement.status === "signed") return null;
  if (agreement.status === "voided") {
    return json({ error: "This agreement was voided. Please contact our onboarding team." }, 410);
  }
  if (agreement.status !== "sent") {
    return json({ error: "This agreement is not out for signature." }, 409);
  }
  if (agreement.token_expires_at && new Date(agreement.token_expires_at).getTime() < Date.now()) {
    return json({ error: "This signing link has expired. Ask us to re-send it." }, 410);
  }
  return null;
}
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const ip = clientIp(req);
  if (!await withinRateLimit(ip)) {
    return json({ error: "Too many attempts. Please wait a minute and try again." }, 429);
  }
  if (req.method === "GET") {
    const token2 = (new URL(req.url).searchParams.get("token") ?? "").trim().toLowerCase();
    if (!TOKEN_RE.test(token2)) return json({ error: "This signing link is not valid." }, 404);
    let agreement2;
    try {
      agreement2 = await fetchAgreementByToken(token2);
    } catch {
      return json({ error: "Signing is temporarily unavailable" }, 503);
    }
    if (agreement2 instanceof Response) return agreement2;
    if (!agreement2) return json({ error: "This signing link is not valid." }, 404);
    if (agreement2.status === "signed") {
      return json({ ok: true, already_signed: true, signed_at: agreement2.signed_at, signed_name: agreement2.signed_name });
    }
    const unusable2 = checkUsable(agreement2);
    if (unusable2) return unusable2;
    const admin2 = serviceClient();
    const { data: template2 } = await admin2.from("document_templates").select("id, name, version, body_html").eq("id", agreement2.template_id).maybeSingle();
    if (!template2) return json({ error: "The agreement template is missing." }, 500);
    const values = snapshotValues(agreement2);
    const html = renderTemplate(String(template2.body_html), values);
    return json({
      ok: true,
      agreement: {
        html,
        carrier_name: values.carrier_legal_name ?? "Carrier",
        effective_date: values.effective_date ?? null,
        template_name: template2.name,
        template_version: template2.version,
        revision: agreement2.revision,
        expires_at: agreement2.token_expires_at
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
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const pngField = typeof body.signature_png === "string" ? body.signature_png : "";
  if (!TOKEN_RE.test(token)) return json({ error: "This signing link is not valid." }, 404);
  if (body.agreed !== true) return json({ error: "You must tick \u201CI agree\u201D to sign." }, 400);
  if (name.length < 2 || name.length > MAX_NAME) return json({ error: `Name must be 2\u2013${MAX_NAME} characters.` }, 400);
  if (title.length < 2 || title.length > MAX_NAME) return json({ error: `Title must be 2\u2013${MAX_NAME} characters.` }, 400);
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
  let agreement;
  try {
    agreement = await fetchAgreementByToken(token);
  } catch {
    return json({ error: "Signing is temporarily unavailable" }, 503);
  }
  if (agreement instanceof Response) return agreement;
  if (!agreement) return json({ error: "This signing link is not valid." }, 404);
  if (agreement.status === "signed") {
    return json({ ok: true, already_signed: true, signed_at: agreement.signed_at, signed_name: agreement.signed_name });
  }
  const unusable = checkUsable(agreement);
  if (unusable) return unusable;
  if (!agreement.pdf_path) return json({ error: "The agreement PDF is missing \u2014 ask us to re-send." }, 503);
  const admin = serviceClient();
  const { data: file, error: downloadError } = await admin.storage.from("documents").download(agreement.pdf_path);
  if (downloadError || !file) {
    console.error("agreement-sign download failed", downloadError?.message);
    return json({ error: "The agreement PDF is unavailable \u2014 ask us to re-send." }, 503);
  }
  const unsignedBytes = new Uint8Array(await file.arrayBuffer());
  const sha256Unsigned = await sha256Hex2(unsignedBytes);
  const { data: template } = await admin.from("document_templates").select("id, name, version").eq("id", agreement.template_id).maybeSingle();
  const signedAtUtc = (/* @__PURE__ */ new Date()).toISOString();
  const company = await loadCompanyProfile(admin);
  const meta = metaFor(agreement, String(template?.name ?? "Carrier Master Agreement"), company.legalName);
  const signedBytes = await stampAndCertify(unsignedBytes, meta, {
    name,
    title,
    pngBytes,
    sha256Hex: sha256Unsigned,
    ip: ip.slice(0, 64),
    userAgent: (req.headers.get("user-agent") ?? "unknown").slice(0, 300),
    signedAtUtc,
    signTokenMasked: `${token.slice(0, 8)}\u2026${token.slice(-4)}`
  });
  const signedPathValue = signedPath(agreement);
  const { error: uploadError } = await admin.storage.from("documents").upload(signedPathValue, signedBytes, {
    contentType: "application/pdf",
    upsert: true
  });
  if (uploadError) {
    console.error("agreement-sign upload failed", uploadError.message);
    return json({ error: "Could not store the signed PDF \u2014 please try again." }, 503);
  }
  const { data: transitioned, error: updateError } = await admin.from("agreements").update({
    status: "signed",
    signed_name: name,
    signed_title: title,
    signed_at: signedAtUtc,
    signed_ip: ip.slice(0, 64),
    signed_user_agent: (req.headers.get("user-agent") ?? "unknown").slice(0, 300),
    signed_sha256: sha256Unsigned,
    signed_pdf_path: signedPathValue
  }).eq("id", agreement.id).eq("status", "sent").select("id, signed_at");
  if (updateError) {
    console.error("agreement-sign transition failed", updateError.message);
    return json({ error: "Signed, but the agreement status could not be updated. Ask us to check this agreement." }, 500);
  }
  if (!transitioned || transitioned.length === 0) {
    const { data: current } = await admin.from("agreements").select("status, signed_at, signed_name").eq("id", agreement.id).maybeSingle();
    if (current?.status === "signed") {
      return json({ ok: true, already_signed: true, signed_at: current.signed_at, signed_name: current.signed_name });
    }
    return json({ error: "This agreement is no longer available for signature." }, 409);
  }
  const outcome = (o) => o.kind === "sent" ? "sent" : o.kind === "duplicate" ? "already_sent" : o.kind === "missing_secret" ? "missing_secret" : "error" in o && o.error.startsWith("missing_recipient") ? "no_recipient" : "failed";
  const carrierOutcome = await sendSignedCopyEmail({
    admin,
    relatedType: "agreement",
    relatedId: agreement.id,
    copyHint: "carrier",
    signerName: name,
    actor: null
    // public endpoint — no staff user involved
  });
  const billingOutcome = await sendSignedCopyEmail({
    admin,
    relatedType: "agreement",
    relatedId: agreement.id,
    copyHint: "billing",
    signerName: name,
    actor: null
  });
  return json({ ok: true, signed_at: signedAtUtc, emails: { carrier: outcome(carrierOutcome), billing: outcome(billingOutcome) } });
});
