// our team — carrier-agreement-submit edge function (PUBLIC, no login)
//
// POST /functions/v1/carrier-agreement-submit
//   { "carrierName": "Gabriel Diana", "companyName": "AMD delivery inc",
//     "carrierMc": "No", "carrierDot": "9578576",
//     "licenseNumber": "S26006760", "truckNumber": "021",
//     "phone": "9783042258", "email": "carrier@example.com",
//     "signature": "Gabriel Diana", "printName": "Gabriel Diana",
//     "date": "December 1, 2026",          (optional — server date wins)
//     "tier": "option_established" | "option_new_authority",
//     "services": ["TWIC Card Application — $360 (Same-day processing)", …],
//     "paymentMethod": "ACH Direct Deposit",
//     "dispatchCompany": ""                (honeypot — non-empty ⇒ silently dropped)
//   }
//
// The public Carrier Setup & Freight Brokering Agreement form POSTs to the
// legacy PHP backend (truck_gen.php), which generates the PDF and emails the
// ONBOARDING inbox — the carrier never receives a copy. This function runs
// alongside that submit (it is called first, but the client proceeds to the
// PHP POST regardless of the outcome) and emails the CARRIER the same
// executed packet: identical details, same kind of PDF attachment, one email.
//
// The packet PDF (3 pages, US Letter) is a faithful re-implementation of the
// truck_gen.php output: Trucking Service Agreement with sections 1–5, the
// FMCSA certificate page, and the carrier/provider sign-off blocks. It is
// also stored in the private `documents` bucket under carrier-agreements/.
//
// The email is sent through the shared job_log runner (type agreement_email,
// related_type carrier_agreement, unique id per submission) so /admin/jobs
// can see and Retry it. Rate limited per IP (20/minute, fails open).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto), SMTP_* (see
//   _shared/smtp_mail.ts), PUBLIC_TRACK_HASH_SALT (optional).
// Deploy:  supabase functions deploy carrier-agreement-submit   (verify_jwt = false)

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1'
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

// United World Express brand mark — the square UWE lockup used on every PDF
// letterhead. Embedded base64 so the edge functions can load it without file IO.
export const UWE_LOGO_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAABAAAAAQACAYAAAB/HSuDAAAQAElEQVR4nOzdB5idZZk38Ps9U5JJMi2BACHUBIFA6Crq2hsI2NtnF13L2nd1dV23uOuuq+va27r23lsAu9goKiX0GmoIPVPSM+X9znsQCJA2ycw5zznv73dd4yRh5ErmzIT3/j/3c9/tAWyXn86YscfG6ZXZkXf0V/J8dvWX+rNKzM6r7/M8qj/P+rMo3ufTI8u68jzvrP5aZ2R5Z5ZHZ55lHVH9tSyr/lpE8TY9AADKaX31bWP1eWlj9blpY5bnI3kWGyPPNlafpTZWn5eqP87XVZ+l1leftVZWf20gy6rvx4sfx0D1uWpl9dcH2rORlZX14wPHrV17cwDblAUQ1f+AZD+bMWP3jdOmLagW9wuiEgvyPFuQZfnCanFffZ/NCQAAklUNE+6sPrNdXX12W1Z9hluWj8fVbdnYsnzj+LIT1qy5JQABAOVxekT7hp6efUfbY0HkbdUCP68W9tVCP7KF1e+E/avfDF0BAEArWlN99qsGA7Es8mxZFuNXVwOCZeMRy7qHhm58bMRoQAkIAGhJS7q69sw6Ow+OLLvrLfKD8ywOziLbLQAA4C/yyG/N8ris+qNL86hcFuPjl3WMjFzqWgGtSABA0/txf//elRh7eJ5VHlZNdB9c/ao+tPqF3R0AALCj8hjKIy6NLP9z9Sdn5nnlrKcODNwQ0MQEADSV0yKmRX/3MeNFsR/ZX95ijwAAgKl3czUMOKv6/syIsbMqK1ed+5SIDQFNQgBA0k6b3TV/bKzz2MiqhX71LYv8qOr7aQEAAI2W5xvyyM6rvj+rkudnxujoGQYOkjIBAEmpRqldd/b2PjJry46r/mV6fPUL9KAAAIDmcVk+nv8ky/OfrB0a+t1zIzYGJEIAQMP9tKdn4UilckKWVYv+LB5tGj8AAC2i2D7w6yyyn7SPjf3iuOHhqwMaSABA3dVO+ft7HptF5fg84rhq4b8wAACgxVXDgKurBdhPKjH+k76B4d88PGJdQB0JAKiLYnhf3tt7Yl6pPLd6yn9i9QtvRgAAQElVD8JWZXn+ozyyb7cNDPzcMEHqQQDAlDknouOWvr7jq19l1aI/e6rVfAAA8ECbhgF7DAz89JiIkYApIABgUhVF/62zex4/HpXnVv8me0aWZX0BAABslzzPB6tV2g+yGP/W7iuHfy0MYDIJAJgUp82etWgs2l9dLfpfWC365wQAALBT8shvjTz7cls28sWnrFx9acBOEgCww37R39+7IcafF1nl5OpPHxoAAMBU+WMe45+btXLoG4+NWB2wAwQATNgpfX2PrX7lvCLPsmda2QcAAPWTV4v/LPJvR4x97sSVq84MmAABANtlSVfXnjF9+ksiy1+eRXZAAAAADZVHflUlzz7fPjLy+SevXn1bwDYIANiq02b3HDsWlb/7y0C/tgAAAJKS5/lYlsX3KzH+waesHD47YAsEADzAtyPaZs7ufdZ4VN5S/QI5NgAAgKaQR5ydVYOAtSuHvv/ciLGATQgAuMdps6NnLPpemeXxxsiyfQIAAGhOeX59lsVHshj83FNWxnBACACoOrWvb5+8Em+ufjkU0/x7AgAAaBXV4j//XDYeHzlhcPD6oNQEACX2497e/Spt2b/kebzI/X4AAGhheT5arf6+2j46/h/HDQ9fHZSSAKCEFP4AAFBSgoBSEwCUyE+6uw8c62j7B4U/AACUnCCglAQAJVAU/qPt7e+ufpc/p1r4VwIAAKDwlyCgEqP//ZSVqy8NWpoAoIUp/AEAgO2R5/l4Ftm3K9nIvwsCWpcAoAWdNmvWrmOd7e+LPF6q8AcAALZXLQjI4ouVjaPveMrq1bcHLUUA0ELOjOha2d//ljyLd1Rf2O4AAADYAXnEqur/vHfOwMCHHx6xLmgJAoAWUP3mrJza1/fiqGT/Uf3pngEAADA5lufj+T+eODj4laxWetDMBABN7rT+7keMR/unq6/koQEAADAl8nMq+dibnzKw6oygaQkAmtSp3d0PGm9ve1+WZU8PAACAOsjz/Iftebzl+MHB64KmIwBoMqf09vZHJd5TfeleFVnWHgAAAPWU5xuq9cjHYnz8P08cGhoImoYAoImc0t//ojzyD1VP/XcJAACABsrz/I5qSfmmkwYGvh40BQFAEzi1r2+f8Ur2meqL9aQAAABISB7x88p4/qoTBgevD5JmR3zCiun+p/T1vTmvZJco/gEAgBQVtUpRsyzp63tTrsZMmg6ARJ3a3784z/LPV1+iYwIAAKAp5Ofko+MvOGl4+KogOQKAxJwWMW28v/efqy/N2yLLOgIAAKC5rM/z+Lc9BgY+UD3NHAmSIQBIyCn9/Y+snvp/LovsgAAAAGhmeVyUjY+ffMLQ0DlBEgQACah+N3Tc0t/7r3lkb8+yrC0AAABaQJ7nY1nk/7X7wNC7dQM0ngCgwU7p7d0/r2TfrRb+RwYAAEALqgYB52fj+bNPHBq6JmgYExob6NTZva/M2yoXKP4BAIBWVtQ8Re1zSl/fyUHD6ABogJ/NmjV3Y0f7Z6vfBCcFAABAieR5vqRzZPSVT169+ragrgQAdbakv/+kyPLPZpHNDQAAgBLKI78t8uyVJw0MLAnqRgBQJ6dHzFrd1/ehrJK9MgAAAIg8j/+bNTDwxsdGrA+mnACgDpb09ByQtbV9r/rZXhwAAADcK4+L8rGxZ500PHxVMKUMAZxip/X3HB/tbecq/gEAADajqJWqNVOtdmJK6QCYIt+OaJvR3/vu6qf4ncXIywAAAGDL8qos/mPdysF/fW7EWDDpFKZT4NSZM3cf7+z4ZrXuf3QAAACw3aoxwG87xsafedzw8MpgUgkAJtmSnp6HZO1tP6r+cPcAAABgwvI8boixseecNDz8p2DSmAEwiZb0978u2iq/D8U/AADADsuy2LuorU7p7/+bYNLoAJgEZ0Z03Tm778tZZM8OAAAAJk0e+XfnrBx8ycMj1gU7RQCwk5Z0de2ZTZ/2o2pEdXQAAAAw+fL83Hx07LiTVq26I9hhAoCdcNrsWYvGo+Pn1R/uGQAAAEydPL+mko2e9JSVqy8NdogZADvolNk9Tx7PO84MxT8AAMDUy7L9ixrsx/39fxXsEAHADljS1/eSPK+cGln0BgAAAPVRrcGyyH9V1GTBhAkAJiCvfrmd0t/7H1kl+1KWZW0BAABAXVVrsc6iJlsyu+/fc9faJ8Qnazt9O6Jzxuy+b1Q/Zc8MAAAAEpB/f+3Kwf/33IiNwTYJALbDku7uXaK9/QdZFu6aAAAAJCTP4w8xOvoMGwK2TQCwDT+b3bXXSD69uO+/OAAAAEhOnucXdo6MPvHJq1ffFmyRAGArftrTs3Ckre3X1ZP/vQIAAIBk5ZFflefZE546MHBDsFmGAG7Bqf39i0faK2co/gEAANKXRXZA9YT79z/p7z8s2CwBwGYs6el5yHjkv6t+Ac0NAAAAmkL1AHfv0ch/e9rsnmODBxAA3M8pfX2PzdqLtv+sLwAAAGgqRS03Hm2/XNLb+/jgPgQAmzi1v//EyOIn1R/ODAAAAJrVzKySnXpqX9/TgnsIAP7ilP6e5+eR/6AaF00LAAAAmlu1tsuz+O6S/v4XBjUCgKols3v/uvqp+Hr1C6Q9AAAAaA3VGi+L/Cun9Pe/NrAGsFr8Py/y7OtZlglDAAAAWlCe5+OVGH/RCQPD34gSK3UAsKS/5ylZVH7k5B8AAKDF5floFtkzThgYOCVKqrSn3rXiP2v7nuIfAACgBKq1X57Fd2rD30uqlB0Ap/b1PSqvZD+r/nB6AAAAUCbr8/H8+JMGB38TJVO6AOCU3t6j87bKb6p/8FkBAABA6eQRq/LRscc/dXj4z1EipboCcMqsWQdHJfu54h8AAKC8qjVhd9ZW+cmPZ886JEqkNAFArfjv7PhVZNnsAAAAoNSyLJuTRcfPT+nt3T9KohRXAJZ0d++SdbQvrf5wzwAAAIB7Lc9HRo88adWqO6LFtXwHwJkRXdHRviQU/wAAADzQ/Ghv/3GtdmxxLR0A5NU/38rZfV/LIo4NAAAA2Iwsi4fdObvvK3mL18ht0cKOmd33oSyylwUAAABsRbV2XHRl1/S+b6xb/9NoUS2bbpzS1/fm6gv4pgAAAIDtUNSQRS0ZLaolhwAu6et7RvVP9t0sy0q15hAAAICdk+f5eGU8f+4JQ0PfixbTcgHAabN7jh2Ltl9nJRjgAAAAwOTLI9ZFjD7+pJWrzooW0lIBwE97ehaOtFXOqp787xIAAACwg/I8v6Mt23DkU1auWx4tomVa5Jd0d+9SLf5/ovgHAABgZxW15Vg+7dTTZkdPtIiWCACKVQ1Ze/sXqy/QwgAAAIBJUK0xDxvL+77aKusBW2IN4DGz+/6l+sL8dQAAAMAkqtaaB17ZNT2+sW79b6LJNf0MgFP6+0/II/+xif8AAABMhWIzQLV8fvpJAwNLook1dQDw4/7+vatV/4XVP0VvAAAAwBSphgCDlTyOOGFw8PpoUk17al6NXWZkkf9A8Q8AAMBUy7KsL8/ie0UtGk2qaQOAbHbfJ6svwFEBAAAA9ZBlRxe1aDSppgwAlvT3vqb6mX9pAAAAQF1lL72rJm0+TTcD4Me9vUdVKtnZ1eSlIwAAAKDe8nwkxvOHnTg0dG40kabqAPhZxMyskn1X8Q8AAEDDFDVpJftWUaNGE2mqAGBkdt8nsizbLwAAAKCRsmzBSH///0QTaZorAKf09zw/srZvBAAAACQii/HnnbBy6NvRBJoiADh15szd886OS6sJS38AAABAKvJ8oH3DxkOOW7v25khcU1wByKd1fEXxDwAAQHKqtero9GlfiCaQfABwSl/fm6uf0ScEAAAApOnJzbAaMOkrAKf0zzo0j/ZzsyzrDAAAAEjXmrY8Hn78wMCFkahkOwC+HVEt+ju+ofgHAACgCcwcjfwrd9WyaUo2AJjR3/9vkcWhAQAAAE2geoB9WK2WTVSSVwBO6e19Ql7Jflb95DXFkEIAAAAo5Hk+nmVjjzxx5aozIzHJFdhFu0Teln1S8Q8AAECzKWrZPNo/f1rEtEhMckV21+y+d2aRHRAAAADQhLKIA8dm9/1DJCapKwBLenoOiLbKxQb/AQAA0NTyfEPb6Njhx69adUUkIpkOgG9HtGVtlc8q/gEAAGh6WTZtrL3t05GQZAKAGX19b6h+gh4VAAAA0Aqy7DFL+ntfE4lI4grAkq6uPaNr+uXV38ysAAAAgBaRR6xui/UHP2XluuXRYEl0AGTTp31C8Q8AAECrKWrd8XzaxyMBDQ8AlvT1PT2y7GkBAAAAraha89Zq3wZraABwejUJySpZEkkIAAAATJVq7fux0xvc+d7QAGBNf/+7qu/2DAAAAGht8/9SAzdMw4YA/ri/f+9K5FcWqxECAAAAWl2eb8jyOPCEwcHrowEa1gFQTR7er/gHAACgNKo18HiWvS8apCEdAKf29j4xb6v8PAAAAKBkKjH2sKesHD476qzuHQDfpezYZQAAEABJREFUjmirFv8fDgAAACihsWj7UDRA3QOArv7ev66+WxQAAABQQlnEsaf09zw/6qyuVwB+FNHd1t+3LLJs1wAAAICyyvPrK9ngYU9ZGcNRJ3XtAGjr7/9HxT8AAACll2X7jOf974w6qlsHgLV/AAAAsIk6rwWsWwdAJcv/TfEPAAAAf1GtkfNKvDvqpC4dAKf09u6fV7IrsyxrCwAAAOAueT7aPjZ+8HHDw1fHFKtPB0Bb9s+KfwAAALifLGsfba+8K+pgyjsAnP4DAADAVtSpC6A9plpx+h+Kf2iEzl13jWmbvBU/75w9J6bvvnvMOuigqHR2bvlt+vQAAJrbxjvuiNHh4RipvtXer1pVe3+fXyverxqOjQMDsf7mm2PNVVcFUGf3dgG8LKbQlHYAOP2Hqdd9yCHRU33rPvjg6Dn00Ji+xx7VYn9udO6ySwAATFQ+MhJrrrkmVleDgNVXXll9f+Vf3l8VY2vWBDBF6tAFMLUdAE7/YdIUhX33wYvuKvb/UvTPOuCAyDo6AgBgshTPFrMOPLD2dn9Fh8DqK66I1VdfXQ0Fqu8vvzwGzj03xtevD2An1aELYMo6AJz+w87pO+qo2OXRj445j3xU9B15ZLT39AQAQGry0dEYuuCCWHn2WbHyrOrbmWfGyNBQADtgirsApiwAWNLf/80si+cFsF2m7zk/5j7hCbWif5dHPSo6+vsDAKDp5HmtO6AWBlTf7jzr7Fh/0/IAtlf+pRNXDr4spsCUBABL+voOzyrZ0gC2qL27J3Z57GNi16Lgf8xjY8a++wYAQCtat3z5PYFA0SlQXCMAtmAKuwCmJgBw+g+bVRT9u590Yuz5zGfFnOopf9bmhgwAUD5FR8BN3/lu3Pj1r8WaZcsCuL+p6QKY9ABgSVfXntn0adcVAwwCqK3T2/34p8S8Zz4zdn3CE2or9gAAuMvwhRfG8m9/qxoIfKe2thCIWhdAJduw31NWrpvU+zOTHgCc0t//X9V/69sDSqyYnjv38Y+vFf27HXd8tM2cGQAAbFk+NhZ3/PY3cdO3vhU3n3KKzQKQx/tOHBh4R0yiSQ0AzozoWtnfd1P19N/0Msony2rD++Y981mx+0knRUdvbwAAMHFja9bELdUQYPl3vh13/OY3tcGCUDp5vjIfGNzrpIi1MUkmNQBY0t/7miyrfCqgRIrT/b1f8pLY7zWvja758wMAgMmz7sYb45pPfTJu+PKXY3zduoAyyfPx1540MPTpmCSTFgBUM7nslNn9l1X/hQcGlMC0uXOrRf9rYu+XvdxpPwDAFBsZGorrP//5uO4z/xsbbrstoCQuO2HlwCFZreTeeZMWAJw6u+e4PNp+EtDiZi5cGAvf9OaY9+xnG+gHAFBn4xs3xk3f/nYs+9hHY83Vk74lDZKTxdjxJ6wc/mlMgkkLAKqn/8Vv6MkBLWrOIx8ZC17/+tj18U+o3fcHAKCB8jxu+8UvakHAyjPPDGhhPztx5cBxMQkmpYr5SXf3gWPtbZdViyJVEa2lUol5T39G7F8t/HsPPzwAAEjP0PnnV4OAj8XNP/6RgYG0nrz6RT0yesiJq1dfFjtpUgr2U/r7P139N706oEVUurpin5e+9K7BfnvtFQAApG/dDTfENZ/8RNzw1a8aGEhryeN/TxwYeE3spJ0OAJZ0de0ZXdOvqv6LugJawN4veWkc+I//GJ277BIAADSfjbffHpf927tj+de/HtAK8oi1HaNjex03PLwydkIldlI2bdpzFP+0gr6jj45H/vZ3sfhDH1L8AwA0sc5dd43DP/bx2rOda5y0gmrNPWOkLXtu7KSdDgDyLF4W0MSm7bZbHPG/n4lH/PwX0XPooQEAQGsonu3+6le/jsM/8UkHPLSA7Pmxk3bqCsCpfX1H5JXs/IAmlLW3x4I3vCEWvuVvo23mzAAAoHWNrloVV33gA3Htpz8V+ehoQNMphgGO5wtPHBq6JnbQTnUA5Fm200MIoBF2O/74eMzZf4wD3/VPin8AgBJo7+6Og9/97nj0mWfFrk94YkDTybIsb8teEjthhzsAfhYxc2R2/63VH6qeaBoz9t8/Fn/gf2KXRz86AAAorzt++9u46C1vjrXXXx/QNPL8mhMGBhdmtbmAE7fDHQCjfX3PCcU/TaJt1qxY9J73xGOqia/iHwCA4pnw0Wf/MQ7613+NthkzAppClu1/Sl/fDhc0OxwAjBv+R5Pof+ix8dg//in2e+3fRNbREQAAUKh0dsaCN7wxHnP22dF3zDEBzSCr7HgtvkNXAE7t69snz+La4g5CQKoqlXjQ298RB/zt39Z+DAAAW5KPjcVV//3+2qDAyHeouxrqovrVuXrWyoE9Hlt9HxO0Q1XReCVervgnZdPn7RmP+MlP4oC3vlXxDwDANmVtbfGgd/xDPOyUU2troiFV1UJ81tq+vmfHDphwZXROREeWa/8nXbs95Snx6DPOiL5jHhwAADARs489trYpYO4TnxSQqrySPT92wIQDgFtn9zy+evq/T0BiKtOmxWEf/nAc85WvRntPTwAAwI7o6OuLB3/zm3Hof3+gNicAkpPnj/vZrFlzY4LaY4LyvO3pofmfxHQvWhRHf/4LMfOAA4IHWr/ipli3fHmsu6n6/vobYv0tN9d+fXT16hhdsyZGh4ZibO26u36+elXt10ZWrgwAoLkV1yI7+vuis78/OufMqRa21fez+6Nj9uzqr82u/rP+mLbrrtF94IG1rUnc1z4nnxyzH/6wOPdlL4s1V10VkIws6xhpb39B9UcfntD/bSIfnFc//pTZfTdnkbkUQzL2fdWr4pD3/leU3cY774xVl10WwxddFKuuuCJWV9+Kgn/9TcsDAGBbioBg5oKFMXPhgphVvF+woHq4Un2/735RmT49ymx83bq45F3vihu++IWAVOR5fsFJA4NHTOT/M6EAYElf32OySnZ6QAKK1qwjPvmpmPvkJ0fZrLrkkhi64IIYvvTSWHXpJbXCf8NttwUAwFTo2nvvmPWgA2POwx4Wsx/x8Oh/8EOijG5ZsiQueMMbYnTVcEAKsvH8yBMGB5du98fHBJzS3//p6v/j1QEN1v/QY+Poz38+pu2+e5TBhltvjTt++9u4/fRfx+2/+lXttB8AoFGKe/H9D35wzC4CgYc9vPbjtpkzowyK7srz/vpVMfDHswMaLY/8IyetHHzz9n78dgcA2v9JxV4vfGEc9uGPtPR6v/H162PlWWdVC/7Ta0X/qupJPwBAsqrPZb2HHx5zqmHA7Ic/vDZJv5gv0LLGx2Ppa18TN333uwGNVA0Abttj5eD8YyJGtufjtzsAOG12z7Hj0XZWQAMVu1kPeNvbohXlo6O1Yn9F9T8kt5x2WoytXRsAAE0py2LOIx8Z85/3/NjjpJNatjvgiv94T1z9wQ8GNFI+nj/2pMHB32zPx253ALBkdt+Hq6f/bwpohOp/RIpT/71e9KJoNQN/+mMtPV7xve/FyOBgAAC0kmKA4B5PfWotDNjlUY9quS7OG7/61bjwTW8MaJg83nfiwMA7tudDtysA0P5PI1WmTYtjvvzl2PUJT4xWsfqKy2tF/03f/nZtPR8AQBlMmzs35j///1XfnhezDjwoWsWtp50W573i5BjfuDGg3iayDWC7AgDt/zRKe3dPHPuDH0TvkUdG08vzuPVnP4trPv6x2v1+AIAyKwYILnjDG2Puk55U6/ZsdgN//lP86TnPtSGA+qsmAOOR7fvUgYEbtvWh29V/MxaV4wLqbPq8efFXv/hF0xf/4xs2xI1f+XKc/uBj4pwXvkDxDwBQVTwT/fkF/6/2jHTjV79Se2ZqZsVqxOLZtehygLrKsqwtzx+3XR+6PR90yuz+YsfFQwPqpGgJK07+p+3WvLdORgYG4vrPfz6u/d9PW9sHALANnXPmxH6vfk3s84pXREdfXzSr9StuirOf8YxYc/XVAfWS5/GtkwYGnr+tj9tmAPCL/v7eDZEPFKlCQB30HfPgeOh3vxvt3d3RjNZef31c+6lPxg1f+UptnR8AANuv0tUVe7/oRbH/37wuuvbeO5rR6PBw/PE5z4nBc/4cUA95ng+eODA4O6uN8NuybRb1p/T3PD+ytm8E1MFuxx8fR33u87XBf81m8Nxz45pPfDxu/vGPaxEcAAA7oVKJPU56aix4wxua8kpocaXhnBe/OG7/1S8D6iEbz488YXBw6dY+ZtszADL3/6mPYsXfMV/9WtMV/8UU//Ne8Yo440lPjJt/9CPFPwDAZBgfrz5b/TD+8ITH15611q9YEc2keKZ9yLe/HfOfv82ubJgcWbbN2r1ta/+wWP93VVfXx6o/7AmYQrsdd1wc+b+faaoJsOPr1sVVH/yfOP8VJ8eqSy4JAACmxurLL4/rP/+5iLHx6D/66Mja26NZ7H788TF80YVmAjDl8sg7vrF+/Re39jFbrbZO7es7Iq9k5wdMof6HHhvH/vCHUensjGZxy5Ilcck7/6HpkmgAgGbXNX9+LPrP98buJ5wQzWJ848Y4++lPj4E/nh0wZfJ8w0geuz9jcHBwSx+y9SsA29FCADuj+6CD4yHf+lbTFP9rli2Ls046Mc592UsV/wAADVBcvzz3JS+Os5/x9NqzWTMonnWLZ97i2RemTJZNa494zNY+ZKsBwHjkAgCmzPQ958dDf/CDppj2P7pqOC5917vitw87NlaeeWYAANBYd/7ud7Vns8v++Z+rz2qrInXFM2/x7Fs8A8NUybZxiL/FKwCnRUwb7+8bKlKEgEnW0d8ff/WLX8aM/faLpOV5LP/mN+PSf/6nGFm5MgAASE/nLrvEon/799jzec+L1K299tr4wxOfECMDAwGTLs+vP2FgcP+sOM/fjC0GAKfO7jkuj7afBEyythkz4uGnnhY9hx0WKdt4551x3skvjzv/8IcAACB9uzz2sXHUZz8XHX19kbLhCy+MM094SoytXRsw2ba2DnCLVwDyvO0xAZMsa2uLB3/t68kX/yvPPjt++4iHK/4BAJrIHaefHr99+MNqz3IpK56Fi2fi4tkYJt1WrgFsOQCI/NiASXbk//1fzHnUoyJV+dhYXPm+/4qzTjwhNt5+ewAA0Fw23Hpr7Vnuqve/P2J8PFJVPBMXz8Yw2bY2y2+zVwDyajBw6uz+NdUfTg+YJIe87/2x7ytfGanacMstce7JJ1vPAgDQIop100d/8Ysxbe7cSNU1H/9YXPYv/xIwidbPXDnQ/9jq+/v/g812AJzW11f0Zyv+mTQL3vimpIv/23/961q7mOIfAKB1FM92tWudv/99pGr/178h9nnFKwIm0fR1s3uO2Nw/2GwAkG9jdyBMxK6Pe3wclGiqmY+OxuX/+q/xp+c8O0aGhgIAgNZSbHI6++lPi8v/7d9qz34pOvR970/6mizNZ3y8stkr/ZsPALLM/X8mReeuu8aRn/1spGj9TcvjjCc9MZZ97KMBAEBrW/aRD9cm7xfXPpOTZSoEdp8AABAASURBVLXtBSlfVaC5bKmm32wAkBkAyGSo/kV2zJe+FB29vZGaVZdeGr979KNj6IILAgCAchg855zqM+CjYtUll0RqOufMiaO+8MWAybClmv4BAcCpM2fuXi3c9gnYSQ/6+7+vDV5JTXEX7Izjj4uRgYEAAKBcNt5xR60TYPCcP0dqZh97bCz8278N2GnVmr5W29/PAwKA8Y4Op//stP6HPDQOeOvbIjXFsL+zn/70GFu9OgAAKKfRVavirKc9Le747W8jNQf+wzuj76ijAnbW5mr7BwQAmfv/7KSO/v44+ktfqn51VSIltyxZEn9+/vNifOPGAACg3MbXr48/Pfc5cfOPfhhJqT5DF8/S7T09ATtjc7X9Ayq03P1/dtLRX0hv1+oNX/5SnPuyl0Y+NhYAAFAotgKcd/LJceNXvxopmT5vzzjyM58J2Bmbq+0feESbxUEBO2j/170+5jzykZGSqz/4wbjoLW8JAADYnAvf9Ma49lOfipTMfeKTYt9Xvzpgh22mts82/UkxJCCf1nlzwA7oPuSQeOSvT4+svT1Sccnb/z6uS3QNIQAAaVnwhjfGQf/6r5GK4urqGU98QgxffHHAjsg2bNzjhDVr7tl9ed8OgGltRwTsgLZZs+LBX/1aUsX/hW9+s+IfAIDttuxjH42LEprCX+nsjKO/9OWodHUF7Ijxjo77dAHcJwDIxyva/9khR37q09G1996Riive8+9x41e+HAAAMBE3fOmLccV//kekYsa++8bhH/1owA7J8i0HAJFlAgAmbO+XvTx2e8pTIhXXf+HzcfWHPhQAALAjrv6f/4kbv/qVSMW8Zz4r9nrRiwImKovKfbr87xcAhCsATMi03XaLRf/+75GKW37847j4rW8NAADYGcV10lt/8pNIxSHv/a/onDMnYELuV+PfEwDk1R9X3xYHTMCi97wn2mbMiBTc+Yc/xHmvfEUAAMBOy/M49+Uvi5Vnnx0pKJ65F/37ewIm6NB8k7r/nh+c0t39oCwijUqOptB75JG1dqQUFJNR//T850U+NhYAADAZ8pGR+NPznhurLrs0UrDn854XfUcfHTABM3/a13fPsLZ7rwC0tbn/z4Qc/pE0hpGsve66OPvpT4vxdesCAAAm09jq1XH2M54R65YvjxQs/p8PBkzEeGX8nlr/3lYAAwCZgL1f+rLoPuSQaLSNt98eZ510UowMDAQAAEyF4pnz7Kc9NUZWroxG61m8OPZ64QsDtlveds8cgHtnANxvPQBsSXtPTxz0L/8SjTa6alWc9bSnxfoVNwUAAEylWtfpM58RY2vWRKMd9M//Em2zZgVsj01r/XsDgDz2DdgOB77zH6Ojtzca7byTT47VV1weAABQD8MXXRRLX/uaaLTOXXaJA9/xjoDtsWmtf08AkIUAgG2becABsU+18G606z772bj9178KAACop1tOPTVu+OIXotH2fdWrY8Z++wVsy6a1fi0A+HZEWx4xP2AbDv/IRyJra4tGKk79L/3HdwYAADTCJe98Z6y6/LJopOKZfPF/fyBgO+x5ekR78YNaANDd17dXlmWNrepI3u5PfWr0P/TYaKSxtWvjzy98YeSjowEAAI0wvmFDnPPiF8f4+vXRSLs89rGx2/HHB2xVlrWv7+urHfjXAoBR7f9sQ6WzMw55z3ui0S54/etj7bXXBgAANNLaa66Ji9/+99Foh/zX+yJrbw/Ymrtr/spf/mffgK1Y8OY3x/Q9G3tLZPk3vxk3/+iHAQAAKbjxq1+NW045JRqpa/78WPCGNwRsTWXTAGC8IgBgy4oVIwvf+KZopCJhveitfxcAAJCSpa/7m1h3ww3RSAve9GZrAdmqu2v+WgBgAwBbs+8rXhmVrq5olHxkJP78ohfG+Lp1AQAAKRlbvTrOefGLYnzjxmiU9u7u2OclLw3YkmzTDoBN9wLCporpovv/zd9EI13yj++M1VdcEQAAkKLhiy+Oy9/9r9FI+732tQ3f1kW67q75dQCwVXs+73nRucsu0Si3/+qXcf3nPhcAAJCyaz/96bjtFz+PRpk+b17Me+YzAzbnPh0AVbsHbMbCN705GmV01apYWk0yAQCgGVzwutfV1lY3yoI3vDFgC2o1f+X0algUWTYt4H52fcITY+bChdEoV73//bHxzjsDAACaQfHsetUHPhCN0n3IIbHLYx4T8ADVmr+o/StrZ87sC9iMBa9/fTRKMfX/2s/8bwAAQDO55hMfj3U33hiNsv/rGvcMT9qK2r8SHR3a/3mA7oMOjjmPfGQ0yiXv+sfIR0cDAACaSfEMe+k/vjMaZdfHPa6hXbyka7xSqQYAlXEBAA+w8O/+NhrljtNPj9t+9rMAAIBmdMupp8bKM86IRjngb/8u4AHa2nav5Hm4AsB9TNt995j39GdEI+RjY3HR294aAADQzGrPtNViqxHmPetZMX2PPQI2lWXj1QAgMgEA97Hg9W+IqFSiEYqVf2uvvTYAAKCZrb7iirj+i1+IRsja22PfV786YFNF7V8t8yoCAO7RNmtW7POyl0UjjAwOxpX/9d4AAIBWcMW//3uMrhqORtjnZS+vPdvD3YravzKe5WYAcI99X/HKqHR1RSNc+d7/jJGhoQAAgFZQPNte+b73RSO0d3fHPi95acDd8oi+SuSZAIB77NegVqFVl18W1332swEAAK3k2k99qrbiuhH2f93rAjbRV8kyQwC5y9wnPimm7bZbNEKjklEAAJhqV7y3Mddci+Heuz7hiQF3yYstAPn0gKp5z352NMK6G26IW5YsCQAAaEUrfvD9WL9iRTTCns96VkAhv6sDIBMAEJVp02KPE0+MRlj28Y81bEUKAABMueqz7jWf+Hg0wh4nnRSV6Uo+ijWA2XQdANTsfsKJDfmLoZj8f+PXvhYAANDKrv/iF2N01aqot2LA927HHR9Q1P6NWfZOcvZsUPv/dZ/5TIyvXx8AANDKimfeRg29dg2Au1XCFYDS6+jtjV2f8ISot/GNG+PaT38qAACgDIpn3+IZuN7mPvGJ0TZrVlByxRWAzBWA0tvj6c+IrK0t6m35179W240KAABlsPGOO+Kmb3876i3r6Ih51Wd+yi1zBYBCQ9r/8zyu/vCHAwAAymTZxz7akAHYrgFQqORZ6AAosenz5sXshz0s6u2WU0+NdTfeGAAAUCZrrr46bvv5z6Pe5jzykdG5665BeRW1fyXLzQAos3nPfFZxFyTq7eoPfTAAAKCMal0A9VZ95tcFUG5F7V+p5gACgBJrRPv/6isuj6GlSwMAAMpo5VlnxarLL4t6m/esxmz+IhXFDIAsmxaUUucuu0TP4sVRb8sbMPgEAABSsuK734166zvqqJg2d25QUtXa3xDAEivWgTTCTQIAAABKbvm3GvNMvMujHhWUlwCgxHZ5ZP2/+VeefXasX7EiAACgzNavuCkG/vynqLc5jxQAlJkAoMR2fdzjot4a0eoEAAApasSzsQ6AchMAlNTMhQvrvgYkHxuLFd//XgAAABE3fec7tWfkeurae++Ysc8+QTkJAEqqEcnf7b/8ZYwMDQUAABC1Z+M7fvubqLc5j3p0UE4CgJJqxP3/m7T/AwDAfRRdAPW2y6MeGZSTAKCk5jy6vqlf0dp0609/EgAAwL1u/elPqw/LedTTro+t/yww0iAAKKGexYujo7c36mngz3+OsbVrAwAAuNfo8HAMnntu1FNHf390H3RwUD4CgBLapQF3fu44/dcBAAA80O2nnx71Nsc1gFISAJRQI+78NOIvNQAAaAaNeFbexSDAUhIAlFDfgx8S9dSItiYAAGgWg+f8OcbWrIl66jv66KB8BAAlM2333et+//+O3/wmAACAzSsGZt/xu99FPU2bOzc6+vqCchEAlEzPokVRb9r/AQBg625vwMysnkMPDcpFAFAyjZj2edsvfxEAAMCWNeLQrLsBh4M0lgCgZOr9Tb72mmti/YoVAQAAbFnx3Lxu+fKopx4BQOkIAEqm++D6dgCs/OMfAwAA2LaVZ58d9VTv2oDGEwCUTM8hh0Q9DV9ySQAAANu2qs7Pzt0H6wAoGwFAiczYf//IOjqinoYvuTgAAIBtG764vs/ObTNnRtdeewXlIQAokUbc8RlaujQAAIBta8ThmUGA5SIAKJF63/FZf/PNMTo8HAAAwLZtuPXWGBkYiHoyB6BcBAAlUu87Pqu0/wMAwIQMXXBB1JNNAOUiACiRGfvuG/U0fLEBgAAAMBH1vgYwY599g/JoD0pj2ty5UU82AAAAwMTUexDgtN12C8pDAFAi03ffPeppzbKrAwAA2H5rrrkm6kkAUC6uAJRE55w5EVkW9bRuxYoAAAC23/o6P0NXOjujvacnKAcBQElMm1vfZC8fHY2Nt98eAADA9qsFAHke9aQLoDwEACUxbbf63v9f7/QfAAB2SLFOu56m13lWGI0jACiJeg8A1P4PAAA7pt6HafXuFqZxDAEsiXp/U69fcVMAAAATV/cAYDcdAGUhACgJVwAAAKA5rKt7B4AAoCwEACVR7w4AVwAAAGDHuALAVBEAlMS0XXeNeqr34BIAAGgV65Yvj3qavvvuQTkIAEqivbs76mlkcDAAAICJGxkeinpq754VlIMAoCTaZ9X3m1oAAAAAO2Z0qL4BQNssAUBZCABKQgcAAAA0h5E6BwDtMwUAZSEAKIm2rq6op7G1awMAAJi4ej9Lt02fHpSDAKAksra2qKd8ZCQAAICJG6/zs3TW0RGUgwCgJCrt9X2pxwUAAACwQ8Y3box6qnetQON4pUsiq3cAUOe/tAAAoFXoAGCqCABKot7f1PnoaAAAABNX7+u0mQ6A0vBKAwAAJKTeh2n1nhdG41QCAAAAaHkCAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAAD+ELzjAAAQAElEQVRKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASaA+gbg5429viQe/4h0jRrxYfGutXrAi23/HLb4pKV1ek5qbvfCeWvubVsbP2fdWr4pD3/lekZvk3vxkXvO5vgs3b5+Unx6Ef+ECkbvUVl8dvH/7wYPP6jjoqHvGLX0Zq1ixbFr95yINjsjz+ooti+rw9g/JaeeaZcdZJJwZQHzoAANisoQsujBT1HHposGXdhyyKZjDrgAdF1tERbF73okMiRUMXXhAANC8BAACbleqD/qwHPSgiy4LNa5qApFKJnkXNEVY0Qqqv4/CFFwUAzUsAAMBmja9bF2uuvjpSU+nsjO6DDw42r+eQ5umQ0M2xZal+bnQAADQ3AQAAWzR0kWsAzWTGvvtG24wZ0SyaKayot97DD48UDZ53XgDQvAQAAGzRsDkATaXZPi/dh6R5z73RuubPTzLIWX/T8hgdHg4AmpctAABsUbIdAIkOSGu0niYrqHsWLw4eKNVgZMj9f4CmpwMAgC1Ktd2396ijggfqbrKW+o7eXivgNsP9fwCmigAAgC0q2n2Ltt/UFIXjtLlzg/tqtg6AQs+hujnuL9XXcfjCNDuCANh+AgAAtmrIHICmUOnqqg0BbDZexwdKdTjikAAAoOkJAADYqmTnAJggfx+9iw+LZiQAuK+soyNmLlwYqRkZGor1K1YEAM3NEEAAtmrogjTv/XYrHO+jGdv/C4Kc++pNdDDi4LnnBgDNTwcAAFs1fFGak7/dHb+vZv18FKfdxak3d0l1kONwop1AAEyMAACArSrafov239R0P+hAheMmUl0dtz16D2vO6wtTIdVOjlRngQAwMQIAALYpyfbfSiW6Dz44uEszt9J3L9LNcbdkVwDqAABoCQIAALYp1fVfBsjdZcZ++0XbjBnRrLyO9+o9/PBIzdjatbH2mmsCgOZnCCAA25Tq+i8D5O7SrAMA7yYAuEvX/PlJBjmpDgIFYOIEAABs09CFaRYACse7NHsQYgbAXZJt/xcAALQMVwAA2Ka1115bawNOTU+iK9PqrZkHABaKU++uvfeOskv1dbQBAKB1CAAA2C5DS5dGajp6e2P6vHlRdq3QCaGbI91ODhsAAFqHAACA7WIOQJoqXV0xY599otkJANL8HOQjI7Hq8ssCgNYgAABgu6Q7B6DcK+R6F7fG/fmyBzlZR0fMXLAgUjN00UXVFCAPAFqDIYAAbJfhRNuAy35y3CoBSNlfx1QHIQ4nGvwBsGN0AACwXVZdcXmtHTg1ZT85bvYVgHebse++tesMZdW9KM3XcejCiwKA1iEAAGD75HmScwBmHnBArX26rFrp5Lz30PJudUh2BaAOAICWIgAAYLulug6st8TrAFM9Od4RZb4GkGQnx/h49XteBwBAKxEAALDdUl0H1l3SawAz9tsv2mbMiFZR5oGOvYcfHqlZdfnlkY+OBgCtwxBAALbbUKIdAGU9OW61P3dZX8euvfZKMshJdfUnADtOBwAA263WDjw+HqkpbQDQQu3/hVa6zjARqQ5ydP8foPUIAADYbkU7cNEWnJpUV6hNtVYLPopT8Bn77x9lk+rrOKwDAKDlCAAAmJChC9I7FSwKx669946y6W6RFYCbKmM3R6qdD4NLlwYArUUAAMCEmAOQhkpXV8zYZ59oNT0lHOiY4tfu2muuifF16wKA1iIAAGBChhPsACikeo96qvQelt7U+MlQttexCHJmLlgQqXH/H6A12QIAwIQMJhsAlOvkuOeQRdGKytbJ0bMozddx6MKLAoDWowMAgAkp2oLXLFsWqSld4diif95iJV5xKl4WqQZXOgAAWpMAAIAJG05wDsCM/fYrWeHYuq3yfUccEWWR6iDHwXPPDQBajwAAgAkbuiDNQYC9hy6Oskh1cvxkKFM3R4p/1vUrborR4eEAoPUIAACYMJsAGqvodihWH7aqMgUAvYcdFqlx/x+gdRkCCMCEpdoe3HNoOSbIt3qBXJaBjsW8gxSDnGH3/wFalg4AACasaA8u2oRTU5aT41YvkGv34rMsWl2qX69DF6bZ4QPAzhMAALBDUpwD0Mr34jfVygMAC5XOzph1wAHR6lJ9HVOd8QHAzhMAALBDUtwEULRTz9h//2h1Zeh0KEOYk2Inx8jQUJLdPQBMDgEAADtk6II07wm3enFcrDrs2nvvaHWlCDkS7AAYOu+8AKB1CQAA2CGpTgpv9fvxvYcdHmXQ6gMdiyBn5oIFkZpUN3wAMDkEAADskKJNuGgXTk3LT8gvy6aDFg9y3P8HoBGsAQRghxXtwrs89rGRklYfkNfqf767TZ83L9p7emobJ1pRT6IzDlKc7dEIt//yF/Gn5z0vAFqNDgAAdthQgvvCi93qRXt1q2r1k/FN9R7eutcdUuxUGVu7NtYsWxYAtC4BAAA7LNU5AH1HHBGtqnvRoiiLVr7OkeQAwAud/gO0OgEAADssxQ6AQqsWjsWKw2LVYVm0crdD72GHRWqGE93sAcDkEQAAsMPWXnNNrW04Na0aAJRhNd6mWvXPW6xxTDHIsQEAoPUJAADYKUMJnhq26slxqoPjpsqsAw+MyLJoNeluANABANDqBAAA7JThBO8N1+5Xt2LhWLIOgEpnZ3QfeFC0mhRfx3xkJFZddlkA0NoEAADslBTnABSF46wDDohWU5YVgJvqObT1/swpdnIMX3xxNQXIA4DWJgAAYKekOjm81a4BFKsNi7vjZdPdgl0PKXYAuP8PUA4CAAB2StE2XLQPp6bV2uV7Dzs8yqgVg5xim0Nqhi4QAACUgQAAgJ2T53e1Dyem1VrHW7EVfnu0WpCT6jWOYR0AAKUgAABgp6U4B6C7xU6OyzYA8G7T5s6N9p6eaBVJdjSMj9sAAFASAgAAdtrQhRdFaqbvsUdrFY4lWwG4qb6jj45WkWIHwKorr4h8dDQAaH0CAAB22nCCHQCF3sNb595896JFUVatNAcgxascw+7/A5SGAACAnVbbBDA+Hqlplbb5Ymhc24wZUVattP6wZ/FhkRobAADKQwAAwE4r2odXXXF5pKZVTo7Lev//bq3y5y/WOKYY5Lj/D1AeAgAAJsVwgnMAWqVwbLVVeBPVfdBBkXV0RLNL9etx8PzzA4ByEAAAMClS3AQw68ADI7Isml0rtcDvkEoluovXssml+DquvfbaGF+3LgAoBwEAAJOiNgcgMZXOzurp8cHR7Mp+BaDQCp+DFDs5Uvy+BWDqCAAAmBSpthGnOHV9IipdXdG1115Rdq0RAKT3tZhi5w4AU0cAAMCkKNqI115zTaSm2QvHvhZaZbgzmn0OQhHkFNscUjOsAwCgVAQAAEyaFNeJNXvh2F32+/9/0dPkQUiqcxwGzjknACgPAQAAk2bogvQCgN6jjopm5v7/XTp6e2P6HntEs0oxiFq/YkWMDg8HAOUhAABg0gwn2AFQFI7T5s6NZlX2FYCb6m7iz0WKQc7wRemt7gRgagkAAJg0qbYTN/Mpes/ixcFdmnkdYs8hiyI1QxcYAAhQNgIAACZN0U5ctBWnpntRcxaOMxcsqK0y5C7NvNGhZ/FhkZoUZ3YAMLUEAABMqhT3ijdrB4ABgPfVrNchuvbeO9pmzIjUpDizA4CpJQAAYFKluFasWU+O3f+/r1kHHBBZR0c0mxQDqJGhoVh/0/IAoFwEAABMqqEL07tX3H3gQQrHVlCpNOUcgBRfx6Hzzw8AykcAAMCkGrowwcni1cKx+6CDotk089C7qdKMoUhPgjMo3P8HKCcBAACTqmgrLtqLU9NshWOlqyu69toruK9mvBaR5ApA9/8BSkkAAMCkS7G9uNkKx77DDw8eqBmDnBn77Rep0QEAUE4CAAAmXYpzAJqtcHT/f/N6jzgimkmKwdPY2rWx5uqrA4DyEQAAMOmGE5wD0HNYenvYt8YKwM0r1ulN33N+NIsU5zgMO/0HKC0BAACTLsUOgI7e3pg+b140CysAt6yZ1jomuQHA/X+A0hIAADDp1ixbVmszTk0zFdU9ixcHm9dM1yNSDCvc/wcoLwEAAFNi6ML0ioxmOTmeuWBBVDo7g81rqiDn0PSCnKEL0uvQAaA+BAAATInhJAOA5igcDQDcumb5/MzYZ5/azIKU5CMjserSSwOAchIAADAlUpwD0L2oOToAmuX32Si1DomurkhdioMchy+5pJoC5AFAOQkAAJgSKV4BmLVwYWQdHZE6HQDbluJ0/ftL8XW0AQCg3AQAAEyJos24aDdOSqXSFMW1AGDbmmEOQIq/RxsAAMpNAADA1Mjzu9qNE5N64Vi0tnfNb549943SFEFOgl0KNgAAlJsAAIApk+IcgNQLx74jjgi2reeQRZGyIsiZsd9+kZTx8RhaujQAKC8BAABTZvjCiyI1qQcAKZ4ar1u+PFKTeidHir+/VVdcHvnoaKQkH09zIGFuUCLQogQAAEyZFDsAeg8/PFKWYkCx/Otfj9S0zZoVXXvvHalKcwDgxZGarJJFirIszd8XwM4SAAAwZYYuuKDWdpySYi971157Raq6Ezw5XvnHs2PNsmWRmt7FiyNVPYcmeP8/wc0cANSXAACAKVO0G6+68opITcrXAFL8vQ2ed555DhOU4lWO4QRfQwDqSwAAwJQyB2D7zVy4MCqdnZGS9StuitHh4SRfxxS7Je7Wc2h63QkD1SAHgHITAAAwpZI8OU60cExybdxf9sbrANh+M/bZp3bVJCVrr7suxtetCwDKTQAAwJQaTvDecaqFY4rBxPBf9sYPJnh6XBTaxbq91CQ5AND9fwBCAADAFEux7bjYz55i4didZAfAXSf/xTWA9Teltw6w97D0tjok+Tq6/w9ACAAAmGJF23HRfpyaFE/bUzw5Htrk7v9QivMcDlkUqUnxayvF1w6A+hMAADDl7j5FTklqxXbRkdA1f36kZGRoqDYE8G7mAGyfNIMcHQAACAAAqIO775GnJLU97X1HHBGpGbrf9Y0kebR3IwAAEABJREFU5zkkdtpeBDkz9t03UrLhllti4+23BwC0BwBMsbsnyacktVPaZjg1HkoxADjssEhJb4Lr/1J83QBoDB0AAEy5gXP+HKlJ7eQ45RWAd1u/YkXtWkBKKp2dMXPBgkhFmgMABQAA3EUHAABTrjZB/uabY/oee0Qqij3txTaAtddeGynoTnJw3APvjQ+ee07s+rjHR0qKonvNsmWRgjSDnKWRrDyPFM3cf0E86O1vD3bcsk98IsZWrw4gLQIAAOpi+KKLkgoACkXbfRIBQJYldwVgbO3azX5uhi+8KLkAoGi7v+XHP44U9CxOL8gpvveSVf3aT9GM/fePA/5eALAzbvjylwUAkCBXAACoiyQ3ASRy6l60sBet7CnZ0uuV5ByAhMKT1K6WFFc21t14YwBAQQcAAHWR5iaANIq1JPfGbzEASHEVYBpt98X0/+JqSUqGEwzeAGgcHQAA1EWSHQDJBADp3RvfUmBTXAsorgekZPqe86O9pycaLcn7/wkGNgA0jgAAgLpYt3x5chPku/baq7a3vdGSXAG4ldWNQ0vTGyqXwuew2V5HAMpHAABA3aRYOPYdcUQ0Wmqr4/KRkVh1+WVb/OfmAGxe96IEOwASvHoDQOMIAAComzTvjze2cCw6ELrmz4+UDBVT47eyni3J1zGBOQopbnJYc9VVAQB3MwQQgLopVsilptH3tvuOPDJSM7yNAn84wbbyFIKcYghgSoYvTnj9HwANoQMAgLpJ8eS4u8Enx2kOjtt64bjqistr1wRS0r1oUUN3yvceujhS4/4/APcnAACgbtZcfXVyE+RrJ8cNLByTHBy3raAmz5ObA1Dp7IxZD3pQNEqKr2OKqzcBaCwBAAB1lVpRUhSOMxcujEZJbnDc+Hj1Ndp263iKxWUj5wB0H7IoUpPi6k0AGksAAEBdDSU5B6BBhWOWJXdyvOryyyMfHd3mx6XYXt5zaOPClNRex7s2OVweALApAQAAdWUTwL2KzoOiAyEl29van+J6uUbOU0hhC8Gmhi+9dLuCHADKRQAAQF0NJ7lDvjGFY0+Ke+O3M6CpXRMYH4+UNGqgYzH9v23GjEiJ+/8AbI4AAIC6Gr7kkuQmyDfq9DbJwXHbeW+8OF1eddllkZLpe+wR7T09UW9JDnJ0/x+AzRAAAFBfeV5rT07J9HnzGlM4JrgCcHAChWNqmwAKvUccEfXWjKscASgnAQAAdTec4ByA3sMPj3qr7a5PyNprronxdeu2++NTnAPQe1gDXseDE9sAUGxyuOTiAID7EwAAUHcpnhzXu4270tUVXXvtFSmZ6IDG4QTbzBvRjp/aFYDVV101oSAHgPJoDwCosyQDgDrPAehrQKv6tkx0td9gkgFAfdvxiyBnxn77RUpS/P4CIA06AACou6GlS5ObIF/vU9wk741PsKW/OGVes2xZpKT7wIMi6+iIeklt/V/BAEAAtkQAAEDdFRPkV191ZaRk1oEHRmRZ1EuKk+MHzz03Jiq5dXOVSjUEODDqJclNDlYAArAFAgAAGmKi7eZTrdLZWTs9rpfuRWl1AKy/aXmMDg/HRKX2OhbqWZSnuQFAAADA5gkAAGiINAcB1q+Y61m8OFKyo4X8UIIbHeoaAByaVgCw9vrrdyjIAaAcBAAANESKqwC761Q4zly4sNZxkJIdXek3eN55kZp63svvOTStICfFzQwApEMAAEBDDF10UaSmXoVjkm3jO1g4FqfNxfWBlPQcfnjUw4x99om2GTMiJUPu/wOwFQIAABqiKBzXXnddpKRereMpTo4f3okrGUMXphXmdPT2xvQ99oipluIAwBRnMgCQDgEAAA0znNgcgGlz50Z7T09Mte7EOgBGhoZi/c03x45KcQ5Adx1CltRex0KKrwUA6RAAANAwKRYrfUcfHVMttZPjwXPPiZ2R4t75egznS62TY8Mtt8TG228PANgSAQAADZNa63hhqou6SldXdM2fHynZ2bbx4RTnOdQhZEktyLH+D4BtEQAA0DBlXCHXd8QRkZqdfR3Wr1hRu0aQknoEOTP23TdSIgAAYFsEAAA0TNGuXLQtp2SqW8dTHBw3GavjBs89N1Iya+HCyDo6Yqr0Jrb+r5Diak0A0iIAAKChUju17D7woCktHFNbATi2dm2svf762FmpDXSMSmVKP9dpDgDUAQDA1gkAAGio5AbIVQvH7gMPjKnSndjguMHzzovJULbrHPUYMjgRxRWMdTfeGACwNQIAABpq+KL0Ti2nrHDMsgQHx01O4Z7i6fNUzgFI7nVcujQAYFsEAAA0VJor5KamuJu5YEFUOjsjJcOT9Plfe+21tesEKZnSDoDEOjlSDNIASI8AAICGWrd8eWkmyKdWNBYm8+Q+tVPo3inauFBM/2+bMSNSsrOrHAEoBwEAAA2XWuHYc/jhMRVSaxsvTuxXX3VVTJbUujmKIr1r/vyYbCluchjSAQDAdhAAANBwqbUvd/T2xvQ99ojJltoGgOFLLo7I85gsZRkEmOImhzWTGOQA0LoEAAA0XIrty1MxrT+1yfGT/XkfvvCiSM1UBACpbXIYvji9zzsAaRIAANBwKbYvT3axXusq2HPy29F3xvAkn9ivuuLyyEdGIiVTMXchtQ4A9/8B2F4CAKijfGws0pUFrSHtr7PNK9qXk5sgv2hRTKbuSf73TYZJX92X58mtA5zsDoBKV1dtCGBKUrx6AUCaBABQR+Mb0zoZ21Sloz2YmMq0aZGi8Y0bohml1sbcs/iwmEw9ixdHSoqT+lWXXRaTLbVidMb++9eK9snSO8lfF5NhOLHQBYB0CQCgjlIuzLKOjmCCKmn+FTq+YWM0o9TamGctXDip3xfJDQC89NLIR0djsqXYjj6Zn/vUXsciyBm+5JIAgO0hAIA6Gl+fbgBQaRcATESqp/+Fpu0ASG0OQDXgmdzCMbHBcVN0Up/c6xiT+7lPbZBjEeRM5iYHAFqbnl+oo6Q7ADoFABORcsdEykHT1qS2Q75Q3B8fWro0dlqWRXdJBsdNyudrkk3mHID0Xsf0Pt8TkY+nGV4MnnNOXP5v7w523Pqbbw4gPQIAqKOUW7MrrgBMSMqfr6btALjkklo7c0rhymSdHM9cuDAqnZ2RkqncvLCq+lqmVChP5ql9ep0czb0CMKukOYB2ZHAg7jzjjABoNa4AQB0l3QHgCsCEpFbMbapZZwAUbcy1duaETNbJcWpFY4yPT+lJfWrdHD2HTs4Axhn77RdtM2ZESlJcoQlAugQAUEdjSXcAaAiaiJQDk7EN66NZDSc2Qb73iCNiMqQ2OG7VlVdMyQDAu6W2CaAo2idjdV9qr+NUBzkAtB4BANRRyh0AKZ9op6iS8MyEpu0AiEhuh3xROHbNnx87a7J30e+sqW4bH0qwLX0yXoPUOjlWX3XllAY5ALQeAQDUUcqFWdauA2Aikr4C0KQzAAqpBQCFySkcF0VKpvqEPrUOgMJkFO9lGeQIQOsSAEAdpVyYtc2YGWy/1O4Bb6qZOwBq+8zHxyMlOxsAdPT2xvQ9d76LYDJN9R398XXrYs3VV0dKJiXISayTI8XADIC0CQCgjsY3pBsAdPT1Bdsv5c/XeBPPACgKx6KtOSU7e3KcWtFYGDz//JhqqXUB7OzrUOnqihn77BMpSW1mBgDpEwBAHY1vTPdktqOvN9h+Hb3pBgApD5vcHqndH9/Ztu/U2sbXXnttLWiZaqm1p3ftvXetiN9RvYsPi9QMnHdeAMBECACgjnQAtI6kOwCaeAZAIbUVcjMXLNipwjG1wXH1OpkfTnA9Xe9hh8eO6jk0sSDnuuvqEuQA0FoEAFBHKXcAdAoAJiTljonx9c0dAKRYOO7M+rfUVsfV62S+HtcMJmpnivj0Xkft/wBMnAAA6ijpDoCEW9pTpANg6iS5CWBHT/GzLL3J8XXqABgdHo51N94YKdmZOQDJrXJMMCgDIH0CAKijMVcAWkbKHRPNvAWgUBSORXtzSna0+Jt1wAHJrYwcPPfcqJfUwpyduY7RvcgKQACanwAA6qh2XzPPI0UCgIlJuWNiZGgomt1waoXjDraOp1Y0rl9xUy1gqZfUptT3LF4cO2LGfvslt/pz4Jw/BwBMlAAA6mz9zTdHigQAE5Py52vDbbdGs0tvhdyOFY7J7Y2v86lxah0ARTfGzIULY6JSex2L/47UM8gBoHUIAKDONtx2W6Ro+rx5wfabttvcSFFx+p+PjkazS20VYHH6O2PffWOikhscV+dgpVXmOfQk1smRWocMAM1DAAB1tuH2NAOArL09OnfZJdg+M/beJ1K04dbmP/0vpNYBUNiRU+DUVsfVu3DccMstyV1J2bHXMbVVjgIAAHaMAADqbMNtt0equubPD7ataP/fmb3wU2nj7el+fU1E8ecoiseUTPTkuKO3N6bP2zNS0ojCcTCxu+qtEQBYAQjAjhEAQJ2legWg0LXXXsG2pfx5Wt8C9//vltwE+QkWgakVjcVJ/PoVK6LeUptWP9GujCLs69p770iJKwAA7CgBANRZqlcACl3zBQDbI+UAYGPCHSYTlVoA0D3B+/zdqe2Nv6Axp8ZDie2rL7oy2nt6tvvjew87PFJSBDnrli8PANgRAgCos5QLNFcAtk/Kn6eUA6aJSm2F3Ix99pnQ1Y/UBsc1qhBvVPCwNb0TWAfYc8iiSMnQ0qUBADtKAAB1lvKKNlcAtk/Kn6eUr5hMVIqDziZyGlz2FYB3W3v99TG2dm2kZCLdGe7/A9BKBABQZxsSHtI2QwCwXWYkfFUi5SGTE7XuxhsTnCC/naf6WRbdixI7OW5g4Th43nmRkokMdNyRtYFTaTixmQoANBcBANRZymvaXAHYPtNTvgLQQkMAC6m1j2/vafCsAw6ISmdnpKI4gV9z9dXRKEMXpNW23jOBcEaQM7Xy8TxSlOdp/r4AdpYAAOqsONEc37gxUtQxe3ZtxR1b133QQZGqlDtMdkRqxc72ngYnd2p88UVFRRONMnzRRZGS2kDHLNvmx83Yf/9omzEjUlELcpYti1aSVbb9OjRClqX5+wLYWQIAaICNd6RbpPUcdliwZcU6sJQKgvtrpRkAheRWyG3n8Lj07o03tgBPbZ5D0Z0x60EHbvPjUnsdhxPbqABA8xEAQANsuDXdIi21k8vUpFYQbGpkYCDy0dFoJamtkCsKx5kLF27z47oTmxzf6I0Kq6+8MvKRkUjJ9nwvJ7fJwf1/AHaSAAAaIOU27YmsxyqjlD8/rXb6X1hz1VXJTZDfnpAstSBtqNGzFPI8vTkA2zHQMblODh0AAOwkAQA0QMqFWson3CnoTrhDotXu/9+tdn89Idv6Huno7Y3p8+ZFKoqT91WXXx6Nltx1ju3pADgktQ4AKwAB2DkCAGiAtddfF6nqPvjgyDo6gs1LuQNg7XXXRStqtsKxJ7GvkeFLL03iakhqcwC21aVR6eqqzfxIRS3Iqb6WALAzBADQACmcxm1RpRLdB257OJ3Ah7wAABAASURBVFYZpVYQ3F/SX1c7IbXBZz3buN9vcNzmpbbRYdpuu0V7T88W/3nf4YdHSoYvuaShmxwAaA0CAGiA1As1mwA2r++IIyJlqy6/LFrR4NK07o5P33P+VgvH7tQGxy1No/CunV6Pj0dK+o48cov/rDu19v/EAhQAmpMAABqgaNUe37AhUrXrYx4TPNAuj3pUpGz1FVdGKyoKx9QmyG/tKojBcZtXXEOonWInZGvXAJLr5LgwrVkYADQnAQA0QvUUbPVVV0Wq5j7xScED7fqEJ0aqxtasifUrboqWlOe1e+wp6d5ScZhltTkayaj+XZNS0Z3aELutFfnJrQDUAQDAJBAAQIOkfA2gaG/uO+bBwb3au3u22i7caKsua+3hYOnNAdh84TjrQQ+KSmdnpGL1VVfG+Lp1kYrkXsetBQApXYWqBjk2AAAwGQQA0CCrE7+vPfcJTwjutdtxT66d7qaqVQcA3q1ZTo57ElsTOZRY23hqGx1q3Rqb+b6euWBBUkHOqiuvSGKTAwDNTwAADZJ6wSYAuK+U2/8LLR8AJLZCbkuFo73xWzd0cWL32IutJ4seuNUhtQGAw4kFJwA0LwEANEjqBVvvkUdG55w5wV12e1LacxFaPQCo3WNPaIJ8cTo860EPXJfZc2hihWNi98aL6wirr0xrWOXmujmS6+RI7OoEAM1LAAANsvbaa5PeBFDYVRdATd8xx2x17VsKVrd4AFArHK9Kv3BMbgXgRelNjk+tm2PzAYBODgBakwAAGmj1FVdEyuY/93lB+p+H2gaAm2+OVpfaffb7n/Z39PbG9HnzIhXFutHR4eFIzXBqAcBmTvtTWwE4eP75AQCTQQAADZR62/Yuj3lMbap5mbXNmhV7veAFkbLhSy6OMkhuEOD9TomTmhof6RXad0ttnV3vEUfc5+eVrq7o2muvSEWtWyyhTQ4ANDcBADRQM9zb3v91r48y2+dlL68VBClr9fv/d0t9FWBybeOJ7o1PLcgpOjem7bbbPT/vO/zwSElqVyYAaG4CAGigVYmvAizs+ZznREdfX5RSlsV+r351pK4sAUBqhdC03Xe/z2yI5AbHJTo5vriWsO6GGyIlm752qbX/pxrkANCcBADQQENNcK+zMm1a7PuqV0UZ7fHUpyV1p3tLBs89L8qgKBzXXn99pKTvyCPv+XFqq+NSnhyf3HWOTYr+5FYA6gAAYBIJAKCBNtx2W/KDAAv7verVtbVnZbPfa18TqSsGAA6dX44AoDCc3ByAvxSOWRbdBx8cqSiGQm68/fZIVWrhxKYDHVPr5Bg455wAgMkiAIAGu/MPf4jUdfT3x/6ve12UydwnPSn6H/yQSN3Ks8+KfGwsyiK9wvGuYnHWgw5MKiQbTnD936ZSu56waQdAz+LFkYr1K1YkuckBgOYlAIAGu+MPv49mcMDb/j5mLlwYZdA2c2Yc9pGPRjO48/fpB0iTKdXC0d74iRlO7F77rAMeFFlHR8xcsECQA0BLEwBAg935u99FMyhmARz+8Y9HGRz0T/8c0+bOjWZwx++b4+tnsqQ2EK3W9p9l92khT0Hqg+OK608bbr01klGpRM+iRekNAEw8yAGg+QgAoMFGBgdj1SWXRDMoWuL3evFLopUV7b/7vvKV0Qxq9/+XLo0yKe61F/fbk1EtHIsQILUOgGYYHJdacVsM/+teJMgBoLUJACABd/y+Oa4BFA5+97ub5nR8orK2tjji05+uneg2g2b6uplMqRW3xalxd0KD40aGhmLd8uWRuuQ2AVRfw/RWALoCAMDkEgBAAu5skjkAhY7e3jjma1+vXQloNYd//BPRfVA6k9y3pZm+bibTUGIBwJxH/FVM32OPSEUzrBctDCc40DGlAKAIctbflH6QA0BzEQBAAu4o5gCMj0ez6DvqqDjmq1+NVvKgd/xD7Pnc50YzuaNJ5kdMttQKxz2e9rRISWqbErYktQ6AviOOiK758yMVQ+eVY71nPp5HivI8zd8XwM4SAEACane5m2za866Pe3wc/YUvRivY60UvigPe9rZoJsXpYLPMjphsqXUAtHd3R0qGE9uUsCXFNYXi6zgVbbNmRUqaJcjZWVklzStXWZNcBQOYKAEAJOLOJpzmvvtTnxqHfuAD0cx2O+64OOxDH45m0yzbI6bCuhtvTKpwTE0zFY7Dptxv0bD7/wBMAQEAJOKOJt3nvs/LT47FH/pQNKPi5L+YZ1BMcm82Zb3/f7dmuedeb0U30Zqrr45mYcr9lvncADAVBACQiJVnndlUcwA2tfdLXhqPOuOMmLlwYTSDSldXHPW5z8VhH/loNKtmDYwmy/DFTkc3p9k+L6bcb97Y2rWxZtmyAIDJJgCARBQndyv/9KdoVsX0/Mf88U8x/wUviJQVu74f/YczYo+nPyOa1cbbb4/VV1weZTbUJPfc663ZPi9OuTcvtTkXALQOAQAk5OYf/TCa3eEf+3jtdL1t5sxIzT4nnxx/9fNfxIx9941mtuKHzf91srPKMiBtopqtoF5z1VW1027uy2wEAKZKewDJuLla2B3yn+8txg9HMytO1+c88lFxw5e/HNd//vOxfsVN0SiVadNiz2c/O/b961dFz+LF0QpWfP/7UXZ3F45tM2YE92rGk+NirWP/Q48N7jV4wdIoi1TXAPYdfUw87MdLgvpYc+01ceGb3hTA1BMAQEI23HZbrDzzzJj9iEdEs+ucMycWvuUtseCNb4xbf/rTuO7/PhN3/r5+g+umz9uzWvS/MvZ+0YujY/bsaBXF18jAn/4Y3HXfvf8hDw3uko+MxKpLL41mU8wBEADc13CTrYXdGamuAezo72+J/xY3i46+vgDqQwAAiVnxgx+01ENH1tYWu59wQu2tuLu+8o9/jIHq28pqETu0dGnko6MxGYq2/v6HPjRmV9+K990HHtT0nRSbc9N3vh3cpbjvLgC41/All1RTgDRPU7dm2HWO+6gFOZddFgAwFQQAkJgVP/h+HPK+99UK51bTueuusfuJJ9be7rby7LNrJ9rFyfbIwEBsrL6NrKy+Hxy46+d33BHt3T3V05i+6KyeyBSnBJ2z59z18+rJfs/iw6pF4ENi2ty5UQba/+9lgNx9DTVp2/iQ++73MXzxxU0Z5ADQHAQAkJiRwcFaq/wuj3lMlMHsY4+tvbFt629aXuua4C7DJqXfR7Ou1Cs6F4pT76yjIxBsATC1bAGABN349a8H3N/1X/pScK9Vl19eKxy5S9O20ldPu4ebcHbBVGnWIAeA5iAAgATd/MMfxMjKlQF3K2YlXP+5zwX3Kj4nCse/GB9v6lb6Yafe9/C5AGAqCQAgQfnYWFz/hS8E3G3FD39Yux7CfRkgd5dVV14xaQM1G6EZ1xdOiSLI8bkAYAoJACBR1332/2oPg1C4/rOfDR7IALm7DF/Q3EWjovcuq664vKmDHADSJwCARBVT8W859dSA1dWiYODPfwoeyH3puzT74LjacEuBZwz7egZgigkAIGHXfOITAVd/8IPB5g1fcrHCMZr/BL049V591ZVRdjYAADDVBACQsOLU987f/S4or3XLl8dN3/tesHnj69ZVC8erouwGzz8/mt1Qk19jmAyutAAw1QQAkLirPvDfQXld+b7/qq1JY8vKfn987bXX1oKQZmcOQDXIKa5CAARMHQEAJO7OM86IgT/9MSif2un/t74VbF3ZT01bpW287Ovv1l5zTUsEOQCkTQAATeDK978/KJ+rP/Sh2kpItq7sqwBbpXV+4LzzosyGrLQEoA4EANAE7jj9dHdDS2bDLbfEjV/7arBtZW8db5UApDj9XnvddVFWZiAAUA8CAGgSl7zjHUF5XP6ef498ZCTYttHh4Vh7/fVRVgPnnBOtosxBZ9k7WQCoDwEANIliDsCK7303aH1D558fy7/xjWD7DZe0cFy/YkUtAGkVZS6CWynIASBdAgBoIpf+0z/F2Nq1QQvL87jgDW8IJqas96db7fpDWdvg16+4qaWCHADSJQCAJrLh1lvjyve9L2hd13/xC7HqskuDiSlr4dhqk/MHzvlzlNHQhRcFANSDAACazLWf/lSpB2W1spGhobj83/4tmLhWWYU3Ua3WAVCcgq+/+eYom7KvQASgftoDaCr56Ggsfc1r4uGnnVaN8GR4reSit7xZG/AO2nj77bXNCdN23z3KpBU7H4arocb0PfaIMinz8MNrPvnJ6OjpidTM2H9B7PnsZwf1ked5APUhAIAmNPDnP8VVH/xgHPDWtwat4abvfjdu/tGPgh1XzAGYW6IAoOgYKe6Ot5qiq2Huk58cZVLmKwDXfupTkaJdn/BEAUAdZVkWQH04PoQmddX73xdDS5cGzW/9Tcvj4rf+XbBzyjYHYOi886IVle06R6sGOQCkSQAATSofG4vzXnFyjK9fHzSxPI9zTz45RletCnZO2VbItWqhPNxicw22pVWDHADSJACAJlYMA7zgjW8MmtcV//kfMWj/96Qo2z3qVm0bX7d8ee1UvCzKOsASgMYQAECTW/G978ayj300aD63nHpqXP3BDwaTY92NNyocW8TQ+edHWVgBCEA9CQCgBVz+7nfHHb/5TdA8Vl12aZz/qr8OJtdwSboAxtaujbXXXBOtaqhE1zl0AABQTwIAaAXFPfKXvSzWXnttkL6RgYH403OfZ37DFChLMdXq1x2GSzLQsdWDHADSIwCAFjG6ajj+9P+eH2OrVwfpKoY3/vmFLzT1e4qUpZ261QMAQQ4ATA0BALSQNVddFX987nOdLKdqfDzOe+UrYuCPZwdToyyFY6tvPFizbFntdLzVlW3jAQCNJwCAFlMUl396vvby5FSL/6WvfU3c8uMfB1OnCMHKUDgOlaBFfqgExbH7/wDUmwAAWtCdv/+9ECAleV4r/m/67neDqTd8cWtfA8hHRmLV5ZdFqyvD6XgZghwA0iIAgBZ1TwiwcWPQQNXi/8I3vVHxX0etPgdg6KKLal9Xra7VT8fLEuQAkBYBALSwIgT447OeGaOrVgX1Vwz8O+8VJ8eNX/taUD/DLV44tvqf724tP+iwJEEOAGkRAECLW3nmmXHGk58cG++4I6if4h76n57z7Lj5Rz8K6qvV746XZdPBqssuq52St6pWH+QIQJoEAFACq6+4PP7w+MfF2muvDaZeEbacefxxccdvfxvUX6sXjqUZHFc9HR+++OJoVe7/A9AIAgAoiXXLl8cfnviEWkcAU2do6dLa57mVC5fU5aOjMXzppdGqhs4/P8piqIVPyW0AAKARBABQIiMDA3HWSSfGtZ/6ZIwMDQWTqHpauexjH40znvTEWHfDDUFjtWp79aoWDjY2p2VPycfHq1+j5bjKAUBaBABQQpe+613x22MfGrf/6pfBzttw6621YOXyf/3X2uA/Gq9VB8i1+mC8+2vVgYerLr+81qkCAPUmAICS2nDbbfGn5z43LnzjG2wJ2EFFsX/dZz4Tpz/kwbHyrLOCdLTqoLy9Qym1AAAQAElEQVRWbonfnNpAx+ppeatp9UGVAKRLAAAlV6yoO/3Bx8QNX/qi0+sJGDznnPjtIx4el/zDO2Js9eogLcOXXNySheNwyToAilPyVVdcHq3G/X8AGkUAAMTG22+Pi/72b+O3Dzs2bv3pT4Mt23DLLbH0Na+OM578pFhz1VVBmsbXrYvVLfj6DJYsACgMt2A3x7AOAAAaRAAA3GPNsmVxzgtfEGcef7wBVfez7sYba6f9vz76qLjpO98J0tdqbdbF92cRbJRNK56WDy5dGgDQCAIA4AEG/vTH+P1jHh1nP+2pcfOPflTqYVWrLrkklr76VfHro46s3fcfX78+aA6tdspa1rbxVht8WNYgB4A0ZKfM7s+DlnfCnSujnk6dMztoHdPmzo29X/rS2PslL43p8+ZFqxtbu7YWfNz41a/EyrPPDgCAevP8zlQQAJSEv0CYFFkWcx7xiNjjaU+P3U88sRYMtJKh88+PG7761bjpu98x2A8AaCjP70yF9gDYXnked/7hD7W3i9/21loYMPfJT47ZD31o9B3z4Gg2RRtuMVStWOG34nvfi1WXXRoAANCqBADADrvzjDNqb3crQoD+Bxdvx0Tv4sNixv77R0pWX3F5DC29IAbO+XMMnnde9ccGcQEAUB4CAGDSDBaFdfXt2k/d+2s9hx0W3QceGN0HHRyzqu9n7r9fdO05P9pmzYqpVEztrxX5558fg+efV307P8bWrAkAACgrAQAwpYpJ7Jubxt7R1xdde+0VXfPn1953ztkl2mfOiLaurqhM76q9b5tRfav+eHxkJMbWrYvx9etq78fWra++ra0V9CODg7HxzpWxceWd1ffVt5UrY/2KFQEAANyXAABoiKJwL96GL7ooAACAqVcJAAAAoOUJAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKAEBAAAAAJSAAAAAAABKQAAAAAAAJSAAAAAAgBIQAAAAAEAJCAAAAACgBAQAAAAAUAICAAAAACgBAQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAABLQ+AQAAAACUgAAAAAAASkAAAAAAACUgAAAAAIASEAAAAABACQgAAAAAoAQEAAAAAFACAgAAAAAoAQEAAAAAlIAAAAAAAEpAAAAAAAAlIAAAAACAEhAAAAAAQAkIAAAAAKAEBAAAAABQAgIAAAAAKIH2AAAAIB1ZFjAVdAAwNSq+tAAAYEdk7XU+px0fD8pBlVYWdf6mrrRrLgEAgB1R6eiIehofHQ3KQQBQEhtuuy3qqXPOnAAAACauo68/6mnjnXcG5SAAKImR4eGop/ae3gAAACauo7e+z9Kjw0NBOejTLonROgcAHT09AQAATFxHb32fpet9WEjjCABKou4dAL06AAAAYEe0170DQABQFgKAkhhdtSrqSQcAAADsmHpfAdABUB4CgJIYXVXnKwA6AAAAYId06ABgiggASqL+VwB0AAAAwI6oewfAkCGAZSEAKAlDAAEAoDmYAcBUEQCURL07AFwBAACAHdPRYwYAU0MAUBL1TvWm7zEvAACAiZs+b4+oJx0A5SEAKIl6f1PPXLgwAACAiZu18ICoJx0A5VEJSqHe39Qz9t23+tXlywsAACai0tkZXXvvHfU0aghgaajQSmL9zTdHPWVtbTFz//0DAADYfjP3XxD1Vu9agcYRAJTEmmuuiXxsLOpplmsAAAAwITMPqO8zdFEjrL3++qAcBABlMT4ea6+7LuppZp3vLgEAQLOr9yHamquvCspDAFAia66+Oupp1sL6ty8BAEAzm7mgvgHA6qvqWyPQWAKAElld53RPBwAAAEzMrAPq3QEgACgTawBLpN7pnhkAAAAwMd0HHRz1tNoVgFLRAVAi9b7f07nrrtHe3R0AAMC2dcyeHW2zZkU9uQJQLgKAElmzbFnUW+8RRwQAALBtfQ14dl512aVBeQgASmTDbbfF6KrhqKc5D39EAAAA2za7zs/OIytXxtiaNUF5CABKpt4tPrMf/vAAAAC2bc7DHxb15P5/+QgASqbeUz77jzkmsra2AAAAtqwybVr0HX1M1JP7/+UjACiZeqd8lenTo//BDw4AAGDL+h/ykMja67ukzQrA8hEAlEwjvsldAwAAgK2b04BnZlcAykcAUDJDS5dGvRkECAAAWze7Ac/Mg+ecE5SLAKBk1l5/fay/+eaop9kPe5g5AAAAsAXFs3IxO6ue1l53XW1LGOUiACihO3/3u6inYg5AbwN2mgIAQDPoO+bBtWfmerrzD38IykcAUEJ3nlH/b3bXAAAAYPPmPKL+9/8bURPQeAKAEmpE2jf3SU8KAADggRrxrHzHb34TlI8AoIQaNQdg2ty5AQAA3Gv6vD2j/8EPiXpy/7+8BAAldefvfx91lWWxxzOeEQAAwL3mNeAZ2f3/8hIAlFQj7vzMEwAAAMB9NCQAOPOMoJwEACXViNSvaG2avuf8AAAA7mr/7z3yyKi3O04/PSgnAUBJFfd+6j0HoKALAAAA7jL/ec+Neivmgbn/X14CgBKr+xyAEAAAAMDd5j3jmVFv7v+XmwCgxBoxB6D3iCNcAwAAoPRm7LdfdB9ySNRbI2oA0iEAKLFbf/aziDyPepv/3OcEAACU2Z7Pqf8zcT42Frf99KdBeVWqBeCGoJQ23n57NQGs/wTQRrQ6AQBASuY/p/73/+/83e9iZGgoKKlq7V+JyNYHpbXi+9+Peitanfof8tAAAIAy6n/osTFj//2j3lb8oP7P/qQkW1/Js1wAUGI3//AHtVagetv/9a8PAAAoowVveEPUWz4yEit++MOgvIrav5LlIQAosaIF6I7Tfx31tvtTnhJde+8dAABQJjMXLIjdjjsu6u22X/4yxtasCcqrqP0NASRuasA1gMiyWPimNwUAAJRJ7fS/+ixcb424+kt6KnlmBkDZ3XLqqbWWoHqb/4IXRkdvbwAAQBl0zpkTez7v+VFv4+vXV5/5TwnKraj9iy0AAoCSG1u9+q6VgHVW6eyM/V7z2gAAgDIonn2LZ+B6u/WnP4nxDZa/lV619ncFgJpGtQTt+6pXRWX69AAAgFZWPPPuc/LJ0Qja/ylkRQdA5goAVbf+7Kcxvm5d1FtHX1/s9YIXBAAAtLK9X/KS2rNvvTWq25f05EUHQO4KAHHXvaCbTz01GmH/1zdmEAoAANRF9Vl3wRsbMwD75iVLIh8dDdABwH2s+P73ohFm7LNP7H7SSQEAAK1o3tOfEdP32CMaQfs/97hrBkB+S0DVbT/7Way/+eZohIVvenMAAEArWvDGN0YjFM/2t//6VwF3yW6pRJ4JALjHdf/7v9EIvUccEbsdd1wAAEArKTpdew47LBrh2k99KmATg5Ws+j8Bf3HdFz4fo6tWRSMc8r73N2QtCgAATIXi2faQ//iPaITimf76L30x4G5F7V8Zj3EBAPcopoTe8JUvRyN0zZ8f+7/+9QEAAK1g4Vv+NqbvOT8a4YZq8V8828Pditq/kkUuAOA+rv3kJxs2KbT4S3LabrsFAAA0s+nz9owFb2rM5P/iWf4a7f/cT1H7V7LMFQDuqxgWsuIHP4hGaJsxIw75z/8MAABoZoe8971RmTYtGuGm7343Ntxi1Bv3leeVWyoxXvGVwQMs++hHolH2ePozYvbDHhYAANCM5jzqUbH7iSdGo1z9wf8JeICxsWoAMDIiAOABVl16adzxm99Eoyz+n+pfWpVKAABAU6k+wx72oQ9Ho9z+q1/GmmXLAu6vMj4+WJmxZo0rAGzWso9/LBpl1oEHxb6vfGUAAEAz2f81r40Z++4bjbLs4x8P2Jyi9s+KH5zS37c+sqwxF1RI2qN+9/voPuSQaIRidcnpRx8VG++8MwAAIHUds2fH4847P9q7u6MRVl12afzur/4q4AHyfMOJA4PT7+6xdg2AzWpkF0DxF+dB//RPAQAAzWDRv/17w4r/wtUf/FDAFtRq/loAkEdcF7AZK773vVi/YkU0yl4venFtiAoAAKRs18c9Pub/v/8XjXLXJq/vB2zO3TV/LQDIMgEAm5ePjcW1n/50NEz1i/Ooz34ups2dGwAAkKLOXXeNIz/72WikZR/7aNHmHbA5d9f8OgDYpuu/9MXaffxG6ZwzJ476whcDAACSU62sjvnSl6KjtzcapXhWv6H6e4AtuU8HQGVcAMCWja1eHcs+0rhVJoXZxx4bB7z1rQEAACl50NvfEf0PPTYa6aoPfCDG168P2JK7a/5aADCuA4BtWPaxj8W65cujkVL4yxUAAO7W/5CHNvyQau1118W1n/5UwNaMb9oB0C4AYBvy0dG4+G0NPoGvVOLoL3wh2nt6AgAAGqmjvz+OLtrusywa6cK3vLn2rA5b075pADB9cHB55LmvGrbqtp//PO44/fRopGm77RZHfuYzAQAAjXT0F77Y8EHVt552Wtz5u98FbFW11q/V/PGXAOCxEUXxf1PANlz0trdGPjISjTT3iU+K/V772gAAgEZY8IY3xpxHPjIaaXzDhrj47W8P2A43/aXmvysAKNgEwPZYe+21cc0nPhGNdtA//0v0HHpoAABAPfUeeWQc+K53RaMt++hHY/0KZ7hs26a1/j0BwN17AWFbrvzAf8eGW26JRqp0dsaDv/mtmL7n/AAAgHqYPm/PeMg3vhlZe3s0UvEsfvUH/ydge2xa698bAOTZ5QHbYXzdurj0n/85Gm36HnvEw370o9oAFgAAmEqdu+wSD1uyJDp33TUa7eJ/eEeMbxtWzAAAEABJREFUb9wYsD02rfUr9/7q2NKA7bTie9+NlWeeGY02Y7/94tjv/yDaZs0KAACYCsWz5rHVg6cZ++4bjTbwx7Pjlh//OGC7bVLr3xMAVMYrOgCYkIve+nfFRMlotJ7DDouHfOvbkXV0BAAATKbKtGnx0O98J7oPOjgaLR8biwve9KaAidi01r8nADhucPCG6rs1Adtp9RVXxPWf/3ykYPaxx9ZWsTR6DysAAC2kUoljvvq16H/IQyMF1/3f/8Waq64K2F7V49q1f6n1a+6dARAxXn13ccAEXPEf74mRwcFIwW7HHx+HffjDAQAAk+HIT386dn3c4yIFG++8M654738GTES1zr/oL7V+TeU+/zQPcwCYkJGhobjwzem0Ie31ohfHQf/yLwEAADvj0A98IOY969mRiqV/8zcxtnp1wITcr8a/XwCQmwPAhN2yZEnc8KUvRioWvPFNsd9r/yYAAGBHLHzLW2Kfl58cqSha/2//5S8CJiqP8S0HAFllXADADrnkH/4hVl+RzpfPove8J/Z+6csCAAAmYu+XvTwOfNc/RSqGL744LnnH2wN2yCYrAAv37QDYYBUgO2Z8w4Y458UvjvH16yMViz/4wVj4d38XAACwPQ74+7+Pxf/zP5GKsbVr49yXvyxgR1VGRrYcAJywZs0teeS3BuyANcuWxcXveEek5MB3/mMs/tCHAgAAtijL4rCPfDQe9Pa0nmUv/vu3xdprrgnYEUVtX9T4m/5aZTMf5RoAO+zGr3w5bvnxjyMle7/kpXH0F78Ulc7OAACATRXPiA/55jdjrxe9KFKy4vvfi+Xf+EbAjsoie0CHf2UzH3R2wE5Y+obXx9rrr4+U7H7SSXHsD38YbbNmBQAAFIpnw2Orh1e7PuGJkZJ1N9wQF7zxjQE7ZTNb/h4QAOR5LgBgpxTrSc596UsiHx2NlPQ/9Nh4xE9+Gp277BIAAP+fvTuBj6q89z/+fSYJIUCSmYC4oAhq/Ve9VlSsirjXhSxY19YqbrWKW7WK9d7bzf7vv6321mpb+1d7bd2X2hZrExBcwargLuBaFxQFlWXOzCQh65znPmcUX60SCMlMcmbm8369JnNmMpO8kjnJPL/vs6G4lY8erf3mzlVsry8rTPzOTj077WT5bW0C+mN9tf3nAoBIVxcBAPottWSJXvuv/1LYVO68syY/+JCGjR8vAAAAFKdh48Zp8sMPq/KLOylsXvvx5ZmV/4H+Wl9tb9b3wKZY9B0Zs62Aftr7LzM16qCDFDZd8bgWHnN0JqgAAABA8aieMEF7//kvKovFFDYrH3xAz3z96wL6zdp3673EuM/eHVnvg43mCciC5791pjo+Ct/GEmU1NZnpAGFb7AUAAAC5M/a00zVp1uxQFv9Bm/mFs84SkA22h7X91hsAsA4AsiXoaX/+m2cEJ5XCJlJRkdnuZY/f/14lw4cLAAAAhSlo6+15623a9aqrFBk6VKHj+3ru9NPVnUoJyAbTQ02/3gAgYtkJANkTX7BAL132XYXVll89Wgc+/oQqd9lFAAAAKCxBGy9o621RV6ewWvydi+Q9RQmG7IlE/N4HALWJxGLXX8uyk8iad10v+1u//pXCqmLs2MzigOPOPFMAAAAoDOPPOVeTH3o409YLqzevukrv3X67gGwJavloPLVofZ8zPT2pMRadZ4w5UEAWTbjueo054QSF2coHHsjMv+puZggWAABAPiqrrtbuN/5emx1yiMJs+T336MVzpgvIJmvt/AYvcdD6Phfp8VksBIgcePG8c7XmsccUZqMPP1wHPvG4qnfbTQAAAMgv0YkTdeCTC0Jf/K96+KFM2xjIug3U8j0HAD4BAHLA9/XMSd9QavFihdnQMVtrvwce1PYXfFsAAADIDztcfLEmzb5f5VtsoTBLPPecnp02LdM2BrJuA7V8j1MAZkvlfiyalDHlArIs2HolmHM/bPx4hV3yxRe16NsXqPnllwUAAIDwCUZu7vrLq1U9YYLCrvWNN/T44Yex4j9yw9p3I17i/9RKHev7dI8jADJPMGaegBzo8jwtOOoodaxcqbAL3kgOmDdfu159tcqiUQEAACAcympqMts6T374kbwo/ts/+EALvnoUxT9yyMzpqfgPRDb0VPl2joAcaV/+vp46+mh1Nzcr9CIRjT3lVB38/Asf7xQQiQgAAACDxLXFxk+frkOee17bnHyyq3mMwq4rmdRCV/x3fPihgFyxdsM1/Ab/UhorK79oykpfFZBDsb330T5//asiQ4YoX7T84x9afOGF8p5+SgAAABg4NZMmaderfqkRO+6ofOF3dmpBXa0Szz8vIGes7SiX2fwwz0v29JANdmM2NDe/FswhEJBD3lML9fzpp+XVIijBG86k++/X7jfeqKFbbSUAAADkVtDm2vOmm7VvY1NeFf9BGzdo61L8I9estHBDxX9g4+OY2Q4QA+CjOXO0+OKLlW+2OvoYHbrkJX1hxgwBAAAg+yLl5Zm2VtDm2mLqVOWbxRddmGnrArkWkdnoiVaysQd8Y+iQoTKR4wTkWGrxIjW/8rK2rK+XKdnoqRkqI/ffX2ODrVyc4GewXV0CAABA35UMH67xZ0/XHjfeqM2nTFG+8Ts69Nxpp2rFzJkCBoKx9tI729s3uMjERlfLuDcajZYZxWXyYGUNFISRkydr4u13qLSyUvmoK5HQO+6N6p3f3aDONWsEAACA3hsycqTGn3Ouxn3zmyqtqlI+Cha5fuq445R49hkBA8IqWed5MZOZCdCzXhX1jbHoi67+303AAKncaWftc++9GrLZZspXflublt1xh9769a8zOx4AAACgZxVbb63tL7pI25z4DUWGDlW+6ly9WgumTlXL668JGCjW6o8Nnvf1jT2uV3uZmV7MJQCyqfnVV/T4YV/R2rffVr6KVFRktgw85IUXNOGG32VCDQAAAPyroI0ULKwcbLe87eln5HXxv3bpUj1+6CEU/xhwkY1s/7dOr0YAzK6p2sdXyQIBA6wsFtM+M+9V1Ze+pEKw6qEH9ebVVyu+cKEAAACKWTDtc/sLL9JmhxyiQpBaskQLv3pUZjooMKCstRHTMbY23rbRYce9CgCse9ysmtgKd7iFgAFWMmyY9rrzrsxCe4UiSIWX//nPWn7PPWp7n+kBAACgOAwbP15jjj8+s5NSXm3ltxGr583TMyeflJkCCgw0V/8vavASE3rz2F4v7NdYE73GyFwoYBCY0lJNuO46bXXMsSo0weIwy//0Jy2fOVNd8bgAAAAKydCtxmjMsce6dtwxBTOq8599cN9f9fyZZ0q+L2BQWF1Z73n/3puH9joAYBoAwmCXK67UuG99S4XIptNaPX9eZmTAh01NSre2CgAAIB8NGTXK9fIfnSn6Y3t92VUdhbmh2NvX/kav/uhHAgaT9e3BDYnEvN48ttd/iUwDQFhsd/4F2unHP1Yh8zs75T39tFbPe9SFAvOVeOGFzNKeAAAAYVQyfLhq9p2kUQfsr5GT91f1rrtKkV6tN563XpoxQ+/e9AcBg8raVVt4iTETpa7ePHyTojimASAsRh92uCZcf73KolEVg65kUmseeywTBqxyoUCwwiwAAMBgiZSXK7b33hq1/wEauf9kRXffIzNlsxgEi/w9f+Y3tfrRRwUMNiv7q4Z44qLePn6TAgCmASBMyjffXBNvvVXRiXup2AT7yyYXL1bqpSVKLV6ipLtuffNNRgkAAICcCIr76J4TP+3hj+21VyYEKDbBTk7Pn3G6Oj76SEAYGN/uXpdIvNjrx2sTMA0AYbTjf/ynvjBjhopdsOps6uWXM6FA0oUCza+8orbly9W+YrkAAAA2JhjGP2zcOA0fP17Dth2XOR42btuPj8eOlSkrU9Hyfb3xi//WP37+czpcEBqbsvr/Opu8GkdTLHa9e9bZAkIk2CJw99/9j8pHjxY+r335+1r73vuZMCATCgRbDxqj7paWzCWYYuC3tX9yu1ndra3sSAAAQAEIVuAfUhNTWSzmrmvcdY2GxKIqqwmuazL3BQv2BUV/cB8+r3PVKj13+mmKL2AgNELGt9+pTySu2ZSnbHIA0BiNHmQihgkvCJ3gTWvPP9yUCQMAAACA/lr1yCN64eyz6BhB+FjbFenqHlPb0rJqU562yUtzuoRhvrWWFcgQOsE/5oVfPUqvXX65bHe3AAAAgL6wXV169Yc/1NPHH0fxj3Ay5pFNLf4DmxwAmGApAKNbBYTUW7/5tZ44/LDMsHcAAABgU7QtW6Ynjjhcb//2WgFhZXx7t/qgT5tz2rS9JVhxQEBIJRct0vz9JmvlAw8IAAAA6I0PZ83S/Mn7ZdqSQIi1liYSf1If9CkAmJpMLnXV/2MCQqy7OaVnTvy6Xrp0hvyODgEAAADr47e3a8kll+i5U6Yp3doqINzsn49wIYD6oE8BQOaJVjcLyAPv/uEPmr/vPowGAAAAwOd8NGeO5k/aV8tuvklAPrB+32vxTd4FYJ250vCuWHSpjNlMQJ4YecAB2vUXV2n49tsLAAAAxav1rbe0ZMYlWvMYA5uRP4IF+eu9xPaZtfn6oM8jAIIhB9boTgF5JPgHH4wGePUHP8hMEQAAAEBx6U6l9Mr3v5dpE1L8I+8Y3drX4j/Q5wAg82SfaQDIPzad1tv//7d6ZI899N7tt0m+LwAAABQ41+ZbdustemTPPbT0uusybUIgr7ju/8yC/P3Q5ykA6zTGoi8aY3YTkKcqd9lFX/rl1YpOnCgAAAAUnsSzz2rxxd9R88svC8hXrvyf3+AlDlI/9GsEQMCwGCDyXPBGEOz1+uLZZ6l9xQoBAACgMLSvWK4Xzjor09aj+Ef+s3ern/o9AmD2iBGb+WWly2VMmYA8F6mo0BcuvkTbnXeeIuXlAgAAQP4JtvV769pr9eY1V8tvaxOQ96ztinR1j6ltaVmlfuh3ABBoisWud1/pbAEFonz0aI371lna9owzVBaNCgAAAOHXFY/r3Ztu0js3/o86Vq4UUDCsbqj3vOnqp+wEACNG7KSy0pdlTFa+HhAWwYiAbU48Ududc66GbbedAAAAED7Bln7Bwn7v3XVnpvcfKCjW2pLu9E5TmptfVz9lrWBvqonNUWZ3QKAwbT5lirY7/wLV7LOPAAAAMPjiTz6pt397rT6aM0dAAZtbH/eOVBZkLQCYVVN1pFXJ/QIKXPWECS4IOF9bTj1KpqREAAAAGDi2u1sf3PdXvfWb3yi1ZImAQmeUnlIXT2Ul5cpaAGDd15pVEwuW1txJQBEYutVWGn/OORo7bZpKK6sEAACA3OlOpbTs1lu09IYb2LkJRcPV2a+73v+dTOaw/7I6Z78xVj3dmMh1AopIaWWltjl5msZPn66KrbcWAAAAsqdt2TJX9F+vZbfdpnRrq4BiYq1/ToOXvF5Zkt0AQBpmYtH3ZEyNgGJjjEYdcIC2OvY4bdnQoNIqRgUAAAD0RVcioQ8b/6blM2dqzd//HlRBAoqOtTnsjlsAABAASURBVF6NlxgzyeVgypKsr9rfFItd4b7qZQKKWGTIEI0+7LBMGLD5EUcoMnSoAAAA0LN0S4s+vP9+rZj5F6165JHMXH+gqFldWe95/64synoAMLumYmvfli91vaGlAqCS4cO1RX29xhx3nEYdeBALBwIAAHwi2LJv5QMPaPm9M7Vy7lz5HR0CkJnw36a29i80tLUtVxZlPQAINMZidxujrwnAvyirqdFWRx+dCQNie305M20AAACgmNiuLq2a96jr6Z+pD2fNYl4/sD5WN7je/+nKspxUH7Oj0d19o6cZBQD0bMioURq1/wEadeABGumuh40bJwAAgEJj02klFy3Smice15rHn1B8wZMU/cAGWGvTxrc71ieTbyvLctb92FQTvdl9+VMFoFeGjtk6EwYEocDIyZMz2wwCAADkm6DgTy1e/GnBvyYo+FtaBKC37C318cRpyoGcBQBzqqp26C6JvMooAKBvhu+ww8dhwP77ZwKBISNHCgAAIHR8X8lPC353eZKCH+irXPb+B3I6AZlRAED2VGyzjSp33llV7lK5yy6Z6+Hb7yBTSsYGAAByL1iVf+3SpWp+/XW1/OMfann9tY+P33gjs5gfgGzIXe9/IKcBAKMAgNyr+tKXVLnTTh8HA1/8ooaOGaPyzUZn1hgAAADYVMFK/K1vveWK/Nc/LvAzF1fwv/kGW/MBOZTr3v9AzpcgZxQAMHiGbLaZCwM2y0wfGLr55u72aHd7VCYgqN5jd5WOqHSXESqLRgUAAApP5+rV6k6l1OUun143N398nEy445ZP7kup0/PUvmKFWt98UwAGQ257/wM5DwAYBQAAAAAAQM8Govc/EFGOHZlKvelihjsEAAAAAAA+xxjdnuviP5DzACBQ2u3/PxdpMGEIAAAAAIB/EvT+K23/rwbAgAQAjAIAAAAAAODzBqr3PzAgAUDA+PqRizY6BAAAAAAAgu7/Dt+aH2qADFgAUJdIvOtigGsEAAAAAABkja6Y6nnLNEAGLADIfDPj/dQlHKsEAAAAAEARs1bLSuKJn2kADWgAUBtXylh9VwAAAAAAFDGj9GW10oBOkzcaBI01sQXuG+8jAAAAAACKz1P1cW/Aa+IBHQGwTonS3xEAAAAAAEXIdKcv1CAYlACgNp5aaK3+KAAAAAAAikhQC9elUk9pEAxKAJD5xtZexraAAAAAAICi4Wpgq8FbF2/QAgC2BQQAAAAAFBdzzUBu+/e5765B9Kg0orUm9qo73FoAAAAAABSu5cPj3hcPllo0SAZtBEAg+MGtby8QAAAAAAAFzNW+5w9m8R8Y1AAg0JBI/FXW3icAAAAAAApQsPBfpvYdZIMeAAQipuN8O8hJCAAAAAAA2WatXVPR3X2eQiAUAUBtvO19Wf9SAQAAAABQQCJWM77S3LxGITCoiwB+VlMs+qiMOUgAAAAAAOQ7ax+r9xIHKiRCMQJgnZLu9PRgX0QBAAAAAJDHrLWdNu2fqRAJVQAwpbn5dWt0hQAAAAAAyGdGP2tIpd5QiIQqAAiUxBM/s9LrAgAAAAAgD1nZN9riiZ8qZEIXANRKHfLtdAEAAAAAkIcivs48QepUyIQuAAg0JBLzXGRypQAAAAAAyCeulq1LJB5TCIUyAAis9bwfWmsXCwAAAACAfGD1UlDLKqRCGwAEwyVKZaYFKycKAAAAAIBwa5W6Tgzj0P91QhsABKZ43mJjdZkAAAAAAAgxa/0Z9V7LSwoxozzQVBOb466OEAAAAAAAoWMfqo8nDlPIhXoEwDql7R2nuzjFEwAAAAAAYeJqVdPRNU15IC8CgCPXrv1A8s8VAAAAAAAhYnz7rbrW1g+VB/IiAAjUe6m7XbRyiwAAAAAACAOrG+qSyb8oT+RNABAoiyfOk7VvCQAAAACAQWStXVrmeZcoj+RVAHCE1Or79gQrrRUAAAAAAIMgqEmtb487IrP1X/7IqwAgMDWZfD7i2/MEAAAAAMAgCGrSoDZVnsm7ACBQl0jcHMy1EAAAAAAAAymY9x/UpHkoLwOAwBaed4G1Nu8SFwAAAABAfgpq0KAWVZ7K2wBgotRlZY62sisFAAAAAEAOBbVnUIMGtajyVN4GAIGpnrcs4ut4l8L4AgAAAAAgF6ztCmrPoAZVHsvrACBQl0g8FpH5ngAAAAAAyAWr7wa1p/KcUYFoisWa3E9TJwAAAAAAssRa3dngeSepAOT9CIB1ajwvmAqwWAAAAAAAZIPVkpGed6YKRMEEAJOkthLTEYwAeF8AAAAAAPTPctvePiWoNVUgCiYACNTG294vsZlpACkBAAAAANA3KWM1paGtbbkKSEEFAIEpnrfYpP3jglUaBQAAAADApghqybR/bJ3nLVGBKbgAIFCXTD5oZb8tAAAAAAA2QVBL1ieTD6kAFWQAEGjwkte7F+5XAgAAAACgF4IaMqglVaAKZhvA9bEu4Giqid5jZI4VAAAAAAA9svfWxRPHuSLZV4Eq2BEAgeCFGxlPTLNWCwQAAAAAwHq4zuOFNfHESYVc/AcKOgAIBFs2VHR3N7gQ4GUBAAAAAPCvXi3rTtcV0nZ/PSnoKQD/7L5hw7YqKR/ydxmznQAAAAAARc9au7Sso3O/I9eu/UBFoOBHAKxz1Nq1K+Tbw6y0QgAAAACAYveB9e2hxVL8B4pmBMA6f6sZsYuxpfONMSMFAAAAACg+1sbV1T25vqXlVRWRohkBsM7UeMvLNu1PsVKzAAAAAABFxdWCLfLt4cVW/AeKLgAITE2lnnEv+FR32C4AAAAAQLFoj/i2rj6ZfE5FqCgDgEBDIjHPWB0va7sFAAAAAChsrvazNn1sXSLxmIpU0QYAgTrPazLyT7HWFvRejwAAAABQzIKazxp7coOXmq0iVtQBQKDOS93lTofzBAAAAAAoTMZOb4gn/6giV3S7APSkMRY7ycjeLGNKBQAAAADIf8Gwf5nTGjzvDoEA4J/NikaPskZ/dCFAuQAAAAAA+cvaDmP1tbpE4j4hgwDgMxqrqw81JZHgBBkuAAAAAEA+arVp/6iGZPJh4VMEAOsxu6ZqH18lD4kQAAAAAADyirU2UWL8KbXx1ELhXxAA9CAIAdI2cr8xJioAAAAAQOgFxX+pzIFTPG+x8DlFvwtAT4K0KDhxrOxKAQAAAABCLajdKP43jBEAG9FYVfUFlZQ8ZIzGCgAAAAAQOtZqmdLprzSkUm8IPSIA6IXGiooxpmLoA+5wZwEAAAAAwuQV29Z+eENb23Jhg5gC0AvBiVRuNckdzhUAAAAAICzmBrUaxX/vMAJgE9wjlVTEon8wxpwiAAAAAMDgsfbatV7iohOktNArBAB90BirvtTIXCmXBAgAAAAAMHCsI/PtBs+7VtgkFLB91BSNHmON7nIZwBABAAAAAHLOSmuNb6fVJxIzhU1GANAPf4vFJhvZe10IMEoAAAAAgJxx/f6rXfF/ZH0y+ZzQJwQA/dRUXb2dSiKNYocAAAAAAMiVV5T2G1zx/7bQZ+wC0E/BCTi0q/sAl0Y1CQAAAACQVdbq/tLu9P4U//3HCIAsse53Oasmerk7+AGLAwIAAABAPwWL/Rn9pD6e+KHJlFzoLwrVLJsVi9X7sje7DGCkAAAAAACbztp4RP7JtV7qfiFrCAByYFY0uq1vdJ8LAXYTAAAAAKD3rJb4Uv1Uz1smZBUBQI48KVWsicVuMkZfEwAAAACgF+zNNfHEuZOkNiHrCAByrDFWPd39mn9ljBkiAAAAAMDnWGs7I1Zn1yUSNws5QwAwAGbXVO3jq2SmO9xSAAAAAIBPWatlSqePb0ilnhZyim0AB0BtPLWwrLNrgqzuFgAAAADgY65G6rZ2N4r/gcEIgAHWFKv6ulXkOmNMVAAAAABQhKy1CSP/nHovRSfpACIAGASNFRVjVFF+i5E5VAAAAABQRKzsw2rrOLWhrW25MKAIAAaJdb/7pmj02yZirnA3hwoAAAAAClu7fPsfdYnEr0ymJMJAIwAYZE0jRuxky0rvMMbsLgAAAAAoQNbaF0xX90n1LS2vCoOGACAEnpXKPoxVX25lLnNBQIkAAAAAoAC4wj/tPv58Sy/5o4lSlzCoCABCpKmmcpJsyW0yZjsBAAAAQD6z9m2Z9LT6ePOTQigQAIRMMBrgg2j0MmP0fRcElAsAAAAA8om1HbL6yRaJxBX0+ocLAUBINVZVfcGURH7vQoD9BQAAAAB5wEoPqDt9fkMq9YYQOgQAIRbsFDA7Gj3ZN/qlMWaUAAAAACCErLWrjdWM+kTiFiG0CADyQGNl5ShTWnKNjDlJAAAAABAi1upOdXdf2NDcvFoINQKAPNJYXX24iZjfuSBgWwEAAADAILKybyhtz29IJh8Q8gIBQJ5plIapJvpd99JdaoJjAAAAABhAVlprZH9h44krG9yxkDcIAPLU7JqKrX1bfoU7/IaM4XUEAAAAkFPWWt9VHjdF1HF5bbztfSHvUDjmuVlVVXv7JZErXQZwoAAAAAAgB1zxP991/V/YkEgsEvIWAUCBaIpGj3Gv5n/LmO0EAAAAANlg7dvGt9+tSyb/IuQ9AoACMlsqT8eqL5SJfN+9sJUCAAAAgD6wUnPE6qfG866ulTqEgkAAUIDmjhgxurO09Cfu1T3DGBMRAAAAAPTCunn+ZZ3d/3lES8tKoaAQABSw2TUjdvZt2Q+s7AkEAQAAAAB6EhT+rjz8U2l394+mNDe/LhQkAoAiQBAAAAAAYH1c4Z92Pf63l3Slf0bhX/gIAIpIJghQ6aWyOlnGlAoAAABAUVpX+Ptp++OpyeRSoSgQABShOVVVO3SXRr5HEAAAAAAUFwr/4kYAUMRmRaPbWqMZLgQ43d0cLgAAAACFqtVV/zcZq1/UJRLvCkWJAABqqq6OuRDgfBvR+UZmtAAAAAAUBCu70vj6rSv+f1OfTHpCUSMAwKdmS+U2Gj3RGnOJOzP+TQAAAADyk9VL1tpfliQSd9ZKHQJEAIAeNMaqao0iwfSAgwUAAAAgP1g7z5V5v6j3vFkCPoMAABs0OxrdPW3MZe4/yXHGmBIBAAAACBdru6x0d4nV1bWJxAsCekAAgF6ZNXz4FiovO9G3OtUFAbsJAAAAwKCy1i5yFd2tkY6uO+taWz8UsBEEANhkTbER/yZT+k2XMn6DRQMBAACAgRMs6ueu7jK2+8Z6r+UlAZuAAAB99qhUuram6ivWlpxqjY5yJ1OFAAAAAGSV63hrM1b3RZS+tcJLPXiw1C2gDwgAkBX3SZUlseoTpcgp7qzaTwAAAAD6x+pJyb8l7SXvOkpqFtBPBADIur9VV4+PGHOyNTrFGLODAAAAAPSKtfZN19t/m2/tbVOTyaUCsogAADn1t1hssrH2VBMxJ7ibVQIAAADwWSnr23tc59mt9Z73dwE5QgCAAXGPNGRENLpv2pgjXa55hDvxJsj9hxMAAABQbFw3v/u4yMrMccdz2xKJJ11vWaeAHKMAw6CYPWLEZn5paa3gI2ymAAACWklEQVQLAY6wsoe5LGCUAAAAgALlav7VRubBoOCPdHfPrm1pWSVggBEAYNC5+DPSVFU10UQiR34SCOztAoESAQAAAHnKFfxpV249baydY3x/bm0q9YwrvnwBg4gAAKHzYCxW3Wl8FwSYI5S5aIwAAACAsLP2Xdd+nRv08pcb8/BhnpcUECIEAAi1YO2AYbHY3tbYQ43VIVYKRgcMEQAAADDIXC9/pyuonrJGj0R8PdKaSCxkLj/CjAAAeeVRaWhbrHJP30T2dafvJxdtKQAAACD3PnRl/wJX+C+wiiyo9LxnD5baBeQJAgDkvVnR6LbW+PvaTCigfY3N7DBQJgAAAKCvrO1yPfsvuqMFxvoLSmxk4ZRE4h0BeYwAAAUns6hgZeWOKovsJhuZ4O7azZ3pu7mTfSsBAAAAn+Hajyvch0XucJFRepG6/EV1LS2vmcyngMJBAICi0VRdHXNXe6rE7GatCwSM2dHKjjMymwsAAAAFz7X9PnJtv3fc0avyPy74XU//i/XJpCegCBAAoOg9K5WtqK7eusSYbawxY13Mu427e6z55Nq9UWzjwoKoAAAAEFrW2oQr7t9zh8tce+4915bLHEesfc93ly2SyfcmSl0CihgBANBLc4YN29IfGol127Ia94cTM9bWuLtjiqjGWrljE3P3u2s7VMZUuDehIe6+ITJ2iLEaYoN1Cdx9n+xiEFyGCgAAoDgFC+d1Bqvou3ZTp/l4vn2nrOl0balO115yx7bNtaXaXTEfd/d5xiju2lqe9YPb8nxj4jJd3pB2P37k2rUfCMBG/S8AAAD//+Gf8EoAAAAGSURBVAMA13U8F6/7vM0AAAAASUVORK5CYII='

export const UWE_LOGO_WIDTH_PX = 1024
export const UWE_LOGO_HEIGHT_PX = 1024

/** Decoded PNG bytes for pdf-lib's embedPng(). */
export function uweLogoBytes(): Uint8Array {
  const binary = atob(UWE_LOGO_PNG_BASE64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

import {
  type CompanyProfile,
  AUTHORITY_LINE,
  COMPANY_PHONE_PRIMARY,
  COMPANY_PHONES_LINE,
  COMPANY_ADDRESS,
  COMPANY_ADDRESS_UPPER,
  COMPANY_LEGAL_NAME,
  COMPANY_MC,
  COMPANY_USDOT,
  loadCompanyProfile,
} from '../_shared/company.ts'

// Shared (pure): message construction helpers for outbound email.
// No I/O, no Deno APIs, no imports of nodemailer — unit-testable in any
// runtime. Used by smtp_mail.ts and the email-job runners.

/** Strip HTML to a readable plain-text fallback (Gmail-safe <br>/blocks aware). */
export function htmlToText(html: string): string {
  let text = String(html ?? '')
  // Drop scripts/styles entirely.
  text = text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  // Structural line breaks.
  text = text.replace(/<\s*(br|\/p|\/div|\/tr|\/li|\/h[1-6])\s*\/?>/gi, '\n')
  text = text.replace(/<\s*li[^>]*>/gi, '• ')
  // Strip remaining tags.
  text = text.replace(/<[^>]+>/g, '')
  // Decode the common entities we emit.
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
  // Collapse whitespace.
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, index, lines) => !(line === '' && lines[index - 1] === ''))
    .join('\n')
  return text.trim().slice(0, 8000)
}

/** Idempotency key: type:related_type:related_id:variant:recipient (all lower-cased). */
export function buildIdempotencyKey(parts: {
  type: string
  relatedType: string | null | undefined
  relatedId: string | null | undefined
  variant: string | number | null | undefined
  recipient: string | null | undefined
}): string {
  const clean = (value: string | number | null | undefined): string =>
    String(value ?? '-').trim().toLowerCase().replace(/\s+/g, '') || '-'
  return [
    clean(parts.type),
    clean(parts.relatedType),
    clean(parts.relatedId),
    clean(parts.variant),
    clean(parts.recipient),
  ].join(':')
}

/** Trim and shorten an error for storage in job_log (never contains secrets by construction of callers). */
export function sanitizeJobError(message: unknown, max = 300): string {
  const text = String(message ?? 'unknown error').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Replace anything that looks like a secret value with *** before an error is stored/returned. */
export function scrubSecrets(message: string, secrets: Array<string | undefined>): string {
  let out = message
  for (const secret of secrets) {
    const value = (secret ?? '').trim()
    if (value.length >= 4) out = out.split(value).join('***')
  }
  return out
}

/** base64-encode bytes without blowing the call stack on large files. */
export function bytesToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

// Shared: job_log lifecycle + idempotency for outbound email.
//
// Contract (spec 2026-11-30, all four email types):
//   1. Write a "pending" row BEFORE sending.
//   2. Idempotency key = type:related_type:related_id:variant:recipient
//      (unique). A succeeded row for the key means the email already went
//      out — never send again. A failed/missing_secret row is retried in
//      place, reusing the same key, incrementing attempts.
//   3. Missing SMTP secrets never fail the main action — the row becomes
//      missing_secret so staff see it in /admin/jobs and can Retry after
//      setting the secrets.
//   4. Email failure never rolls back a signature, an issued RateCon, or an
//      issued agreement (this module has no knowledge of those flows — the
//      callers run it AFTER their commit point).
//
// All DB access goes through the service-role client passed by the caller.


// Shared: the ONE email transport for every United World Express edge function.
//
// SMTP over implicit TLS on port 465 at smtp.hostinger.com — our own mailboxes,
// never a third-party email API, never Gmail.
//
// Per-flow senders (round 13, §2):
//   SMTP_PASS_BILLING      password for billing@unitedworldexpressinc.com
//   SMTP_PASS_ONBOARDING   password for onboarding@unitedworldexpressinc.com
//   SMTP_PASS_SUPPORT      password for support@unitedworldexpressinc.com
// The username is the full mailbox address; the From and Reply-To are always
// that same address, with the display name "United World Express".
//
// Connections are POOLED and memoised per mailbox for the life of the isolate:
// maxConnections: 1 means the client and owner copies of one event travel over
// ONE TLS handshake (the second message reuses the live connection), which is
// what keeps two emails inside the 2-second budget. Later sends in the same
// isolate reuse the warm connection and cost nothing but the DATA phase.
//
// Secrets are never logged. Errors are scrubbed for the password and the
// mailbox address before they land in job_log.


// Shared: WHO a message comes from, and WHO gets the company copy.
//
// One rule for the whole product (round 13, §2 of the email brief):
//
//   flow        From + Reply-To                        owner copy goes to
//   ─────────   ────────────────────────────────────   ────────────────────────────
//   billing     billing@unitedworldexpressinc.com      billing@unitedworldexpressinc.com
//   onboarding  onboarding@unitedworldexpressinc.com   onboarding@unitedworldexpressinc.com
//
//   Rate Confirmation (sent + signed) uses billing. Carrier agreement v1/v2 and
//   the insurance application use onboarding — that is the whole routing table.
//   'support' remains in the type for older call sites but no flow uses it:
//   there is no support@ mailbox, so nothing may be addressed to it.
//
// Display name is always "United World Express", the transport is always
// smtp.hostinger.com:465 (implicit TLS) and Reply-To always matches the sender.
//
// The addresses are configurable three ways, in this order:
//   1. Supabase secret   MAIL_FROM_BILLING / MAIL_FROM_ONBOARDING / MAIL_FROM_SUPPORT
//   2. Company Settings  company_profile.email_billing / .email_onboarding
//   3. The constants below
//
// Deliberately GONE: the personal Gmail owner copy. The owner's mailbox is the
// domain mailbox of the flow — no client document ever leaves the company
// domain for a third-party inbox.



export type MailFlow = 'billing' | 'onboarding' | 'support' | 'notifications'

/** Built-in defaults — the UWE mailboxes that exist on Hostinger today. */
export const FLOW_MAILBOX: Record<MailFlow, string> = {
  billing: 'billing@unitedworldexpressinc.com',
  onboarding: 'onboarding@unitedworldexpressinc.com',
  support: 'support@unitedworldexpressinc.com',
  /**
   * notifications@ — the SENDER for owner copies (round 15). Owner mail used to
   * leave the same mailbox it was delivered to (onboarding@ → onboarding@),
   * which Gmail/Hostinger treat as a self-send and push to Spam. Client mail
   * keeps its flow mailbox; owner copies leave from notifications@ with
   * Reply-To = client. Needs SMTP_PASS_NOTIFICATIONS in Supabase once the
   * mailbox exists in hPanel.
   */
  notifications: 'notifications@unitedworldexpressinc.com',
}

/** The display name on every outbound message. */
export const MAIL_FROM_NAME = COMPANY_NAME

const read = (key: string): string => (Deno.env.get(key) ?? '').trim()

/** Shape of the Company Settings row we read for address overrides. */
export interface MailboxProfile {
  emailBilling?: string | null
  emailOnboarding?: string | null
}

const looksLikeEmail = (value: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)

/**
 * The mailbox a flow sends from (and replies to).
 * Never returns an empty string — the constant is the floor.
 */
export function mailboxFor(flow: MailFlow, profile?: MailboxProfile | null): string {
  const key = `MAIL_FROM_${flow.toUpperCase()}`
  const fromEnv = read(key)
  if (looksLikeEmail(fromEnv)) return fromEnv
  if (profile) {
    const fromProfile = flow === 'billing' ? profile.emailBilling : flow === 'onboarding' ? profile.emailOnboarding : ''
    const trimmed = String(fromProfile ?? '').trim()
    if (looksLikeEmail(trimmed)) return trimmed
  }
  return FLOW_MAILBOX[flow]
}

/** Trim, drop empties, de-duplicate case-insensitively (keeps first spelling). */
export function uniqueEmails(list: Array<string | null | undefined>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const email = String(raw ?? '').trim()
    if (!email) continue
    const key = email.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(email)
  }
  return out
}

/**
 * Owner/company copies for a flow. Always exactly the flow's own domain
 * mailbox — never a personal inbox, never a different mailbox.
 */
export function ownerCopyFor(flow: MailFlow, profile?: MailboxProfile | null): string {
  return mailboxFor(flow, profile)
}

/** Recipients for the internal "something happened" summary, minus duplicates. */
export function internalRecipients(flow: MailFlow, profile?: MailboxProfile | null, extra: Array<string | null | undefined> = []): string[] {
  return uniqueEmails([ownerCopyFor(flow, profile), ...extra])
}


export interface SmtpConfig {
  host: string
  port: number
  user: string
  pass: string
  fromName: string
  fromEmail: string
  replyTo: string | null
  flow: MailFlow
  /** 'flow' = authenticating as the flow mailbox; 'legacy' = the shared SMTP_USER. */
  identity: 'flow' | 'legacy'
}

export type SmtpSecretsResult =
  | { ok: true; config: SmtpConfig }
  | { ok: false; missing: string[] }

const DEFAULT_HOST = 'smtp.hostinger.com'
const PORT = 465

/** Read + validate the SMTP secrets for one flow. Never throws, never logs values. */
export function smtpConfigFor(flow: MailFlow = 'billing', profile?: MailboxProfile | null): SmtpSecretsResult {
  const read = (key: string): string => (Deno.env.get(key) ?? '').trim()
  const host = read('SMTP_HOST') || DEFAULT_HOST
  const mailbox = mailboxFor(flow, profile)
  const fromName = read('SMTP_FROM_NAME') || MAIL_FROM_NAME

  // 1) Preferred: authenticate as the flow's own mailbox.
  const perFlowPass = read(`SMTP_PASS_${flow.toUpperCase()}`)

  // 1a) notifications@ may not exist in hPanel yet. Owner copies used to fall
  //     through to the shared mailbox, which meant onboarding@ mailing itself —
  //     Hostinger stamps those X-Spam: Yes (measured on a real delivery). A
  //     different company mailbox is enough to avoid that: use billing@ (whose
  //     password we have) as the envelope sender while the flow stays
  //     'notifications' in the logs. Reply-To still points at the applicant.
  if (!perFlowPass && flow === 'notifications') {
    const billingPass = read('SMTP_PASS_BILLING')
    if (billingPass) {
      const billingBox = mailboxFor('billing', profile)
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
          identity: 'flow',
        },
      }
    }
  }
  // 2) Until that secret is set, keep mail flowing from the shared mailbox that
  //    already authenticates today (SMTP_USER / SMTP_FROM_EMAIL). The fallback is
  //    recorded on every job as sender.identity = 'legacy' so it is visible in
  //    /admin/jobs, and it disappears the moment the per-flow secret exists.
  const legacyUser = read('SMTP_USER')
  const legacyPass = read('SMTP_PASS')
  const legacyFrom = read('SMTP_FROM_EMAIL') || legacyUser

  const identity: 'flow' | 'legacy' = perFlowPass ? 'flow' : 'legacy'
  const user = identity === 'flow' ? mailbox : legacyUser || mailbox
  const pass = identity === 'flow' ? perFlowPass : legacyPass
  const fromEmail = identity === 'flow' ? mailbox : legacyFrom || mailbox

  const missing: string[] = []
  if (!pass) missing.push(identity === 'flow' ? `SMTP_PASS_${flow.toUpperCase()}` : 'SMTP_PASS (or SMTP_PASS_' + flow.toUpperCase() + ')')
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user)) missing.push('SMTP_USER (or MAIL_FROM_' + flow.toUpperCase() + ')')
  if (missing.length > 0) return { ok: false, missing }

  return {
    ok: true,
    config: { host, port: PORT, user, pass, fromName, fromEmail, replyTo: fromEmail, flow, identity },
  }
}

/** Back-compat shim: the old single-transport check, now resolved as the billing flow. */
export function smtpSecrets(): SmtpSecretsResult {
  return smtpConfigFor('billing')
}

export interface MailAttachment {
  filename: string
  /** base64 content */
  contentBase64: string
  contentType?: string | null
}

export interface MailMessage {
  to: string[]
  subject: string
  html: string
  /** Optional pre-built text fallback; derived from html when absent. */
  text?: string | null
  attachments?: MailAttachment[]
  /** Optional BCC recipients. Kept for the signed-copy flows that BCC the desk. */
  bcc?: string[] | null
  /** Per-message Reply-To override (e.g. the quote form replies to the customer).
   *  Absent ⇒ the flow's mailbox, which is the default for every other email. */
  replyTo?: string | null
}

export type SendResult =
  | { ok: true; messageId: string | null; ms: number }
  | { ok: false; error: string; ms: number }

// deno-lint-ignore no-explicit-any
type NodemailerLike = any

const transports = new Map<string, NodemailerLike>()

/** Create (and memoise) the pooled transport for this mailbox in this isolate. */
async function transport(config: SmtpConfig): Promise<NodemailerLike> {
  const key = `${config.host}|${config.port}|${config.user}`
  const existing = transports.get(key)
  if (existing) return existing
  const mod = await import('npm:nodemailer@6.9.16')
  const nodemailer = (mod as { default?: NodemailerLike }).default ?? mod
  const created = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: true, // implicit TLS on 465
    auth: { user: config.user, pass: config.pass },
    // One pool per sender mailbox. Two slots so the client copy and the owner
    // copy leave together instead of queueing behind one handshake; the pool
    // keeps them warm for the next event in the same isolate.
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  })
  transports.set(key, created)
  return created
}

/**
 * Send one message as the given flow. Returns a structured result plus the
 * number of milliseconds the SMTP transaction took; the caller owns job_log
 * bookkeeping.
 */
export async function sendSmtpMail(message: MailMessage, flow: MailFlow = 'billing', profile?: MailboxProfile | null): Promise<SendResult> {
  const started = Date.now()
  const secrets = smtpConfigFor(flow, profile)
  if (!secrets.ok) {
    return { ok: false, error: `missing_secret: ${secrets.missing.join(', ')}`, ms: Date.now() - started }
  }
  const { config } = secrets
  const to = message.to.map((t) => t.trim()).filter((t) => t.length > 0)
  if (to.length === 0) return { ok: false, error: 'missing_recipient: no recipient address', ms: Date.now() - started }

  const text = message.text?.trim() || htmlToText(message.html)
  const bcc = (message.bcc ?? []).map((t) => t.trim()).filter((t) => t.length > 0)
  try {
    const mailer = await transport(config)
    const info = await mailer.sendMail({
      from: `${config.fromName} <${config.fromEmail}>`,
      to: to.join(', '),
      ...(bcc.length > 0 ? { bcc: bcc.join(', ') } : {}),
      replyTo: message.replyTo?.trim() || config.replyTo || config.fromEmail,
      subject: message.subject,
      html: message.html,
      text,
      attachments: (message.attachments ?? []).map((attachment) => ({
        filename: attachment.filename,
        content: attachment.contentBase64,
        encoding: 'base64',
        contentType: attachment.contentType ?? undefined,
      })),
    })
    return { ok: true, messageId: (info as { messageId?: string } | null)?.messageId ?? null, ms: Date.now() - started }
  } catch (err) {
    const raw = (err as Error)?.message ?? String(err)
    const scrubbed = scrubSecrets(raw, [config.pass, config.user])
    return { ok: false, error: sanitizeJobError(`smtp_send_failed: ${scrubbed}`), ms: Date.now() - started }
  }
}

/**
 * Send several messages for one event as the same flow, in parallel.
 * They share the flow's pooled connection (maxConnections: 1), so both are
 * accepted inside a single handshake window instead of back-to-back ones.
 */
export async function sendSmtpMailMany(
  messages: MailMessage[],
  flow: MailFlow = 'billing',
  profile?: MailboxProfile | null,
): Promise<SendResult[]> {
  return await Promise.all(messages.map((message) => sendSmtpMail(message, flow, profile)))
}

/** True when the flow's SMTP secrets are present. */
export function smtpConfigured(flow: MailFlow = 'billing'): boolean {
  return smtpConfigFor(flow).ok
}



export type EmailJobType =
  | 'agreement_email'
  | 'ratecon_email'
  | 'signed_copy_email'
  | 'delivery_email'
  | 'quote_email'

/** Insert a terminal failed job row (NULL key — never conflicts). Best effort. */
export async function logTerminalFailure(
  admin: Admin,
  args: {
    type: EmailJobType
    relatedId: string | null
    relatedType: string | null
    recipient: string | null
    variant?: string | null
    error: string
    meta?: Record<string, unknown>
    actor?: string | null
  },
): Promise<void> {
  const { error: insertError } = await admin.from('job_log').insert({
    type: args.type,
    related_id: args.relatedId,
    related_type: args.relatedType,
    recipient: args.recipient,
    status: 'failed',
    attempts: 0,
    idempotency_key: null,
    error: sanitizeJobError(args.error),
    meta: args.variant ? { ...(args.meta ?? {}), variant: args.variant } : (args.meta ?? {}),
    actor: args.actor ?? null,
  })
  if (insertError) console.error('job_log terminal-failure insert failed:', insertError.message)
}

export type EmailJobOutcome =
  | { kind: 'duplicate'; jobId: number }
  | { kind: 'sent'; jobId: number; messageId: string | null }
  | { kind: 'missing_secret'; jobId: number; missing: string[] }
  | { kind: 'failed'; jobId: number; error: string }

export interface EmailJobRequest {
  admin: Admin
  type: EmailJobType
  relatedId: string | null
  relatedType: string | null
  recipient: string | null
  /** Revision/version qualifier, e.g. 'rev2' — scopes idempotency to one document version. */
  variant?: string | number | null
  /** Staff actor for the log (null for carrier-facing flows). */
  actor?: string | null
  meta?: Record<string, unknown>
  /** Test sends bypass idempotency (NULL key) — they never consume a production key. */
  isTest?: boolean
  /** Explicit-staff-resend bypass: sends with a NULL key (logs a fresh row). Only set when
   *  the caller confirmed a succeeded row exists for the normal key. */
  bypassIdempotency?: boolean
  /** Build the message to send. Receives nothing; callers capture entity state. */
  buildMessage: () => Promise<MailMessage>
  /** Mailbox the message leaves from (and the Reply-To). Default: billing. */
  flow?: MailFlow
  /** Company Settings overrides for the flow mailboxes. */
  profile?: MailboxProfile | null
  /** Work already done by the caller, in ms — merged into meta.timings. */
  timing?: { pdf_ms?: number; upload_ms?: number; db_ms?: number }
}

// deno-lint-ignore no-explicit-any
export type Admin = any

const isUniqueViolation = (error: { code?: string; message?: string } | null | undefined): boolean =>
  Boolean(error) && ((error?.code ?? '') === '23505' || /duplicate key/i.test(error?.message ?? ''))

/**
 * Claim the idempotency key. Either creates a fresh pending row, or adopts an
 * existing row for the same key. Returns { jobId, priorAttempts, existingStatus }
 * — or null when the key already succeeded (caller must not send).
 */
async function claimJobSlot(args: {
  admin: Admin
  type: EmailJobType
  relatedId: string | null
  relatedType: string | null
  recipient: string | null
  variant?: string | number | null
  actor?: string | null
  meta?: Record<string, unknown>
  isTest?: boolean
  bypassIdempotency?: boolean
}): Promise<
  | { duplicate: true; jobId: number | null }
  | { duplicate: false; jobId: number; priorAttempts: number; key: string | null }
> {
  const key = args.isTest || args.bypassIdempotency
    ? null
    : buildIdempotencyKey({
        type: args.type,
        relatedType: args.relatedType,
        relatedId: args.relatedId,
        variant: args.variant,
        recipient: args.recipient,
      })
  const insertRow = {
    type: args.type,
    related_id: args.relatedId,
    related_type: args.relatedType,
    recipient: args.recipient,
    status: 'pending' as const,
    attempts: 0,
    idempotency_key: key,
    meta: args.meta ?? {},
    actor: args.actor ?? null,
  }
  const { data: inserted, error } = await args.admin.from('job_log').insert(insertRow).select('id').single()
  if (!error && inserted) return { duplicate: false, jobId: Number(inserted.id), priorAttempts: 0, key }
  if (isUniqueViolation(error as { code?: string } | null)) {
    const { data: existing } = await args.admin
      .from('job_log')
      .select('id, status, attempts')
      .eq('idempotency_key', key)
      .maybeSingle()
    if (!existing) return { duplicate: true, jobId: null }
    if (existing.status === 'succeeded') return { duplicate: true, jobId: Number(existing.id) }
    return {
      duplicate: false,
      jobId: Number(existing.id),
      priorAttempts: Number(existing.attempts ?? 0),
      key,
    }
  }
  // job_log itself is broken — log loudly and proceed WITHOUT a job row rather
  // than blocking the email (the caller still sends; delivery is not held hostage by logging).
  console.error('job_log insert failed — sending anyway without a log row:', error?.message ?? error)
  return { duplicate: false, jobId: 0, priorAttempts: 0, key }
}

async function finishJobSlot(args: {
  admin: Admin
  jobId: number
  status: 'succeeded' | 'failed' | 'missing_secret'
  error: string | null
  attempts: number
  meta?: Record<string, unknown>
}): Promise<void> {
  if (args.jobId === 0) return // no row was created
  const { error } = await args.admin
    .from('job_log')
    .update({
      status: args.status,
      error: args.error ? sanitizeJobError(args.error) : null,
      attempts: args.attempts,
      ...(args.meta ? { meta: args.meta } : {}),
    })
    .eq('id', args.jobId)
  if (error) console.error('job_log update failed (send outcome was already decided):', error.message)
}

/**
 * Run one email job end-to-end: claim the idempotency slot, verify SMTP
 * secrets, send via SMTP, record the outcome. Never throws.
 */
export async function runEmailJob(request: EmailJobRequest): Promise<EmailJobOutcome> {
  const { admin } = request
  const flow: MailFlow = request.flow ?? 'billing'
  const started = Date.now()
  const claimStarted = Date.now()
  const claim = await claimJobSlot({
    admin,
    type: request.type,
    relatedId: request.relatedId,
    relatedType: request.relatedType,
    recipient: request.recipient,
    variant: request.variant,
    actor: request.actor,
    meta: request.meta,
    isTest: request.isTest,
  })
  const claimMs = Date.now() - claimStarted
  if (claim.duplicate) return { kind: 'duplicate', jobId: claim.jobId ?? 0 }

  // Timing is merged, never replaced: the caller's pdf/upload numbers survive.
  const timings = (extra: Record<string, number>) => ({
    ...(request.meta ?? {}),
    flow,
    sender: secrets.ok
      ? { identity: secrets.config.identity, from: secrets.config.fromEmail, reply_to: secrets.config.replyTo, name: secrets.config.fromName }
      : { identity: 'none', from: null, reply_to: null, name: null },
    timings: {
      ...((request.meta as { timings?: Record<string, number> } | undefined)?.timings ?? {}),
      ...(request.timing ?? {}),
      db_ms: claimMs,
      ...extra,
    },
  })

  const secrets = smtpConfigFor(flow, request.profile)
  if (!secrets.ok) {
    // Pending row reflects the blocker; NO send attempt (attempts stay).
    await finishJobSlot({
      admin,
      jobId: claim.jobId,
      status: 'missing_secret',
      error: `missing_secret: ${secrets.missing.join(', ')} — set these in Supabase → Edge Functions → Secrets, then Retry from /admin/jobs.`,
      attempts: claim.priorAttempts,
      meta: timings({ total_ms: Date.now() - started }),
    })
    return { kind: 'missing_secret', jobId: claim.jobId, missing: secrets.missing }
  }

  let message: MailMessage
  try {
    message = await request.buildMessage()
  } catch (err) {
    const error = sanitizeJobError(`build_message_failed: ${(err as Error)?.message ?? String(err)}`)
    await finishJobSlot({ admin, jobId: claim.jobId, status: 'failed', error, attempts: claim.priorAttempts + 1, meta: timings({ total_ms: Date.now() - started }) })
    return { kind: 'failed', jobId: claim.jobId, error }
  }

  const result = await sendSmtpMail(message, flow, request.profile)
  const attempts = claim.priorAttempts + 1
  if (result.ok) {
    await finishJobSlot({
      admin,
      jobId: claim.jobId,
      status: 'succeeded',
      error: null,
      attempts,
      meta: timings({ smtp_ms: result.ms, total_ms: Date.now() - started }),
    })
    return { kind: 'sent', jobId: claim.jobId, messageId: result.messageId }
  }
  if (result.error.startsWith('missing_secret:')) {
    await finishJobSlot({ admin, jobId: claim.jobId, status: 'missing_secret', error: result.error, attempts: claim.priorAttempts, meta: timings({ smtp_ms: result.ms, total_ms: Date.now() - started }) })
    return { kind: 'missing_secret', jobId: claim.jobId, missing: result.error.slice('missing_secret:'.length).split(',').map((part) => part.trim()) }
  }
  await finishJobSlot({ admin, jobId: claim.jobId, status: 'failed', error: result.error, attempts, meta: timings({ smtp_ms: result.ms, total_ms: Date.now() - started }) })
  return { kind: 'failed', jobId: claim.jobId, error: result.error }
}

/**
 * Run several jobs for one event in parallel. They all leave through the same
 * flow mailbox, so the pooled transport carries both messages over one TLS
 * connection — this is the "client and owner copy together, inside 2 s" path.
 */
export async function runEmailJobsInParallel(requests: EmailJobRequest[]): Promise<EmailJobOutcome[]> {
  return await Promise.all(requests.map((request) => runEmailJob(request)))
}

/**
 * Hostinger closes the second of two simultaneous SMTP connections from the same
 * IP ("peer closed connection"), which is exactly what a client copy + owner copy
 * fired together produced. Send them one after the other with a short gap — this
 * runs in the background, so nobody waits for it.
 */
export async function runEmailJobsSequentially(
  requests: EmailJobRequest[],
  gapMs = 800,
): Promise<EmailJobOutcome[]> {
  const outcomes: EmailJobOutcome[] = []
  for (const [index, request] of requests.entries()) {
    if (index > 0 && gapMs > 0) await new Promise((resolve) => setTimeout(resolve, gapMs))
    outcomes.push(await runEmailJob(request))
  }
  return outcomes
}

// ─────────────────────────────────────────────────────────────────────────────
//  The CARRIER TRUCKING SERVICE AGREEMENT, rebuilt as a page-for-page copy of
//  the document the company has always issued:
//
//    page 1  letterhead · intro · 1 carrier information · 2 purpose & services
//            (with the selected setup table)· 3 payment terms | 4 refund policy
//    page 2  5 terms & legal provisions · carrier sign-off | service provider
//    page 3  FMCSA operating-authority certificate
//
//  Only the company identity, carrier details and money change — layout,
//  weights, rules and footers follow the original. Fonts are embedded subsets
//  (DejaVu Sans regular/bold + Great Vibes for the signatures) so the output is
//  identical on every machine and the bundle stays small enough for the edge
//  runtime to boot.
// ─────────────────────────────────────────────────────────────────────────────

import { PDFDocument, PDFFont, PDFPage, rgb, type RGB } from 'npm:pdf-lib@1.17.1'
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1'
// Subset DejaVu Sans family used by the agreement / ratecon renderers.
// Full TTFs were ~3.6 MB of base64; subsets keep identical glyph shapes at ~5%.

export const DEJAVU_SANS_B64 =
  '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ArIBBAUXAQAGtADZAosAAAM1ATUFFwCsBRcAgQUXAF4FFwBSArIBBAQAAFwEAADXCAABGwPFAHME5QCeBrQA2QLjAGQIAAEbBAAA1QQAAMMGtADZAzUAXgM1AGIEAAFzBRcArgUXAJ4CiwDbBAABIwM1AIkDxQBgBOUAwQfBAIkHwQCJB8EAYgQ/AI8FeQAQBXkAEAV5ABAFeQAQBXkAEAV5ABAHywAIBZYAcwUOAMkFDgDJBQ4AyQUOAMkCXAA7AlwAogJc//4CXAAGBjMACgX8AMkGTABzBkwAcwZMAHMGTABzBkwAcwa0ARkGTABmBdsAsgXbALIF2wCyBdsAsgTj//wE1wDJBQoAugTnAHsE5wB7BOcAewTnAHsE5wB7BOcAewfbAHsEZgBxBOwAcQTsAHEE7ABxBOwAcQI5/8cCOQCQAjn/3gI5//QE5QBxBRIAugTlAHEE5QBxBOUAcQTlAHEE5QBxBrQA2QTlAEgFEgCuBRIArgUSAK4FEgCuBLwAPQUUALoEvAA9BXkAEATnAHsFeQAQBOcAewV5ABAE5wB7BZYAcwRmAHEFlgBzBGYAcQWWAHMEZgBxBZYAcwRmAHEGKQDJBRQAcQYzAAoFFABxBQ4AyQTsAHEFDgDJBOwAcQUOAMkE7ABxBQ4AyQTsAHEFDgDJBOwAcQYzAHMFFABxBjMAcwUUAHEGMwBzBRQAcQYzAHMFFABxBgQAyQUS/+UHVADJBY8AeAJc/+QCOf/TAlwAAwI5//ICXP/1Ajn/5AJcALACOQCWAlwAyQI5AMEEuADJBHIAwQJc/5YCOf/bBT8AyQSiALoEogC6BHUAyQI5AMEEdQDJAjkAiAR1AMkDAADBBHUAyQK8AMEEf//yAkYAAgX8AMkFEgC6BfwAyQUSALoF/ADJBRIAugaCAM0F/ADJBRIAugZMAHME5QBxBkwAcwTlAHEGTABzBOUAcQiPAHMILwBxBY8AyQNKALoFjwDJA0oAggWPAMkDSgC6BRQAhwQrAG8FFACHBCsAbwUUAIcEKwBvBRQAhwQrAG8E4//6AyMANwTj//oDIwA3BOP/+gMjADcF2wCyBRIArgXbALIFEgCuBdsAsgUSAK4F2wCyBRIArgXbALIFEgCuBdsAsgUSAK4H6QBEBosAVgTj//wEvAA9BOP//AV7AFwEMwBYBXsAXAQzAFgFewBcBDMAWALRAC8COf/bAosAsgQAAMEEAADBBAAAxwQAAO4EAAFMBAAAtgQAAPAAAP2iAAD8xQAA/h8AAP1qBAAAZAgAAGQCiwCuAosAsgQlAK4EJQCuBLgBMwgAAOwB0QAoAv0AKAFW/okDNQA/CAABJwa0AHUEAACwBAAAsAQAALAEAACwBAACjQQAALAEAACwBAAAsAQAALAEAACwBAACjQQAALAGAAKjBgAAqAYAAqMGAAKjBgAAqAYAAqMGAACoBrQBMwa0AO0LeAB1AAD/ufzX/XP8tv0M/M/8z/zH/Zr85gAAAAEAAAdt/h0AAA7+99b6UQ5ZAAEAAAAAAAAAAAAAAAAAAAFyAAEEDgGQAAUAAAUzBZkAAAEeBTMFmQAAA9cAZgISAAACCwYDAwgEAgIEgAAABwAAgCgAAAAAAAAAAFBmRWQAQAAgJxQGFP4UAZoHbQHjAAAAkwAAAAAAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQAcAAAABgAEAADAAgAfgF/IBQgGSAdICIgJiAzISIhkicU//8AAAAgAKAgEyAYIBwgIiAmIDIhIiGSJxP////h/8DhOuE34TXhMeEu4SPgN9/I2lsAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA0AogADAAEECQAAATAAAAADAAEECQABABYBMAADAAEECQACAAgBRgADAAEECQADABYBMAADAAEECQAEABYBMAADAAEECQAFABgBTgADAAEECQAGABQBZgADAAEECQAIACIBegADAAEECQALADoBnAADAAEECQANJToB1gADAAEECQAOAGgnEAADAAEECQAQABYBMAADAAEECQARAAgBRgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAAoARABlAGoAYQBWAHUAIABTAGEAbgBzAEIAbwBvAGsAVgBlAHIAcwBpAG8AbgAgADIALgAzADcARABlAGoAYQBWAHUAUwBhAG4AcwBEAGUAagBhAFYAdQAgAGYAbwBuAHQAcwAgAHQAZQBhAG0AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AEYAbwBuAHQAcwAgAGEAcgBlACAAKABjACkAIABCAGkAdABzAHQAcgBlAGEAbQAgACgAcwBlAGUAIABiAGUAbABvAHcAKQAuACAARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAC4AIABHAGwAeQBwAGgAcwAgAGkAbQBwAG8AcgB0AGUAZAAgAGYAcgBvAG0AIABBAHIAZQB2ACAAZgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAFQAYQB2AG0AagB1AG4AZwAgAEIAYQBoACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAAoACgBCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuACAAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAAaQBzAAoAYQAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbwBmACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnACAAYQAgAGMAbwBwAHkACgBvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkACAAYQBzAHMAbwBjAGkAYQB0AGUAZAAKAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUAIABhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAKAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsAAoAcAB1AGIAbABpAHMAaAAsACAAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvACAAdABoAGUACgBmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlACAAcwBoAGEAbABsAAoAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuACAAcABhAHIAdABpAGMAdQBsAGEAcgAKAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAKAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlACAARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMACgBhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAgAHQAaABlACAAdwBvAHIAZABzACAAIgBCAGkAdABzAHQAcgBlAGEAbQAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkAAoAIgBWAGUAcgBhACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzACAAbwByACAARgBvAG4AdAAKAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAAIgBCAGkAdABzAHQAcgBlAGEAbQAKAFYAZQByAGEAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0ACAAbgBvAAoAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5ACAAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsACAARQBYAFAAUgBFAFMAUwAKAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYAIABNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsAAoARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAgAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsAAoAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMACAAQgBJAFQAUwBUAFIARQBBAE0AIABPAFIAIABUAEgARQAgAEcATgBPAE0ARQAKAEYATwBVAE4ARABBAFQASQBPAE4AIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsACAASQBOAEMATABVAEQASQBOAEcACgBBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAgAEQAQQBNAEEARwBFAFMALAAKAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHACAARgBSAE8ATQAsACAATwBVAFQAIABPAEYACgBUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0AIABPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAKAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlAHMAIABvAGYAIABHAG4AbwBtAGUALAAgAHQAaABlACAARwBuAG8AbQBlAAoARgBvAHUAbgBkAGEAdABpAG8AbgAsACAAYQBuAGQAIABCAGkAdABzAHQAcgBlAGEAbQAgAEkAbgBjAC4ALAAgAHMAaABhAGwAbAAgAG4AbwB0ACAAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAKAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIAIABkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAgAGYAcgBvAG0AIAB0AGgAZQAgAEcAbgBvAG0AZQAgAEYAbwB1AG4AZABhAHQAaQBvAG4AIABvAHIAIABCAGkAdABzAHQAcgBlAGEAbQAKAEkAbgBjAC4ALAAgAHIAZQBzAHAAZQBjAHQAaQB2AGUAbAB5AC4AIABGAG8AcgAgAGYAdQByAHQAaABlAHIAIABpAG4AZgBvAHIAbQBhAHQAaQBvAG4ALAAgAGMAbwBuAHQAYQBjAHQAOgAgAGYAbwBuAHQAcwAgAGEAdAAgAGcAbgBvAG0AZQAgAGQAbwB0AAoAbwByAGcALgAgAAoACgBBAHIAZQB2ACAARgBvAG4AdABzACAAQwBvAHAAeQByAGkAZwBoAHQACgAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAKAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoACgBQAGUAcgBtAGkAcwBzAGkAbwBuACAAaQBzACAAaABlAHIAZQBiAHkAIABnAHIAYQBuAHQAZQBkACwAIABmAHIAZQBlACAAbwBmACAAYwBoAGEAcgBnAGUALAAgAHQAbwAgAGEAbgB5ACAAcABlAHIAcwBvAG4AIABvAGIAdABhAGkAbgBpAG4AZwAKAGEAIABjAG8AcAB5ACAAbwBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAGMAYwBvAG0AcABhAG4AeQBpAG4AZwAgAHQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAKAAiAEYAbwBuAHQAcwAiACkAIABhAG4AZAAKAGEAcwBzAG8AYwBpAGEAdABlAGQAIABkAG8AYwB1AG0AZQBuAHQAYQB0AGkAbwBuACAAZgBpAGwAZQBzACAAKAB0AGgAZQAgACIARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAiACkALAAgAHQAbwAgAHIAZQBwAHIAbwBkAHUAYwBlAAoAYQBuAGQAIABkAGkAcwB0AHIAaQBiAHUAdABlACAAdABoAGUAIABtAG8AZABpAGYAaQBjAGEAdABpAG8AbgBzACAAdABvACAAdABoAGUAIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwACgBpAG4AYwBsAHUAZABpAG4AZwAgAHcAaQB0AGgAbwB1AHQAIABsAGkAbQBpAHQAYQB0AGkAbwBuACAAdABoAGUAIAByAGkAZwBoAHQAcwAgAHQAbwAgAHUAcwBlACwAIABjAG8AcAB5ACwAIABtAGUAcgBnAGUALAAgAHAAdQBiAGwAaQBzAGgALAAKAGQAaQBzAHQAcgBpAGIAdQB0AGUALAAgAGEAbgBkAC8AbwByACAAcwBlAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABhAG4AZAAgAHQAbwAgAHAAZQByAG0AaQB0AAoAcABlAHIAcwBvAG4AcwAgAHQAbwAgAHcAaABvAG0AIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABmAHUAcgBuAGkAcwBoAGUAZAAgAHQAbwAgAGQAbwAgAHMAbwAsACAAcwB1AGIAagBlAGMAdAAgAHQAbwAKAHQAaABlACAAZgBvAGwAbABvAHcAaQBuAGcAIABjAG8AbgBkAGkAdABpAG8AbgBzADoACgAKAFQAaABlACAAYQBiAG8AdgBlACAAYwBvAHAAeQByAGkAZwBoAHQAIABhAG4AZAAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbgBvAHQAaQBjAGUAcwAgAGEAbgBkACAAdABoAGkAcwAgAHAAZQByAG0AaQBzAHMAaQBvAG4AIABuAG8AdABpAGMAZQAKAHMAaABhAGwAbAAgAGIAZQAgAGkAbgBjAGwAdQBkAGUAZAAgAGkAbgAgAGEAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUACgB0AHkAcABlAGYAYQBjAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAsACAAYQBsAHQAZQByAGUAZAAsACAAbwByACAAYQBkAGQAZQBkACAAdABvACwAIABhAG4AZAAgAGkAbgAKAHAAYQByAHQAaQBjAHUAbABhAHIAIAB0AGgAZQAgAGQAZQBzAGkAZwBuAHMAIABvAGYAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABpAG4AIAB0AGgAZQAgAEYAbwBuAHQAcwAgAG0AYQB5ACAAYgBlAAoAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABhAGQAZABpAHQAaQBvAG4AYQBsACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAbQBhAHkAIABiAGUAIABhAGQAZABlAGQAIAB0AG8AIAB0AGgAZQAKAEYAbwBuAHQAcwAsACAAbwBuAGwAeQAgAGkAZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQByAGUAIAByAGUAbgBhAG0AZQBkACAAdABvACAAbgBhAG0AZQBzACAAbgBvAHQAIABjAG8AbgB0AGEAaQBuAGkAbgBnACAAZQBpAHQAaABlAHIACgB0AGgAZQAgAHcAbwByAGQAcwAgACIAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIgAgAG8AcgAgAHQAaABlACAAdwBvAHIAZAAgACIAQQByAGUAdgAiAC4ACgAKAFQAaABpAHMAIABMAGkAYwBlAG4AcwBlACAAYgBlAGMAbwBtAGUAcwAgAG4AdQBsAGwAIABhAG4AZAAgAHYAbwBpAGQAIAB0AG8AIAB0AGgAZQAgAGUAeAB0AGUAbgB0ACAAYQBwAHAAbABpAGMAYQBiAGwAZQAgAHQAbwAgAEYAbwBuAHQAcwAKAG8AcgAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AGgAYQB0ACAAaABhAHMAIABiAGUAZQBuACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABpAHMAIABkAGkAcwB0AHIAaQBiAHUAdABlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgAAoAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAEEAcgBlAHYAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0AAoAbgBvACAAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5AAoAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsAAoARQBYAFAAUgBFAFMAUwAgAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYACgBNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsACAARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAKAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsACAAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMAAoAVABBAFYATQBKAE8ATgBHACAAQgBBAEgAIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsAAoASQBOAEMATABVAEQASQBOAEcAIABBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAKAEQAQQBNAEEARwBFAFMALAAgAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHAAoARgBSAE8ATQAsACAATwBVAFQAIABPAEYAIABUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0ACgBPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlACAAbwBmACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIABzAGgAYQBsAGwAIABuAG8AdAAKAGIAZQAgAHUAcwBlAGQAIABpAG4AIABhAGQAdgBlAHIAdABpAHMAaQBuAGcAIABvAHIAIABvAHQAaABlAHIAdwBpAHMAZQAgAHQAbwAgAHAAcgBvAG0AbwB0AGUAIAB0AGgAZQAgAHMAYQBsAGUALAAgAHUAcwBlACAAbwByACAAbwB0AGgAZQByAAoAZABlAGEAbABpAG4AZwBzACAAaQBuACAAdABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB3AGkAdABoAG8AdQB0ACAAcAByAGkAbwByACAAdwByAGkAdAB0AGUAbgAgAGEAdQB0AGgAbwByAGkAegBhAHQAaQBvAG4ACgBmAHIAbwBtACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAdABhAHYAbQBqAG8AbgBnACAAQAAgAGYAcgBlAGUACgAuACAAZgByAC4AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AC8AdwBpAGsAaQAvAGkAbgBkAGUAeAAuAHAAaABwAC8ATABpAGMAZQBuAHMAZQAAAAMAAAAAAAD/2ABaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAgAAv//AAMAAQAAAAwAAAAAAAAAAgADAAEBPwABAU0BVgABAVkBcAABAAAAAQAAAAoA4ADoAFAAPAwAB90AAAAAAoIAAARgAAAF1QAAAAAAAARgAAAAAAAAAAAAAAAAAAAEYAAAAAAAAAFoAAAEYAAAAFUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQ4AAAJ2AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABaAAABDgAAAFoAAABaAAABDgAAAAAAAAAAAAABDgAAAFoAAABaAAABDgAAAFoAAABaAAAAWgAAAXIAAABaAAAAWgAAAjgAAPuPAAAAPAAAAAAAAAAAACgAIAAyAAcABAA+AGYAjgC2AN4BGgE4AXQBkgGwAc4AAQAHAAkACgA8AD4AXABdAF4AAQAEAB4AQABvAVoABAAAAAAAAAADAV0AAAAoCXUAAAFcACgAKAmNAAEBWwAoAAAJlgAAAAQAAAAAAAAAAwFgAAAAKAl1AAABXwAoACgJjQABAV4AKAAACZYAAAAEAAAAAAAAAAMBYwAAACgJdQAAAWIAKAAoCY0AAQFhACgAAAlxAAAABAAAAAAAAAADAWYAAAAoCWYAAAFlACgAKAl+AAEBZAAoAAAJcQAAAAQAAAAAAAAABQFpAAAAKAlyAAABagAoACgJmAABAWgAKAAoCYoAAAFqACgAKAmYAAEBZwAoAAAJgwAAAAQAAAAAAAAAAgBdAAAAKAgAAAAAXQAoAAAIAAABAAQAAAAAAAAABQFtAAAAKAlyAAABagAoACgJmAABAWwAKAAoCYoAAAFqACgAKAmYAAEBawAoAAAJgwAAAAQAAAAAAAAAAgAeAAAAKAUCAAAAHgAoAAAFAgABAAQAAAAAAAAAAgBAAAAAKAQoAAAAQAAoAAAEKAABAAQAAAAAAAAAAgBvAAAAKAJWAAAAbwAoAAACVgABAAAAAgFaBdwBcAqgAAA='

export const DEJAVU_SANS_BOLD_B64 =
  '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AAAAAATNAGYCyQAAA6YBHwQrAMMGtACLBZEAoAgEAEIG+gB7AnMAwwOoALADqACkBC8AKQa0ANkDCgBtA1IAbwMKANEC7AAABZEAYgWRAOcFkQCiBZEAiQWRAFwFkQCeBZEAfwWRAIkFkQB9BZEAagMzAOUDMwCBBrQA2Qa0ANkGtADZBKQAjQgAAIcGMQAKBhkAvAXfAGYGpAC8BXcAvAV3ALwGkQBmBrIAvAL6ALwC+v+NBjMAvAUZALwH9gC8BrIAvAbNAGYF3QC8Bs0AZgYpALwFwwCTBXUACgZ/ALwGMQAKCNMAPQYrACcFy//sBc0AXAOoALAC7AAAA6gAiwa0AM8EAAAABAAAXgVmAFgFugCsBL4AWAW6AFwFbQBYA3sAJwW6AFwFsgCsAr4ArAK+/7wFUgCsAr4ArAhWAKoFsgCsBX8AWAW6AKwFugBcA/IArATDAGoD0wAbBbIAoAU3AB8HZABIBSkAHwU3ABkEqABcBbIBAALsAQQFsgEABrQA2QLJAAADpgEfBZEArgWRAH0FFwBKBZEAGQLsAQQEAAAOBAAAxQgAARsEgwCeBSsAnga0ANkDUgBvCAABGwQAAMUEAACyBrQA2QOBAG0DgQBaBAABbQXjAK4FFwCBAwoA0QQAAQYDgQB7BIMAdQUrAMEISABkCEgAZAhIAGgEpACNBjEACgYxAAoGMQAKBjEACgYxAAoGMQAKCK4AAAXfAGYFdwC8BXcAvAV3ALwFdwC8AvoAFgL6ALwC+gADAvoAQQa0ACEGsgC8Bs0AZgbNAGYGzQBmBs0AZgbNAGYGtAEABs0ALQZ/ALwGfwC8Bn8AvAZ/ALwFy//sBecAvAXBAKwFZgBYBWYAWAVmAFgFZgBYBWYAWAVmAFgIYgBYBL4AWAVtAFgFbQBYBW0AWAVtAFgCvv/VAr4ArAK+/+UCvgAjBX8AWAWyAKwFfwBYBX8AWAV/AFgFfwBYBX8AWAa0ANkFfwBOBbIAoAWyAKAFsgCgBbIAoAU3ABkFugCsBTcAGQYxAAoFZgBYBjEACgVmAFgGMQAKBWYAWAXfAGYEvgBYBd8AZgS+AFgF3wBmBL4AWAXfAGYEvgBYBqQAvAW6AFwGtAAhBboAXAV3ALwFbQBYBXcAvAVtAFgFdwC8BW0AWAV3ALwFbQBYBXcAvAVtAFgGkQBmBboAXAaRAGYFugBcBpEAZgW6AFwGkQBmBboAXAayALwFsv/tB8oAvAZSAKYC+gAgAr4AAwL6AEECvgAkAvoALAK+AA8C+gC8Ar4ArAL6ALwCvgCsBfQAvAV8AKwC+v+NAr7/vAYzALwFUgCsBVIArAUZALwCvgCsBRkAvAK+AJEFGQC8A9YArAUZALwEdACsBSP/pAL4/9sGsgC8BbIArAayALwFsgCsBrIAvAWyAKwH3QBpBrIArAWyAKwGzQBmBX8AWAbNAGYFfwBYBs0AZgV/AFgJVgBmCMEAWAYpALwD8gCsBikAvAPyAJEGKQC8A/IArAXDAJMEwwBqBcMAkwTDAGoFwwCTBMMAagXDAJMEwwBqBXUACgPTABsFdQAKA9MAGwV1AAoD0wAbBn8AvAWyAKAGfwC8BbIAoAZ/ALwFsgCgBn8AvAWyAKAGfwC8BbIAoAZ/ALwFsgCgCNMAPQdkAEgFy//sBTcAGQXL/+wFzQBcBKgAXAXNAFwEqABcBc0AXASoAFwDewAnAr7/vAMKAIEEAACHBAAAhwQAALAEAADjBAABVgQAAKQEAADBAAD9SwAA/IUAAP3UAAD9YgQAAG4IAABuAwoA0wMKAIEFQgDTBUIAvAUdAScIAACiAhwAKAOTACgBVv5oA4EAOAgAAScGtAB1BrQBMwa0AO0AAP1t/MX9bfyk/LL8h/yH/LD9d/ygAAAAAQAAB23+HQAAECH3cvkyD80AAQAAAAAAAAAAAAAAAAAAAV4AAQSVArwABQAABTMFmQAAAR4FMwWZAAAD1wBmAhIAAAILCAMDBgQCAgSAAAAHAACAKAAAAAAAAAAAUGZFZAAgACAnFAYU/hQBmgdtAeMAAACTAAAAAAAAAAAAAgAAAAMAAAAUAAMAAQAAABQABABwAAAAGAAQAAMACAB+AX8gFCAZIB0gIiAmIDMhIiGSJxT//wAAACAAoCATIBggHCAiICYgMiEiIZInE////+H/wOE64TfhNeEx4S7hI+A338jaSAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADQCiAAMAAQQJAAABMAAAAAMAAQQJAAEAFgEwAAMAAQQJAAIACAFGAAMAAQQJAAMAIAFOAAMAAQQJAAQAIAFOAAMAAQQJAAUAGAFuAAMAAQQJAAYAHgGGAAMAAQQJAAgAIgGkAAMAAQQJAAsAOgHGAAMAAQQJAA0lOgIAAAMAAQQJAA4AaCc6AAMAAQQJABAAFgEwAAMAAQQJABEACAFGAEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAAzACAAYgB5ACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4ACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAANgAgAGIAeQAgAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4ACgBEAGUAagBhAFYAdQAgAGMAaABhAG4AZwBlAHMAIABhAHIAZQAgAGkAbgAgAHAAdQBiAGwAaQBjACAAZABvAG0AYQBpAG4ACgBEAGUAagBhAFYAdQAgAFMAYQBuAHMAQgBvAGwAZABEAGUAagBhAFYAdQAgAFMAYQBuAHMAIABCAG8AbABkAFYAZQByAHMAaQBvAG4AIAAyAC4AMwA3AEQAZQBqAGEAVgB1AFMAYQBuAHMALQBCAG8AbABkAEQAZQBqAGEAVgB1ACAAZgBvAG4AdABzACAAdABlAGEAbQBoAHQAdABwADoALwAvAGQAZQBqAGEAdgB1AC4AcwBvAHUAcgBjAGUAZgBvAHIAZwBlAC4AbgBlAHQARgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAEIAaQB0AHMAdAByAGUAYQBtACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAC4AIABEAGUAagBhAFYAdQAgAGMAaABhAG4AZwBlAHMAIABhAHIAZQAgAGkAbgAgAHAAdQBiAGwAaQBjACAAZABvAG0AYQBpAG4ALgAgAEcAbAB5AHAAaABzACAAaQBtAHAAbwByAHQAZQBkACAAZgByAG8AbQAgAEEAcgBlAHYAIABmAG8AbgB0AHMAIABhAHIAZQAgACgAYwApACAAVABhAHYAbQBqAHUAbgBnACAAQgBhAGgAIAAoAHMAZQBlACAAYgBlAGwAbwB3ACkACgAKAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAEYAbwBuAHQAcwAgAEMAbwBwAHkAcgBpAGcAaAB0AAoALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ACgAKAEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAAzACAAYgB5ACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4AIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABpAHMACgBhACAAdAByAGEAZABlAG0AYQByAGsAIABvAGYAIABCAGkAdABzAHQAcgBlAGEAbQAsACAASQBuAGMALgAKAAoAUABlAHIAbQBpAHMAcwBpAG8AbgAgAGkAcwAgAGgAZQByAGUAYgB5ACAAZwByAGEAbgB0AGUAZAAsACAAZgByAGUAZQAgAG8AZgAgAGMAaABhAHIAZwBlACwAIAB0AG8AIABhAG4AeQAgAHAAZQByAHMAbwBuACAAbwBiAHQAYQBpAG4AaQBuAGcAIABhACAAYwBvAHAAeQAKAG8AZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQBjAGMAbwBtAHAAYQBuAHkAaQBuAGcAIAB0AGgAaQBzACAAbABpAGMAZQBuAHMAZQAgACgAIgBGAG8AbgB0AHMAIgApACAAYQBuAGQAIABhAHMAcwBvAGMAaQBhAHQAZQBkAAoAZABvAGMAdQBtAGUAbgB0AGEAdABpAG8AbgAgAGYAaQBsAGUAcwAgACgAdABoAGUAIAAiAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIgApACwAIAB0AG8AIAByAGUAcAByAG8AZAB1AGMAZQAgAGEAbgBkACAAZABpAHMAdAByAGkAYgB1AHQAZQAgAHQAaABlAAoARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsACAAaQBuAGMAbAB1AGQAaQBuAGcAIAB3AGkAdABoAG8AdQB0ACAAbABpAG0AaQB0AGEAdABpAG8AbgAgAHQAaABlACAAcgBpAGcAaAB0AHMAIAB0AG8AIAB1AHMAZQAsACAAYwBvAHAAeQAsACAAbQBlAHIAZwBlACwACgBwAHUAYgBsAGkAcwBoACwAIABkAGkAcwB0AHIAaQBiAHUAdABlACwAIABhAG4AZAAvAG8AcgAgAHMAZQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsACAAYQBuAGQAIAB0AG8AIABwAGUAcgBtAGkAdAAKAHAAZQByAHMAbwBuAHMAIAB0AG8AIAB3AGgAbwBtACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAaQBzACAAZgB1AHIAbgBpAHMAaABlAGQAIAB0AG8AIABkAG8AIABzAG8ALAAgAHMAdQBiAGoAZQBjAHQAIAB0AG8AIAB0AGgAZQAKAGYAbwBsAGwAbwB3AGkAbgBnACAAYwBvAG4AZABpAHQAaQBvAG4AcwA6AAoACgBUAGgAZQAgAGEAYgBvAHYAZQAgAGMAbwBwAHkAcgBpAGcAaAB0ACAAYQBuAGQAIAB0AHIAYQBkAGUAbQBhAHIAawAgAG4AbwB0AGkAYwBlAHMAIABhAG4AZAAgAHQAaABpAHMAIABwAGUAcgBtAGkAcwBzAGkAbwBuACAAbgBvAHQAaQBjAGUAIABzAGgAYQBsAGwACgBiAGUAIABpAG4AYwBsAHUAZABlAGQAIABpAG4AIABhAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMALgAKAAoAVABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQALAAgAGEAbAB0AGUAcgBlAGQALAAgAG8AcgAgAGEAZABkAGUAZAAgAHQAbwAsACAAYQBuAGQAIABpAG4AIABwAGEAcgB0AGkAYwB1AGwAYQByAAoAdABoAGUAIABkAGUAcwBpAGcAbgBzACAAbwBmACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAaQBuACAAdABoAGUAIABGAG8AbgB0AHMAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkAAoAYQBkAGQAaQB0AGkAbwBuAGEAbAAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAG0AYQB5ACAAYgBlACAAYQBkAGQAZQBkACAAdABvACAAdABoAGUAIABGAG8AbgB0AHMALAAgAG8AbgBsAHkAIABpAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAKAGEAcgBlACAAcgBlAG4AYQBtAGUAZAAgAHQAbwAgAG4AYQBtAGUAcwAgAG4AbwB0ACAAYwBvAG4AdABhAGkAbgBpAG4AZwAgAGUAaQB0AGgAZQByACAAdABoAGUAIAB3AG8AcgBkAHMAIAAiAEIAaQB0AHMAdAByAGUAYQBtACIAIABvAHIAIAB0AGgAZQAgAHcAbwByAGQACgAiAFYAZQByAGEAIgAuAAoACgBUAGgAaQBzACAATABpAGMAZQBuAHMAZQAgAGIAZQBjAG8AbQBlAHMAIABuAHUAbABsACAAYQBuAGQAIAB2AG8AaQBkACAAdABvACAAdABoAGUAIABlAHgAdABlAG4AdAAgAGEAcABwAGwAaQBjAGEAYgBsAGUAIAB0AG8AIABGAG8AbgB0AHMAIABvAHIAIABGAG8AbgB0AAoAUwBvAGYAdAB3AGEAcgBlACAAdABoAGEAdAAgAGgAYQBzACAAYgBlAGUAbgAgAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkACAAaQBzACAAZABpAHMAdAByAGkAYgB1AHQAZQBkACAAdQBuAGQAZQByACAAdABoAGUAIAAiAEIAaQB0AHMAdAByAGUAYQBtAAoAVgBlAHIAYQAiACAAbgBhAG0AZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGEAcwAgAHAAYQByAHQAIABvAGYAIABhACAAbABhAHIAZwBlAHIAIABzAG8AZgB0AHcAYQByAGUAIABwAGEAYwBrAGEAZwBlACAAYgB1AHQAIABuAG8ACgBjAG8AcAB5ACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABiAHkAIABpAHQAcwBlAGwAZgAuAAoACgBUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABJAFMAIABQAFIATwBWAEkARABFAEQAIAAiAEEAUwAgAEkAUwAiACwAIABXAEkAVABIAE8AVQBUACAAVwBBAFIAUgBBAE4AVABZACAATwBGACAAQQBOAFkAIABLAEkATgBEACwAIABFAFgAUABSAEUAUwBTAAoATwBSACAASQBNAFAATABJAEUARAAsACAASQBOAEMATABVAEQASQBOAEcAIABCAFUAVAAgAE4ATwBUACAATABJAE0ASQBUAEUARAAgAFQATwAgAEEATgBZACAAVwBBAFIAUgBBAE4AVABJAEUAUwAgAE8ARgAgAE0ARQBSAEMASABBAE4AVABBAEIASQBMAEkAVABZACwACgBGAEkAVABOAEUAUwBTACAARgBPAFIAIABBACAAUABBAFIAVABJAEMAVQBMAEEAUgAgAFAAVQBSAFAATwBTAEUAIABBAE4ARAAgAE4ATwBOAEkATgBGAFIASQBOAEcARQBNAEUATgBUACAATwBGACAAQwBPAFAAWQBSAEkARwBIAFQALAAgAFAAQQBUAEUATgBUACwACgBUAFIAQQBEAEUATQBBAFIASwAsACAATwBSACAATwBUAEgARQBSACAAUgBJAEcASABUAC4AIABJAE4AIABOAE8AIABFAFYARQBOAFQAIABTAEgAQQBMAEwAIABCAEkAVABTAFQAUgBFAEEATQAgAE8AUgAgAFQASABFACAARwBOAE8ATQBFAAoARgBPAFUATgBEAEEAVABJAE8ATgAgAEIARQAgAEwASQBBAEIATABFACAARgBPAFIAIABBAE4AWQAgAEMATABBAEkATQAsACAARABBAE0AQQBHAEUAUwAgAE8AUgAgAE8AVABIAEUAUgAgAEwASQBBAEIASQBMAEkAVABZACwAIABJAE4AQwBMAFUARABJAE4ARwAKAEEATgBZACAARwBFAE4ARQBSAEEATAAsACAAUwBQAEUAQwBJAEEATAAsACAASQBOAEQASQBSAEUAQwBUACwAIABJAE4AQwBJAEQARQBOAFQAQQBMACwAIABPAFIAIABDAE8ATgBTAEUAUQBVAEUATgBUAEkAQQBMACAARABBAE0AQQBHAEUAUwAsAAoAVwBIAEUAVABIAEUAUgAgAEkATgAgAEEATgAgAEEAQwBUAEkATwBOACAATwBGACAAQwBPAE4AVABSAEEAQwBUACwAIABUAE8AUgBUACAATwBSACAATwBUAEgARQBSAFcASQBTAEUALAAgAEEAUgBJAFMASQBOAEcAIABGAFIATwBNACwAIABPAFUAVAAgAE8ARgAKAFQASABFACAAVQBTAEUAIABPAFIAIABJAE4AQQBCAEkATABJAFQAWQAgAFQATwAgAFUAUwBFACAAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAATwBSACAARgBSAE8ATQAgAE8AVABIAEUAUgAgAEQARQBBAEwASQBOAEcAUwAgAEkATgAgAFQASABFAAoARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAuAAoACgBFAHgAYwBlAHAAdAAgAGEAcwAgAGMAbwBuAHQAYQBpAG4AZQBkACAAaQBuACAAdABoAGkAcwAgAG4AbwB0AGkAYwBlACwAIAB0AGgAZQAgAG4AYQBtAGUAcwAgAG8AZgAgAEcAbgBvAG0AZQAsACAAdABoAGUAIABHAG4AbwBtAGUACgBGAG8AdQBuAGQAYQB0AGkAbwBuACwAIABhAG4AZAAgAEIAaQB0AHMAdAByAGUAYQBtACAASQBuAGMALgAsACAAcwBoAGEAbABsACAAbgBvAHQAIABiAGUAIAB1AHMAZQBkACAAaQBuACAAYQBkAHYAZQByAHQAaQBzAGkAbgBnACAAbwByAAoAbwB0AGgAZQByAHcAaQBzAGUAIAB0AG8AIABwAHIAbwBtAG8AdABlACAAdABoAGUAIABzAGEAbABlACwAIAB1AHMAZQAgAG8AcgAgAG8AdABoAGUAcgAgAGQAZQBhAGwAaQBuAGcAcwAgAGkAbgAgAHQAaABpAHMAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlAAoAdwBpAHQAaABvAHUAdAAgAHAAcgBpAG8AcgAgAHcAcgBpAHQAdABlAG4AIABhAHUAdABoAG8AcgBpAHoAYQB0AGkAbwBuACAAZgByAG8AbQAgAHQAaABlACAARwBuAG8AbQBlACAARgBvAHUAbgBkAGEAdABpAG8AbgAgAG8AcgAgAEIAaQB0AHMAdAByAGUAYQBtAAoASQBuAGMALgAsACAAcgBlAHMAcABlAGMAdABpAHYAZQBsAHkALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAZgBvAG4AdABzACAAYQB0ACAAZwBuAG8AbQBlACAAZABvAHQACgBvAHIAZwAuACAACgAKAEEAcgBlAHYAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAANgAgAGIAeQAgAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoAC4AIABBAGwAbAAgAFIAaQBnAGgAdABzACAAUgBlAHMAZQByAHYAZQBkAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnAAoAYQAgAGMAbwBwAHkAIABvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkAAoAYQBzAHMAbwBjAGkAYQB0AGUAZAAgAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUACgBhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAgAG0AbwBkAGkAZgBpAGMAYQB0AGkAbwBuAHMAIAB0AG8AIAB0AGgAZQAgAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAKAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsACAAcAB1AGIAbABpAHMAaAAsAAoAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvAAoAdABoAGUAIABmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlAAoAcwBoAGEAbABsACAAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuAAoAcABhAHIAdABpAGMAdQBsAGEAcgAgAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUACgBtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlAAoARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAKAHQAaABlACAAdwBvAHIAZABzACAAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkACAAIgBBAHIAZQB2ACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzAAoAbwByACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAACgAiAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoACAAQQByAGUAdgAiACAAbgBhAG0AZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGEAcwAgAHAAYQByAHQAIABvAGYAIABhACAAbABhAHIAZwBlAHIAIABzAG8AZgB0AHcAYQByAGUAIABwAGEAYwBrAGEAZwBlACAAYgB1AHQACgBuAG8AIABjAG8AcAB5ACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdAB5AHAAZQBmAGEAYwBlAHMAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABiAHkACgBpAHQAcwBlAGwAZgAuAAoACgBUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABJAFMAIABQAFIATwBWAEkARABFAEQAIAAiAEEAUwAgAEkAUwAiACwAIABXAEkAVABIAE8AVQBUACAAVwBBAFIAUgBBAE4AVABZACAATwBGACAAQQBOAFkAIABLAEkATgBEACwACgBFAFgAUABSAEUAUwBTACAATwBSACAASQBNAFAATABJAEUARAAsACAASQBOAEMATABVAEQASQBOAEcAIABCAFUAVAAgAE4ATwBUACAATABJAE0ASQBUAEUARAAgAFQATwAgAEEATgBZACAAVwBBAFIAUgBBAE4AVABJAEUAUwAgAE8ARgAKAE0ARQBSAEMASABBAE4AVABBAEIASQBMAEkAVABZACwAIABGAEkAVABOAEUAUwBTACAARgBPAFIAIABBACAAUABBAFIAVABJAEMAVQBMAEEAUgAgAFAAVQBSAFAATwBTAEUAIABBAE4ARAAgAE4ATwBOAEkATgBGAFIASQBOAEcARQBNAEUATgBUAAoATwBGACAAQwBPAFAAWQBSAEkARwBIAFQALAAgAFAAQQBUAEUATgBUACwAIABUAFIAQQBEAEUATQBBAFIASwAsACAATwBSACAATwBUAEgARQBSACAAUgBJAEcASABUAC4AIABJAE4AIABOAE8AIABFAFYARQBOAFQAIABTAEgAQQBMAEwACgBUAEEAVgBNAEoATwBOAEcAIABCAEEASAAgAEIARQAgAEwASQBBAEIATABFACAARgBPAFIAIABBAE4AWQAgAEMATABBAEkATQAsACAARABBAE0AQQBHAEUAUwAgAE8AUgAgAE8AVABIAEUAUgAgAEwASQBBAEIASQBMAEkAVABZACwACgBJAE4AQwBMAFUARABJAE4ARwAgAEEATgBZACAARwBFAE4ARQBSAEEATAAsACAAUwBQAEUAQwBJAEEATAAsACAASQBOAEQASQBSAEUAQwBUACwAIABJAE4AQwBJAEQARQBOAFQAQQBMACwAIABPAFIAIABDAE8ATgBTAEUAUQBVAEUATgBUAEkAQQBMAAoARABBAE0AQQBHAEUAUwAsACAAVwBIAEUAVABIAEUAUgAgAEkATgAgAEEATgAgAEEAQwBUAEkATwBOACAATwBGACAAQwBPAE4AVABSAEEAQwBUACwAIABUAE8AUgBUACAATwBSACAATwBUAEgARQBSAFcASQBTAEUALAAgAEEAUgBJAFMASQBOAEcACgBGAFIATwBNACwAIABPAFUAVAAgAE8ARgAgAFQASABFACAAVQBTAEUAIABPAFIAIABJAE4AQQBCAEkATABJAFQAWQAgAFQATwAgAFUAUwBFACAAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAATwBSACAARgBSAE8ATQAKAE8AVABIAEUAUgAgAEQARQBBAEwASQBOAEcAUwAgAEkATgAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAuAAoACgBFAHgAYwBlAHAAdAAgAGEAcwAgAGMAbwBuAHQAYQBpAG4AZQBkACAAaQBuACAAdABoAGkAcwAgAG4AbwB0AGkAYwBlACwAIAB0AGgAZQAgAG4AYQBtAGUAIABvAGYAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAHMAaABhAGwAbAAgAG4AbwB0AAoAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAgAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIACgBkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAKAGYAcgBvAG0AIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAARgBvAHIAIABmAHUAcgB0AGgAZQByACAAaQBuAGYAbwByAG0AYQB0AGkAbwBuACwAIABjAG8AbgB0AGEAYwB0ADoAIAB0AGEAdgBtAGoAbwBuAGcAIABAACAAZgByAGUAZQAKAC4AIABmAHIALgBoAHQAdABwADoALwAvAGQAZQBqAGEAdgB1AC4AcwBvAHUAcgBjAGUAZgBvAHIAZwBlAC4AbgBlAHQALwB3AGkAawBpAC8AaQBuAGQAZQB4AC4AcABoAHAALwBMAGkAYwBlAG4AcwBlAAMAAAAAAAD/2ABaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAgAAv//AAMAAQAAAAwAAAAAAAAAAgADAAEBPwABAU0BVgABAVkBXAABAAA='

export const DEJAVU_SANS_OBLIQUE_B64 =
  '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BHUANwbnADcF/AA3BkwAUgTTADcGTABUBY8ANwUUAAwE4wBYBdsAdwV5AKAH6QDFBXv/qATjAIEFe//TAx8AUgKyAK4DH/+yBrQA2QQA/+wEAAGFBOcAVAUUAEoEZgBeBRQAXgTsAF4C0QCLBRQAQgUSAEgCOQBIAjn/GQSiAEgCOQBIB8sASAUSAEgE5QBeBRT/+gUUAF4DSgBIBCsAFwMjAIMFEgB1BLwAkwaLAK4EvP/LBLz/zQQz//oFFwD4ArIBBAUXAA4GtADZAosAAAM1AK4FFwCYBRcAMQUXAF4FFwBcArIBBAQAABkEAAF5CAABGwPFAFIE8AB/BrQA2QLjAFwIAAEbBAABfQQAAMMGtADZAzUASgM1ACEEAAIEBRf/5QUXAKACiwDpBAAAZAM1AIcDxQBSBPAAfwfBAIcHwQCHB8EAIQQ/AEwFef+TBXn/kwV5/5MFef+TBXn/kwV5/5MHy/+kBZYAVgUOADcFDgA3BQ4ANwUOADcCXAA3AlwANwJcADcCXAA3BjMAAAX8ADcGTABSBkwAUgZMAFIGTABSBkwAUga0ARkGTP+6BdsAdwXbAHcF2wB3BdsAdwTjAIEE3QA3BQoAYATnAFQE5wBUBOcAVATnAFQE5wBUBOcAVAf2AFQEZgBeBOwAXgTsAF4E7ABeBOwAXgI5AEgCOQBIAjkASAI5AEgE5QBcBRIASATlAF4E5QBeBOUAXgTlAF4E5QBeBrQA2QTl/+MFEgB1BRIAdQUSAHUFEgB1BLz/zQUU//oEvP/NBXn/kwTnAFQFef+TBOcAVAV5/5ME5wBUBZYAVgRmAF4FlgBWBGYAXgWWAFYEZgBeBZYAVgRmAF4GKQA3BRQAXgYzAAAFFABeBQ4ANwTsAF4FDgA3BOwAXgUOADcE7ABeBQ4ANwTsAF4FDgA3BOwAXgYzAFwFFABCBjMAXAUUAEIGMwBcBRQAQgYzAFwFFABCBgQANwUSAEgHVADgBY8AXgJcADcCOQBIAlwANwI5AEgCXAA3AjkASAJc//ICOf/wAlwANwI5AEgEuAA3BHIASAJc/rACOf8ZBT8ANwSiAEgEogBNBHUANwI5AEgEdQA3AjkAKAR1ADcCOQBIBHUANwI5AEgEf//XAkwAIwX8ADcFEgBIBfwANwUSAEgF/AA3BRIASAaCAJkF/ABeBRIASAZMAFIE5QBeBkwAUgTlAF4GTABSBOUAXgiPAF4IOQBeBY8ANwNKAEgFjwA3A0oAKAWPADcDSgBIBRQADAQrABcFFAAMBCsAFwUUAAwEKwAXBRQADAQrABcE4wBYAyMAfwTjAFgDIwCDBOMAagMjACAF2wB3BRIAdQXbAHcFEgB1BdsAdwUSAHUF2wB3BRIAdQXbAHcFEgB1BdsAdwUSAHUH6QDFBosArgTjAIEEvP/NBOMAgQV7/9MEM//6BXv/0wQz//oFe//TBDP/+gLRAIsCOf8ZAosAfgQAAVIEAAGaBAABmgQAAawEAADJBAABUAQAAYEAAP6lAAD+fQAA/UsEAABWCAAAVgKLAQwCiwEUBCUBDAQlARQEuAEzCAAAhQHRAAQC/QAEAVb95wM1AFQIAAEnBrQAdQa0ATMGtADtAAD+BP1v/gT9TP3R/VL9kf2F/jH9zwAAAAEAAAdt/h0AAA2F9+D5uQ1GAGQAEwAAAAAAAAAAAAAAAAFdAAEEDgGQAAUAAAUzBZkANgEeBTMFmf9FA9cAZgISAAACCwYDAwMECwIEgAAABwAAgCgAAAAAAAAAAFBmRWQAAQAgJxQGFP4UAZoHbQHjAAAAkwAAAAAAAAAAAAMAAAADAAAAHAAAAAoAAACMAAMAAQAAABwABABwAAAAGAAQAAMACAB+AX8gFCAZIB0gIiAmIDMhIiGSJxT//wAAACAAoCATIBggHCAiICYgMiEiIZInE////+H/wOE54TbhNOEw4S3hIuA238faRwABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAJQAAAAAAAAACwAAACAAAAB+AAAAAQAAAKAAAAF/AAAAYAAAIBMAACAUAAABTAAAIBgAACAZAAABTgAAIBwAACAdAAABUAAAICIAACAiAAABUgAAICYAACAmAAABUwAAIDIAACAzAAABVAAAISIAACEiAAABWAAAIZIAACGSAAABWQAAJxMAACcUAAABWgAAAA0AogADAAEECQAAATAAAAADAAEECQABABYBMAADAAEECQACAA4BRgADAAEECQADACYBVAADAAEECQAEACYBVAADAAEECQAFABgBegADAAEECQAGACQBkgADAAEECQAIACIBtgADAAEECQALADoB2AADAAEECQANJToCEgADAAEECQAOAGgnTAADAAEECQAQABYBMAADAAEECQARAA4BRgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAAoARABlAGoAYQBWAHUAIABTAGEAbgBzAE8AYgBsAGkAcQB1AGUARABlAGoAYQBWAHUAIABTAGEAbgBzACAATwBiAGwAaQBxAHUAZQBWAGUAcgBzAGkAbwBuACAAMgAuADMANQBEAGUAagBhAFYAdQBTAGEAbgBzAC0ATwBiAGwAaQBxAHUAZQBEAGUAagBhAFYAdQAgAGYAbwBuAHQAcwAgAHQAZQBhAG0AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AEYAbwBuAHQAcwAgAGEAcgBlACAAKABjACkAIABCAGkAdABzAHQAcgBlAGEAbQAgACgAcwBlAGUAIABiAGUAbABvAHcAKQAuACAARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAC4AIABHAGwAeQBwAGgAcwAgAGkAbQBwAG8AcgB0AGUAZAAgAGYAcgBvAG0AIABBAHIAZQB2ACAAZgBvAG4AdABzACAAYQByAGUAIAAoAGMAKQAgAFQAYQB2AG0AagB1AG4AZwAgAEIAYQBoACAAKABzAGUAZQAgAGIAZQBsAG8AdwApAAoACgBCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0AHMAIABDAG8AcAB5AHIAaQBnAGgAdAAKAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAAoACgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuACAAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAAaQBzAAoAYQAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbwBmACAAQgBpAHQAcwB0AHIAZQBhAG0ALAAgAEkAbgBjAC4ACgAKAFAAZQByAG0AaQBzAHMAaQBvAG4AIABpAHMAIABoAGUAcgBlAGIAeQAgAGcAcgBhAG4AdABlAGQALAAgAGYAcgBlAGUAIABvAGYAIABjAGgAYQByAGcAZQAsACAAdABvACAAYQBuAHkAIABwAGUAcgBzAG8AbgAgAG8AYgB0AGEAaQBuAGkAbgBnACAAYQAgAGMAbwBwAHkACgBvAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAYwBjAG8AbQBwAGEAbgB5AGkAbgBnACAAdABoAGkAcwAgAGwAaQBjAGUAbgBzAGUAIAAoACIARgBvAG4AdABzACIAKQAgAGEAbgBkACAAYQBzAHMAbwBjAGkAYQB0AGUAZAAKAGQAbwBjAHUAbQBlAG4AdABhAHQAaQBvAG4AIABmAGkAbABlAHMAIAAoAHQAaABlACAAIgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACIAKQAsACAAdABvACAAcgBlAHAAcgBvAGQAdQBjAGUAIABhAG4AZAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAIAB0AGgAZQAKAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGkAbgBjAGwAdQBkAGkAbgBnACAAdwBpAHQAaABvAHUAdAAgAGwAaQBtAGkAdABhAHQAaQBvAG4AIAB0AGgAZQAgAHIAaQBnAGgAdABzACAAdABvACAAdQBzAGUALAAgAGMAbwBwAHkALAAgAG0AZQByAGcAZQAsAAoAcAB1AGIAbABpAHMAaAAsACAAZABpAHMAdAByAGkAYgB1AHQAZQAsACAAYQBuAGQALwBvAHIAIABzAGUAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUALAAgAGEAbgBkACAAdABvACAAcABlAHIAbQBpAHQACgBwAGUAcgBzAG8AbgBzACAAdABvACAAdwBoAG8AbQAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAGkAcwAgAGYAdQByAG4AaQBzAGgAZQBkACAAdABvACAAZABvACAAcwBvACwAIABzAHUAYgBqAGUAYwB0ACAAdABvACAAdABoAGUACgBmAG8AbABsAG8AdwBpAG4AZwAgAGMAbwBuAGQAaQB0AGkAbwBuAHMAOgAKAAoAVABoAGUAIABhAGIAbwB2AGUAIABjAG8AcAB5AHIAaQBnAGgAdAAgAGEAbgBkACAAdAByAGEAZABlAG0AYQByAGsAIABuAG8AdABpAGMAZQBzACAAYQBuAGQAIAB0AGgAaQBzACAAcABlAHIAbQBpAHMAcwBpAG8AbgAgAG4AbwB0AGkAYwBlACAAcwBoAGEAbABsAAoAYgBlACAAaQBuAGMAbAB1AGQAZQBkACAAaQBuACAAYQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzAC4ACgAKAFQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACwAIABhAGwAdABlAHIAZQBkACwAIABvAHIAIABhAGQAZABlAGQAIAB0AG8ALAAgAGEAbgBkACAAaQBuACAAcABhAHIAdABpAGMAdQBsAGEAcgAKAHQAaABlACAAZABlAHMAaQBnAG4AcwAgAG8AZgAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAGkAbgAgAHQAaABlACAARgBvAG4AdABzACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAKAGEAZABkAGkAdABpAG8AbgBhAGwAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABtAGEAeQAgAGIAZQAgAGEAZABkAGUAZAAgAHQAbwAgAHQAaABlACAARgBvAG4AdABzACwAIABvAG4AbAB5ACAAaQBmACAAdABoAGUAIABmAG8AbgB0AHMACgBhAHIAZQAgAHIAZQBuAGEAbQBlAGQAIAB0AG8AIABuAGEAbQBlAHMAIABuAG8AdAAgAGMAbwBuAHQAYQBpAG4AaQBuAGcAIABlAGkAdABoAGUAcgAgAHQAaABlACAAdwBvAHIAZABzACAAIgBCAGkAdABzAHQAcgBlAGEAbQAiACAAbwByACAAdABoAGUAIAB3AG8AcgBkAAoAIgBWAGUAcgBhACIALgAKAAoAVABoAGkAcwAgAEwAaQBjAGUAbgBzAGUAIABiAGUAYwBvAG0AZQBzACAAbgB1AGwAbAAgAGEAbgBkACAAdgBvAGkAZAAgAHQAbwAgAHQAaABlACAAZQB4AHQAZQBuAHQAIABhAHAAcABsAGkAYwBhAGIAbABlACAAdABvACAARgBvAG4AdABzACAAbwByACAARgBvAG4AdAAKAFMAbwBmAHQAdwBhAHIAZQAgAHQAaABhAHQAIABoAGEAcwAgAGIAZQBlAG4AIABtAG8AZABpAGYAaQBlAGQAIABhAG4AZAAgAGkAcwAgAGQAaQBzAHQAcgBpAGIAdQB0AGUAZAAgAHUAbgBkAGUAcgAgAHQAaABlACAAIgBCAGkAdABzAHQAcgBlAGEAbQAKAFYAZQByAGEAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0ACAAbgBvAAoAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5ACAAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsACAARQBYAFAAUgBFAFMAUwAKAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYAIABNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsAAoARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAgAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsAAoAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMACAAQgBJAFQAUwBUAFIARQBBAE0AIABPAFIAIABUAEgARQAgAEcATgBPAE0ARQAKAEYATwBVAE4ARABBAFQASQBPAE4AIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsACAASQBOAEMATABVAEQASQBOAEcACgBBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAgAEQAQQBNAEEARwBFAFMALAAKAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHACAARgBSAE8ATQAsACAATwBVAFQAIABPAEYACgBUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0AIABPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAKAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlAHMAIABvAGYAIABHAG4AbwBtAGUALAAgAHQAaABlACAARwBuAG8AbQBlAAoARgBvAHUAbgBkAGEAdABpAG8AbgAsACAAYQBuAGQAIABCAGkAdABzAHQAcgBlAGEAbQAgAEkAbgBjAC4ALAAgAHMAaABhAGwAbAAgAG4AbwB0ACAAYgBlACAAdQBzAGUAZAAgAGkAbgAgAGEAZAB2AGUAcgB0AGkAcwBpAG4AZwAgAG8AcgAKAG8AdABoAGUAcgB3AGkAcwBlACAAdABvACAAcAByAG8AbQBvAHQAZQAgAHQAaABlACAAcwBhAGwAZQAsACAAdQBzAGUAIABvAHIAIABvAHQAaABlAHIAIABkAGUAYQBsAGkAbgBnAHMAIABpAG4AIAB0AGgAaQBzACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAKAHcAaQB0AGgAbwB1AHQAIABwAHIAaQBvAHIAIAB3AHIAaQB0AHQAZQBuACAAYQB1AHQAaABvAHIAaQB6AGEAdABpAG8AbgAgAGYAcgBvAG0AIAB0AGgAZQAgAEcAbgBvAG0AZQAgAEYAbwB1AG4AZABhAHQAaQBvAG4AIABvAHIAIABCAGkAdABzAHQAcgBlAGEAbQAKAEkAbgBjAC4ALAAgAHIAZQBzAHAAZQBjAHQAaQB2AGUAbAB5AC4AIABGAG8AcgAgAGYAdQByAHQAaABlAHIAIABpAG4AZgBvAHIAbQBhAHQAaQBvAG4ALAAgAGMAbwBuAHQAYQBjAHQAOgAgAGYAbwBuAHQAcwAgAGEAdAAgAGcAbgBvAG0AZQAgAGQAbwB0AAoAbwByAGcALgAgAAoACgBBAHIAZQB2ACAARgBvAG4AdABzACAAQwBvAHAAeQByAGkAZwBoAHQACgAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAKAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoACgBQAGUAcgBtAGkAcwBzAGkAbwBuACAAaQBzACAAaABlAHIAZQBiAHkAIABnAHIAYQBuAHQAZQBkACwAIABmAHIAZQBlACAAbwBmACAAYwBoAGEAcgBnAGUALAAgAHQAbwAgAGEAbgB5ACAAcABlAHIAcwBvAG4AIABvAGIAdABhAGkAbgBpAG4AZwAKAGEAIABjAG8AcAB5ACAAbwBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAGMAYwBvAG0AcABhAG4AeQBpAG4AZwAgAHQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAKAAiAEYAbwBuAHQAcwAiACkAIABhAG4AZAAKAGEAcwBzAG8AYwBpAGEAdABlAGQAIABkAG8AYwB1AG0AZQBuAHQAYQB0AGkAbwBuACAAZgBpAGwAZQBzACAAKAB0AGgAZQAgACIARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAiACkALAAgAHQAbwAgAHIAZQBwAHIAbwBkAHUAYwBlAAoAYQBuAGQAIABkAGkAcwB0AHIAaQBiAHUAdABlACAAdABoAGUAIABtAG8AZABpAGYAaQBjAGEAdABpAG8AbgBzACAAdABvACAAdABoAGUAIABCAGkAdABzAHQAcgBlAGEAbQAgAFYAZQByAGEAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwACgBpAG4AYwBsAHUAZABpAG4AZwAgAHcAaQB0AGgAbwB1AHQAIABsAGkAbQBpAHQAYQB0AGkAbwBuACAAdABoAGUAIAByAGkAZwBoAHQAcwAgAHQAbwAgAHUAcwBlACwAIABjAG8AcAB5ACwAIABtAGUAcgBnAGUALAAgAHAAdQBiAGwAaQBzAGgALAAKAGQAaQBzAHQAcgBpAGIAdQB0AGUALAAgAGEAbgBkAC8AbwByACAAcwBlAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABhAG4AZAAgAHQAbwAgAHAAZQByAG0AaQB0AAoAcABlAHIAcwBvAG4AcwAgAHQAbwAgAHcAaABvAG0AIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABmAHUAcgBuAGkAcwBoAGUAZAAgAHQAbwAgAGQAbwAgAHMAbwAsACAAcwB1AGIAagBlAGMAdAAgAHQAbwAKAHQAaABlACAAZgBvAGwAbABvAHcAaQBuAGcAIABjAG8AbgBkAGkAdABpAG8AbgBzADoACgAKAFQAaABlACAAYQBiAG8AdgBlACAAYwBvAHAAeQByAGkAZwBoAHQAIABhAG4AZAAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbgBvAHQAaQBjAGUAcwAgAGEAbgBkACAAdABoAGkAcwAgAHAAZQByAG0AaQBzAHMAaQBvAG4AIABuAG8AdABpAGMAZQAKAHMAaABhAGwAbAAgAGIAZQAgAGkAbgBjAGwAdQBkAGUAZAAgAGkAbgAgAGEAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUACgB0AHkAcABlAGYAYQBjAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAsACAAYQBsAHQAZQByAGUAZAAsACAAbwByACAAYQBkAGQAZQBkACAAdABvACwAIABhAG4AZAAgAGkAbgAKAHAAYQByAHQAaQBjAHUAbABhAHIAIAB0AGgAZQAgAGQAZQBzAGkAZwBuAHMAIABvAGYAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABpAG4AIAB0AGgAZQAgAEYAbwBuAHQAcwAgAG0AYQB5ACAAYgBlAAoAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABhAGQAZABpAHQAaQBvAG4AYQBsACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAbQBhAHkAIABiAGUAIABhAGQAZABlAGQAIAB0AG8AIAB0AGgAZQAKAEYAbwBuAHQAcwAsACAAbwBuAGwAeQAgAGkAZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQByAGUAIAByAGUAbgBhAG0AZQBkACAAdABvACAAbgBhAG0AZQBzACAAbgBvAHQAIABjAG8AbgB0AGEAaQBuAGkAbgBnACAAZQBpAHQAaABlAHIACgB0AGgAZQAgAHcAbwByAGQAcwAgACIAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIgAgAG8AcgAgAHQAaABlACAAdwBvAHIAZAAgACIAQQByAGUAdgAiAC4ACgAKAFQAaABpAHMAIABMAGkAYwBlAG4AcwBlACAAYgBlAGMAbwBtAGUAcwAgAG4AdQBsAGwAIABhAG4AZAAgAHYAbwBpAGQAIAB0AG8AIAB0AGgAZQAgAGUAeAB0AGUAbgB0ACAAYQBwAHAAbABpAGMAYQBiAGwAZQAgAHQAbwAgAEYAbwBuAHQAcwAKAG8AcgAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AGgAYQB0ACAAaABhAHMAIABiAGUAZQBuACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABpAHMAIABkAGkAcwB0AHIAaQBiAHUAdABlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgAAoAIgBUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAgAEEAcgBlAHYAIgAgAG4AYQBtAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAHMAbwBsAGQAIABhAHMAIABwAGEAcgB0ACAAbwBmACAAYQAgAGwAYQByAGcAZQByACAAcwBvAGYAdAB3AGEAcgBlACAAcABhAGMAawBhAGcAZQAgAGIAdQB0AAoAbgBvACAAYwBvAHAAeQAgAG8AZgAgAG8AbgBlACAAbwByACAAbQBvAHIAZQAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAgAHQAeQBwAGUAZgBhAGMAZQBzACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYgB5AAoAaQB0AHMAZQBsAGYALgAKAAoAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFACAASQBTACAAUABSAE8AVgBJAEQARQBEACAAIgBBAFMAIABJAFMAIgAsACAAVwBJAFQASABPAFUAVAAgAFcAQQBSAFIAQQBOAFQAWQAgAE8ARgAgAEEATgBZACAASwBJAE4ARAAsAAoARQBYAFAAUgBFAFMAUwAgAE8AUgAgAEkATQBQAEwASQBFAEQALAAgAEkATgBDAEwAVQBEAEkATgBHACAAQgBVAFQAIABOAE8AVAAgAEwASQBNAEkAVABFAEQAIABUAE8AIABBAE4AWQAgAFcAQQBSAFIAQQBOAFQASQBFAFMAIABPAEYACgBNAEUAUgBDAEgAQQBOAFQAQQBCAEkATABJAFQAWQAsACAARgBJAFQATgBFAFMAUwAgAEYATwBSACAAQQAgAFAAQQBSAFQASQBDAFUATABBAFIAIABQAFUAUgBQAE8AUwBFACAAQQBOAEQAIABOAE8ATgBJAE4ARgBSAEkATgBHAEUATQBFAE4AVAAKAE8ARgAgAEMATwBQAFkAUgBJAEcASABUACwAIABQAEEAVABFAE4AVAAsACAAVABSAEEARABFAE0AQQBSAEsALAAgAE8AUgAgAE8AVABIAEUAUgAgAFIASQBHAEgAVAAuACAASQBOACAATgBPACAARQBWAEUATgBUACAAUwBIAEEATABMAAoAVABBAFYATQBKAE8ATgBHACAAQgBBAEgAIABCAEUAIABMAEkAQQBCAEwARQAgAEYATwBSACAAQQBOAFkAIABDAEwAQQBJAE0ALAAgAEQAQQBNAEEARwBFAFMAIABPAFIAIABPAFQASABFAFIAIABMAEkAQQBCAEkATABJAFQAWQAsAAoASQBOAEMATABVAEQASQBOAEcAIABBAE4AWQAgAEcARQBOAEUAUgBBAEwALAAgAFMAUABFAEMASQBBAEwALAAgAEkATgBEAEkAUgBFAEMAVAAsACAASQBOAEMASQBEAEUATgBUAEEATAAsACAATwBSACAAQwBPAE4AUwBFAFEAVQBFAE4AVABJAEEATAAKAEQAQQBNAEEARwBFAFMALAAgAFcASABFAFQASABFAFIAIABJAE4AIABBAE4AIABBAEMAVABJAE8ATgAgAE8ARgAgAEMATwBOAFQAUgBBAEMAVAAsACAAVABPAFIAVAAgAE8AUgAgAE8AVABIAEUAUgBXAEkAUwBFACwAIABBAFIASQBTAEkATgBHAAoARgBSAE8ATQAsACAATwBVAFQAIABPAEYAIABUAEgARQAgAFUAUwBFACAATwBSACAASQBOAEEAQgBJAEwASQBUAFkAIABUAE8AIABVAFMARQAgAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAE8AUgAgAEYAUgBPAE0ACgBPAFQASABFAFIAIABEAEUAQQBMAEkATgBHAFMAIABJAE4AIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUALgAKAAoARQB4AGMAZQBwAHQAIABhAHMAIABjAG8AbgB0AGEAaQBuAGUAZAAgAGkAbgAgAHQAaABpAHMAIABuAG8AdABpAGMAZQAsACAAdABoAGUAIABuAGEAbQBlACAAbwBmACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIABzAGgAYQBsAGwAIABuAG8AdAAKAGIAZQAgAHUAcwBlAGQAIABpAG4AIABhAGQAdgBlAHIAdABpAHMAaQBuAGcAIABvAHIAIABvAHQAaABlAHIAdwBpAHMAZQAgAHQAbwAgAHAAcgBvAG0AbwB0AGUAIAB0AGgAZQAgAHMAYQBsAGUALAAgAHUAcwBlACAAbwByACAAbwB0AGgAZQByAAoAZABlAGEAbABpAG4AZwBzACAAaQBuACAAdABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB3AGkAdABoAG8AdQB0ACAAcAByAGkAbwByACAAdwByAGkAdAB0AGUAbgAgAGEAdQB0AGgAbwByAGkAegBhAHQAaQBvAG4ACgBmAHIAbwBtACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgALgAgAEYAbwByACAAZgB1AHIAdABoAGUAcgAgAGkAbgBmAG8AcgBtAGEAdABpAG8AbgAsACAAYwBvAG4AdABhAGMAdAA6ACAAdABhAHYAbQBqAG8AbgBnACAAQAAgAGYAcgBlAGUACgAuACAAZgByAC4AaAB0AHQAcAA6AC8ALwBkAGUAagBhAHYAdQAuAHMAbwB1AHIAYwBlAGYAbwByAGcAZQAuAG4AZQB0AC8AdwBpAGsAaQAvAGkAbgBkAGUAeAAuAHAAaABwAC8ATABpAGMAZQBuAHMAZQAAAAMAAP/1AAD/fgBaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAgAAv//AAMAAQAAAAwAAAAAAAAAAgADAAEBPwABAUwBVQABAVgBWwABAAA='

export const DEJAVU_SANS_BOLD_OBLIQUE_B64 =
  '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AAwAAAAAAJQAAAAAAAAACwAAACAAAAB+AAAAAQAAAKAAAAF/AAAAYAAAIBMAACAUAAABTAAAIBgAACAZAAABTgAAIBwAACAdAAABUAAAICIAACAiAAABUgAAICYAACAmAAABUwAAIDIAACAzAAABVAAAISIAACEiAAABWAAAIZIAACGSAAABWQAAJxMAACcUAAABWgAAAA0AogADAAEECQAAATAAAAADAAEECQABABYBMAADAAEECQACABgBRgADAAEECQADADABXgADAAEECQAEADABXgADAAEECQAFABgBjgADAAEECQAGACwBpgADAAEECQAIACIB0gADAAEECQALADoB9AADAAEECQANJToCLgADAAEECQAOAGgnaAADAAEECQAQABYBMAADAAEECQARABgBRgBDAG8AcAB5AHIAaQBnAGgAdAAgACgAYwApACAAMgAwADAAMwAgAGIAeQAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADYAIABiAHkAIABUAGEAdgBtAGoAbwBuAGcAIABCAGEAaAAuACAAQQBsAGwAIABSAGkAZwBoAHQAcwAgAFIAZQBzAGUAcgB2AGUAZAAuAAoARABlAGoAYQBWAHUAIABjAGgAYQBuAGcAZQBzACAAYQByAGUAIABpAG4AIABwAHUAYgBsAGkAYwAgAGQAbwBtAGEAaQBuAAoARABlAGoAYQBWAHUAIABTAGEAbgBzAEIAbwBsAGQAIABPAGIAbABpAHEAdQBlAEQAZQBqAGEAVgB1ACAAUwBhAG4AcwAgAEIAbwBsAGQAIABPAGIAbABpAHEAdQBlAFYAZQByAHMAaQBvAG4AIAAyAC4AMwA1AEQAZQBqAGEAVgB1AFMAYQBuAHMALQBCAG8AbABkAE8AYgBsAGkAcQB1AGUARABlAGoAYQBWAHUAIABmAG8AbgB0AHMAIAB0AGUAYQBtAGgAdAB0AHAAOgAvAC8AZABlAGoAYQB2AHUALgBzAG8AdQByAGMAZQBmAG8AcgBnAGUALgBuAGUAdABGAG8AbgB0AHMAIABhAHIAZQAgACgAYwApACAAQgBpAHQAcwB0AHIAZQBhAG0AIAAoAHMAZQBlACAAYgBlAGwAbwB3ACkALgAgAEQAZQBqAGEAVgB1ACAAYwBoAGEAbgBnAGUAcwAgAGEAcgBlACAAaQBuACAAcAB1AGIAbABpAGMAIABkAG8AbQBhAGkAbgAuACAARwBsAHkAcABoAHMAIABpAG0AcABvAHIAdABlAGQAIABmAHIAbwBtACAAQQByAGUAdgAgAGYAbwBuAHQAcwAgAGEAcgBlACAAKABjACkAIABUAGEAdgBtAGoAdQBuAGcAIABCAGEAaAAgACgAcwBlAGUAIABiAGUAbABvAHcAKQAKAAoAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAARgBvAG4AdABzACAAQwBvAHAAeQByAGkAZwBoAHQACgAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAKAAoAQwBvAHAAeQByAGkAZwBoAHQAIAAoAGMAKQAgADIAMAAwADMAIABiAHkAIABCAGkAdABzAHQAcgBlAGEAbQAsACAASQBuAGMALgAgAEEAbABsACAAUgBpAGcAaAB0AHMAIABSAGUAcwBlAHIAdgBlAGQALgAgAEIAaQB0AHMAdAByAGUAYQBtACAAVgBlAHIAYQAgAGkAcwAKAGEAIAB0AHIAYQBkAGUAbQBhAHIAawAgAG8AZgAgAEIAaQB0AHMAdAByAGUAYQBtACwAIABJAG4AYwAuAAoACgBQAGUAcgBtAGkAcwBzAGkAbwBuACAAaQBzACAAaABlAHIAZQBiAHkAIABnAHIAYQBuAHQAZQBkACwAIABmAHIAZQBlACAAbwBmACAAYwBoAGEAcgBnAGUALAAgAHQAbwAgAGEAbgB5ACAAcABlAHIAcwBvAG4AIABvAGIAdABhAGkAbgBpAG4AZwAgAGEAIABjAG8AcAB5AAoAbwBmACAAdABoAGUAIABmAG8AbgB0AHMAIABhAGMAYwBvAG0AcABhAG4AeQBpAG4AZwAgAHQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAKAAiAEYAbwBuAHQAcwAiACkAIABhAG4AZAAgAGEAcwBzAG8AYwBpAGEAdABlAGQACgBkAG8AYwB1AG0AZQBuAHQAYQB0AGkAbwBuACAAZgBpAGwAZQBzACAAKAB0AGgAZQAgACIARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAiACkALAAgAHQAbwAgAHIAZQBwAHIAbwBkAHUAYwBlACAAYQBuAGQAIABkAGkAcwB0AHIAaQBiAHUAdABlACAAdABoAGUACgBGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABpAG4AYwBsAHUAZABpAG4AZwAgAHcAaQB0AGgAbwB1AHQAIABsAGkAbQBpAHQAYQB0AGkAbwBuACAAdABoAGUAIAByAGkAZwBoAHQAcwAgAHQAbwAgAHUAcwBlACwAIABjAG8AcAB5ACwAIABtAGUAcgBnAGUALAAKAHAAdQBiAGwAaQBzAGgALAAgAGQAaQBzAHQAcgBpAGIAdQB0AGUALAAgAGEAbgBkAC8AbwByACAAcwBlAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACwAIABhAG4AZAAgAHQAbwAgAHAAZQByAG0AaQB0AAoAcABlAHIAcwBvAG4AcwAgAHQAbwAgAHcAaABvAG0AIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABmAHUAcgBuAGkAcwBoAGUAZAAgAHQAbwAgAGQAbwAgAHMAbwAsACAAcwB1AGIAagBlAGMAdAAgAHQAbwAgAHQAaABlAAoAZgBvAGwAbABvAHcAaQBuAGcAIABjAG8AbgBkAGkAdABpAG8AbgBzADoACgAKAFQAaABlACAAYQBiAG8AdgBlACAAYwBvAHAAeQByAGkAZwBoAHQAIABhAG4AZAAgAHQAcgBhAGQAZQBtAGEAcgBrACAAbgBvAHQAaQBjAGUAcwAgAGEAbgBkACAAdABoAGkAcwAgAHAAZQByAG0AaQBzAHMAaQBvAG4AIABuAG8AdABpAGMAZQAgAHMAaABhAGwAbAAKAGIAZQAgAGkAbgBjAGwAdQBkAGUAZAAgAGkAbgAgAGEAbABsACAAYwBvAHAAaQBlAHMAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AHkAcABlAGYAYQBjAGUAcwAuAAoACgBUAGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABtAGEAeQAgAGIAZQAgAG0AbwBkAGkAZgBpAGUAZAAsACAAYQBsAHQAZQByAGUAZAAsACAAbwByACAAYQBkAGQAZQBkACAAdABvACwAIABhAG4AZAAgAGkAbgAgAHAAYQByAHQAaQBjAHUAbABhAHIACgB0AGgAZQAgAGQAZQBzAGkAZwBuAHMAIABvAGYAIABnAGwAeQBwAGgAcwAgAG8AcgAgAGMAaABhAHIAYQBjAHQAZQByAHMAIABpAG4AIAB0AGgAZQAgAEYAbwBuAHQAcwAgAG0AYQB5ACAAYgBlACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQACgBhAGQAZABpAHQAaQBvAG4AYQBsACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAbQBhAHkAIABiAGUAIABhAGQAZABlAGQAIAB0AG8AIAB0AGgAZQAgAEYAbwBuAHQAcwAsACAAbwBuAGwAeQAgAGkAZgAgAHQAaABlACAAZgBvAG4AdABzAAoAYQByAGUAIAByAGUAbgBhAG0AZQBkACAAdABvACAAbgBhAG0AZQBzACAAbgBvAHQAIABjAG8AbgB0AGEAaQBuAGkAbgBnACAAZQBpAHQAaABlAHIAIAB0AGgAZQAgAHcAbwByAGQAcwAgACIAQgBpAHQAcwB0AHIAZQBhAG0AIgAgAG8AcgAgAHQAaABlACAAdwBvAHIAZAAKACIAVgBlAHIAYQAiAC4ACgAKAFQAaABpAHMAIABMAGkAYwBlAG4AcwBlACAAYgBlAGMAbwBtAGUAcwAgAG4AdQBsAGwAIABhAG4AZAAgAHYAbwBpAGQAIAB0AG8AIAB0AGgAZQAgAGUAeAB0AGUAbgB0ACAAYQBwAHAAbABpAGMAYQBiAGwAZQAgAHQAbwAgAEYAbwBuAHQAcwAgAG8AcgAgAEYAbwBuAHQACgBTAG8AZgB0AHcAYQByAGUAIAB0AGgAYQB0ACAAaABhAHMAIABiAGUAZQBuACAAbQBvAGQAaQBmAGkAZQBkACAAYQBuAGQAIABpAHMAIABkAGkAcwB0AHIAaQBiAHUAdABlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgACIAQgBpAHQAcwB0AHIAZQBhAG0ACgBWAGUAcgBhACIAIABuAGEAbQBlAHMALgAKAAoAVABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYQBzACAAcABhAHIAdAAgAG8AZgAgAGEAIABsAGEAcgBnAGUAcgAgAHMAbwBmAHQAdwBhAHIAZQAgAHAAYQBjAGsAYQBnAGUAIABiAHUAdAAgAG4AbwAKAGMAbwBwAHkAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AHkAcABlAGYAYQBjAGUAcwAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGIAeQAgAGkAdABzAGUAbABmAC4ACgAKAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAEkAUwAgAFAAUgBPAFYASQBEAEUARAAgACIAQQBTACAASQBTACIALAAgAFcASQBUAEgATwBVAFQAIABXAEEAUgBSAEEATgBUAFkAIABPAEYAIABBAE4AWQAgAEsASQBOAEQALAAgAEUAWABQAFIARQBTAFMACgBPAFIAIABJAE0AUABMAEkARQBEACwAIABJAE4AQwBMAFUARABJAE4ARwAgAEIAVQBUACAATgBPAFQAIABMAEkATQBJAFQARQBEACAAVABPACAAQQBOAFkAIABXAEEAUgBSAEEATgBUAEkARQBTACAATwBGACAATQBFAFIAQwBIAEEATgBUAEEAQgBJAEwASQBUAFkALAAKAEYASQBUAE4ARQBTAFMAIABGAE8AUgAgAEEAIABQAEEAUgBUAEkAQwBVAEwAQQBSACAAUABVAFIAUABPAFMARQAgAEEATgBEACAATgBPAE4ASQBOAEYAUgBJAE4ARwBFAE0ARQBOAFQAIABPAEYAIABDAE8AUABZAFIASQBHAEgAVAAsACAAUABBAFQARQBOAFQALAAKAFQAUgBBAEQARQBNAEEAUgBLACwAIABPAFIAIABPAFQASABFAFIAIABSAEkARwBIAFQALgAgAEkATgAgAE4ATwAgAEUAVgBFAE4AVAAgAFMASABBAEwATAAgAEIASQBUAFMAVABSAEUAQQBNACAATwBSACAAVABIAEUAIABHAE4ATwBNAEUACgBGAE8AVQBOAEQAQQBUAEkATwBOACAAQgBFACAATABJAEEAQgBMAEUAIABGAE8AUgAgAEEATgBZACAAQwBMAEEASQBNACwAIABEAEEATQBBAEcARQBTACAATwBSACAATwBUAEgARQBSACAATABJAEEAQgBJAEwASQBUAFkALAAgAEkATgBDAEwAVQBEAEkATgBHAAoAQQBOAFkAIABHAEUATgBFAFIAQQBMACwAIABTAFAARQBDAEkAQQBMACwAIABJAE4ARABJAFIARQBDAFQALAAgAEkATgBDAEkARABFAE4AVABBAEwALAAgAE8AUgAgAEMATwBOAFMARQBRAFUARQBOAFQASQBBAEwAIABEAEEATQBBAEcARQBTACwACgBXAEgARQBUAEgARQBSACAASQBOACAAQQBOACAAQQBDAFQASQBPAE4AIABPAEYAIABDAE8ATgBUAFIAQQBDAFQALAAgAFQATwBSAFQAIABPAFIAIABPAFQASABFAFIAVwBJAFMARQAsACAAQQBSAEkAUwBJAE4ARwAgAEYAUgBPAE0ALAAgAE8AVQBUACAATwBGAAoAVABIAEUAIABVAFMARQAgAE8AUgAgAEkATgBBAEIASQBMAEkAVABZACAAVABPACAAVQBTAEUAIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABPAFIAIABGAFIATwBNACAATwBUAEgARQBSACAARABFAEEATABJAE4ARwBTACAASQBOACAAVABIAEUACgBGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFAC4ACgAKAEUAeABjAGUAcAB0ACAAYQBzACAAYwBvAG4AdABhAGkAbgBlAGQAIABpAG4AIAB0AGgAaQBzACAAbgBvAHQAaQBjAGUALAAgAHQAaABlACAAbgBhAG0AZQBzACAAbwBmACAARwBuAG8AbQBlACwAIAB0AGgAZQAgAEcAbgBvAG0AZQAKAEYAbwB1AG4AZABhAHQAaQBvAG4ALAAgAGEAbgBkACAAQgBpAHQAcwB0AHIAZQBhAG0AIABJAG4AYwAuACwAIABzAGgAYQBsAGwAIABuAG8AdAAgAGIAZQAgAHUAcwBlAGQAIABpAG4AIABhAGQAdgBlAHIAdABpAHMAaQBuAGcAIABvAHIACgBvAHQAaABlAHIAdwBpAHMAZQAgAHQAbwAgAHAAcgBvAG0AbwB0AGUAIAB0AGgAZQAgAHMAYQBsAGUALAAgAHUAcwBlACAAbwByACAAbwB0AGgAZQByACAAZABlAGEAbABpAG4AZwBzACAAaQBuACAAdABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUACgB3AGkAdABoAG8AdQB0ACAAcAByAGkAbwByACAAdwByAGkAdAB0AGUAbgAgAGEAdQB0AGgAbwByAGkAegBhAHQAaQBvAG4AIABmAHIAbwBtACAAdABoAGUAIABHAG4AbwBtAGUAIABGAG8AdQBuAGQAYQB0AGkAbwBuACAAbwByACAAQgBpAHQAcwB0AHIAZQBhAG0ACgBJAG4AYwAuACwAIAByAGUAcwBwAGUAYwB0AGkAdgBlAGwAeQAuACAARgBvAHIAIABmAHUAcgB0AGgAZQByACAAaQBuAGYAbwByAG0AYQB0AGkAbwBuACwAIABjAG8AbgB0AGEAYwB0ADoAIABmAG8AbgB0AHMAIABhAHQAIABnAG4AbwBtAGUAIABkAG8AdAAKAG8AcgBnAC4AIAAKAAoAQQByAGUAdgAgAEYAbwBuAHQAcwAgAEMAbwBwAHkAcgBpAGcAaAB0AAoALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ALQAtAC0ACgAKAEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAA2ACAAYgB5ACAAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgALgAgAEEAbABsACAAUgBpAGcAaAB0AHMAIABSAGUAcwBlAHIAdgBlAGQALgAKAAoAUABlAHIAbQBpAHMAcwBpAG8AbgAgAGkAcwAgAGgAZQByAGUAYgB5ACAAZwByAGEAbgB0AGUAZAAsACAAZgByAGUAZQAgAG8AZgAgAGMAaABhAHIAZwBlACwAIAB0AG8AIABhAG4AeQAgAHAAZQByAHMAbwBuACAAbwBiAHQAYQBpAG4AaQBuAGcACgBhACAAYwBvAHAAeQAgAG8AZgAgAHQAaABlACAAZgBvAG4AdABzACAAYQBjAGMAbwBtAHAAYQBuAHkAaQBuAGcAIAB0AGgAaQBzACAAbABpAGMAZQBuAHMAZQAgACgAIgBGAG8AbgB0AHMAIgApACAAYQBuAGQACgBhAHMAcwBvAGMAaQBhAHQAZQBkACAAZABvAGMAdQBtAGUAbgB0AGEAdABpAG8AbgAgAGYAaQBsAGUAcwAgACgAdABoAGUAIAAiAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIgApACwAIAB0AG8AIAByAGUAcAByAG8AZAB1AGMAZQAKAGEAbgBkACAAZABpAHMAdAByAGkAYgB1AHQAZQAgAHQAaABlACAAbQBvAGQAaQBmAGkAYwBhAHQAaQBvAG4AcwAgAHQAbwAgAHQAaABlACAAQgBpAHQAcwB0AHIAZQBhAG0AIABWAGUAcgBhACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsAAoAaQBuAGMAbAB1AGQAaQBuAGcAIAB3AGkAdABoAG8AdQB0ACAAbABpAG0AaQB0AGEAdABpAG8AbgAgAHQAaABlACAAcgBpAGcAaAB0AHMAIAB0AG8AIAB1AHMAZQAsACAAYwBvAHAAeQAsACAAbQBlAHIAZwBlACwAIABwAHUAYgBsAGkAcwBoACwACgBkAGkAcwB0AHIAaQBiAHUAdABlACwAIABhAG4AZAAvAG8AcgAgAHMAZQBsAGwAIABjAG8AcABpAGUAcwAgAG8AZgAgAHQAaABlACAARgBvAG4AdAAgAFMAbwBmAHQAdwBhAHIAZQAsACAAYQBuAGQAIAB0AG8AIABwAGUAcgBtAGkAdAAKAHAAZQByAHMAbwBuAHMAIAB0AG8AIAB3AGgAbwBtACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAaQBzACAAZgB1AHIAbgBpAHMAaABlAGQAIAB0AG8AIABkAG8AIABzAG8ALAAgAHMAdQBiAGoAZQBjAHQAIAB0AG8ACgB0AGgAZQAgAGYAbwBsAGwAbwB3AGkAbgBnACAAYwBvAG4AZABpAHQAaQBvAG4AcwA6AAoACgBUAGgAZQAgAGEAYgBvAHYAZQAgAGMAbwBwAHkAcgBpAGcAaAB0ACAAYQBuAGQAIAB0AHIAYQBkAGUAbQBhAHIAawAgAG4AbwB0AGkAYwBlAHMAIABhAG4AZAAgAHQAaABpAHMAIABwAGUAcgBtAGkAcwBzAGkAbwBuACAAbgBvAHQAaQBjAGUACgBzAGgAYQBsAGwAIABiAGUAIABpAG4AYwBsAHUAZABlAGQAIABpAG4AIABhAGwAbAAgAGMAbwBwAGkAZQBzACAAbwBmACAAbwBuAGUAIABvAHIAIABtAG8AcgBlACAAbwBmACAAdABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlAAoAdAB5AHAAZQBmAGEAYwBlAHMALgAKAAoAVABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAbQBhAHkAIABiAGUAIABtAG8AZABpAGYAaQBlAGQALAAgAGEAbAB0AGUAcgBlAGQALAAgAG8AcgAgAGEAZABkAGUAZAAgAHQAbwAsACAAYQBuAGQAIABpAG4ACgBwAGEAcgB0AGkAYwB1AGwAYQByACAAdABoAGUAIABkAGUAcwBpAGcAbgBzACAAbwBmACAAZwBsAHkAcABoAHMAIABvAHIAIABjAGgAYQByAGEAYwB0AGUAcgBzACAAaQBuACAAdABoAGUAIABGAG8AbgB0AHMAIABtAGEAeQAgAGIAZQAKAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkACAAYQBkAGQAaQB0AGkAbwBuAGEAbAAgAGcAbAB5AHAAaABzACAAbwByACAAYwBoAGEAcgBhAGMAdABlAHIAcwAgAG0AYQB5ACAAYgBlACAAYQBkAGQAZQBkACAAdABvACAAdABoAGUACgBGAG8AbgB0AHMALAAgAG8AbgBsAHkAIABpAGYAIAB0AGgAZQAgAGYAbwBuAHQAcwAgAGEAcgBlACAAcgBlAG4AYQBtAGUAZAAgAHQAbwAgAG4AYQBtAGUAcwAgAG4AbwB0ACAAYwBvAG4AdABhAGkAbgBpAG4AZwAgAGUAaQB0AGgAZQByAAoAdABoAGUAIAB3AG8AcgBkAHMAIAAiAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoACIAIABvAHIAIAB0AGgAZQAgAHcAbwByAGQAIAAiAEEAcgBlAHYAIgAuAAoACgBUAGgAaQBzACAATABpAGMAZQBuAHMAZQAgAGIAZQBjAG8AbQBlAHMAIABuAHUAbABsACAAYQBuAGQAIAB2AG8AaQBkACAAdABvACAAdABoAGUAIABlAHgAdABlAG4AdAAgAGEAcABwAGwAaQBjAGEAYgBsAGUAIAB0AG8AIABGAG8AbgB0AHMACgBvAHIAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdABoAGEAdAAgAGgAYQBzACAAYgBlAGUAbgAgAG0AbwBkAGkAZgBpAGUAZAAgAGEAbgBkACAAaQBzACAAZABpAHMAdAByAGkAYgB1AHQAZQBkACAAdQBuAGQAZQByACAAdABoAGUAIAAKACIAVABhAHYAbQBqAG8AbgBnACAAQgBhAGgAIABBAHIAZQB2ACIAIABuAGEAbQBlAHMALgAKAAoAVABoAGUAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAbQBhAHkAIABiAGUAIABzAG8AbABkACAAYQBzACAAcABhAHIAdAAgAG8AZgAgAGEAIABsAGEAcgBnAGUAcgAgAHMAbwBmAHQAdwBhAHIAZQAgAHAAYQBjAGsAYQBnAGUAIABiAHUAdAAKAG4AbwAgAGMAbwBwAHkAIABvAGYAIABvAG4AZQAgAG8AcgAgAG0AbwByAGUAIABvAGYAIAB0AGgAZQAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIAB0AHkAcABlAGYAYQBjAGUAcwAgAG0AYQB5ACAAYgBlACAAcwBvAGwAZAAgAGIAeQAKAGkAdABzAGUAbABmAC4ACgAKAFQASABFACAARgBPAE4AVAAgAFMATwBGAFQAVwBBAFIARQAgAEkAUwAgAFAAUgBPAFYASQBEAEUARAAgACIAQQBTACAASQBTACIALAAgAFcASQBUAEgATwBVAFQAIABXAEEAUgBSAEEATgBUAFkAIABPAEYAIABBAE4AWQAgAEsASQBOAEQALAAKAEUAWABQAFIARQBTAFMAIABPAFIAIABJAE0AUABMAEkARQBEACwAIABJAE4AQwBMAFUARABJAE4ARwAgAEIAVQBUACAATgBPAFQAIABMAEkATQBJAFQARQBEACAAVABPACAAQQBOAFkAIABXAEEAUgBSAEEATgBUAEkARQBTACAATwBGAAoATQBFAFIAQwBIAEEATgBUAEEAQgBJAEwASQBUAFkALAAgAEYASQBUAE4ARQBTAFMAIABGAE8AUgAgAEEAIABQAEEAUgBUAEkAQwBVAEwAQQBSACAAUABVAFIAUABPAFMARQAgAEEATgBEACAATgBPAE4ASQBOAEYAUgBJAE4ARwBFAE0ARQBOAFQACgBPAEYAIABDAE8AUABZAFIASQBHAEgAVAAsACAAUABBAFQARQBOAFQALAAgAFQAUgBBAEQARQBNAEEAUgBLACwAIABPAFIAIABPAFQASABFAFIAIABSAEkARwBIAFQALgAgAEkATgAgAE4ATwAgAEUAVgBFAE4AVAAgAFMASABBAEwATAAKAFQAQQBWAE0ASgBPAE4ARwAgAEIAQQBIACAAQgBFACAATABJAEEAQgBMAEUAIABGAE8AUgAgAEEATgBZACAAQwBMAEEASQBNACwAIABEAEEATQBBAEcARQBTACAATwBSACAATwBUAEgARQBSACAATABJAEEAQgBJAEwASQBUAFkALAAKAEkATgBDAEwAVQBEAEkATgBHACAAQQBOAFkAIABHAEUATgBFAFIAQQBMACwAIABTAFAARQBDAEkAQQBMACwAIABJAE4ARABJAFIARQBDAFQALAAgAEkATgBDAEkARABFAE4AVABBAEwALAAgAE8AUgAgAEMATwBOAFMARQBRAFUARQBOAFQASQBBAEwACgBEAEEATQBBAEcARQBTACwAIABXAEgARQBUAEgARQBSACAASQBOACAAQQBOACAAQQBDAFQASQBPAE4AIABPAEYAIABDAE8ATgBUAFIAQQBDAFQALAAgAFQATwBSAFQAIABPAFIAIABPAFQASABFAFIAVwBJAFMARQAsACAAQQBSAEkAUwBJAE4ARwAKAEYAUgBPAE0ALAAgAE8AVQBUACAATwBGACAAVABIAEUAIABVAFMARQAgAE8AUgAgAEkATgBBAEIASQBMAEkAVABZACAAVABPACAAVQBTAEUAIABUAEgARQAgAEYATwBOAFQAIABTAE8ARgBUAFcAQQBSAEUAIABPAFIAIABGAFIATwBNAAoATwBUAEgARQBSACAARABFAEEATABJAE4ARwBTACAASQBOACAAVABIAEUAIABGAE8ATgBUACAAUwBPAEYAVABXAEEAUgBFAC4ACgAKAEUAeABjAGUAcAB0ACAAYQBzACAAYwBvAG4AdABhAGkAbgBlAGQAIABpAG4AIAB0AGgAaQBzACAAbgBvAHQAaQBjAGUALAAgAHQAaABlACAAbgBhAG0AZQAgAG8AZgAgAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoACAAcwBoAGEAbABsACAAbgBvAHQACgBiAGUAIAB1AHMAZQBkACAAaQBuACAAYQBkAHYAZQByAHQAaQBzAGkAbgBnACAAbwByACAAbwB0AGgAZQByAHcAaQBzAGUAIAB0AG8AIABwAHIAbwBtAG8AdABlACAAdABoAGUAIABzAGEAbABlACwAIAB1AHMAZQAgAG8AcgAgAG8AdABoAGUAcgAKAGQAZQBhAGwAaQBuAGcAcwAgAGkAbgAgAHQAaABpAHMAIABGAG8AbgB0ACAAUwBvAGYAdAB3AGEAcgBlACAAdwBpAHQAaABvAHUAdAAgAHAAcgBpAG8AcgAgAHcAcgBpAHQAdABlAG4AIABhAHUAdABoAG8AcgBpAHoAYQB0AGkAbwBuAAoAZgByAG8AbQAgAFQAYQB2AG0AagBvAG4AZwAgAEIAYQBoAC4AIABGAG8AcgAgAGYAdQByAHQAaABlAHIAIABpAG4AZgBvAHIAbQBhAHQAaQBvAG4ALAAgAGMAbwBuAHQAYQBjAHQAOgAgAHQAYQB2AG0AagBvAG4AZwAgAEAAIABmAHIAZQBlAAoALgAgAGYAcgAuAGgAdAB0AHAAOgAvAC8AZABlAGoAYQB2AHUALgBzAG8AdQByAGMAZQBmAG8AcgBnAGUALgBuAGUAdAAvAHcAaQBrAGkALwBpAG4AZABlAHgALgBwAGgAcAAvAEwAaQBjAGUAbgBzAGUAAAADAAD/9QAA/34AWgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAIAAL//wADAAEAAAAMAAAAAAAAAAIAAwABAT8AAQFMAVUAAQFYAVsAAQAA'

// Subset Great Vibes (handwriting) — same glyphs as the licence file, ~7% of the size.

export const GREAT_VIBES_B64 =
  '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AAEECQAGACQBlgADAAEECQAIACQBugADAAEECQAJAIwB3gADAAEECQALACICagADAAEECQAMACICagADAAEECQANASICjAADAAEECQAOADYDrgBDAG8AcAB5AHIAaQBnAGgAdAAgADIAMAAxADAAIABUAGgAZQAgAEcAcgBlAGEAdAAgAFYAaQBiAGUAcwAgAFAAcgBvACAAUAByAG8AagBlAGMAdAAgAEEAdQB0AGgAbwByAHMAIAAoAGgAdAB0AHAAcwA6AC8ALwBnAGkAdABoAHUAYgAuAGMAbwBtAC8AZwBvAG8AZwBsAGUAZgBvAG4AdABzAC8AZwByAGUAYQB0AC0AdgBpAGIAZQBzACkARwByAGUAYQB0ACAAVgBpAGIAZQBzAFIAZQBnAHUAbABhAHIAMQAuADEAMAAzADsARwBPAE8ARwA7AEcAcgBlAGEAdABWAGkAYgBlAHMALQBSAGUAZwB1AGwAYQByAEcAcgBlAGEAdAAgAFYAaQBiAGUAcwAgAFIAZQBnAHUAbABhAHIAVgBlAHIAcwBpAG8AbgAgADEALgAxADAAMwA7ACAAdAB0AGYAYQB1AHQAbwBoAGkAbgB0ACAAKAB2ADEALgA4AC4ANAAuADcALQA1AGQANQBiACkARwByAGUAYQB0AFYAaQBiAGUAcwAtAFIAZQBnAHUAbABhAHIAUgBvAGIAZQByAHQAIABFAC4AIABMAGUAdQBzAGMAaABrAGUAUgBvAGIAZQByAHQAIABFAC4AIABMAGUAdQBzAGMAaABrAGUALAAgAFYAaQBrAHQAbwByAGkAeQBhACAARwByAGEAYgBvAHcAcwBrAGEALAAgAFYAaQB2AGkAYQBuAGEAIABNAG8AbgBzAGEAbAB2AGUALAAgAEUAYgBlAG4AIABTAG8AcgBrAGkAbgB3AHcAdwAuAHQAeQBwAGUAcwBlAHQAaQB0AC4AYwBvAG0AVABoAGkAcwAgAEYAbwBuAHQAIABTAG8AZgB0AHcAYQByAGUAIABpAHMAIABsAGkAYwBlAG4AcwBlAGQAIAB1AG4AZABlAHIAIAB0AGgAZQAgAFMASQBMACAATwBwAGUAbgAgAEYAbwBuAHQAIABMAGkAYwBlAG4AcwBlACwAIABWAGUAcgBzAGkAbwBuACAAMQAuADEALgAgAFQAaABpAHMAIABsAGkAYwBlAG4AcwBlACAAaQBzACAAYQB2AGEAaQBsAGEAYgBsAGUAIAB3AGkAdABoACAAYQAgAEYAQQBRACAAYQB0ADoAIABoAHQAdABwAHMAOgAvAC8AbwBwAGUAbgBmAG8AbgB0AGwAaQBjAGUAbgBzAGUALgBvAHIAZwBoAHQAdABwAHMAOgAvAC8AbwBwAGUAbgBmAG8AbgB0AGwAaQBjAGUAbgBzAGUALgBvAHIAZwAAAAMAAAAAAAD/oQAjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAB//8ADwABAAAADAAAAAAAAAACAAoAAQA9AAEAPwBRAAEAVAB3AAEAeQCtAAEArwCxAAEAswDLAAEAzgDWAAEA2ADyAAEBGgEaAAEBaQFpAAE='


// ─────────────────────────────────────────────────────────────────────────────
//  Server-side carrier agreement variants.
//
//  Mirror of src/lib/carrierAgreementVariant.ts. The deposit is resolved HERE
//  from the variant id + lane option — a dollar amount sent by the browser is
//  ignored, so nobody can edit the page and change the fee.
//
//    standard → /Carrier_Aggrement/Carrier_Trucking_Agreement    $500
//    v2       → /Carrier_Aggrement/Carrier_Trucking_Agreement2   $1,000
// ─────────────────────────────────────────────────────────────────────────────

export type AgreementVariant = 'standard' | 'v2'

export interface AgreementVariantConfig {
  id: AgreementVariant
  depositAmount: number
  adminLabel: string
  adminShort: string
}

export const AGREEMENT_VARIANTS: Record<AgreementVariant, AgreementVariantConfig> = {
  standard: { id: 'standard', depositAmount: 500, adminLabel: 'Standard – $500', adminShort: 'Standard' },
  v2: { id: 'v2', depositAmount: 1000, adminLabel: 'V2 – $1,000', adminShort: 'V2' },
}

/** Anything that is not explicitly "v2" is the original agreement. */
export function resolveAgreementVariant(raw: unknown): AgreementVariant {
  return String(raw ?? '').trim().toLowerCase() === 'v2' ? 'v2' : 'standard'
}

/**
 * Deposit owed for this submission. Only the "New / Limited operating history"
 * lane option carries a deposit; established carriers owe nothing.
 */
export function resolveDepositAmount(variant: AgreementVariant, tier: string): number {
  return tier === 'option_new_authority' ? AGREEMENT_VARIANTS[variant].depositAmount : 0
}

/** `$1,000` style money, matching the client helper. */
export function formatUsd(amount: number): string {
  return `$${Math.max(0, Math.round(amount)).toLocaleString('en-US')}`
}


/* ── geometry & palette ───────────────────────────────────────────────────── */

const PAGE_W = 595.28
const PAGE_H = 841.89
const MARGIN = 42
const CONTENT_W = PAGE_W - MARGIN * 2
const FOOTER_Y = 34

const INK = rgb(0.13, 0.13, 0.14)
const BODY = rgb(0.2, 0.2, 0.22)
const MUTED = rgb(0.42, 0.45, 0.5)
const RULE = rgb(0.11, 0.11, 0.12)
const HAIR = rgb(0.87, 0.88, 0.9)
const BLUE = rgb(0.09, 0.18, 0.71) // DOT seal + certificate headings
const SIGN_BLUE = rgb(0.13, 0.16, 0.42)

const decode = (b64: string): Uint8Array => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

const txt = (v: string | null | undefined): string =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\t]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export interface AgreementDocInput {
  carrierName: string
  companyName: string
  licenseNumber: string
  phone: string
  carrierMc: string
  email: string
  carrierDot: string
  paymentMethod: string
  executedAt: Date
  tier: 'option_established' | 'option_new_authority'
  depositAmount: number
  signature: string
  printName: string
  services: string[]
  /** 'standard' | 'v2' — only used for the fee table wording. */
  variant?: string
}

/* ── font + page plumbing ─────────────────────────────────────────────────── */

interface Fonts {
  reg: PDFFont
  bold: PDFFont
  italic: PDFFont
  script: PDFFont
}

class Doc {
  doc!: PDFDocument
  fonts!: Fonts
  page!: PDFPage
  y = 0
  pageNo = 0
  totalPages = 3
  legalName = COMPANY_LEGAL_NAME

  async init(): Promise<void> {
    this.doc = await PDFDocument.create()
    this.doc.registerFontkit(fontkit as never)
    const [reg, bold, italic, script] = await Promise.all([
      this.doc.embedFont(decode(DEJAVU_SANS_B64), { subset: true }),
      this.doc.embedFont(decode(DEJAVU_SANS_BOLD_B64), { subset: true }),
      this.doc.embedFont(decode(DEJAVU_SANS_OBLIQUE_B64), { subset: true }),
      this.doc.embedFont(decode(GREAT_VIBES_B64), { subset: true }),
    ])
    this.fonts = { reg, bold, italic, script }
    this.doc.setTitle(`${COMPANY_LEGAL_NAME} — Trucking Service Agreement`)
    this.doc.setAuthor(COMPANY_LEGAL_NAME)
    this.doc.setSubject('Carrier Trucking Service Agreement')
  }

  /** Start a page and paint its footer. */
  newPage(chrome = true): void {
    this.page = this.doc.addPage([PAGE_W, PAGE_H])
    this.pageNo += 1
    if (chrome) this.footer()
    this.y = PAGE_H - MARGIN
  }

  footer(): void {
    const { reg } = this.fonts
    this.page.drawLine({
      start: { x: MARGIN, y: FOOTER_Y + 12 },
      end: { x: PAGE_W - MARGIN, y: FOOTER_Y + 12 },
      thickness: 0.6,
      color: HAIR,
    })
    this.page.drawText(`${this.legalName.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase())} — Trucking Service Agreement`, {
      x: MARGIN,
      y: FOOTER_Y,
      size: 7.6,
      font: reg,
      color: MUTED,
    })
    const label = `Page ${this.pageNo} of ${this.totalPages}`
    const w = reg.widthOfTextAtSize(label, 7.6)
    this.page.drawText(label, { x: PAGE_W - MARGIN - w, y: FOOTER_Y, size: 7.6, font: reg, color: MUTED })
  }

  /** Word-wrapped paragraph; returns the y below the last line. */
  para(
    text: string,
    opts: { size?: number; font?: PDFFont; color?: RGB; leading?: number; width?: number; x?: number; indent?: number } = {},
  ): number {
    const size = opts.size ?? 9.2
    const font = opts.font ?? this.fonts.reg
    const color = opts.color ?? BODY
    const leading = opts.leading ?? size * 1.5
    const width = opts.width ?? CONTENT_W
    const x = opts.x ?? MARGIN
    const words = txt(text).split(' ')
    let line = ''
    for (const word of words) {
      const attempt = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(attempt, size) > width && line) {
        this.page.drawText(line, { x, y: this.y, size, font, color })
        this.y -= leading
        line = word
      } else {
        line = attempt
      }
    }
    if (line) {
      this.page.drawText(line, { x, y: this.y, size, font, color })
      this.y -= leading
    }
    return this.y
  }

  /** Section heading: bold caps + a rule underneath, exactly like the original. */
  section(title: string, size = 10.5): void {
    this.y -= 4
    this.page.drawText(title, { x: MARGIN, y: this.y, size, font: this.fonts.bold, color: INK })
    this.y -= 5
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: PAGE_W - MARGIN, y: this.y },
      thickness: 1.1,
      color: RULE,
    })
    this.y -= 12
  }

  /** Grey label + bold value, used by the carrier-information grid. */
  field(label: string, value: string, x: number, width: number): void {
    const { reg, bold } = this.fonts
    this.page.drawText(label, { x, y: this.y, size: 9, font: reg, color: MUTED })
    const labelW = reg.widthOfTextAtSize(label, 9)
    this.page.drawText(txt(value) || '—', {
      x: x + Math.min(labelW + 10, width * 0.42),
      y: this.y,
      size: 9,
      font: bold,
      color: INK,
      maxWidth: width * 0.55,
    })
  }

  /** Word-wrap across mixed-font segments (bold inline emphasis). */
  paraSegments(segments: Array<[string, PDFFont]>, opts: { size?: number; color?: RGB; leading?: number; width?: number; x?: number } = {}): void {
    const size = opts.size ?? 9.2
    const color = opts.color ?? INK
    const leading = opts.leading ?? size * 1.5
    const width = opts.width ?? CONTENT_W
    // Words are kept clean (no glued trailing space) and a space token is
    // inserted between them — except before punctuation that belongs to the
    // previous word, so bold spans read "on December 7, 2026, by and between".
    const tokens: Array<[string, PDFFont]> = []
    for (const [text, font] of segments) {
      const words = text.split(/\s+/).filter((w) => w !== '')
      for (const w of words) {
        if (tokens.length > 0 && !/^[,.;:)\]}%]/.test(w)) tokens.push([' ', font])
        tokens.push([w, font])
      }
    }
    const startX = opts.x ?? MARGIN
    let x = startX
    for (const [word, font] of tokens) {
      const w = font.widthOfTextAtSize(word, size)
      const atLineStart = x === startX
      if (word === ' ' && atLineStart) continue
      if (x + w > startX + width && !atLineStart) {
        this.y -= leading
        x = startX
        if (word === ' ') continue
      }
      this.page.drawText(word, { x, y: this.y, size, font, color })
      x += w
    }
    this.y -= leading
  }

  bullet(text: string, x = MARGIN + 4): void {
    const { reg } = this.fonts
    this.page.drawCircle({ x: x + 2, y: this.y + 3.2, size: 1.6, color: INK })
    this.para(text, { x: x + 12, width: CONTENT_W - 16 })
  }

  rule(y = this.y, thickness = 0.8, color: RGB = HAIR, x = MARGIN, width = CONTENT_W): void {
    this.page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness, color })
  }

  /** Handwriting signature centred on a baselined underline. */
  signatureScript(name: string, x: number, width: number, size = 13): void {
    const { script } = this.fonts
    const label = txt(name) || '—'
    const w = Math.min(script.widthOfTextAtSize(label, size), width - 4)
    const scale = w / script.widthOfTextAtSize(label, size)
    this.page.drawText(label, {
      x,
      y: this.y + 1,
      size: size * Math.min(1, scale),
      font: script,
      color: SIGN_BLUE,
    })
  }

  async save(): Promise<Uint8Array> {
    return await this.doc.save()
  }
}

const monthDayYear = (d: Date): string =>
  d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' })

const upper = (s: string): string => s.toUpperCase()

/* ── the document ─────────────────────────────────────────────────────────── */

export async function renderAgreementDocument(input: AgreementDocInput): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const variant: AgreementVariant = input.variant === 'v2' ? 'v2' : 'standard'
  // The setup fee is fixed by the agreement variant ($500 / $1,000). The
  // refundable deposit is a separate, tier-driven amount that may be zero.
  const setupFee = AGREEMENT_VARIANTS[variant].depositAmount
  const d = new Doc()
  await d.init()
  const { reg, bold } = d.fonts
  const company = COMPANY_LEGAL_NAME
  const dateLong = monthDayYear(input.executedAt)

  /* ── PAGE 1 ───────────────────────────────────────────────────────────── */
  d.newPage()
  const headTop = d.y

  // Letterhead weight matches the reference: the company name is set in the
  // regular face and only the line under it is bold.
  d.page.drawText(company, { x: MARGIN, y: headTop - 2, size: 17, font: reg, color: INK })
  d.page.drawText('TRUCKING SERVICE AGREEMENT', { x: MARGIN, y: headTop - 20, size: 10.5, font: bold, color: INK })

  const rightX = PAGE_W - MARGIN
  const right = (text: string, y: number, size: number, font: PDFFont, color: RGB = MUTED) => {
    const w = font.widthOfTextAtSize(text, size)
    d.page.drawText(text, { x: rightX - w, y, size, font, color })
  }
  right(`MC #: ${COMPANY_MC} | DOT #: ${COMPANY_USDOT}`, headTop - 2, 8.2, bold, INK)
  right(upper(COMPANY_ADDRESS), headTop - 13, 8.2, reg)
  right('Email: onboarding@unitedworldexpressinc.com', headTop - 24, 8.2, reg)

  d.y = headTop - 38
  d.rule(d.y, 1.4, RULE)
  d.y -= 20

  // Intro — bold date + bold company name, wrapped so long names never clip.
  d.paraSegments(
    [
      ['This Agreement is made and entered into on ', reg],
      [dateLong, bold],
      [', by and between ', reg],
      [company.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()), bold],
      [' and the Carrier specified below.', reg],
    ],
    { size: 9.2, leading: 15 },
  )
  d.y -= 6

  d.section('1. CARRIER INFORMATION')
  const colW = CONTENT_W / 2 - 8
  const rightColX = MARGIN + CONTENT_W / 2 + 4
  const row = (l1: string, v1: string, l2: string, v2: string) => {
    d.field(`${l1}:`, v1, MARGIN, colW)
    if (l2) d.field(`${l2}:`, v2, rightColX, colW)
    d.y -= 15
  }
  row('Carrier Full Name', input.carrierName, 'Driving License No', input.licenseNumber)
  row('Company Name', input.companyName, 'Phone Number', input.phone)
  row('MC Number', input.carrierMc, 'Email Address', input.email)
  row('DOT Number', input.carrierDot, '', '')

  d.y -= 4
  d.section('2. PURPOSE OF AGREEMENT & SELECTED SERVICES')
  d.para(
    'This Agreement outlines the terms and conditions under which the Company provides setup and logistics services to the Client, including:',
    { size: 9.2 },
  )
  d.y -= 2
  for (const item of [
    'Dedicated freight lanes & dispatch assistance',
    'Trailer rental & TWIC card application support',
    'Commercial insurance setup & factoring registration',
    'Access to high-paying loads through partnered shippers including Amazon & government contracts',
  ]) {
    d.bullet(item)
    d.y -= 1
  }
  d.y -= 10

  // Selected setup option table
  {
    const cols = [CONTENT_W * 0.34, CONTENT_W * 0.24, CONTENT_W * 0.42]
    const xs = [MARGIN, MARGIN + cols[0], MARGIN + cols[0] + cols[1]]
    const headH = 20
    const rowH = 40
    const top = d.y - 4

    // header band
    d.page.drawRectangle({
      x: MARGIN,
      y: top - headH,
      width: CONTENT_W,
      height: headH,
      color: rgb(0.975, 0.978, 0.982),
      borderColor: HAIR,
      borderWidth: 0.6,
    })
    ;['Selected Setup Option / Service', 'Fee', 'Terms'].forEach((h, i) =>
      d.page.drawText(h, { x: xs[i] + 6, y: top - headH + 6.5, size: 8.6, font: bold, color: INK }),
    )
    d.page.drawLine({ start: { x: MARGIN, y: top - headH }, end: { x: MARGIN + CONTENT_W, y: top - headH }, thickness: 0.9, color: RULE })

    // body row
    const bodyTop = top - headH
    const bodyBottom = bodyTop - rowH
    d.page.drawRectangle({ x: MARGIN, y: bodyBottom, width: CONTENT_W, height: rowH, borderColor: HAIR, borderWidth: 0.6 })
    for (let i = 1; i < 3; i++) {
      d.page.drawLine({ start: { x: xs[i], y: bodyBottom }, end: { x: xs[i], y: bodyTop }, thickness: 0.6, color: HAIR })
    }

    const established = input.tier !== 'option_new_authority'
    const money = input.depositAmount.toLocaleString('en-US')
    const fee = established ? '$0 (No Deposit)' : `$${money} (Refundable)`
    const terms = established
      ? 'No security deposit required based on verified operating history and compliance record.'
      : `A refundable $${money} deposit applies; it is returned after the first 3 completed deliveries.`
    const optionTitle = established ? 'Established Carrier Setup' : 'New Authority Setup'
    const optionSub = established ? '(2+ Years Operating History)' : '(Under 2 Years / New MC)'

    d.page.drawText(optionTitle, { x: xs[0] + 6, y: bodyTop - 15, size: 8.7, font: bold, color: INK })
    d.page.drawText(optionSub, { x: xs[0] + 6, y: bodyTop - 26, size: 7.5, font: reg, color: MUTED })
    // never let the fee run into the Terms column
    let feeSize = 8.7
    while (feeSize > 6.5 && bold.widthOfTextAtSize(fee, feeSize) > cols[1] - 12) feeSize -= 0.2
    d.page.drawText(fee, { x: xs[1] + 6, y: bodyTop - 15, size: feeSize, font: bold, color: INK })

    // terms cell: wrap inside its own column without touching the cursor
    {
      const saved = d.y
      const savedX = d.page
      d.y = bodyTop - 13
      const words = txt(terms).split(' ')
      let line = ''
      let x = xs[2] + 6
      for (const word of words) {
        const attempt = line ? `${line} ${word}` : word
        if (reg.widthOfTextAtSize(attempt, 8) > cols[2] - 12 && line) {
          d.page.drawText(line, { x, y: d.y, size: 8, font: reg, color: BODY })
          d.y -= 10.5
          line = word
        } else {
          line = attempt
        }
      }
      if (line) d.page.drawText(line, { x, y: d.y, size: 8, font: reg, color: BODY })
      d.y = saved
      void savedX
    }

    d.y = bodyBottom - 18
  }

  // 3 / 4 side by side
  {
    const half = CONTENT_W / 2 - 10
    const leftX = MARGIN
    const rightX2 = MARGIN + CONTENT_W / 2 + 6
    const startY = d.y
    let yl = startY
    let yr = startY

    // headings
    d.page.drawText('3. PAYMENT TERMS', { x: leftX, y: yl, size: 9.6, font: bold, color: INK })
    d.page.drawText('4. REFUND POLICY', { x: rightX2, y: yr, size: 9.6, font: bold, color: INK })
    yl -= 13
    yr -= 13

    d.page.drawText(`Selected Method: ${txt(input.paymentMethod) || '—'}`, { x: leftX, y: yl, size: 8.8, font: bold, color: INK })
    yl -= 12

    const bullets = [
      'Payment is due prior to service activation.',
      'Payments may be processed via third-party accounts to enable same-day service.',
      'A digital receipt will be issued upon payment.',
    ]
    for (const b of bullets) {
      d.page.drawCircle({ x: leftX + 2, y: yl + 3, size: 1.4, color: INK })
      d.y = yl
      yl = d.para(b, { size: 8.3, width: half - 12, x: leftX + 10, leading: 11 })
    }

    const feeLabel = `$${setupFee.toLocaleString('en-US')}`
    const refund = [
      { lead: `The ${feeLabel} dedicated lane setup fee is refundable after the Client completes their first 3 successful deliveries arranged by ${company}.`, bold: `${feeLabel} dedicated lane setup fee` },
      { lead: 'Other service fees are non-refundable once service begins due to time-sensitive administrative work.', bold: 'non-refundable' },
      { lead: 'Refunds are issued via original payment method within 5–7 business days.', bold: '' },
    ]
    for (const item of refund) {
      d.page.drawCircle({ x: rightX2 + 2, y: yr + 3, size: 1.4, color: INK })
      d.y = yr
      // Lead sentence with the emphasised fragment in bold, wrapped by the
      // same mixed-font wrapper the intro paragraph uses.
      const parts = item.bold ? item.lead.split(item.bold) : [item.lead]
      d.y = yr
      const segs: Array<[string, typeof reg]> = []
      if (parts.length === 2) {
        if (parts[0]) segs.push([parts[0], reg])
        segs.push([item.bold, bold])
        if (parts[1]) segs.push([parts[1], reg])
      } else {
        segs.push([item.lead, reg])
      }
      d.paraSegments(segs, { size: 8.3, leading: 11, width: half - 12, x: rightX2 + 10 })
      yr = d.y
    }
    d.y = Math.min(yl, yr) - 6
  }

  /* ── PAGE 2 ───────────────────────────────────────────────────────────── */
  d.newPage()
  d.section('5. TERMS & LEGAL PROVISIONS', 10)

  const clauses: Array<[string, string]> = [
    [
      'Client Responsibilities:',
      'The Client agrees to provide accurate legal business/driver info; maintain active authority (MC/DOT) and valid insurance (unless Company is assisting with setup); communicate professionally; and refrain from fraud, chargebacks, or misrepresentation.',
    ],
    [
      'No Employer-Employee Relationship:',
      'This Agreement does not create an employment relationship. The Client is an independent carrier and assumes all responsibility for tax, insurance, regulatory compliance, and FMCSA obligations.',
    ],
    [
      'Limitation of Liability:',
      `${company} is not liable for loss of income due to delays, market rates, or missed loads; legal/regulatory penalties due to false information provided by Client; or broker cancellations and third-party payment delays.`,
    ],
    [
      'Term & Termination:',
      'Effective upon payment and remains active until service completion. Either party may terminate in writing at any time. Refund terms apply per Section 4.',
    ],
    [
      'Entire Agreement:',
      'Contains the entire understanding between both parties and supersedes all prior written or oral agreements.',
    ],
  ]

  for (const [lead, rest] of clauses) {
    // Bold lead-in, then the rest of the sentence wrapped on the same paragraph.
    const size = 9.1
    const leading = 13.2
    const leadW = bold.widthOfTextAtSize(lead, size)
    d.page.drawText(lead, { x: MARGIN, y: d.y, size, font: bold, color: INK })
    const words = txt(rest).split(' ')
    let x = MARGIN + leadW + 4
    let line = ''
    for (const word of words) {
      const attempt = line ? `${line} ${word}` : word
      if (x + reg.widthOfTextAtSize(attempt, size) > MARGIN + CONTENT_W && line) {
        d.page.drawText(line, { x, y: d.y, size, font: reg, color: BODY })
        d.y -= leading
        x = MARGIN
        line = word
      } else {
        line = attempt
      }
    }
    if (line) {
      d.page.drawText(line, { x, y: d.y, size, font: reg, color: BODY })
      d.y -= leading
    }
    d.y -= 7
  }

  // Sign-off blocks
  d.y -= 22
  const blockY = d.y
  const blockW = CONTENT_W / 2 - 12
  const rightBlockX = MARGIN + CONTENT_W / 2 + 8

  d.page.drawText('CARRIER SIGN-OFF', { x: MARGIN, y: blockY, size: 9.6, font: bold, color: INK })
  d.page.drawText('SERVICE PROVIDER', { x: rightBlockX, y: blockY, size: 9.6, font: bold, color: INK })

  const lineItem = (x: number, y: number, label: string, value: string, opts: { script?: boolean } = {}) => {
    const size = 8.8
    d.page.drawText(label, { x, y, size, font: reg, color: MUTED })
    const lw = reg.widthOfTextAtSize(label, size)
    if (opts.script) {
      const vx = x + lw + 6
      d.y = y
      d.signatureScript(value, vx, blockW - lw - 6, 12.5)
      const vw = Math.min(d.fonts.script.widthOfTextAtSize(txt(value) || '—', 12.5), blockW - lw - 6)
      d.page.drawLine({ start: { x: vx, y: y - 3 }, end: { x: vx + Math.max(vw, 60) + 2, y: y - 3 }, thickness: 0.7, color: MUTED })
    } else {
      d.page.drawText(txt(value) || '—', { x: x + lw + 6, y, size, font: bold, color: INK })
    }
  }

  let yLeft = blockY - 16
  lineItem(MARGIN, yLeft, 'Signature:', input.signature || input.carrierName, { script: true })
  yLeft -= 16
  lineItem(MARGIN, yLeft, 'Print Name:', input.printName || input.carrierName)
  yLeft -= 16
  lineItem(MARGIN, yLeft, 'Date:', dateLong)

  let yRight = blockY - 16
  lineItem(rightBlockX, yRight, 'Company:', company)
  yRight -= 16
  lineItem(rightBlockX, yRight, 'Representative:', 'Authorized Signatory')
  yRight -= 16
  lineItem(rightBlockX, yRight, 'Signature:', company.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()), { script: true })
  yRight -= 16
  lineItem(rightBlockX, yRight, 'Date:', dateLong)

  d.y = Math.min(yLeft, yRight) - 26
  d.para(
    'Executed electronically under the U.S. ESIGN Act (15 U.S.C. § 7001). A digital record of this signature, the submission time and the submitting IP address is retained by the Company.',
    { size: 7.8, color: MUTED, leading: 11 },
  )

  /* ── PAGE 3 — FMCSA operating authority certificate ───────────────────── */
  d.newPage()
  const boxTop = d.y - 4
  // height is fixed after the NOTE box is drawn; start from a generous bottom
  let boxBottom = FOOTER_Y + 34

  const innerX = MARGIN + 8
  let y3 = boxTop - 24

  // DOT seal: blue disc with a white wedge, drawn as vectors.
  const sealX = innerX + 14
  const sealY = y3 - 6
  d.page.drawCircle({ x: sealX, y: sealY, size: 13, color: BLUE })
  d.page.drawCircle({ x: sealX, y: sealY, size: 6.5, color: rgb(1, 1, 1) })
  d.page.drawCircle({ x: sealX, y: sealY, size: 4.6, color: BLUE })
  d.page.drawRectangle({ x: sealX - 13, y: sealY - 1.6, width: 13, height: 3.2, color: BLUE })

  d.page.drawText('U.S. Department of Transportation', { x: innerX + 38, y: y3, size: 11.5, font: bold, color: INK })
  d.page.drawText('Federal Motor Carrier Safety Administration', { x: innerX + 38, y: y3 - 13, size: 8.6, font: reg, color: BODY })

  const rx = PAGE_W - MARGIN - 22
  const rline = (t: string, y: number, size: number, font: PDFFont, color: RGB = MUTED) => {
    const w = font.widthOfTextAtSize(t, size)
    d.page.drawText(t, { x: rx - w, y, size, font, color })
  }
  rline('1200 New Jersey Ave., S.E.', y3 + 6, 7.8, reg)
  rline('Washington, DC 20590', y3 - 3, 7.8, reg)
  rline('SERVICE DATE', y3 - 13, 8.2, bold, INK)
  rline(dateLong, y3 - 22, 8.2, bold, INK)

  y3 -= 62
  const centered = (text: string, size: number, font: PDFFont, color: RGB, gap: number) => {
    const w = font.widthOfTextAtSize(text, size)
    d.page.drawText(text, { x: (PAGE_W - w) / 2, y: y3, size, font, color })
    y3 -= gap
  }
  centered('CERTIFICATE', 19, reg, INK, 34)
  centered(COMPANY_MC, 14, bold, INK, 18)
  centered(`U.S. DOT No. ${COMPANY_USDOT}`, 10, reg, BODY, 22)
  centered(company, 14, reg, INK, 20)
  centered(`Address: ${upper(COMPANY_ADDRESS)}`, 8.8, reg, MUTED, 30)

  d.y = y3
  d.para(
    "This License is evidence of the applicant's authority to engage in operations, in interstate or foreign commerce, as a broker, arranging for transportation of freight (except household goods) by Motor Vehicle.",
    { size: 9.1, leading: 13.4 },
  )
  d.y -= 6
  d.para(
    'This authority will be effective as long as the broker maintains insurance coverage for the protection of the public (49 CFR 387) and the designation of agents upon whom process may be served (49 CFR 366). The applicant shall also render reasonably continuous and adequate service to the public. Failure to maintain compliance will constitute sufficient grounds for revocation of this authority.',
    { size: 9.1, leading: 13.4 },
  )

  d.y -= 26
  {
    const sig = 'Jeffrey L. Secrist'
    const w = d.fonts.script.widthOfTextAtSize(sig, 15)
    d.page.drawText(sig, { x: (PAGE_W - w) / 2, y: d.y, size: 15, font: d.fonts.script, color: SIGN_BLUE })
    d.y -= 22
    const chief = 'Jeffrey L. Secrist, Chief'
    const cw = bold.widthOfTextAtSize(chief, 10)
    d.page.drawText(chief, { x: (PAGE_W - cw) / 2, y: d.y, size: 10, font: bold, color: INK })
    d.y -= 13
    const div = 'Information Technology Operations Division'
    const dw = reg.widthOfTextAtSize(div, 8.4)
    d.page.drawText(div, { x: (PAGE_W - dw) / 2, y: d.y, size: 8.4, font: reg, color: MUTED })
    d.y -= 26
  }

  // NOTE box
  {
    const noteTop = d.y
    const noteW = CONTENT_W - 40
    const noteX = MARGIN + 20
    let y = noteTop - 16
    d.page.drawText('NOTE:', { x: noteX + 10, y, size: 8.6, font: bold, color: INK })
    y -= 12
    const words = txt(
      'Willful and persistent noncompliance with applicable safety fitness regulations as evidenced by a DOT safety fitness rating of Unsatisfactory or by other indicators, could result in a proceeding requiring the holder of this certificate or permit to show cause why this authority should not be suspended or revoked.',
    ).split(' ')
    let line = ''
    let lineY = y
    for (const word of words) {
      const attempt = line ? `${line} ${word}` : word
      if (reg.widthOfTextAtSize(attempt, 7.9) > noteW - 20) {
        d.page.drawText(line, { x: noteX + 10, y: lineY, size: 7.9, font: reg, color: BODY })
        lineY -= 10.5
        line = word
      } else {
        line = attempt
      }
    }
    if (line) {
      d.page.drawText(line, { x: noteX + 10, y: lineY, size: 7.9, font: reg, color: BODY })
      lineY -= 10.5
    }
    d.page.drawRectangle({
      x: noteX,
      y: lineY + 2,
      width: noteW,
      height: noteTop - lineY - 4,
      borderColor: HAIR,
      borderWidth: 0.8,
    })
    boxBottom = lineY - 14
  }

  // certificate frame — drawn last so it hugs the NOTE box
  d.page.drawRectangle({
    x: MARGIN - 8,
    y: boxBottom,
    width: CONTENT_W + 16,
    height: boxTop - boxBottom,
    borderColor: rgb(0.32, 0.36, 0.45),
    borderWidth: 1.1,
  })

  const bytes = await d.save()
  return { bytes, pageCount: d.pageNo }
}

import {
  buildAgreementClientEmail,
  buildAgreementOwnerEmail,
  type AgreementEmailBrand,
  type AgreementEmailDetails,
} from '../_shared/agreement_email_doc.ts'

import {
  formatUsd,
  resolveAgreementVariant,
  resolveDepositAmount,
  type AgreementVariant,
} from '../_shared/carrier_agreement_variants.ts'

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

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const CTRL_RE = /[\u0000-\u001f\u007f]/g
const s = (v: unknown, max = 200): string => String(v ?? '').replace(CTRL_RE, ' ').trim().slice(0, max)
// WinAnsi-safe: replace characters outside the Latin-1 printable range.
const pdfSafe = (v: string): string =>
  v
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()


interface Submission {
  carrierName: string
  companyName: string
  carrierMc: string
  carrierDot: string
  licenseNumber: string
  truckNumber: string
  phone: string
  email: string
  signature: string
  printName: string
  tier: 'option_established' | 'option_new_authority'
  /** Which agreement page signed it: standard (original URL) or v2 (Agreement2). */
  variant: AgreementVariant
  /** Server-resolved refundable deposit in USD — never supplied by the browser. */
  depositAmount: number
  services: string[]
  paymentMethod: string
  executedAt: Date
}

// ── PDF rendering (fixed 3-page layout, US Letter) ──────────────────────────

const PAGE_W = 612
const PAGE_H = 792
const MARGIN = 54
const CONTENT_W = PAGE_W - MARGIN * 2
const INK = rgb(0.09, 0.09, 0.1)
const MUTED = rgb(0.42, 0.45, 0.5)
const RULE = rgb(0.8, 0.8, 0.82)
const PANEL = rgb(0.965, 0.965, 0.97)

interface Fonts {
  reg: PDFFont
  bold: PDFFont
  oblique: PDFFont
  script: PDFFont
}

function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const words = pdfSafe(text).split(' ').filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !current) {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function drawWrapped(page: PDFPage, font: PDFFont, text: string, x: number, y: number, size: number, maxWidth: number, color = INK, lineHeight = size * 1.42): number {
  let cy = y
  for (const line of wrapText(font, text, size, maxWidth)) {
    page.drawText(line, { x, y: cy, size, font, color })
    cy -= lineHeight
  }
  return cy
}

function pageChrome(page: PDFPage, fonts: Fonts, pageNo: number, totalPages: number, company: CompanyProfile) {
  // Header: document identity + page number
  page.drawText(company.legalName ? `${company.legalName} — Trucking Service Agreement` : 'Trucking Service Agreement', { x: MARGIN, y: PAGE_H - 34, size: 6.5, font: fonts.reg, color: MUTED })
  const pageLabel = `Page ${pageNo} of ${totalPages}`
  page.drawText(pageLabel, { x: PAGE_W - MARGIN - fonts.reg.widthOfTextAtSize(pageLabel, 6.5), y: PAGE_H - 34, size: 6.5, font: fonts.reg, color: MUTED })
  page.drawLine({ start: { x: MARGIN, y: PAGE_H - 42 }, end: { x: PAGE_W - MARGIN, y: PAGE_H - 42 }, thickness: 0.6, color: RULE })
  // Footer
  page.drawLine({ start: { x: MARGIN, y: 44 }, end: { x: PAGE_W - MARGIN, y: 44 }, thickness: 0.6, color: RULE })
  const foot = `${COMPANY_ADDRESS_UPPER} · ${COMPANY_MC} · U.S. DOT No. ${COMPANY_USDOT}`
  page.drawText(foot, { x: (PAGE_W - fonts.reg.widthOfTextAtSize(foot, 6.5)) / 2, y: 31, size: 6.5, font: fonts.reg, color: MUTED })
}

function sectionTitle(page: PDFPage, fonts: Fonts, text: string, y: number): number {
  page.drawText(pdfSafe(text), { x: MARGIN, y, size: 10.5, font: fonts.bold, color: INK })
  page.drawRectangle({ x: MARGIN, y: y - 5, width: 34, height: 2.4, color: INK })
  return y - 26
}

function fieldPair(page: PDFPage, fonts: Fonts, left: { label: string; value: string }, right: { label: string; value: string } | null, y: number): number {
  const colW = (CONTENT_W - 24) / 2
  const drawCell = (cell: { label: string; value: string }, x: number) => {
    page.drawText(pdfSafe(cell.label).toUpperCase(), { x, y, size: 6.3, font: fonts.bold, color: MUTED })
    const value = pdfSafe(cell.value) || '-'
    drawWrapped(page, fonts.bold, value, x, y - 12, 9, colW, INK, 11)
  }
  drawCell(left, MARGIN)
  if (right) drawCell(right, MARGIN + colW + 24)
  return y - 34
}

function bullet(page: PDFPage, fonts: Fonts, text: string, y: number, maxWidth = CONTENT_W - 12): number {
  page.drawText('•', { x: MARGIN + 2, y, size: 9, font: fonts.reg, color: INK })
  return drawWrapped(page, fonts.reg, text, MARGIN + 12, y, 8.6, maxWidth - 12, INK, 11.8) - 3
}

async function renderAgreementPdf(sub: Submission, company: CompanyProfile): Promise<Uint8Array> {
  // Round 15: page-for-page copy of the agreement the company has always issued
  // (letterhead + sections 1–4 on page 1, terms and sign-off on page 2, FMCSA
  // certificate on page 3). `company` stays in the signature for existing callers.
  void company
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
    variant: sub.variant,
  })
  return bytes
}

const sanitizeFilename = (name: string): string =>
  pdfSafe(name)
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'Carrier'

// ── Handler ──────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const ip = clientIp(req)
  if (!(await withinRateLimit(ip))) {
    return json({ error: 'Too many attempts. Please wait a minute and try again.' }, 429)
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Request body must be JSON.' }, 400)
  }

  // Honeypot: real users never fill the hidden dispatch-company field.
  if (s(body.dispatchCompany, 200) !== '') {
    return json({ ok: true })
  }

  const carrierName = s(body.carrierName, 120)
  const email = s(body.email, 254).toLowerCase()
  const signature = s(body.signature, 120)
  const printName = s(body.printName, 120)
  if (carrierName.length < 2) return json({ error: 'Carrier name is required.' }, 400)
  if (!EMAIL_RE.test(email)) return json({ error: 'A valid email address is required.' }, 400)
  if (signature.length < 2) return json({ error: 'Please type your full name to sign.' }, 400)
  if (printName.length < 2) return json({ error: 'Print legal name is required.' }, 400)

  const tier = body.tier === 'option_new_authority' ? 'option_new_authority' : 'option_established'
  // The page posts only its variant id. Any amount in the body is ignored: the
  // deposit is resolved here from the variant + lane option.
  const variant = resolveAgreementVariant(body.variant)
  const depositAmount = resolveDepositAmount(variant, tier)
  const services = Array.isArray(body.services)
    ? body.services.map((v) => s(v, 200)).filter((v) => v.length > 0).slice(0, 12)
    : []

  const submission: Submission = {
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
    paymentMethod: s(body.paymentMethod, 120) || 'Factoring',
    executedAt: new Date(),
  }

  let admin: Admin
  try {
    admin = serviceClient()
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
  // ── 1) Persist the submission FIRST ─────────────────────────────────────
  //    The browser gets its answer from this block and nothing else: no PDF is
  //    rendered and no SMTP connection is opened before the response goes out.
  const dbStarted = Date.now()
  const { data: recordRow, error: recordError } = await admin
    .from('carrier_agreement_submissions')
    .insert({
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
      email_status: 'queued',
      submitted_ip: clientIp(req),
    })
    .select('id')
    .single()
  if (recordError) console.error('carrier-agreement-submit record insert failed:', recordError.message)
  const submissionId = (recordRow as { id?: string } | null)?.id ?? null
  const dbMs = Date.now() - dbStarted

  // Same naming convention as the emails the desk has always sent:
  //   <Company>_Trucking_Agreement_<Carrier>_<epoch>.pdf
  const filename = `United_World_Express_Inc_Trucking_Agreement_${sanitizeFilename(carrierName)}_${Math.floor(Date.now() / 1000)}.pdf`
  const pdfPath = `carrier-agreements/${filename}`

  // ── 2) PDF + both emails, after the response, inside waitUntil ───────────
  const finishInBackground = async (): Promise<void> => {
    const started = Date.now()
    const company = await loadCompanyProfile(admin)
    const esc = escapeHtml
    const selectedOption =
      tier === 'option_new_authority'
        ? `New-Limited Operating History – ${formatUsd(depositAmount)} refundable deposit`
        : 'Established Carrier – No Deposit'
    const executedAtLong = submission.executedAt.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'America/Chicago',
    })

    // Both emails now come from _shared/agreement_email_doc.ts so the packet is
    // identical everywhere: the owner copy is the plain ditto, the client copy
    // is the branded confirmation.
    const brand: AgreementEmailBrand = {
      legalName: company.legalName || COMPANY_LEGAL_NAME,
      address: COMPANY_ADDRESS,
      authorityLine: AUTHORITY_LINE,
      phonePrimary: company.emailPhone1 || COMPANY_PHONE_PRIMARY,
      phonesLine: COMPANY_PHONES_LINE,
      onboardingEmail: company.emailOnboarding || INSURANCE_OWNER_EMAIL,
    }
    const emailDetails: AgreementEmailDetails = {
      carrierName,
      companyName: submission.companyName,
      carrierMc: submission.carrierMc,
      carrierDot: submission.carrierDot,
      phone: submission.phone,
      email,
      paymentMethod: submission.paymentMethod,
      executedAtLong,
      selectedOption,
    }
    const clientMail = buildAgreementClientEmail(emailDetails, brand)
    const ownerMail = buildAgreementOwnerEmail(emailDetails)

    let pdfBytes: Uint8Array
    const pdfStarted = Date.now()
    try {
      pdfBytes = await renderAgreementPdf(submission, company)
    } catch (err) {
      console.error('carrier-agreement-submit render failed', err)
      if (submissionId) await admin.from('carrier_agreement_submissions').update({ email_status: 'failed' }).eq('id', submissionId)
      return
    }
    const pdfMs = Date.now() - pdfStarted

    const uploadStarted = Date.now()
    const { error: uploadError } = await admin.storage.from('documents').upload(pdfPath, pdfBytes, {
      contentType: 'application/pdf',
      upsert: true,
    })
    if (uploadError) console.error('carrier-agreement-submit storage upload failed (email still sent):', uploadError.message)
    const uploadMs = Date.now() - uploadStarted
    const storedPath = uploadError ? null : pdfPath

    if (submissionId) {
      await admin
        .from('carrier_agreement_submissions')
        .update({ pdf_path: storedPath, pdf_filename: filename, email_status: 'sent' })
        .eq('id', submissionId)
    }

    const attachment = { filename, contentBase64: bytesToBase64(pdfBytes), contentType: 'application/pdf' }
    const timing = { pdf_ms: pdfMs, upload_ms: uploadMs, db_ms: dbMs }
    const ownerMailbox = ownerCopyFor('onboarding', company)

    const outcomes = await runEmailJobsSequentially([
      {
        admin,
        type: 'agreement_email',
        relatedId: submissionId,
        relatedType: 'carrier_agreement',
        recipient: email,
        variant: 'executed',
        actor: null,
        flow: 'onboarding',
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
          submission_id: submissionId,
        },
        buildMessage: async () => ({
          to: [email],
          subject: clientMail.subject,
          html: clientMail.html,
          text: clientMail.text,
          attachments: [attachment],
        }),
      },
      {
        admin,
        type: 'agreement_email',
        relatedId: submissionId,
        relatedType: 'carrier_agreement',
        recipient: ownerMailbox,
        variant: 'onboarding_copy',
        actor: null,
        flow: 'notifications',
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
          submission_id: submissionId,
        },
        buildMessage: async () => ({
          to: [ownerMailbox],
          subject: ownerMail.subject,
          html: ownerMail.html,
          text: ownerMail.text,
          replyTo: email,
          attachments: [attachment],
        }),
      },
    ])

    const emailStatus = outcomes.every((o) => o.kind === 'sent' || o.kind === 'duplicate')
      ? 'sent'
      : outcomes.some((o) => o.kind === 'missing_secret')
        ? 'missing_secret'
        : 'failed'
    if (submissionId) await admin.from('carrier_agreement_submissions').update({ email_status: emailStatus }).eq('id', submissionId)
    console.log(
      `carrier-agreement-submit background done in ${Date.now() - started}ms (db ${dbMs}ms, pdf ${pdfMs}ms, upload ${uploadMs}ms, recipients ${outcomes.length})`,
    )
  }

  // ── 3) Answer the browser now; the slow half runs in the background ──────
  const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime
  if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(finishInBackground())
  else await finishInBackground()

  return json({
    ok: true,
    email: 'queued',
    variant,
    deposit_amount: depositAmount,
    submission_id: submissionId,
    response_ms: Date.now() - dbStarted,
    ...(recordError ? { record_warning: 'submission_not_recorded' } : {}),
  })
})
