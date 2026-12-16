// ─────────────────────────────────────────────────────────────────────────────
//  our team — send-quote-emails edge function (INTERNAL worker)
//
//  POST /functions/v1/send-quote-emails   { "id": "<quote_requests.id>",
//                                           "received_ms": 412, "db_ms": 233 }
//  Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>
//
//  Round 14b / A4. submit-quote stores the request and answers the browser
//  immediately, then dispatches THIS function (fire-and-forget) so the customer
//  never waits on SMTP. Nothing else may call it: it requires the service-role
//  key, which only edge functions hold.
//
//  It loads the stored row (so the email body is what the database says, not
//  whatever the network said), then sends the owner copy and the customer
//  confirmation in parallel through the shared job_log runner (type
//  quote_email). A redelivery of the same quote is idempotent — the job key
//  includes quote id + variant, so a retry never double-sends.
//
//  Deploy:  supabase functions deploy send-quote-emails   (verify_jwt = false)
// ─────────────────────────────────────────────────────────────────────────────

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

// ─────────────────────────────────────────────────────────────────────────────
//  Shared: the two emails a website quote request produces.
//
//    owner     → QUOTE_OWNER_EMAIL, From onboarding@ (display "United World
//                Express"), Reply-To = THE CUSTOMER, subject
//                "New Quote Request – <Full Name> – <Service of Interest>",
//                body with every field + the date/time it was submitted.
//    customer  → confirmation, From onboarding@, Reply-To onboarding@, subject
//                "We received your request – United World Express", short
//                thanks + a summary of what they sent + "within 24 hours" +
//                (702) 495-6260 + the Las Vegas address.
//
//  Both run through the shared job_log runner (type quote_email), in parallel,
//  over the pooled onboarding transport — so /admin/jobs can see and Retry
//  them, and the timings land in job_log.meta.timings.
//
//  Called by send-quote-emails (the background worker). NEVER by the public
//  request path — the form's response must not wait for SMTP.
// ─────────────────────────────────────────────────────────────────────────────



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


export interface QuoteRecord {
  id: string
  name: string
  email: string
  phone: string
  service: string
  message: string
  created_at: string
}

/** "December 7, 2026 at 6:42 PM (Las Vegas)" */
export function formatSubmittedAt(date: Date): string {
  const datePart = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
  return `${datePart} at ${timePart} (Las Vegas)`
}

const shell = (title: string, inner: string): string => `
<div style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e6e6e8;border-radius:14px;overflow:hidden;">
    <div style="background:#b41211;padding:18px 24px;">
      <p style="margin:0;color:#ffffff;font-size:12px;letter-spacing:.18em;text-transform:uppercase;font-weight:700;">United World Express</p>
      <h1 style="margin:6px 0 0;color:#ffffff;font-size:19px;line-height:1.3;font-weight:700;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;color:#1e1e1e;font-size:14px;line-height:1.65;">${inner}</div>
    <div style="padding:16px 24px;border-top:1px solid #ececee;color:#6b6b6b;font-size:12px;line-height:1.6;">
      ${escapeHtml(COMPANY_LEGAL_NAME)} &middot; ${escapeHtml(COMPANY_ADDRESS)}<br>
      ${escapeHtml(COMPANY_PHONES_LINE)} &middot; ${COMPANY_MC} &middot; U.S. DOT No. ${COMPANY_USDOT}
    </div>
  </div>
</div>`

const row = (label: string, value: string, htmlValue = false): string => `
  <tr>
    <td style="padding:9px 12px;border-bottom:1px solid #eeeef0;color:#6b6b6b;font-size:12px;text-transform:uppercase;letter-spacing:.08em;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td>
    <td style="padding:9px 12px;border-bottom:1px solid #eeeef0;color:#1e1e1e;font-size:14px;font-weight:600;vertical-align:top;">${htmlValue ? value : escapeHtml(value)}</td>
  </tr>`

export function ownerEmail(q: QuoteRecord, submittedAt: string): { subject: string; html: string } {
  const subject = `New Quote Request – ${q.name} – ${q.service}`
  const inner = `
    <p style="margin:0 0 16px;">A new quote request came in from the website.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;border:1px solid #eeeef0;border-radius:10px;overflow:hidden;">
      ${row('Full name', q.name)}
      ${row('Email', `<a href="mailto:${escapeHtml(q.email)}" style="color:#b41211;text-decoration:none;font-weight:600;">${escapeHtml(q.email)}</a>`, true)}
      ${row('Phone', `<a href="tel:${escapeHtml(q.phone.replace(/[^\d+]/g, ''))}" style="color:#b41211;text-decoration:none;font-weight:600;">${escapeHtml(q.phone)}</a>`, true)}
      ${row('Service of interest', q.service)}
      ${row('Submitted', submittedAt)}
      ${row('Quote ID', q.id)}
    </table>
    <p style="margin:18px 0 6px;color:#6b6b6b;font-size:12px;text-transform:uppercase;letter-spacing:.08em;">Message</p>
    <div style="white-space:pre-wrap;background:#fafafa;border:1px solid #eeeef0;border-radius:10px;padding:14px;color:#1e1e1e;font-size:14px;line-height:1.6;">${escapeHtml(q.message)}</div>
    <p style="margin:18px 0 0;color:#6b6b6b;font-size:13px;">Reply to this email to answer ${escapeHtml(q.name)} directly — Reply-To is set to the customer.</p>`
  return { subject, html: shell(`New quote request — ${q.name}`, inner) }
}

export function customerEmail(q: QuoteRecord, submittedAt: string): { subject: string; html: string } {
  const subject = 'We received your request – United World Express'
  const inner = `
    <p style="margin:0 0 12px;">Hi ${escapeHtml(q.name.split(' ')[0] || q.name)},</p>
    <p style="margin:0 0 16px;">Thanks for reaching out to United World Express. Your request is in — a specialist will get back to you <strong>within 24 hours</strong>.</p>
    <p style="margin:0 0 6px;color:#6b6b6b;font-size:12px;text-transform:uppercase;letter-spacing:.08em;">What you sent us</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;border:1px solid #eeeef0;border-radius:10px;overflow:hidden;">
      ${row('Full name', q.name)}
      ${row('Email', q.email)}
      ${row('Phone', q.phone)}
      ${row('Service of interest', q.service)}
      ${row('Submitted', submittedAt)}
    </table>
    <div style="white-space:pre-wrap;background:#fafafa;border:1px solid #eeeef0;border-radius:10px;padding:14px;margin-top:14px;color:#1e1e1e;font-size:14px;line-height:1.6;">${escapeHtml(q.message)}</div>
    <p style="margin:18px 0 0;">Need us sooner? Call <a href="tel:+17024956260" style="color:#b41211;font-weight:700;text-decoration:none;">${escapeHtml(COMPANY_PHONE_PRIMARY)}</a> — dispatchers answer during business hours.</p>
    <p style="margin:12px 0 0;color:#6b6b6b;font-size:13px;">${escapeHtml(COMPANY_LEGAL_NAME)} · ${escapeHtml(COMPANY_ADDRESS)}</p>`
  return { subject, html: shell('We received your request', inner) }
}

/**
 * Send both emails for one stored quote, in parallel. Never throws.
 * Returns what each job did so the caller can report it.
 */
export async function sendQuoteEmails(
  admin: Admin,
  quote: QuoteRecord,
  ctx: { receivedMs?: number; dbMs?: number } = {},
): Promise<{ owner: string; customer: string }> {
  try {
    const profile = await loadCompanyProfile(admin)
    const owner = quoteOwnerEmail({ emailQuoteOwner: profile.emailOnboarding })
    const submittedAt = formatSubmittedAt(new Date(quote.created_at))
    const ownerMessage = ownerEmail(quote, submittedAt)
    const customerMessage = customerEmail(quote, submittedAt)

    const results = await runEmailJobsInParallel([
      {
        admin,
        type: 'quote_email',
        relatedId: quote.id,
        relatedType: 'quote_request',
        recipient: owner,
        variant: 'owner',
        flow: 'onboarding',
        meta: { quote_id: quote.id, kind: 'owner', received_ms: ctx.receivedMs ?? null, customer_email: quote.email },
        timing: { db_ms: ctx.dbMs ?? 0 },
        buildMessage: async () => ({
          to: [owner],
          subject: ownerMessage.subject,
          html: ownerMessage.html,
          // The owner answers the CUSTOMER by hitting Reply.
          replyTo: quote.email,
        }),
      },
      {
        admin,
        type: 'quote_email',
        relatedId: quote.id,
        relatedType: 'quote_request',
        recipient: quote.email,
        variant: 'customer',
        flow: 'onboarding',
        meta: { quote_id: quote.id, kind: 'customer', received_ms: ctx.receivedMs ?? null },
        timing: { db_ms: ctx.dbMs ?? 0 },
        buildMessage: async () => ({
          to: [quote.email],
          subject: customerMessage.subject,
          html: customerMessage.html,
        }),
      },
    ])

    for (const result of results) {
      if (result.kind === 'failed') console.error('quote email failed:', result.error)
    }
    return { owner: results[0]?.kind ?? 'unknown', customer: results[1]?.kind ?? 'unknown' }
  } catch (err) {
    const message = (err as Error)?.message ?? String(err)
    console.error('quote email dispatch failed:', message)
    await logTerminalFailure(admin, {
      type: 'quote_email',
      relatedId: quote.id,
      relatedType: 'quote_request',
      recipient: null,
      error: `dispatch_failed: ${message}`,
      meta: { quote_id: quote.id },
    })
    return { owner: 'error', customer: 'error' }
  }
}


const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405)

  // Internal-only: the service-role key is the credential.
  const expected = `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''}`
  if (!expected.endsWith('Bearer') && req.headers.get('authorization') !== expected) {
    return json({ ok: false, error: 'Unauthorized.' }, 401)
  }

  let payload: { id?: string; received_ms?: number; db_ms?: number }
  try {
    payload = (await req.json()) as typeof payload
  } catch {
    return json({ ok: false, error: 'Invalid request.' }, 400)
  }
  const id = String(payload.id ?? '').trim()
  if (!id) return json({ ok: false, error: 'Missing quote id.' }, 400)

  const admin = serviceClient()
  const { data, error } = await admin
    .from('quote_requests')
    .select('id, name, email, phone, service, message, created_at')
    .eq('id', id)
    .maybeSingle()
  if (error || !data) {
    console.error('send-quote-emails: quote not found', id, error?.message ?? '')
    return json({ ok: false, error: 'Quote not found.' }, 404)
  }

  const result = await sendQuoteEmails(admin, data as QuoteRecord, {
    receivedMs: Number(payload.received_ms ?? 0) || undefined,
    dbMs: Number(payload.db_ms ?? 0) || undefined,
  })
  return json({ ok: true, ...result })
})
