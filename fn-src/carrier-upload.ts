// our team — carrier-upload edge function (PUBLIC, no login)
//
// POST /functions/v1/carrier-upload
//   { "token": "<64-hex>", "action": "info" }              → load + carrier info for the upload page
//   multipart/form-data: token, files[]                  → validate + store POD files
//
// The 256-bit token (minted from the load detail page) is the credential and
// is bound to ONE load and ONE carrier; it expires and can be revoked. Files
// are validated (PDF/JPG/PNG, ≤ 15 MB, ≤ 5 per request) and stored in the
// private `documents` bucket under pod/<load_id>/carrier-…; each is
// registered in public.documents with review_status='pending' so it shows up
// for dispatch as "Pending review". Rate limited per IP (fails open).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto), PUBLIC_TRACK_HASH_SALT (optional).
// Deploy:  supabase functions deploy carrier-upload

// Shared render core: substitute snapshot values into the template HTML,
// build the unsigned PDF, upload it to the private `documents` bucket, and
// point agreements.pdf_path at it. Used by render-agreement and lazily by
// send-agreement when the render never happened.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
// Shared: {{placeholder}} substitution for legal templates.
// Values are ALWAYS HTML-escaped before interpolation (templates are trusted,
// field values are not). Unknown placeholders are left visible as
// "{{token}}" so a missing field is obvious in previews and PDFs.

export const KNOWN_PLACEHOLDERS = [
  'carrier_legal_name',
  'carrier_mc_number',
  'carrier_dot_number',
  'carrier_address',
  'effective_date',
  'payment_terms',
  'insurance_requirements',
] as const

export type TemplateValues = Record<string, string>

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function renderTemplate(html: string, values: TemplateValues): string {
  return html.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, (raw, key: string) => {
    const value = values[key]
    if (value == null || value === '') return value === '' ? '' : raw
    return escapeHtml(value)
  })
}

/** Render for the staff HTML preview: unknown/missing tokens are highlighted. */
export function renderTemplatePreview(html: string, values: TemplateValues): string {
  return html.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, (raw, key: string) => {
    const value = values[key]
    if (value == null || value === '') {
      return `<mark class="missing-token">${raw}</mark>`
    }
    return escapeHtml(value)
  })
}

// United World Express — server-side legal document renderer (pdf-lib, Deno).
//
// Renders the frozen {{placeholder}}-substituted template HTML into a PDF:
//   content pages  (h1/h2/h3/p/ul/ol/blockquote/hr — inline strong/em/br)
//   execution page (Carrier signature block — position is DETERMINISTIC and
//                   exported as EXEC_LAYOUT; the sign-agreement function
//                   stamps the captured signature onto exactly these lines)
//   certificate    (appended ONLY at signing time: who signed, when, from
//                   where, SHA-256 of the unsigned bytes)
//
// Every page carries a header (UNITED WORLD EXPRESS INC — CARRIER MASTER AGREEMENT)
// and footer (agreement ref + page number + confidentiality notice).
// Standard 14 PDF fonts only — no font embedding needed, tiny output.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1'

export const EXEC_LAYOUT = {
  sigLineX1: 76, sigLineX2: 519, sigLineY: 420,
  sigImgX: 82, sigImgY: 425, sigImgMaxW: 240, sigImgMaxH: 62,
  nameLineX1: 76, nameLineX2: 519, nameLineY: 352, nameTextY: 358.5,
  titleLineX1: 76, titleLineX2: 286, titleLineY: 286, titleTextY: 292.5,
  dateLineX1: 310, dateLineX2: 519, dateLineY: 286, dateTextY: 292.5,
} as const

export interface AgreementMeta {
  agreementId: string
  revision: number
  carrierLegalName: string
  templateName: string
  templateVersion: number
  effectiveDate: string
  /** Company identity from company_profile — used for all document chrome. */
  companyName: string
}

export interface SignatureCapture {
  name: string
  title: string
  pngBytes: Uint8Array
  sha256Hex: string
  ip: string
  userAgent: string
  signedAtUtc: string
  signTokenMasked: string
}

const PAGE_W = 595.276
const PAGE_H = 841.89
const MARGIN = 56
const CONTENT_TOP = PAGE_H - 72
const CONTENT_BOTTOM = 64
const RULE = rgb(0.82, 0.82, 0.84)
const INK = rgb(0.10, 0.10, 0.11)
const MUTED = rgb(0.42, 0.45, 0.50)

const WINANSI_SAFE = /[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u00A7]/g
const sanitize = (s: string) => s.replace(WINANSI_SAFE, ' ').replace(/\s+/g, ' ').trim()

// ── HTML → blocks ────────────────────────────────────────────────────────────

type InlineSegment = { text: string; bold: boolean; italic: boolean }
type Block =
  | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'blockquote'; segments: InlineSegment[] }
  | { kind: 'li'; segments: InlineSegment[]; ordered: boolean; index: number }
  | { kind: 'hr' }

const ENTITY_MAP: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ', '#8212': '—', '#8211': '–', hellip: '…',
}
const decodeEntities = (s: string) =>
  s.replace(/&(#?[a-z0-9]+);/gi, (raw, key: string) => ENTITY_MAP[key.toLowerCase()] ?? raw)

function parseInline(html: string): InlineSegment[] {
  const segments: InlineSegment[] = []
  const re = /<(strong|b|em|i|br)\b[^>]*>|<\/(strong|b|em|i)>/gi
  let bold = false
  let italic = false
  let last = 0
  let m: RegExpExecArray | null
  const push = (text: string) => {
    const clean = decodeEntities(text.replace(/<[^>]+>/g, ''))
    if (clean) segments.push({ text: clean, bold, italic })
  }
  while ((m = re.exec(html)) !== null) {
    if (m.index > last) push(html.slice(last, m.index))
    const tag = m[1]?.toLowerCase()
    if (tag === 'strong' || tag === 'b') bold = true
    else if (tag === 'em' || tag === 'i') italic = true
    else if (tag === 'br') segments.push({ text: '\n', bold, italic })
    else {
      const closing = (m[2] ?? '').toLowerCase()
      if (closing === 'strong' || closing === 'b') bold = false
      else if (closing === 'em' || closing === 'i') italic = false
    }
    last = m.index + m[0].length
  }
  if (last < html.length) push(html.slice(last))
  return segments
}

function parseBlocks(html: string): Block[] {
  const blocks: Block[] = []
  const blockRe = /<(h1|h2|h3|p|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>|<hr\s*\/?>/gi
  let cursor = 0
  let m: RegExpExecArray | null
  const pushStray = (text: string) => {
    const trimmed = text.replace(/<[^>]+>/g, '').trim()
    if (trimmed) blocks.push({ kind: 'p', segments: parseInline(text) })
  }
  while ((m = blockRe.exec(html)) !== null) {
    if (m.index > cursor) pushStray(html.slice(cursor, m.index))
    const tag = (m[1] ?? 'hr').toLowerCase()
    const inner = m[2] ?? ''
    if (tag === 'hr') {
      blocks.push({ kind: 'hr' })
    } else if (tag === 'ul' || tag === 'ol') {
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi
      let li: RegExpExecArray | null
      let index = 0
      while ((li = liRe.exec(inner)) !== null) {
        index += 1
        blocks.push({ kind: 'li', segments: parseInline(li[1]), ordered: tag === 'ol', index })
      }
    } else {
      blocks.push({ kind: tag as Block & { kind: 'h1' }['kind'], segments: parseInline(inner) })
    }
    cursor = m.index + m[0].length
  }
  if (cursor < html.length) pushStray(html.slice(cursor))
  return blocks
}

// ── Layout engine ────────────────────────────────────────────────────────────

interface Fonts {
  regular: PDFFont
  bold: PDFFont
  italic: PDFFont
  boldItalic: PDFFont
  mono: PDFFont
}

interface Word {
  text: string
  bold: boolean
  italic: boolean
}

const splitWords = (segments: InlineSegment[]): Word[] => {
  const words: Word[] = []
  for (const seg of segments) {
    for (const raw of seg.text.split(/(\s+)/)) {
      const t = raw.trim()
      if (t === '') {
        if (/\n/.test(raw)) words.push({ text: '\n', bold: seg.bold, italic: seg.italic })
        continue
      }
      words.push({ text: t, bold: seg.bold, italic: seg.italic })
    }
  }
  return words
}

const fontFor = (fonts: Fonts, w: Word): PDFFont =>
  w.bold && w.italic ? fonts.boldItalic : w.bold ? fonts.bold : w.italic ? fonts.italic : fonts.regular

class DocWriter {
  pages: PDFPage[] = []
  private cursorY = CONTENT_TOP
  private doc: PDFDocument
  private fonts: Fonts
  private refLine: string

  constructor(doc: PDFDocument, fonts: Fonts, refLine: string) {
    this.doc = doc
    this.fonts = fonts
    this.refLine = refLine
  }

  page(): PDFPage {
    const page = this.doc.addPage([PAGE_W, PAGE_H])
    this.pages.push(page)
    this.cursorY = CONTENT_TOP
    return page
  }

  current(): PDFPage {
    if (this.pages.length === 0) return this.page()
    return this.pages[this.pages.length - 1]
  }

  getCursorY(): number {
    return this.cursorY
  }

  private ensureSpace(lines: number, leading: number): void {
    if (this.cursorY - lines * leading < CONTENT_BOTTOM) this.page()
  }

  drawWrapped(segments: InlineSegment[], opts: {
    size: number
    leading: number
    x?: number
    maxWidth?: number
    hangingIndent?: number
    color?: ReturnType<typeof rgb>
    spaceAfter?: number
  }): void {
    const size = opts.size
    const leading = opts.leading
    const x = opts.x ?? MARGIN
    const maxWidth = opts.maxWidth ?? PAGE_W - MARGIN * 2
    const hanging = opts.hangingIndent ?? 0
    const color = opts.color ?? INK
    const words = splitWords(segments)

    const lines: Word[][] = []
    let line: Word[] = []
    let lineWidth = 0
    const widthOf = (w: Word) => fontFor(this.fonts, w).widthOfTextAtSize(w.text + ' ', size)

    for (const w of words) {
      if (w.text === '\n') {
        lines.push(line)
        line = []
        lineWidth = 0
        continue
      }
      const wWidth = widthOf(w)
      const limit = line.length === 0 ? maxWidth - (lines.length > 0 ? hanging : 0) : maxWidth - hanging
      if (lineWidth + wWidth > limit && line.length > 0) {
        lines.push(line)
        line = [w]
        lineWidth = wWidth
      } else {
        line.push(w)
        lineWidth += wWidth
      }
    }
    lines.push(line)

    for (const [i, wordsLine] of lines.entries()) {
      this.ensureSpace(1, leading)
      const page = this.current()
      const xOffset = i === 0 ? x : x + hanging
      let cursorX = xOffset
      for (const w of wordsLine) {
        const font = fontFor(this.fonts, w)
        page.drawText(w.text + ' ', { x: cursorX, y: this.cursorY, size, font, color })
        cursorX += font.widthOfTextAtSize(w.text + ' ', size)
      }
      this.cursorY -= leading
    }
    this.cursorY -= opts.spaceAfter ?? 8
  }

  rule(spaceBefore = 2, spaceAfter = 10): void {
    this.ensureSpace(1, 6)
    this.cursorY -= spaceBefore
    this.current().drawLine({
      start: { x: MARGIN, y: this.cursorY },
      end: { x: PAGE_W - MARGIN, y: this.cursorY },
      thickness: 0.7,
      color: RULE,
    })
    this.cursorY -= spaceAfter
  }

  spacer(points: number): void {
    this.cursorY -= points
  }
}

// ── Public API ───────────────────────────────────────────────────────────────

async function makeFonts(doc: PDFDocument): Promise<Fonts> {
  const [regular, bold, italic, boldItalic, mono] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
    doc.embedFont(StandardFonts.HelveticaOblique),
    doc.embedFont(StandardFonts.HelveticaBoldOblique),
    doc.embedFont(StandardFonts.Courier),
  ])
  return { regular, bold, italic, boldItalic, mono }
}

function stampPageChrome(page: PDFPage, pageIndex: number, fonts: Fonts, refLine: string, companyName: string): void {
  page.drawText(`${companyName.toUpperCase()} — CARRIER MASTER AGREEMENT`, {
    x: MARGIN, y: PAGE_H - 34, size: 6.6, font: fonts.bold, color: MUTED,
  })
  const conf = 'CONFIDENTIAL'
  page.drawText(conf, {
    x: PAGE_W - MARGIN - fonts.bold.widthOfTextAtSize(conf, 6.6),
    y: PAGE_H - 34, size: 6.6, font: fonts.bold, color: MUTED,
  })
  page.drawLine({ start: { x: MARGIN, y: PAGE_H - 42 }, end: { x: PAGE_W - MARGIN, y: PAGE_H - 42 }, thickness: 0.6, color: RULE })
  page.drawLine({ start: { x: MARGIN, y: 46 }, end: { x: PAGE_W - MARGIN, y: 46 }, thickness: 0.6, color: RULE })
  page.drawText(refLine, { x: MARGIN, y: 32, size: 6.6, font: fonts.regular, color: MUTED })
  const pageLabel = `Page ${pageIndex + 1}`
  page.drawText(pageLabel, {
    x: PAGE_W - MARGIN - fonts.regular.widthOfTextAtSize(pageLabel, 6.6),
    y: 32, size: 6.6, font: fonts.regular, color: MUTED,
  })
}

async function stampChrome(doc: PDFDocument, fonts: Fonts, pages: PDFPage[], refLine: string, companyName: string): Promise<void> {
  for (const [i, page] of pages.entries()) stampPageChrome(page, i, fonts, refLine, companyName)
}

function refLineFor(meta: AgreementMeta): string {
  return `Agreement ${meta.agreementId.slice(0, 8)} · Rev ${meta.revision} · Template: ${sanitize(meta.templateName)} v${meta.templateVersion}`
}

/** Render the substituted HTML + an execution page; returns the unsigned PDF bytes. */
export async function buildUnsignedAgreementPdf(substitutedHtml: string, meta: AgreementMeta): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.create()
  doc.setTitle(`${meta.companyName} Carrier Master Agreement — ${meta.carrierLegalName}`)
  doc.setAuthor(meta.companyName)
  doc.setCreationDate(new Date())
  const fonts = await makeFonts(doc)
  const writer = new DocWriter(doc, fonts, refLineFor(meta))

  const blocks = parseBlocks(substitutedHtml)
  writer.page()

  for (const block of blocks) {
    switch (block.kind) {
      case 'h1':
        writer.drawWrapped(block.segments, { size: 16.5, leading: 20, spaceAfter: 4 })
        writer.rule(0, 10)
        break
      case 'h2':
        writer.drawWrapped(block.segments, { size: 11.5, leading: 15, spaceAfter: 4 })
        break
      case 'h3':
        writer.drawWrapped(block.segments, { size: 10, leading: 13, spaceAfter: 3 })
        break
      case 'p':
        writer.drawWrapped(block.segments, { size: 9.6, leading: 13.6, spaceAfter: 8 })
        break
      case 'blockquote':
        writer.drawWrapped(block.segments, { size: 9.6, leading: 13.6, x: MARGIN + 18, maxWidth: PAGE_W - 2 * (MARGIN + 18), color: MUTED, spaceAfter: 8 })
        break
      case 'li': {
        const marker = block.ordered ? `${block.index}.` : '•'
        const size = 9.6
        const x = MARGIN + 14
        const textX = x + 16
        writer.current().drawText(marker, { x, y: writer.getCursorY(), size, font: fonts.regular, color: INK })
        writer.drawWrapped(block.segments, { size, leading: 13.6, x: textX, maxWidth: PAGE_W - MARGIN - textX, spaceAfter: 3 })
        break
      }
      case 'hr':
        writer.rule(2, 12)
        break
    }
  }

  // ── Execution page (deterministic coordinates — see EXEC_LAYOUT) ─────────
  const execPage = writer.page()
  writer.drawWrapped([{ text: 'Execution Page', bold: true, italic: false }], { size: 14, leading: 18, spaceAfter: 2 })
  writer.rule(0, 10)
  const metaLines: Array<[string, string]> = [
    ['Agreement ID', meta.agreementId],
    ['Template', `${meta.templateName} · v${meta.templateVersion}`],
    ['Carrier', meta.carrierLegalName],
    ['Effective date', meta.effectiveDate],
    ['Revision', String(meta.revision)],
  ]
  for (const [label, value] of metaLines) {
    const y = writer.getCursorY()
    execPage.drawText(label.toUpperCase(), { x: MARGIN, y, size: 6.4, font: fonts.bold, color: MUTED })
    execPage.drawText(sanitize(value), { x: MARGIN + 92, y, size: 8.5, font: fonts.regular, color: INK })
    writer.spacer(13.5)
  }
  writer.spacer(6)

  // Carrier block (geometry matches EXEC_LAYOUT)
  const carrierBoxTop = 540
  const carrierBoxBottom = 262
  execPage.drawRectangle({
    x: MARGIN, y: carrierBoxBottom, width: PAGE_W - MARGIN * 2, height: carrierBoxTop - carrierBoxBottom,
    borderColor: RULE, borderWidth: 1, color: rgb(0.985, 0.985, 0.98),
  })
  execPage.drawText('CARRIER — AUTHORIZED REPRESENTATIVE', {
    x: MARGIN + 16, y: carrierBoxTop - 24, size: 7.2, font: fonts.bold, color: MUTED,
  })
  // Signature line + stamp target (empty until countersigned at signing time)
  execPage.drawLine({ start: { x: EXEC_LAYOUT.sigLineX1, y: EXEC_LAYOUT.sigLineY }, end: { x: EXEC_LAYOUT.sigLineX2, y: EXEC_LAYOUT.sigLineY }, thickness: 1.1, color: INK })
  execPage.drawText('Signature', { x: EXEC_LAYOUT.sigLineX1, y: EXEC_LAYOUT.sigLineY - 12, size: 6.6, font: fonts.regular, color: MUTED })
  // Printed name line
  execPage.drawLine({ start: { x: EXEC_LAYOUT.nameLineX1, y: EXEC_LAYOUT.nameLineY }, end: { x: EXEC_LAYOUT.nameLineX2, y: EXEC_LAYOUT.nameLineY }, thickness: 0.9, color: INK })
  execPage.drawText('Printed name', { x: EXEC_LAYOUT.nameLineX1, y: EXEC_LAYOUT.nameLineY - 12, size: 6.6, font: fonts.regular, color: MUTED })
  // Title + date lines
  execPage.drawLine({ start: { x: EXEC_LAYOUT.titleLineX1, y: EXEC_LAYOUT.titleLineY }, end: { x: EXEC_LAYOUT.titleLineX2, y: EXEC_LAYOUT.titleLineY }, thickness: 0.9, color: INK })
  execPage.drawText('Title', { x: EXEC_LAYOUT.titleLineX1, y: EXEC_LAYOUT.titleLineY - 12, size: 6.6, font: fonts.regular, color: MUTED })
  execPage.drawLine({ start: { x: EXEC_LAYOUT.dateLineX1, y: EXEC_LAYOUT.dateLineY }, end: { x: EXEC_LAYOUT.dateLineX2, y: EXEC_LAYOUT.dateLineY }, thickness: 0.9, color: INK })
  execPage.drawText('Date (UTC)', { x: EXEC_LAYOUT.dateLineX1, y: EXEC_LAYOUT.dateLineY - 12, size: 6.6, font: fonts.regular, color: MUTED })

  // Company block (countersigned offline by United World Express)
  const iqTop = 226
  execPage.drawText(`${meta.companyName.toUpperCase()} — AUTHORIZED REPRESENTATIVE`, {
    x: MARGIN + 2, y: iqTop, size: 7.2, font: fonts.bold, color: MUTED,
  })
  execPage.drawLine({ start: { x: MARGIN + 2, y: iqTop - 46 }, end: { x: 300, y: iqTop - 46 }, thickness: 0.9, color: INK })
  execPage.drawText('Signature', { x: MARGIN + 2, y: iqTop - 58, size: 6.6, font: fonts.regular, color: MUTED })
  execPage.drawLine({ start: { x: MARGIN + 2, y: iqTop - 82 }, end: { x: 300, y: iqTop - 82 }, thickness: 0.9, color: INK })
  execPage.drawText('Printed name and title', { x: MARGIN + 2, y: iqTop - 94, size: 6.6, font: fonts.regular, color: MUTED })

  execPage.drawText(
    'Executed electronically under the U.S. ESIGN Act (15 U.S.C. § 7001) and the Illinois Uniform Electronic Transactions Act.',
    { x: MARGIN, y: 84, size: 6.8, font: fonts.italic, color: MUTED },
  )

  await stampChrome(doc, fonts, writer.pages, refLineFor(meta), meta.companyName)
  const bytes = await doc.save()
  return { bytes, pageCount: writer.pages.length }
}

/** Stamp the captured signature onto the execution page and append the certificate page. */
export async function stampAndCertify(unsignedBytes: Uint8Array, meta: AgreementMeta, sig: SignatureCapture): Promise<Uint8Array> {
  const doc = await PDFDocument.load(unsignedBytes)
  const fonts = await makeFonts(doc)
  const total = doc.getPageCount()
  const execPage = doc.getPage(total - 1)

  const png = await doc.embedPng(sig.pngBytes)
  const scale = Math.min(EXEC_LAYOUT.sigImgMaxW / png.width, EXEC_LAYOUT.sigImgMaxH / png.height, 1)
  execPage.drawImage(png, {
    x: EXEC_LAYOUT.sigImgX,
    y: EXEC_LAYOUT.sigImgY,
    width: png.width * scale,
    height: png.height * scale,
  })
  execPage.drawText(sanitize(sig.name), { x: EXEC_LAYOUT.nameLineX1 + 2, y: EXEC_LAYOUT.nameTextY, size: 11, font: fonts.italic, color: INK })
  execPage.drawText(sanitize(sig.title), { x: EXEC_LAYOUT.titleLineX1 + 2, y: EXEC_LAYOUT.titleTextY, size: 9, font: fonts.regular, color: INK })
  execPage.drawText(sig.signedAtUtc.slice(0, 10), { x: EXEC_LAYOUT.dateLineX1 + 2, y: EXEC_LAYOUT.dateTextY, size: 9, font: fonts.regular, color: INK })

  // ── Certificate page ─────────────────────────────────────────────────────
  const cert = doc.addPage([PAGE_W, PAGE_H])
  let y = PAGE_H - 96
  const line = (label: string, value: string, opts: { mono?: boolean; size?: number; gap?: number } = {}) => {
    cert.drawText(label.toUpperCase(), { x: MARGIN, y, size: 6.6, font: fonts.bold, color: MUTED })
    y -= 12
    const font = opts.mono ? fonts.mono : fonts.regular
    const size = opts.size ?? 8.2
    const chunkWidth = PAGE_W - MARGIN * 2
    const charsPerLine = Math.max(1, Math.floor(chunkWidth / (size * 0.6)))
    for (let i = 0; i < value.length; i += charsPerLine) {
      cert.drawText(value.slice(i, i + charsPerLine), { x: MARGIN, y, size, font, color: INK })
      y -= size + 3.5
    }
    y -= opts.gap ?? 10
  }

  cert.drawText('Electronic Signature Certificate', { x: MARGIN, y, size: 15, font: fonts.bold, color: INK })
  y -= 8
  cert.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.7, color: RULE })
  y -= 22

  line('Agreement ID', meta.agreementId, { mono: true })
  line('Document', `${meta.companyName} Carrier Master Agreement · Revision ${meta.revision}`)
  line('Template', `${meta.templateName} · v${meta.templateVersion}`)
  line('Signer', `${sig.name} — ${sig.title}`)
  line('Carrier', meta.carrierLegalName)
  line('Method', 'Drawn signature via secure, single-use, expiring link (ESIGN / UETA)')
  line('Signed at (UTC)', sig.signedAtUtc)
  line('Signer IP address', sig.ip)
  line('Signer user agent', sig.userAgent, { size: 6.8 })
  line('Signing link token (masked)', sig.signTokenMasked, { mono: true })
  line('SHA-256 of document prior to signing', sig.sha256Hex, { mono: true, size: 6.8 })

  y -= 6
  cert.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.7, color: RULE })
  y -= 16
  for (const paragraph of [
    'This certificate is embedded in the signed document at the time of signature and cannot be altered without invalidating the embedded SHA-256 checksum above.',
    `Verification: ${meta.companyName} can always re-hash the pre-signature document and compare it against the value above. Any mismatch indicates tampering.`,
    `Retention: ${meta.companyName} retains the signed document and this certificate for the life of the carrier relationship plus seven (7) years, per company retention policy.`,
  ]) {
    const words = paragraph.split(' ')
    let lineText = ''
    for (const word of words) {
      if (fonts.italic.widthOfTextAtSize(lineText + ' ' + word, 7.6) > PAGE_W - MARGIN * 2) {
        cert.drawText(lineText, { x: MARGIN, y, size: 7.6, font: fonts.italic, color: MUTED })
        y -= 11
        lineText = word
      } else {
        lineText = lineText ? lineText + ' ' + word : word
      }
    }
    if (lineText) {
      cert.drawText(lineText, { x: MARGIN, y, size: 7.6, font: fonts.italic, color: MUTED })
      y -= 14
    }
  }

  // The stored unsigned PDF already carries the chrome (Page 1..N); the new
  // certificate page is the only one needing it, numbered N+1. No re-stamp,
  // no duplicated text.
  stampPageChrome(cert, doc.getPageCount() - 1, fonts, refLineFor(meta), meta.companyName)
  return await doc.save()
}

// Shared: the UNITED WORLD EXPRESS company profile — the ONE source of truth
// for the company identity printed on document chrome (name, address, phone,
// email)
// and for the signature-email payload (footer phones/emails, dispatch
// contact, sign-link TTL).
// Backed by the singleton public.company_profile row (migrations
// 20261201030000_company_profile.sql + 20261201040000_ratecon_email.sql),
// editable by OWNERS via /admin/company.
//
// Fallback policy: if the table is missing or unreadable (e.g. a migration
// has not been applied yet) the function falls back to built-in defaults
// with a console warning — issued documents never hard-fail on chrome.
// The email columns are optional (added by a later migration): if the full
// select fails, we retry with just the chrome columns so document rendering
// keeps working while the newer migration is still pending.
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'

/* ── Brand constants (mirror src/config/company.ts) ──────────────────────────
   The company_profile row is authoritative for documents once an owner saves
   it; these defaults are what a freshly migrated project prints. */
export const COMPANY_NAME = 'United World Express'
export const COMPANY_LEGAL_NAME = 'UNITED WORLD EXPRESS INC'
export const COMPANY_SHORT = 'UWE'
export const COMPANY_ADDRESS = '64 Tamarron Cliffs St., Las Vegas, NV 89148'
export const COMPANY_ADDRESS_UPPER = COMPANY_ADDRESS.toUpperCase()
export const COMPANY_MC = 'MC-627440'
export const COMPANY_USDOT = '2240914'
export const COMPANY_LOGO = 'UWE'
export const LOAD_ID_PREFIX = 'UWE-'
/** "MC-627440 • U.S. DOT No. 2240914" — the standard authority line. */
export const AUTHORITY_LINE = `${COMPANY_MC} • U.S. DOT No. ${COMPANY_USDOT}`
/** The four published numbers — the first is primary. Mirrors src/config/company.ts. */
export const COMPANY_PHONES = ['(702) 495-6260', '(702) 508-6178', '(702) 495-6204', '(702) 508-9784'] as const
export const COMPANY_PHONE_PRIMARY = COMPANY_PHONES[0]

/** Authority line + the primary phone — printed on document chrome (Round 14). */
export const AUTHORITY_PHONE_LINE = `${AUTHORITY_LINE} • ${COMPANY_PHONE_PRIMARY}`
/** The four published numbers, comma separated — contact-block footers. */
export const COMPANY_PHONES_LINE = COMPANY_PHONES.join(' · ')

/**
 * Owner inbox for insurance applications and COI requests (round 15).
 * Override order: env secret INSURANCE_OWNER_EMAIL → Company Settings
 * `email_onboarding` → the constant. (Historically support@ — retired.)
 */
export const INSURANCE_OWNER_EMAIL = 'onboarding@unitedworldexpressinc.com'

/** Resolve the insurance-owner inbox (env → Company Settings → constant). */
export function insuranceOwnerEmail(profile?: { emailOnboarding?: string | null } | null): string {
  const looksLikeEmail = (v: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)
  const fromEnv = (Deno.env.get('INSURANCE_OWNER_EMAIL') ?? '').trim()
  if (looksLikeEmail(fromEnv)) return fromEnv
  const fromProfile = (profile?.emailOnboarding ?? '').trim()
  if (looksLikeEmail(fromProfile)) return fromProfile
  return INSURANCE_OWNER_EMAIL
}

/**
 * Owner inbox for website quote-form requests (Round 14b, A4).
 * Overridable without a deploy: secret `QUOTE_OWNER_EMAIL` wins over the
 * Company Settings value `quote_owner_email`, which wins over this constant.
 */
export const QUOTE_OWNER_EMAIL = 'onboarding@unitedworldexpressinc.com'

/** Resolve the quote-owner inbox: env secret → Company Settings → constant. */
export function quoteOwnerEmail(profile?: { emailQuoteOwner?: string | null } | null): string {
  const looksLikeEmail = (v: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)
  const fromEnv = (Deno.env.get('QUOTE_OWNER_EMAIL') ?? '').trim()
  if (looksLikeEmail(fromEnv)) return fromEnv
  const fromProfile = (profile?.emailQuoteOwner ?? '').trim()
  if (looksLikeEmail(fromProfile)) return fromProfile
  return QUOTE_OWNER_EMAIL
}

/** "64 Tamarron Cliffs St., Las Vegas, NV 89148 • (702) 495-6260 • MC-627440 • U.S. DOT No. 2240914" */
export function documentFooter(phone = COMPANY_PHONE_PRIMARY): string {
  return `${COMPANY_ADDRESS} • ${phone} • ${COMPANY_MC} • U.S. DOT No. ${COMPANY_USDOT}`
}

export interface CompanyProfile {
  legalName: string
  address: string
  phone: string
  email: string
  /** Signature email: footer left phone (rendered as a tel: link). */
  emailPhone1: string
  /** Signature email: footer right phone (rendered only when non-empty). */
  emailPhone2: string
  /** Signature email: footer inbox #1 (mailto link). */
  emailOnboarding: string
  /** Signature email: footer inbox #2 (mailto link). */
  emailBilling: string
  /** Signature email: "{dispatchLabel}: {legalName}" line. */
  dispatchLabel: string
  /** Signature email: dispatch contact phone (tel: link). */
  dispatchPhone: string
  /** Signature email: dispatch contact email (mailto link). */
  dispatchEmail: string
  /** Sign-link time-to-live in days (default 7, cap 30). */
  signLinkTtlDays: number
}

/**
 * Company identity is owner-configured and may be EMPTY: the old brand name and
 * domain were removed from the product, so anything that still resolves to the
 * legacy identity is suppressed for display purposes (never printed on a PDF or
 * in an email). Empty values must render as nothing — not as undefined.
 */
export const LEGACY_IDENTITY_RE = /iq\s*freight|iqfreightinc/i

/**
 * Returns the value unless it is empty or still points at the removed brand.
 *
 * Mailbox values (anything containing "@") are ROUTING SETTINGS, not
 * displayed branding: BILLING_INBOX / SMTP_FROM_EMAIL / the onboarding and
 * billing desks keep their real addresses, so they are never suppressed —
 * otherwise password-reset, sign-link and signed-copy mail would lose its
 * recipient. The legacy NAME still never reaches a PDF or an email.
 */
export function displayIdentity(value: unknown): string {
  const s = String(value ?? '').trim()
  if (!s) return ''
  if (s.includes('@')) return s
  if (LEGACY_IDENTITY_RE.test(s)) return ''
  return s
}

export const FALLBACK_COMPANY: CompanyProfile = {
  legalName: COMPANY_LEGAL_NAME,
  address: COMPANY_ADDRESS_UPPER,
  phone: COMPANY_PHONE_PRIMARY,
  email: '',
  emailPhone1: COMPANY_PHONE_PRIMARY,
  emailPhone2: '',
  emailOnboarding: '',
  emailBilling: '',
  dispatchLabel: 'Dispatch Team',
  dispatchPhone: COMPANY_PHONE_PRIMARY,
  dispatchEmail: '',
  signLinkTtlDays: 7,
}

const TTL_MIN = 1
const TTL_MAX = 30
const clampTtl = (value: unknown): number => {
  const n = Number(value)
  if (!Number.isFinite(n)) return FALLBACK_COMPANY.signLinkTtlDays
  return Math.min(TTL_MAX, Math.max(TTL_MIN, Math.trunc(n)))
}

const CHROME_COLUMNS = 'legal_name, address, phone, email'
const EMAIL_COLUMNS = ', email_phone_1, email_phone_2, email_onboarding, email_billing, dispatch_label, dispatch_phone, dispatch_email, sign_link_ttl_days'

export async function loadCompanyProfile(admin: SupabaseClient): Promise<CompanyProfile> {
  const parse = (data: Record<string, unknown> | null, withEmail: boolean): CompanyProfile => {
    const str = (v: unknown, fallback: string) => {
      const s = String(v ?? '').trim()
      return s || fallback
    }
    if (!data) return FALLBACK_COMPANY
    const legalName = displayIdentity(str(data.legal_name, FALLBACK_COMPANY.legalName))
    const base: CompanyProfile = {
      legalName,
      address: str(data.address, FALLBACK_COMPANY.address),
      phone: String(data.phone ?? '').trim(),
      email: displayIdentity(data.email),
      emailPhone1: FALLBACK_COMPANY.emailPhone1,
      emailPhone2: FALLBACK_COMPANY.emailPhone2,
      emailOnboarding: FALLBACK_COMPANY.emailOnboarding,
      emailBilling: FALLBACK_COMPANY.emailBilling,
      dispatchLabel: FALLBACK_COMPANY.dispatchLabel,
      dispatchPhone: FALLBACK_COMPANY.dispatchPhone,
      dispatchEmail: FALLBACK_COMPANY.dispatchEmail,
      signLinkTtlDays: FALLBACK_COMPANY.signLinkTtlDays,
    }
    if (!withEmail) return base
    return {
      ...base,
      emailPhone1: str(data.email_phone_1, FALLBACK_COMPANY.emailPhone1),
      emailPhone2: String(data.email_phone_2 ?? '').trim(),
      emailOnboarding: displayIdentity(str(data.email_onboarding, FALLBACK_COMPANY.emailOnboarding)),
      emailBilling: displayIdentity(str(data.email_billing, FALLBACK_COMPANY.emailBilling)),
      dispatchLabel: str(data.dispatch_label, FALLBACK_COMPANY.dispatchLabel),
      dispatchPhone: str(data.dispatch_phone, FALLBACK_COMPANY.dispatchPhone),
      dispatchEmail: displayIdentity(str(data.dispatch_email, FALLBACK_COMPANY.dispatchEmail)),
      signLinkTtlDays: clampTtl(data.sign_link_ttl_days),
    }
  }
  try {
    const full = await admin
      .from('company_profile')
      .select(CHROME_COLUMNS + EMAIL_COLUMNS)
      .eq('id', true)
      .maybeSingle()
    if (!full.error) {
      if (!full.data) {
        console.warn('company_profile: no row — using built-in default identity')
        return FALLBACK_COMPANY
      }
      return parse(full.data as Record<string, unknown>, true)
    }
    // Retry chrome-only columns: keeps documents renderable when only the
    // (later) email-settings migration is pending.
    console.warn('company_profile full select failed — retrying chrome columns only:', full.error)
    const chrome = await admin
      .from('company_profile')
      .select(CHROME_COLUMNS)
      .eq('id', true)
      .maybeSingle()
    if (chrome.error || !chrome.data) {
      console.warn('company_profile unavailable — using built-in default identity:', chrome.error ?? 'no row')
      return FALLBACK_COMPANY
    }
    return parse(chrome.data as Record<string, unknown>, false)
  } catch (err) {
    console.warn('company_profile lookup failed — using built-in default identity:', err)
    return FALLBACK_COMPANY
  }
}


export interface AgreementRecord {
  id: string
  carrier_id: string
  template_id: string
  template_version: number
  field_snapshot: Record<string, unknown>
  status: string
  sign_token: string | null
  token_expires_at: string | null
  pdf_path: string | null
  signed_pdf_path: string | null
  revision: number
  created_at: string
}

export function serviceClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Missing Supabase env configuration')
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function snapshotValues(agreement: AgreementRecord): Record<string, string> {
  const raw = agreement.field_snapshot ?? {}
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('_')) continue // reserved meta keys, never interpolated
    if (value == null) continue
    values[key] = String(value)
  }
  return values
}

export function metaFor(agreement: AgreementRecord, templateName: string, companyName = 'the company.'): AgreementMeta {
  const values = snapshotValues(agreement)
  return {
    agreementId: agreement.id,
    revision: agreement.revision,
    carrierLegalName: values.carrier_legal_name ?? 'Carrier',
    templateName,
    templateVersion: agreement.template_version,
    effectiveDate: values.effective_date ?? '—',
    companyName,
  }
}

export function agreementPath(agreement: AgreementRecord): string {
  return `agreements/${agreement.id}/v${agreement.revision}-agreement.pdf`
}

export function signedPath(agreement: AgreementRecord): string {
  return `agreements/${agreement.id}/v${agreement.revision}-signed.pdf`
}

/** Render (or re-render when force) and upload the unsigned PDF; updates pdf_path. */
export async function renderAndStore(
  admin: SupabaseClient,
  agreement: AgreementRecord,
  { force = false }: { force?: boolean } = {},
): Promise<{ path: string; pageCount: number; already: boolean } | { error: string; status: number }> {
  if (agreement.pdf_path && !force) {
    return { path: agreement.pdf_path, pageCount: 0, already: true }
  }

  const { data: template, error: templateError } = await admin
    .from('document_templates')
    .select('id, name, version, body_html')
    .eq('id', agreement.template_id)
    .maybeSingle()
  if (templateError) return { error: `Template lookup failed: ${templateError.message}`, status: 500 }
  if (!template) return { error: 'Template not found for this agreement', status: 409 }
  if (Number(template.version) !== Number(agreement.template_version)) {
    // Template rows are immutable; a mismatch means the snapshot references
    // a version that is no longer the one stored — refuse to guess.
    return { error: 'Snapshot/template version mismatch — refusing to render', status: 409 }
  }

  const values = snapshotValues(agreement)
  const substituted = renderTemplate(String(template.body_html), values)
  const company = await loadCompanyProfile(admin)
  // Loaded on demand: the agreement renderer (pdf-lib + font subsets) must not
  // sit in the boot path of every function that only needs `serviceClient()`.
  const { buildUnsignedAgreementPdf } = await import('./agreement_pdf.ts')
  const { bytes, pageCount } = await buildUnsignedAgreementPdf(
    substituted,
    metaFor(agreement, String(template.name), company.legalName),
  )

  const path = agreementPath(agreement)
  const { error: uploadError } = await admin.storage.from('documents').upload(path, bytes, {
    contentType: 'application/pdf',
    upsert: true,
  })
  if (uploadError) return { error: `PDF upload failed: ${uploadError.message}`, status: 503 }

  const { error: updateError } = await admin
    .from('agreements')
    .update({ pdf_path: path })
    .eq('id', agreement.id)
  if (updateError) return { error: `Agreement update failed: ${updateError.message}`, status: 500 }

  return { path, pageCount, already: false }
}

// Shared: IP rate limiting for PUBLIC token-gated functions.
// Reuses the public_track_check_rate_limit RPC (20/minute per hashed IP) —
// the table and function are generic despite the name. Fails OPEN for
// availability but logs, exactly like agreement-sign.


export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for') ?? ''
  const first = xff.split(',')[0]?.trim()
  if (first) return first
  return (req.headers.get('x-real-ip') ?? '').trim() || 'unknown'
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function withinRateLimit(ip: string): Promise<boolean> {
  try {
    const salt = Deno.env.get('PUBLIC_TRACK_HASH_SALT') ?? ''
    const ipHash = await sha256Hex(new TextEncoder().encode(`${salt}|${ip}`))
    const admin = serviceClient()
    const { data } = await admin.rpc('public_track_check_rate_limit', { p_ip_hash: ipHash })
    return data === true
  } catch (err) {
    console.error('public rate limit check failed', err)
    return true
  }
}


const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

const TOKEN_RE = /^[0-9a-f]{64}$/i
const MAX_BYTES = 15 * 1024 * 1024 // 15 MB
const MAX_FILES = 5
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png'])

interface TokenRow {
  id: string
  load_id: string
  carrier_id: string
  expires_at: string
  revoked_at: string | null
}

// deno-lint-ignore no-explicit-any
type Admin = any

async function lookupToken(admin: Admin, token: string): Promise<TokenRow | null | 'error'> {
  const { data, error } = await admin
    .from('carrier_upload_tokens')
    .select('id, load_id, carrier_id, expires_at, revoked_at')
    .eq('token', token)
    .maybeSingle()
  if (error) {
    console.error('carrier_upload_tokens lookup failed:', error.message)
    return 'error'
  }
  return (data as TokenRow | null) ?? null
}

function tokenProblem(row: TokenRow | null): { status: number; body: Record<string, unknown> } | null {
  if (!row) {
    return { status: 404, body: { ok: false, reason: 'not_found', message: 'This upload link is not valid. Please check the link from our team dispatch.' } }
  }
  if (row.revoked_at) {
    return { status: 410, body: { ok: false, reason: 'revoked', message: 'This upload link was revoked. Please contact dispatch for a new one.' } }
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return { status: 410, body: { ok: false, reason: 'expired', message: 'This upload link has expired. Please contact dispatch for a new one.' } }
  }
  return null
}

const safeName = (name: string): string => {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, '_')
  return clean.length > 80 ? clean.slice(-80) : clean || 'file'
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const ip = clientIp(req)
  if (!(await withinRateLimit(ip))) {
    return json({ ok: false, reason: 'rate_limited', message: 'Too many attempts. Please wait a minute and try again.' }, 429)
  }

  let admin: Admin
  try {
    admin = serviceClient()
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }

  const contentType = req.headers.get('content-type') ?? ''

  // ── JSON actions (info) ───────────────────────────────────────────────────
  if (!contentType.includes('multipart/form-data')) {
    let body: { token?: unknown }
    try {
      body = await req.json()
    } catch {
      return json({ ok: false, reason: 'bad_request', message: 'Request body must be JSON: { "token": "<64-hex>" }' }, 400)
    }
    const token = typeof body.token === 'string' ? body.token.trim().toLowerCase() : ''
    if (!TOKEN_RE.test(token)) {
      return json({ ok: false, reason: 'not_found', message: 'This upload link is not valid.' }, 404)
    }
    const row = await lookupToken(admin, token)
    if (row === 'error') return json({ ok: false, reason: 'error', message: 'Something went wrong — please try again.' }, 500)
    const problem = tokenProblem(row)
    if (problem) return json(problem.body, problem.status)

    const [{ data: load }, { data: carrier }] = await Promise.all([
      admin.from('loads').select('tracking_id, pro_number').eq('id', row!.load_id).maybeSingle(),
      admin.from('carriers').select('legal_name').eq('id', row!.carrier_id).maybeSingle(),
    ])
    return json({
      ok: true,
      load_tracking_id: load?.tracking_id ?? null,
      pro_number: load?.pro_number ?? null,
      carrier_name: carrier?.legal_name ?? 'Carrier',
      accept: 'application/pdf, image/jpeg, image/png',
      max_bytes: MAX_BYTES,
      max_files: MAX_FILES,
      expires_at: row!.expires_at,
    })
  }

  // ── Multipart upload ──────────────────────────────────────────────────────
  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return json({ ok: false, reason: 'bad_request', message: 'Expected multipart form data with a token and files.' }, 400)
  }
  const token = String(form.get('token') ?? '').trim().toLowerCase()
  if (!TOKEN_RE.test(token)) {
    return json({ ok: false, reason: 'not_found', message: 'This upload link is not valid.' }, 404)
  }
  const row = await lookupToken(admin, token)
  if (row === 'error') return json({ ok: false, reason: 'error', message: 'Something went wrong — please try again.' }, 500)
  const problem = tokenProblem(row)
  if (problem) return json(problem.body, problem.status)

  const files = form.getAll('files').filter((value): value is File => value instanceof File)
  if (files.length === 0) {
    return json({ ok: false, reason: 'no_files', message: 'Attach at least one file (PDF, JPG or PNG).' }, 422)
  }
  if (files.length > MAX_FILES) {
    return json({ ok: false, reason: 'too_many_files', message: `Upload at most ${MAX_FILES} files at a time.` }, 422)
  }
  for (const file of files) {
    if (!ALLOWED_TYPES.has(file.type)) {
      return json({ ok: false, reason: 'bad_type', message: `“${file.name}” must be a PDF, JPG or PNG.` }, 415)
    }
    if (file.size === 0) {
      return json({ ok: false, reason: 'empty_file', message: `“${file.name}” is empty.` }, 422)
    }
    if (file.size > MAX_BYTES) {
      return json({ ok: false, reason: 'too_large', message: `“${file.name}” is larger than 15 MB.` }, 413)
    }
  }

  // Next version for (load_id, doc_type='pod') — versions never reuse.
  const { data: existing } = await admin
    .from('documents')
    .select('version')
    .eq('load_id', row!.load_id)
    .eq('doc_type', 'pod')
    .order('version', { ascending: false })
    .limit(1)
  const nextVersion = (((existing as { version: number }[] | null)?.[0]?.version) ?? 0) + 1

  const registered: { version: number; path: string }[] = []
  for (const [index, file] of files.entries()) {
    const path = `pod/${row!.load_id}/carrier-${Date.now()}-${index}-${safeName(file.name)}`
    const { error: uploadError } = await admin.storage
      .from('documents')
      .upload(path, file, { upsert: false, contentType: file.type })
    if (uploadError) {
      console.error('carrier-upload storage failed:', uploadError.message)
      return json({
        ok: false,
        reason: 'storage_failed',
        message: `Upload failed for “${file.name}”: ${uploadError.message}. ${registered.length} file(s) were stored before the error.`,
        uploaded: registered.length,
      }, 503)
    }
    const { error: docError } = await admin.from('documents').insert({
      load_id: row!.load_id,
      carrier_id: row!.carrier_id,
      doc_type: 'pod',
      version: nextVersion + index,
      storage_path: path,
      uploaded_by: null, // carrier upload — no staff user
      review_status: 'pending', // shows up for dispatch as "Pending review"
    })
    if (docError) {
      console.error('carrier-upload register failed:', docError.message)
      return json({
        ok: false,
        reason: 'register_failed',
        message: `“${file.name}” was stored but could not be registered: ${docError.message}`,
        uploaded: registered.length,
      }, 500)
    }
    registered.push({ version: nextVersion + index, path })
  }

  return json({ ok: true, uploaded: registered.length, pending_review: true })
})
