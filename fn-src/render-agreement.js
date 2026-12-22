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

// ../kh-supabase/functions/_shared/agreement_pdf.ts
var agreement_pdf_exports = {};
__export(agreement_pdf_exports, {
  EXEC_LAYOUT: () => EXEC_LAYOUT,
  buildUnsignedAgreementPdf: () => buildUnsignedAgreementPdf,
  stampAndCertify: () => stampAndCertify
});
var {  PDFDocument, StandardFonts, rgb  } = globalThis.__deps["npm:pdf-lib@1.17.1"]
function parseInline(html) {
  const segments = [];
  const re = /<(strong|b|em|i|br)\b[^>]*>|<\/(strong|b|em|i)>/gi;
  let bold = false;
  let italic = false;
  let last = 0;
  let m;
  const push = (text) => {
    const clean = decodeEntities(text.replace(/<[^>]+>/g, ""));
    if (clean) segments.push({ text: clean, bold, italic });
  };
  while ((m = re.exec(html)) !== null) {
    if (m.index > last) push(html.slice(last, m.index));
    const tag = m[1]?.toLowerCase();
    if (tag === "strong" || tag === "b") bold = true;
    else if (tag === "em" || tag === "i") italic = true;
    else if (tag === "br") segments.push({ text: "\n", bold, italic });
    else {
      const closing = (m[2] ?? "").toLowerCase();
      if (closing === "strong" || closing === "b") bold = false;
      else if (closing === "em" || closing === "i") italic = false;
    }
    last = m.index + m[0].length;
  }
  if (last < html.length) push(html.slice(last));
  return segments;
}
function parseBlocks(html) {
  const blocks = [];
  const blockRe = /<(h1|h2|h3|p|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>|<hr\s*\/?>/gi;
  let cursor = 0;
  let m;
  const pushStray = (text) => {
    const trimmed = text.replace(/<[^>]+>/g, "").trim();
    if (trimmed) blocks.push({ kind: "p", segments: parseInline(text) });
  };
  while ((m = blockRe.exec(html)) !== null) {
    if (m.index > cursor) pushStray(html.slice(cursor, m.index));
    const tag = (m[1] ?? "hr").toLowerCase();
    const inner = m[2] ?? "";
    if (tag === "hr") {
      blocks.push({ kind: "hr" });
    } else if (tag === "ul" || tag === "ol") {
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let li;
      let index = 0;
      while ((li = liRe.exec(inner)) !== null) {
        index += 1;
        blocks.push({ kind: "li", segments: parseInline(li[1]), ordered: tag === "ol", index });
      }
    } else {
      blocks.push({ kind: tag, segments: parseInline(inner) });
    }
    cursor = m.index + m[0].length;
  }
  if (cursor < html.length) pushStray(html.slice(cursor));
  return blocks;
}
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
async function stampChrome(doc, fonts, pages, refLine, companyName) {
  for (const [i, page] of pages.entries()) stampPageChrome(page, i, fonts, refLine, companyName);
}
function refLineFor(meta) {
  return `Agreement ${meta.agreementId.slice(0, 8)} \xB7 Rev ${meta.revision} \xB7 Template: ${sanitize(meta.templateName)} v${meta.templateVersion}`;
}
async function buildUnsignedAgreementPdf(substitutedHtml, meta) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${meta.companyName} Carrier Master Agreement \u2014 ${meta.carrierLegalName}`);
  doc.setAuthor(meta.companyName);
  doc.setCreationDate(/* @__PURE__ */ new Date());
  const fonts = await makeFonts(doc);
  const writer = new DocWriter(doc, fonts, refLineFor(meta));
  const blocks = parseBlocks(substitutedHtml);
  writer.page();
  for (const block of blocks) {
    switch (block.kind) {
      case "h1":
        writer.drawWrapped(block.segments, { size: 16.5, leading: 20, spaceAfter: 4 });
        writer.rule(0, 10);
        break;
      case "h2":
        writer.drawWrapped(block.segments, { size: 11.5, leading: 15, spaceAfter: 4 });
        break;
      case "h3":
        writer.drawWrapped(block.segments, { size: 10, leading: 13, spaceAfter: 3 });
        break;
      case "p":
        writer.drawWrapped(block.segments, { size: 9.6, leading: 13.6, spaceAfter: 8 });
        break;
      case "blockquote":
        writer.drawWrapped(block.segments, { size: 9.6, leading: 13.6, x: MARGIN + 18, maxWidth: PAGE_W - 2 * (MARGIN + 18), color: MUTED, spaceAfter: 8 });
        break;
      case "li": {
        const marker = block.ordered ? `${block.index}.` : "\u2022";
        const size = 9.6;
        const x = MARGIN + 14;
        const textX = x + 16;
        writer.current().drawText(marker, { x, y: writer.getCursorY(), size, font: fonts.regular, color: INK });
        writer.drawWrapped(block.segments, { size, leading: 13.6, x: textX, maxWidth: PAGE_W - MARGIN - textX, spaceAfter: 3 });
        break;
      }
      case "hr":
        writer.rule(2, 12);
        break;
    }
  }
  const execPage = writer.page();
  writer.drawWrapped([{ text: "Execution Page", bold: true, italic: false }], { size: 14, leading: 18, spaceAfter: 2 });
  writer.rule(0, 10);
  const metaLines = [
    ["Agreement ID", meta.agreementId],
    ["Template", `${meta.templateName} \xB7 v${meta.templateVersion}`],
    ["Carrier", meta.carrierLegalName],
    ["Effective date", meta.effectiveDate],
    ["Revision", String(meta.revision)]
  ];
  for (const [label, value] of metaLines) {
    const y = writer.getCursorY();
    execPage.drawText(label.toUpperCase(), { x: MARGIN, y, size: 6.4, font: fonts.bold, color: MUTED });
    execPage.drawText(sanitize(value), { x: MARGIN + 92, y, size: 8.5, font: fonts.regular, color: INK });
    writer.spacer(13.5);
  }
  writer.spacer(6);
  const carrierBoxTop = 540;
  const carrierBoxBottom = 262;
  execPage.drawRectangle({
    x: MARGIN,
    y: carrierBoxBottom,
    width: PAGE_W - MARGIN * 2,
    height: carrierBoxTop - carrierBoxBottom,
    borderColor: RULE,
    borderWidth: 1,
    color: rgb(0.985, 0.985, 0.98)
  });
  execPage.drawText("CARRIER \u2014 AUTHORIZED REPRESENTATIVE", {
    x: MARGIN + 16,
    y: carrierBoxTop - 24,
    size: 7.2,
    font: fonts.bold,
    color: MUTED
  });
  execPage.drawLine({ start: { x: EXEC_LAYOUT.sigLineX1, y: EXEC_LAYOUT.sigLineY }, end: { x: EXEC_LAYOUT.sigLineX2, y: EXEC_LAYOUT.sigLineY }, thickness: 1.1, color: INK });
  execPage.drawText("Signature", { x: EXEC_LAYOUT.sigLineX1, y: EXEC_LAYOUT.sigLineY - 12, size: 6.6, font: fonts.regular, color: MUTED });
  execPage.drawLine({ start: { x: EXEC_LAYOUT.nameLineX1, y: EXEC_LAYOUT.nameLineY }, end: { x: EXEC_LAYOUT.nameLineX2, y: EXEC_LAYOUT.nameLineY }, thickness: 0.9, color: INK });
  execPage.drawText("Printed name", { x: EXEC_LAYOUT.nameLineX1, y: EXEC_LAYOUT.nameLineY - 12, size: 6.6, font: fonts.regular, color: MUTED });
  execPage.drawLine({ start: { x: EXEC_LAYOUT.titleLineX1, y: EXEC_LAYOUT.titleLineY }, end: { x: EXEC_LAYOUT.titleLineX2, y: EXEC_LAYOUT.titleLineY }, thickness: 0.9, color: INK });
  execPage.drawText("Title", { x: EXEC_LAYOUT.titleLineX1, y: EXEC_LAYOUT.titleLineY - 12, size: 6.6, font: fonts.regular, color: MUTED });
  execPage.drawLine({ start: { x: EXEC_LAYOUT.dateLineX1, y: EXEC_LAYOUT.dateLineY }, end: { x: EXEC_LAYOUT.dateLineX2, y: EXEC_LAYOUT.dateLineY }, thickness: 0.9, color: INK });
  execPage.drawText("Date (UTC)", { x: EXEC_LAYOUT.dateLineX1, y: EXEC_LAYOUT.dateLineY - 12, size: 6.6, font: fonts.regular, color: MUTED });
  const iqTop = 226;
  execPage.drawText(`${meta.companyName.toUpperCase()} \u2014 AUTHORIZED REPRESENTATIVE`, {
    x: MARGIN + 2,
    y: iqTop,
    size: 7.2,
    font: fonts.bold,
    color: MUTED
  });
  execPage.drawLine({ start: { x: MARGIN + 2, y: iqTop - 46 }, end: { x: 300, y: iqTop - 46 }, thickness: 0.9, color: INK });
  execPage.drawText("Signature", { x: MARGIN + 2, y: iqTop - 58, size: 6.6, font: fonts.regular, color: MUTED });
  execPage.drawLine({ start: { x: MARGIN + 2, y: iqTop - 82 }, end: { x: 300, y: iqTop - 82 }, thickness: 0.9, color: INK });
  execPage.drawText("Printed name and title", { x: MARGIN + 2, y: iqTop - 94, size: 6.6, font: fonts.regular, color: MUTED });
  execPage.drawText(
    "Executed electronically under the U.S. ESIGN Act (15 U.S.C. \xA7 7001) and the Illinois Uniform Electronic Transactions Act.",
    { x: MARGIN, y: 84, size: 6.8, font: fonts.italic, color: MUTED }
  );
  await stampChrome(doc, fonts, writer.pages, refLineFor(meta), meta.companyName);
  const bytes = await doc.save();
  return { bytes, pageCount: writer.pages.length };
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
var EXEC_LAYOUT, PAGE_W, PAGE_H, MARGIN, CONTENT_TOP, CONTENT_BOTTOM, RULE, INK, MUTED, WINANSI_SAFE, sanitize, ENTITY_MAP, decodeEntities, splitWords, fontFor, DocWriter;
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
    CONTENT_BOTTOM = 64;
    RULE = rgb(0.82, 0.82, 0.84);
    INK = rgb(0.1, 0.1, 0.11);
    MUTED = rgb(0.42, 0.45, 0.5);
    WINANSI_SAFE = /[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u00A7]/g;
    sanitize = (s) => s.replace(WINANSI_SAFE, " ").replace(/\s+/g, " ").trim();
    ENTITY_MAP = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      "#39": "'",
      nbsp: " ",
      "#8212": "\u2014",
      "#8211": "\u2013",
      hellip: "\u2026"
    };
    decodeEntities = (s) => s.replace(/&(#?[a-z0-9]+);/gi, (raw, key) => ENTITY_MAP[key.toLowerCase()] ?? raw);
    splitWords = (segments) => {
      const words = [];
      for (const seg of segments) {
        for (const raw of seg.text.split(/(\s+)/)) {
          const t = raw.trim();
          if (t === "") {
            if (/\n/.test(raw)) words.push({ text: "\n", bold: seg.bold, italic: seg.italic });
            continue;
          }
          words.push({ text: t, bold: seg.bold, italic: seg.italic });
        }
      }
      return words;
    };
    fontFor = (fonts, w) => w.bold && w.italic ? fonts.boldItalic : w.bold ? fonts.bold : w.italic ? fonts.italic : fonts.regular;
    DocWriter = class {
      pages = [];
      cursorY = CONTENT_TOP;
      doc;
      fonts;
      refLine;
      constructor(doc, fonts, refLine) {
        this.doc = doc;
        this.fonts = fonts;
        this.refLine = refLine;
      }
      page() {
        const page = this.doc.addPage([PAGE_W, PAGE_H]);
        this.pages.push(page);
        this.cursorY = CONTENT_TOP;
        return page;
      }
      current() {
        if (this.pages.length === 0) return this.page();
        return this.pages[this.pages.length - 1];
      }
      getCursorY() {
        return this.cursorY;
      }
      ensureSpace(lines, leading) {
        if (this.cursorY - lines * leading < CONTENT_BOTTOM) this.page();
      }
      drawWrapped(segments, opts) {
        const size = opts.size;
        const leading = opts.leading;
        const x = opts.x ?? MARGIN;
        const maxWidth = opts.maxWidth ?? PAGE_W - MARGIN * 2;
        const hanging = opts.hangingIndent ?? 0;
        const color = opts.color ?? INK;
        const words = splitWords(segments);
        const lines = [];
        let line = [];
        let lineWidth = 0;
        const widthOf = (w) => fontFor(this.fonts, w).widthOfTextAtSize(w.text + " ", size);
        for (const w of words) {
          if (w.text === "\n") {
            lines.push(line);
            line = [];
            lineWidth = 0;
            continue;
          }
          const wWidth = widthOf(w);
          const limit = line.length === 0 ? maxWidth - (lines.length > 0 ? hanging : 0) : maxWidth - hanging;
          if (lineWidth + wWidth > limit && line.length > 0) {
            lines.push(line);
            line = [w];
            lineWidth = wWidth;
          } else {
            line.push(w);
            lineWidth += wWidth;
          }
        }
        lines.push(line);
        for (const [i, wordsLine] of lines.entries()) {
          this.ensureSpace(1, leading);
          const page = this.current();
          const xOffset = i === 0 ? x : x + hanging;
          let cursorX = xOffset;
          for (const w of wordsLine) {
            const font = fontFor(this.fonts, w);
            page.drawText(w.text + " ", { x: cursorX, y: this.cursorY, size, font, color });
            cursorX += font.widthOfTextAtSize(w.text + " ", size);
          }
          this.cursorY -= leading;
        }
        this.cursorY -= opts.spaceAfter ?? 8;
      }
      rule(spaceBefore = 2, spaceAfter = 10) {
        this.ensureSpace(1, 6);
        this.cursorY -= spaceBefore;
        this.current().drawLine({
          start: { x: MARGIN, y: this.cursorY },
          end: { x: PAGE_W - MARGIN, y: this.cursorY },
          thickness: 0.7,
          color: RULE
        });
        this.cursorY -= spaceAfter;
      }
      spacer(points) {
        this.cursorY -= points;
      }
    };
  }
});

// ../kh-supabase/functions/_shared/staff_auth.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
async function requireStaffRole(req, roles = ["owner", "dispatch"]) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return jsonError("Missing Authorization header", 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonError("Function is missing Supabase env configuration", 500);
  }
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const {
    data: { user },
    error
  } = await callerClient.auth.getUser();
  if (error || !user) return jsonError("Invalid or expired session", 401);
  const admin = createClient(supabaseUrl, serviceRoleKey);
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

// ../kh-supabase/functions/_shared/render_core.ts
var {  createClient: createClient2  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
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
  return createClient2(supabaseUrl, serviceRoleKey, {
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
function agreementPath(agreement) {
  return `agreements/${agreement.id}/v${agreement.revision}-agreement.pdf`;
}
async function renderAndStore(admin, agreement, { force = false } = {}) {
  if (agreement.pdf_path && !force) {
    return { path: agreement.pdf_path, pageCount: 0, already: true };
  }
  const { data: template, error: templateError } = await admin.from("document_templates").select("id, name, version, body_html").eq("id", agreement.template_id).maybeSingle();
  if (templateError) return { error: `Template lookup failed: ${templateError.message}`, status: 500 };
  if (!template) return { error: "Template not found for this agreement", status: 409 };
  if (Number(template.version) !== Number(agreement.template_version)) {
    return { error: "Snapshot/template version mismatch \u2014 refusing to render", status: 409 };
  }
  const values = snapshotValues(agreement);
  const substituted = renderTemplate(String(template.body_html), values);
  const company = await loadCompanyProfile(admin);
  const { buildUnsignedAgreementPdf: buildUnsignedAgreementPdf2 } = await Promise.resolve().then(() => (init_agreement_pdf(), agreement_pdf_exports));
  const { bytes, pageCount } = await buildUnsignedAgreementPdf2(
    substituted,
    metaFor(agreement, String(template.name), company.legalName)
  );
  const path = agreementPath(agreement);
  const { error: uploadError } = await admin.storage.from("documents").upload(path, bytes, {
    contentType: "application/pdf",
    upsert: true
  });
  if (uploadError) return { error: `PDF upload failed: ${uploadError.message}`, status: 503 };
  const { error: updateError } = await admin.from("agreements").update({ pdf_path: path }).eq("id", agreement.id);
  if (updateError) return { error: `Agreement update failed: ${updateError.message}`, status: 500 };
  return { path, pageCount, already: false };
}

// ../kh-supabase/functions/render-agreement/index.ts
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
    return json({ error: 'Request body must be JSON: { "agreement_id": "<uuid>" }' }, 400);
  }
  const agreementId = typeof body.agreement_id === "string" ? body.agreement_id.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(agreementId)) return json({ error: "agreement_id must be a UUID" }, 400);
  let admin;
  try {
    admin = serviceClient();
  } catch (err) {
    return jsonError(err.message, 500);
  }
  const { data: agreement, error } = await admin.from("agreements").select("id, carrier_id, template_id, template_version, field_snapshot, status, sign_token, token_expires_at, pdf_path, signed_pdf_path, revision, created_at").eq("id", agreementId).maybeSingle();
  if (error) return json({ error: `Agreement lookup failed: ${error.message}` }, 500);
  if (!agreement) return json({ error: "Agreement not found" }, 404);
  const record = agreement;
  if (record.status !== "draft") {
    return json({ error: `Agreement is ${record.status} \u2014 frozen documents are never re-rendered. Revise instead.` }, 409);
  }
  const result = await renderAndStore(admin, record, { force: body.force === true });
  if ("error" in result) return json({ error: result.error }, result.status);
  return json({ ok: true, path: result.path, pages: result.pageCount, already: result.already });
});
