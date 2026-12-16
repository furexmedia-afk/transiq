// United World Express — retry-email-job edge function (staff: owner/dispatch)
//
// POST /functions/v1/retry-email-job   { "job_id": <number> }
//
// Retries ONE failed or missing_secret job_log row — the email is re-sent to
// the SAME recipient with the SAME content (same revision, same stored PDF /
// sign link), reusing the SAME idempotency key with attempts+1. A succeeded
// row returns already_sent and NEVER re-sends. Pending rows are rejected
// (they may be in flight — refresh the page).
//
// Dispatch by job type:
//   ratecon_email    → re-run send-ratecon-email for that revision
//   agreement_email  → re-run the agreement signing-link email
//   signed_copy_email→ re-run the signed-copy email (carrier or billing)
//   delivery_email   → re-run the staff delivery notice for that load
//
// Deploy:  supabase functions deploy retry-email-job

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

// Shared: staff auth for edge functions — caller must be a signed-in staff
// member holding one of the given roles (default: owner or dispatch).
// The service role is used ONLY for the role lookup (server-side).
import { createClient } from 'jsr:@supabase/supabase-js@2'

export interface StaffAuthOk {
  userId: string
  email: string | null
}

export async function requireStaffRole(
  req: Request,
  roles: string[] = ['owner', 'dispatch'],
): Promise<StaffAuthOk | Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return jsonError('Missing Authorization header', 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonError('Function is missing Supabase env configuration', 500)
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const {
    data: { user },
    error,
  } = await callerClient.auth.getUser()
  if (error || !user) return jsonError('Invalid or expired session', 401)

  const admin = createClient(supabaseUrl, serviceRoleKey)
  const { data: callerRoles, error: rolesError } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
  if (rolesError) return jsonError(`Role lookup failed: ${rolesError.message}`, 500)
  const held = new Set((callerRoles ?? []).map((row: { role: string }) => row.role))
  const allowed = roles.some((role) => held.has(role))
  if (!allowed) return jsonError(`Requires ${roles.join(' or ')} role`, 403)

  return { userId: user.id, email: user.email ?? null }
}

export function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

// Shared: the RateCon email — HTML with the stored PDF attached, sign link
// inside. Used by send-ratecon-email (staff action), RateCon History
// (resend/test) and retry-email-job (retry of a failed/missing_secret job).
//
// Guarantees (spec 2026-11-30):
//   • Same revision + same PDF, always — never creates a document, a
//     revision, or (while a link is still valid) a new token.
//   • One email per (ratecon_email, ratecons, id, rev<N>, recipient), ever.
//     A succeeded job for that key means no second email is sent — the
//     resend path instead keeps the SAME link alive (expiry extended) and
//     reports already_sent so staff can read the link to the carrier.
//   • A retry of a failed job reuses the same key and increments attempts.
//   • Missing SMTP secrets never fail the issue flow — the job is logged as
//     missing_secret and the link is returned for manual delivery.
//   • The sign link is 256-bit hex, tied to the revision it was minted for,
//     expiring (company sign_link_ttl_days, 1..30, default 7).
//   • Every non-test send BCC's the company billing inbox — the same email
//     the carrier receives also lands in the billing inbox.


// ─────────────────────────────────────────────────────────────────────────────
//  Shared background-pipeline helpers (RateCon PDF → email → signature).
//
//  Every admin/carrier click must answer in well under a second, so the slow
//  work runs after the response inside EdgeRuntime.waitUntil(). This module
//  gives those background tasks the three things they need:
//
//    logStage()      one job_log row per stage transition, so /admin/jobs shows
//                    exactly where a pipeline stopped (stage is in meta.stage).
//    withRetries()   bounded retries with backoff; the final failure is logged
//                    as `failed` and an ALERT EMAIL goes to the owner.
//    waitForRateconPdf()  the send job blocks here until the render lands, so
//                    a carrier never receives a RateCon without its PDF.
//
//  Alert recipient: ALERT_EMAIL secret, else the onboarding desk.
// ─────────────────────────────────────────────────────────────────────────────

import { createClient } from 'jsr:@supabase/supabase-js@2'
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


const EMAIL_TYPES = ['ratecon_email', 'signed_copy_email', 'quote_email', 'agreement_email', 'delivery_email', 'pipeline_alert']

export type EmailBudget = {
  ok: boolean
  used: number
  cap: number
  burst: number
  burstCap: number
  cooldownUntil: string | null
  reason: string | null
}


// deno-lint-ignore no-explicit-any
type Admin = any

export const ALERT_FALLBACK = 'onboarding@unitedworldexpressinc.com'

export function alertRecipient(): string {
  const fromEnv = (Deno.env.get('ALERT_EMAIL') ?? '').trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEnv) ? fromEnv : ALERT_FALLBACK
}

export function runInBackground(task: () => Promise<void>): void {
  const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime
  const guarded = task().catch((err) => console.error('background task crashed:', (err as Error)?.message ?? err))
  if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(guarded)
  else void guarded
}

/** A Supabase client that carries the CALLER's JWT (so auth.uid() works in RPCs). */
export function callerClient(req: Request) {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const client = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return { client, token }
}

export interface StageLogArgs {
  type: 'ratecon_pdf' | 'pipeline_alert' | 'ratecon_email' | 'signed_copy_email'
  relatedId: string | null
  relatedType: string | null
  stage: string
  status: 'started' | 'retrying' | 'succeeded' | 'failed'
  error?: string | null
  meta?: Record<string, unknown>
}

/** One job_log row per stage transition. Never throws. */
export async function logStage(admin: Admin, args: StageLogArgs): Promise<void> {
  const { error } = await admin.from('job_log').insert({
    type: args.type,
    related_id: args.relatedId,
    related_type: args.relatedType,
    recipient: null,
    status: args.status,
    attempts: 0,
    idempotency_key: null,
    error: args.error ?? null,
    meta: { stage: args.stage, ...(args.meta ?? {}) },
    actor: null,
  })
  if (error) console.error('pipeline logStage failed:', error.message)
}

export interface RetryResult<T> {
  ok: boolean
  value?: T
  error?: string
  attempts: number
  ms: number
}

/**
 * Run `run` up to `attempts` times with linear backoff. Each failure is logged
 * with its stage; the last one triggers the alert email.
 */
export async function withRetries<T>(
  admin: Admin,
  args: {
    type: StageLogArgs['type']
    relatedId: string | null
    relatedType: string | null
    stage: string
    attempts?: number
    baseDelayMs?: number
    meta?: Record<string, unknown>
    /** Log successful attempts too. Default false — only failures need a row. */
    logSuccess?: boolean
  },
  run: (attempt: number) => Promise<T>,
): Promise<RetryResult<T>> {
  const attempts = Math.max(1, args.attempts ?? 3)
  const baseDelay = Math.max(0, args.baseDelayMs ?? 500)
  const started = Date.now()
  let lastError = ''

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const value = await run(attempt)
      if (args.logSuccess) {
        await logStage(admin, {
          type: args.type,
          relatedId: args.relatedId,
          relatedType: args.relatedType,
          stage: args.stage,
          status: 'succeeded',
          meta: { ...(args.meta ?? {}), attempt, ms: Date.now() - started },
        })
      }
      return { ok: true, value, attempts: attempt, ms: Date.now() - started }
    } catch (err) {
      lastError = (err as Error)?.message ?? String(err)
      const exhausted = attempt === attempts
      await logStage(admin, {
        type: args.type,
        relatedId: args.relatedId,
        relatedType: args.relatedType,
        stage: args.stage,
        status: exhausted ? 'failed' : 'retrying',
        error: lastError.slice(0, 500),
        meta: { ...(args.meta ?? {}), attempt, attempts },
      })
      if (!exhausted) await new Promise((r) => setTimeout(r, baseDelay * attempt))
    }
  }

  await alertPipelineFailure(admin, {
    type: args.type,
    relatedId: args.relatedId,
    relatedType: args.relatedType,
    stage: args.stage,
    error: lastError,
  })
  return { ok: false, error: lastError, attempts, ms: Date.now() - started }
}

/** Alert the owner that a pipeline gave up. Best effort — never throws. */
export async function alertPipelineFailure(
  admin: Admin,
  args: {
    type: string
    relatedId: string | null
    relatedType: string | null
    stage: string
    error: string
    context?: Record<string, unknown>
  },
): Promise<void> {
  try {
    const to = alertRecipient()
    // An alert is one more outbound message: if the mailbox is at (or past) its
    // hourly cap, sending it just earns another 451. Record it and move on — the
    // row in Admin → Jobs is what the operator acts on anyway.
    const budget = await emailBudget(admin).catch(() => ({ ok: true } as EmailBudget))
    if (!budget.ok) {
      await logStage(admin, {
        type: 'pipeline_alert',
        relatedId: args.relatedId,
        relatedType: args.relatedType,
        stage: args.stage,
        status: 'skipped',
        error: `alert_not_sent: ${budget.reason ?? 'mailbox guard active'}`,
        meta: { to, wouldHaveAlerted: true },
      })
      return
    }
    const company = await loadCompanyProfile(admin).catch(() => null)
    const rows = Object.entries({ stage: args.stage, type: args.type, record: args.relatedId ?? '—', error: args.error, ...(args.context ?? {}) })
      .map(([k, v]) => `<tr><td style="padding:4px 10px;border-bottom:1px solid #eee;font-weight:bold;">${k}</td><td style="padding:4px 10px;border-bottom:1px solid #eee;">${String(v ?? '').replace(/</g, '&lt;')}</td></tr>`)
      .join('')
    const result = await sendSmtpMail(
      {
        to: [to],
        subject: `⚠️ ${company?.legalName ?? 'United World Express'} pipeline failure — ${args.stage}`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#111">
  <p style="margin:0 0 12px"><strong>A background step failed and ran out of retries.</strong></p>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px">${rows}</table>
  <p style="margin:14px 0 0;color:#6b7280">Retry it from Admin → Jobs, or re-run the step from the record.</p>
</div>`,
      },
      'notifications',
      company,
    )
    await logStage(admin, {
      type: 'pipeline_alert',
      relatedId: args.relatedId,
      relatedType: args.relatedType,
      stage: args.stage,
      status: result.ok ? 'succeeded' : 'failed',
      error: result.ok ? null : result.error ?? 'alert_failed',
      meta: { to },
    })
  } catch (err) {
    console.error('alertPipelineFailure crashed:', (err as Error)?.message ?? err)
  }
}

/**
 * Outbound mail — no limit by default.
 *
 * Sending is unlimited: the business sends as many RateCons, agreements and
 * copies as it needs. The two knobs below exist only as an emergency brake and
 * are OFF unless someone deliberately sets them:
 *
 *   SMTP_BURST_CAP        messages per 10 minutes   (0/unset = unlimited)
 *   SMTP_HOURLY_CAP       messages per hour          (0/unset = unlimited)
 *   SMTP_COOLDOWN_MINUTES pause after a provider 451 (0/unset = never pause)
 *
 * With all three unset the guard performs no queries at all — a send goes
 * straight to SMTP.
 */
export async function emailBudget(admin: Admin): Promise<EmailBudget> {
  const burstCap = Number(Deno.env.get('SMTP_BURST_CAP') ?? '0')
  const hourlyCap = Number(Deno.env.get('SMTP_HOURLY_CAP') ?? '0')
  const cooldownMinutes = Number(Deno.env.get('SMTP_COOLDOWN_MINUTES') ?? '0')

  const unlimited: EmailBudget = {
    ok: true, used: 0, cap: hourlyCap, burst: 0, burstCap, cooldownUntil: null, reason: null,
  }
  if (!burstCap && !hourlyCap && !cooldownMinutes) return unlimited

  const now = Date.now()
  const since10 = new Date(now - 10 * 60 * 1000).toISOString()
  const since60 = new Date(now - 60 * 60 * 1000).toISOString()

  const [{ count: burst }, { count: hourly }, guard] = await Promise.all([
    admin.from('job_log').select('id', { count: 'exact', head: true })
      .eq('status', 'succeeded').in('type', EMAIL_TYPES).gte('created_at', since10),
    admin.from('job_log').select('id', { count: 'exact', head: true })
      .eq('status', 'succeeded').in('type', EMAIL_TYPES).gte('created_at', since60),
    cooldownMinutes
      ? admin.from('email_guard').select('cooldown_until, reason').eq('id', 1).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const cooldownUntil = (guard.data as { cooldown_until?: string | null } | null)?.cooldown_until ?? null
  const cooling = cooldownMinutes > 0 && Boolean(cooldownUntil && new Date(cooldownUntil).getTime() > now)
  const used10 = burst ?? 0
  const used60 = hourly ?? 0

  const reason = cooling
    ? `cooldown until ${cooldownUntil}`
    : burstCap > 0 && used10 >= burstCap
      ? `burst ${used10}/${burstCap} in the last 10 minutes`
      : hourlyCap > 0 && used60 >= hourlyCap
        ? `hourly ${used60}/${hourlyCap}`
        : null

  return { ok: reason === null, used: used60, cap: hourlyCap, burst: used10, burstCap, cooldownUntil, reason }
}

/** Record a provider rate limit so the next attempts wait instead of hammering. */
export async function noteEmailRateLimit(admin: Admin, reason: string, minutes = 15): Promise<void> {
  const until = new Date(Date.now() + minutes * 60 * 1000).toISOString()
  const { error } = await admin
    .from('email_guard')
    .upsert({ id: 1, cooldown_until: until, reason: reason.slice(0, 300), updated_at: new Date().toISOString() })
  if (error) console.error('noteEmailRateLimit failed:', error.message)
  else console.log(`email cooldown set until ${until} — ${reason.slice(0, 120)}`)
}

/**
 * Block until the RateCon's PDF exists (the render runs in another isolate).
 * Returns the storage path, or a clear error the caller can act on.
 */
export async function waitForRateconPdf(
  admin: Admin,
  rateconId: string,
  timeoutMs = 45000,
): Promise<{ ok: true; path: string } | { ok: false; error: string; stage: string }> {
  const started = Date.now()
  for (;;) {
    const { data, error } = await admin
      .from('ratecons')
      .select('status, pdf_path, pdf_status, pdf_error')
      .eq('id', rateconId)
      .maybeSingle()
    if (error) return { ok: false, error: `ratecon_lookup_failed: ${error.message}`, stage: 'wait_for_pdf' }
    if (data?.pdf_path) return { ok: true, path: String(data.pdf_path) }
    if (data?.pdf_status === 'failed') {
      return { ok: false, error: `pdf_generation_failed: ${data.pdf_error ?? 'renderer error'}`, stage: 'wait_for_pdf' }
    }
    if (Date.now() - started > timeoutMs) {
      return { ok: false, error: `pdf_not_ready_after_${Math.round(timeoutMs / 1000)}s`, stage: 'wait_for_pdf' }
    }
    await new Promise((r) => setTimeout(r, 400))
  }
}



// Shared: builds the Rate Confirmation signature-email HTML.
// Pure string work — no I/O, no secrets — so it stays unit-testable in node
// and safe to import from any function. The layout is Gmail-safe: fixed
// 600px table, role="presentation", inline CSS only, VML roundrect for the
// button in Outlook, hidden preheader text.



interface SnapshotStop {
  label?: unknown
  pickup_address?: unknown
  delivery_address?: unknown
  appointment_date?: unknown
  appointment_time?: unknown
  appointment_tz?: unknown
}

const s = (value: unknown): string => String(value ?? '').trim()

const fmtMoney = (cents: unknown): string => {
  const n = Number(cents)
  if (!Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n / 100)
}

/** "Dec 10, 2026 · 08:00 (America/Chicago)" — date is rendered UTC-safe (date-only). */
const fmtAppointment = (dateRaw: unknown, timeRaw: unknown, tzRaw: unknown): string => {
  const dateText = s(dateRaw)
  const timeText = s(timeRaw)
  const tz = s(tzRaw)
  let dateLabel = dateText
  const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText)
  if (parsed) {
    const d = new Date(Date.UTC(Number(parsed[1]), Number(parsed[2]) - 1, Number(parsed[3])))
    if (!Number.isNaN(d.getTime())) {
      dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    }
  }
  return [dateLabel, timeText, tz ? `(${tz})` : ''].filter(Boolean).join(' ')
}

const telHref = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`

export function buildEmailHtml(args: {
  company: CompanyProfile
  carrierName: string
  pro: string
  snapshot: Record<string, unknown>
  signLink: string
}): string {
  const { company, carrierName, pro, snapshot, signLink } = args
  const esc = escapeHtml
  const stopsRaw = Array.isArray(snapshot.stops) ? (snapshot.stops as SnapshotStop[]) : []
  const firstLeg = stopsRaw[0]
  const lastLeg = stopsRaw.length > 0 ? stopsRaw[stopsRaw.length - 1] : undefined
  // Routes are legs (Outbound / Return): pickup = outbound pickup, delivery =
  // final destination of the last leg. Empty snapshot → em-dashes.
  const pickupAddr = esc(s(firstLeg?.pickup_address) || '—')
  const deliveryAddr = esc(s(lastLeg?.delivery_address) || '—')
  const pickupAppt = esc(fmtAppointment(firstLeg?.appointment_date, firstLeg?.appointment_time, firstLeg?.appointment_tz) || '—')
  const deliveryAppt = esc(fmtAppointment(lastLeg?.appointment_date, lastLeg?.appointment_time, lastLeg?.appointment_tz) || '—')

  const driver = esc(s(snapshot.carrier_driver_name) || '—')
  const truck = esc(s(snapshot.carrier_truck) || '—')
  const trailer = esc(s(snapshot.carrier_trailer) || '—')
  const rate = esc(fmtMoney(snapshot.total_rate_cents))
  const name = esc(carrierName)
  const safePro = esc(pro)
  const safeLink = esc(signLink)
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(company.address)}`
  const phone1 = company.emailPhone1.trim()
  const phone2 = company.emailPhone2.trim()
  const dispatchPhone = company.dispatchPhone.trim()
  const dispatchEmail = company.dispatchEmail.trim()

  const footerPhones = [
    phone1 ? `<a href="${telHref(phone1)}" style="color:#6b7280;text-decoration:none;">${esc(phone1)}</a>` : '',
    phone2 ? `<a href="${telHref(phone2)}" style="color:#6b7280;text-decoration:none;">${esc(phone2)}</a>` : '',
  ]
    .filter(Boolean)
    .join(' | ')

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>Rate Confirmation - PRO # ${safePro}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<![endif]-->
</head>
<body style="margin:0;padding:0;word-spacing:normal;background-color:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Please find attached your Rate Confirmation for PRO # ${safePro}.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <!-- 1 · black header -->
        <tr>
          <td align="center" bgcolor="#000000" style="background-color:#000000;padding:32px 32px 28px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(company.legalName)}</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Rate Confirmation</div>
          </td>
        </tr>
        <!-- 2 · light gray content -->
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">Dear ${name},</p>
            <p style="margin:0 0 20px;">Please find attached your <strong>Rate Confirmation</strong> for PRO # <strong>${safePro}</strong>.</p>
            <!-- Load Details box -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;border:1px solid #e2e2e2;margin:0 0 18px;">
              <tr>
                <td style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;">
                  <div style="font-size:14px;line-height:20px;font-weight:bold;color:#111111;margin:0 0 10px;">Load Details:</div>
                  <div style="font-size:13px;line-height:21px;color:#1f2937;">
                    <div><strong>Driver:</strong> ${driver}</div>
                    <div><strong>Truck #:</strong> ${truck}</div>
                    <div><strong>Trailer #:</strong> ${trailer}</div>
                    <div style="margin-top:8px;"><strong>Pickup:</strong> ${pickupAddr} <span style="color:#4b5563;">(${pickupAppt})</span></div>
                    <div><strong>Delivery:</strong> ${deliveryAddr} <span style="color:#4b5563;">(${deliveryAppt})</span></div>
                    <div style="margin-top:8px;"><strong>Rate:</strong> ${rate}</div>
                  </div>
                </td>
              </tr>
            </table>
            <!-- IMPORTANT box -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#fffbeb;border-left:4px solid #d97706;margin:0 0 24px;">
              <tr>
                <td style="padding:12px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78350f;">
                  <strong style="color:#92400e;">IMPORTANT:</strong> Please review the attached Rate Confirmation carefully. All terms and conditions apply.
                </td>
              </tr>
            </table>
            <!-- Sign button -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 14px;">
              <tr>
                <td align="center" bgcolor="#000000" style="background-color:#000000;border-radius:10px;">
                  <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${safeLink}" arcsize="15%" stroke="false" fillcolor="#000000" style="height:46px;v-text-anchor:middle;width:340px;"><center style="color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;"><![endif]-->
                  <a href="${safeLink}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:18px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">Click here to sign the Rate Confirmation</a>
                  <!--[if mso]></center></v:roundrect><![endif]-->
                </td>
              </tr>
            </table>
            <p style="margin:0 0 24px;font-size:11px;line-height:17px;color:#6b7280;word-break:break-all;" align="center">If the button does not work, paste this URL into your browser:<br><a href="${safeLink}" style="color:#6b7280;">${safeLink}</a></p>
            <!-- Contact Information -->
            <div style="font-size:14px;line-height:20px;font-weight:bold;color:#111111;margin:0 0 8px;">Contact Information:</div>
            <div style="font-size:13px;line-height:22px;color:#1f2937;">
              <div><strong>${esc(company.dispatchLabel)}:</strong> ${esc(company.legalName)}</div>
              <div><strong>Phone:</strong> <a href="${telHref(dispatchPhone)}" style="color:#111111;text-decoration:underline;">${esc(dispatchPhone)}</a></div>
              <div><strong>Email:</strong> <a href="mailto:${esc(dispatchEmail)}" style="color:#111111;text-decoration:underline;">${esc(dispatchEmail)}</a></div>
            </div>
          </td>
        </tr>
        <!-- 3 · footer (below the rule) -->
        <tr>
          <td style="border-top:1px solid #e5e5e5;padding:18px 32px 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:19px;color:#6b7280;">
            <div style="font-weight:bold;color:#111111;">${esc(company.legalName)}</div>
            <div><a href="${esc(mapsUrl)}" style="color:#6b7280;text-decoration:none;">${esc(company.address)}</a></div>
            <div><strong style="color:#374151;">Phone:</strong> ${footerPhones || '—'}</div>
            <div><strong style="color:#374151;">Email:</strong> <a href="mailto:${esc(company.emailOnboarding)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailOnboarding)}</a> | <a href="mailto:${esc(company.emailBilling)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailBilling)}</a></div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`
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


const s = (value: unknown): string => String(value ?? '').trim()
const randomHex = (bytes: number): string => {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface SendRateconEmailArgs {
  admin?: Admin
  rateconId: string
  actor?: string | null
  /** Test mode: sends the exact email to this address (the caller's own). Never idempotent. */
  staffEmail?: string | null
  isTest?: boolean
  /** Retry path: send to (and log against) this address — the failed job's recipient. */
  recipientOverride?: string | null
  /** Explicit staff Resend click: ALWAYS mails — same revision, same PDF, same link
   *  (expiry extended). Logs a fresh job row when a prior succeeded row exists. */
  resend?: boolean
}

export type SendRateconEmailResult =
  | {
      ok: true
      kind: 'sent'
      recipient: string
      messageId: string | null
      test: boolean
      link: string
      link_expires_at: string | null
    }
  | {
      ok: true
      kind: 'already_sent'
      sent_at: string | null
      log_id: number | null
      link: string
      link_expires_at: string | null
    }
  | {
      ok: false
      error: string
      link: string | null
      link_expires_at: string | null
      missing_secret?: boolean
    }

export async function sendRateconEmail(args: SendRateconEmailArgs): Promise<SendRateconEmailResult> {
  const admin = args.admin ?? serviceClient()
  const isTest = args.isTest === true

  let { data: row, error } = await admin
    .from('ratecons')
    .select('id, load_id, carrier_id, pro_number, revision, status, doc_id, pdf_path, sign_token, token_expires_at, sign_token_revision, field_snapshot, pdf_status, pdf_error')
    .eq('id', args.rateconId)
    .maybeSingle()
  if (error) return { ok: false, error: `RateCon lookup failed: ${error.message}`, link: null, link_expires_at: null }
  if (!row) return { ok: false, error: 'RateCon not found', link: null, link_expires_at: null }

  // The render runs in the background after the staff click, so this job may
  // arrive first. Wait for the PDF (never send without it), then re-read.
  if (!row.pdf_path || row.pdf_status === 'generating') {
    const waited = await waitForRateconPdf(admin, args.rateconId, 60000)
    if (!waited.ok) {
      await logStage(admin, {
        type: 'ratecon_email',
        relatedId: args.rateconId,
        relatedType: 'ratecon',
        stage: 'wait_for_pdf',
        status: 'failed',
        error: waited.error,
      })
      return { ok: false, error: `Not emailed — ${waited.error}`, link: null, link_expires_at: null }
    }
    const refreshed = await admin
      .from('ratecons')
      .select('id, load_id, carrier_id, pro_number, revision, status, doc_id, pdf_path, sign_token, token_expires_at, sign_token_revision, field_snapshot, pdf_status, pdf_error')
      .eq('id', args.rateconId)
      .maybeSingle()
    if (refreshed.error || !refreshed.data) {
      return { ok: false, error: `RateCon re-read failed: ${refreshed.error?.message ?? 'not found'}`, link: null, link_expires_at: null }
    }
    row = refreshed.data
  }
  // Legacy 'superseded' rows remain emailable — they are ACTIVE until voided or link expiry.
  if (row.status !== 'issued' && row.status !== 'superseded') {
    return { ok: false, error: `RateCon is ${row.status} — only issued (never voided) Rate Confirmations can be emailed.`, link: null, link_expires_at: null }
  }

  const company = await loadCompanyProfile(admin)
  const snapshot = (row.field_snapshot ?? {}) as Record<string, unknown>
  const pro = s(snapshot.pro_number) || s(row.pro_number as string | null) || s(row.doc_id as string | null)
  const revision = Number(row.revision ?? 1)
  const variant = `rev${revision}`

  // ── Sign token — tied to this revision; reuse while valid, else mint fresh.
  //    Runs before the job claim: keeping the carrier's link alive is valid
  //    regardless of whether the email itself is (re)sent.
  const ttlDays = Math.min(30, Math.max(1, Math.trunc(Number(company.signLinkTtlDays) || 7)))
  const now = Date.now()
  let token = s(row.sign_token as string | null)
  let expiresAt = row.token_expires_at ? new Date(String(row.token_expires_at)) : null
  const tokenReusable =
    token !== '' &&
    expiresAt !== null &&
    !Number.isNaN(expiresAt.getTime()) &&
    expiresAt.getTime() > now &&
    Number(row.sign_token_revision ?? -1) === revision
  const siteUrl = (Deno.env.get('PUBLIC_SITE_URL') ?? 'https://unitedworldexpressinc.com').replace(/\/+$/, '')

  if (!tokenReusable) {
    token = randomHex(32)
    expiresAt = new Date(now + ttlDays * 86_400_000)
    const { error: tokenError } = await admin
      .from('ratecons')
      .update({ sign_token: token, token_expires_at: expiresAt.toISOString(), sign_token_revision: revision })
      .eq('id', row.id)
      .eq('revision', revision)
    if (tokenError) {
      // Log a terminal failure so it shows up in /admin/jobs, then bail.
      await admin.from('job_log').insert({
        type: 'ratecon_email',
        related_id: row.id,
        related_type: 'ratecon',
        recipient: null,
        status: 'failed',
        attempts: 0,
        error: `token_update_failed: ${String(tokenError.message).slice(0, 300)}`,
        meta: { pro_number: pro, variant, actor: args.actor ?? null },
        actor: args.actor ?? null,
      })
      return { ok: false, error: `Could not mint the sign token: ${tokenError.message}`, link: null, link_expires_at: null }
    }
  } else if (!isTest && expiresAt) {
    // Resend: keep the SAME link, EXTEND its expiry a full TTL window.
    const extended = new Date(Math.max(now + ttlDays * 86_400_000, expiresAt.getTime()))
    if (extended.getTime() > expiresAt.getTime()) {
      const { error: extendError } = await admin
        .from('ratecons')
        .update({ token_expires_at: extended.toISOString() })
        .eq('id', row.id)
        .eq('revision', revision)
      if (extendError) {
        console.error('sign link expiry extension failed:', extendError.message)
      } else {
        expiresAt = extended
      }
    }
  }
  const expiresAtIso = (expiresAt as Date).toISOString()
  const signLink = `${siteUrl}/sign/ratecon/${token}`

  // ── Recipient ─────────────────────────────────────────────────────────────
  let carrierName = s(snapshot.carrier_name)
  let carrierFallback: { legal_name?: string | null; email?: string | null } | null = null
  if (!carrierName || (!isTest && !s(args.recipientOverride) && !s(snapshot.carrier_email))) {
    if (row.carrier_id) {
      const { data: carrier } = await admin
        .from('carriers')
        .select('legal_name, email')
        .eq('id', row.carrier_id)
        .maybeSingle()
      carrierFallback = carrier
      if (!carrierName) carrierName = s(carrier?.legal_name)
    }
  }
  carrierName = carrierName || 'Carrier'
  const recipient = isTest
    ? s(args.staffEmail)
    : s(args.recipientOverride) || s(snapshot.carrier_email) || s(carrierFallback?.email)
  if (!recipient) {
    const detail = isTest
      ? 'Your staff account has no email address on file — cannot send a test.'
      : 'The carrier has no email on file (snapshot or carriers table).'
    await admin.from('job_log').insert({
      type: 'ratecon_email',
      related_id: row.id,
      related_type: 'ratecon',
      recipient: null,
      status: 'failed',
      attempts: 0,
      error: `missing_recipient: ${detail}`.slice(0, 300),
      meta: { pro_number: pro, variant, test: isTest },
      actor: args.actor ?? null,
    })
    return { ok: false, error: detail, link: signLink, link_expires_at: expiresAtIso }
  }

  // Explicit staff Resend: bypass a succeeded idempotency row (the carrier
  // swore they never got the mail). Automatic paths (issue, retry) never do this.
  let bypassIdempotency = false
  if (args.resend && !isTest) {
    const resendKey = buildIdempotencyKey({ type: 'ratecon_email', relatedType: 'ratecon', relatedId: row.id, variant, recipient })
    const { data: prior } = await admin.from('job_log').select('id').eq('idempotency_key', resendKey).eq('status', 'succeeded').limit(1)
    bypassIdempotency = Array.isArray(prior) && prior.length > 0
  }

  // ── Build + send via the shared job runner ────────────────────────────────
  const pdfPath = String(row.pdf_path ?? '')
  const attachmentFallback = `UWE-RateConfirmation-${pro || 'document'}.pdf`
  const meta: Record<string, unknown> = {
    pro_number: pro,
    recipient,
    test: isTest,
    resend: bypassIdempotency,
    sign_expires_at: expiresAtIso,
  }
  const filename = pdfPath.split('/').pop() ?? attachmentFallback

  const outcome: EmailJobOutcome = await runEmailJob({
    admin,
    type: 'ratecon_email',
    relatedId: row.id,
    relatedType: 'ratecon',
    recipient,
    variant,
    actor: args.actor ?? null,
    isTest,
    bypassIdempotency,
    meta,
    buildMessage: async () => {
      if (!pdfPath) throw new Error('no_pdf: generate the RateCon PDF before sending')
      const { data: blob, error: downloadError } = await admin.storage.from('documents').download(pdfPath)
      if (downloadError || !blob) {
        throw new Error(`pdf_download_failed: ${downloadError?.message ?? 'empty download'}`)
      }
      const subject = `Rate Confirmation - PRO # ${pro}`
      const html = buildEmailHtml({ company, carrierName, pro, snapshot, signLink })
      const attachmentBase64 = bytesToBase64(await blob.arrayBuffer())
      meta.filename = filename
      // Company copy — same email, same attachment, BCC'd so the carrier never
      // sees it. Exactly ONE internal copy and it lands in billing@ (the desk
      // that sends it: billing→billing is the one combination round 15 measured
      // as INBOX rather than Junk). No second "test" copy is fired anywhere.
      const bcc = isTest
        ? []
        : uniqueEmails([mailboxFor('billing')]).filter((e) => e.toLowerCase() !== recipient.toLowerCase())
      return {
        to: [recipient],
        subject,
        html,
        attachments: [{ filename, contentBase64: attachmentBase64, contentType: 'application/pdf' }],
        ...(bcc.length > 0 ? { bcc } : {}),
      }
    },
  })

  if (outcome.kind === 'duplicate') {
    let sentAt: string | null = null
    let logId: number | null = null
    if (!isTest) {
      const { data: prior } = await admin
        .from('job_log')
        .select('id, created_at')
        .eq('type', 'ratecon_email')
        .eq('related_id', row.id)
        .eq('idempotency_key', buildIdempotencyKey({ type: 'ratecon_email', relatedType: 'ratecon', relatedId: row.id, variant, recipient }))
        .order('created_at', { ascending: false })
        .limit(1)
      if (prior && prior.length > 0) {
        sentAt = String(prior[0].created_at)
        logId = Number(prior[0].id)
      }
    }
    return { ok: true, kind: 'already_sent', sent_at: sentAt, log_id: logId, link: signLink, link_expires_at: expiresAtIso }
  }
  if (outcome.kind === 'sent') {
    return { ok: true, kind: 'sent', recipient, messageId: outcome.messageId, test: isTest, link: signLink, link_expires_at: expiresAtIso }
  }
  if (outcome.kind === 'missing_secret') {
    return {
      ok: false,
      error: `missing_secret: ${outcome.missing.join(', ')} — set these in Supabase → Edge Functions → Secrets, then Retry from /admin/jobs. The email was NOT sent.`,
      link: signLink,
      link_expires_at: expiresAtIso,
      missing_secret: true,
    }
  }
  return { ok: false, error: outcome.error, link: signLink, link_expires_at: expiresAtIso }
}

// Shared: the master-agreement signing-link email. Used by send-agreement
// (fresh send, after the PDF render + token mint) and by retry-email-job
// (re-sends the SAME link — never re-renders the PDF, never mints a new
// token). Idempotent per (agreement, revision, recipient): a resend only
// goes out once per revision; the link itself is single-use by design.



// Shared (pure): builds the "Master Agreement — sign this" link email HTML.
// Same layout conventions as the other our team emails (Gmail-safe, table,
// inline CSS). Pure string work; no I/O, no secrets — unit-testable.



const telHref = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`

export function buildAgreementLinkEmail(args: {
  company: CompanyProfile
  carrierName: string
  link: string
  expiresLabel: string // "December 14, 2026"
}): { subject: string; html: string } {
  const { company } = args
  const esc = escapeHtml
  const safeCarrier = esc(args.carrierName)
  const safeLink = esc(args.link)
  const safeExpires = esc(args.expiresLabel)
  const contactLine = [company.address, company.phone, company.email].filter(Boolean).join(' · ')
  const subject = 'Action required: Master Agreement to sign'

  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()]
    .filter(Boolean)
    .map((p) => `<a href="${telHref(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`)
    .join(' | ')

  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en">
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
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Master Agreement</div>
          </td>
        </tr>
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">Hello${safeCarrier === 'there' ? '' : ` ${safeCarrier}`},</p>
            <p style="margin:0 0 16px;">Please review and sign your Carrier Master Agreement. The link below is secure, single-use, and expires on <strong>${safeExpires}</strong>.</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;">
              <tr>
                <td align="center" bgcolor="#000000" style="border-radius:10px;">
                  <a href="${safeLink}" style="display:inline-block;background-color:#000000;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-size:14px;font-weight:bold;">Review and sign the agreement</a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 12px;font-size:12px;line-height:19px;color:#4b5563;">If the button does not work, paste this URL into your browser:<br><span style="word-break:break-all;">${safeLink}</span></p>
            <p style="margin:0;font-size:12px;line-height:19px;color:#4b5563;">You will type your name, draw your signature and confirm your agreement. Your countersignature request is recorded with a tamper-evident certificate.</p>
          </td>
        </tr>
        <tr>
          <td style="border-top:1px solid #e5e5e5;padding:18px 32px 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:19px;color:#6b7280;">
            <div style="font-weight:bold;color:#111111;">${esc(company.legalName)}</div>
            <div>${esc(contactLine)}</div>
            <div><strong style="color:#374151;">Phone:</strong> ${footerPhones || esc(company.phone) || '—'}</div>
            <div><strong style="color:#374151;">Email:</strong> <a href="mailto:${esc(company.emailOnboarding)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailOnboarding)}</a></div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`

  return { subject, html }
}




export interface AgreementEmailResult {
  outcome: EmailJobOutcome
  recipient: string
  link: string
  linkExpiresAt: string | null
}

const s = (value: unknown): string => String(value ?? '').trim()

export interface SendAgreementEmailArgs {
  admin?: Admin
  agreementId: string
  actor?: string | null
  /** Test send: goes to the given address (caller's own), bypasses idempotency. */
  testTo?: string | null
  /** Retry: always send to this recipient (the failed job's recipient). */
  recipientOverride?: string | null
  /** Explicit staff issue/resend click: ALWAYS mails (a fresh token is minted by the caller). */
  resend?: boolean
}

export async function sendAgreementEmail(args: SendAgreementEmailArgs): Promise<AgreementEmailResult> {
  const admin = args.admin ?? serviceClient()
  const { data: agreement, error } = await admin
    .from('agreements')
    .select('id, carrier_id, field_snapshot, sign_token, token_expires_at, revision, status, signed_pdf_path')
    .eq('id', args.agreementId)
    .maybeSingle()
  const siteUrl = (Deno.env.get('PUBLIC_SITE_URL') ?? 'https://unitedworldexpressinc.com').replace(/\/+$/, '')
  const failEarly = (jobError: string): AgreementEmailResult => ({
    outcome: { kind: 'failed', jobId: 0, error: jobError },
    recipient: '',
    link: '',
    linkExpiresAt: null,
  })
  if (error) return failEarly(`Agreement lookup failed: ${error.message}`)
  if (!agreement) return failEarly('Agreement not found.')
  if (agreement.status === 'voided') return failEarly('Agreement was voided.')

  const snapshot = (agreement.field_snapshot ?? {}) as Record<string, unknown>
  let carrierName = s(snapshot.carrier_legal_name) || s(snapshot.carrier_name)
  let carrierEmail = s(snapshot.carrier_email)
  if (!carrierEmail || !carrierName) {
    if (agreement.carrier_id) {
      const { data: carrier } = await admin
        .from('carriers')
        .select('legal_name, email')
        .eq('id', agreement.carrier_id)
        .maybeSingle()
      if (!carrierEmail) carrierEmail = s(carrier?.email)
      if (!carrierName) carrierName = s(carrier?.legal_name)
    }
  }
  carrierName = carrierName || 'there'

  const isTest = Boolean(s(args.testTo))
  const recipient = s(args.recipientOverride) || (isTest ? s(args.testTo) : carrierEmail)
  if (!recipient) {
    return {
      outcome: { kind: 'failed', jobId: 0, error: 'missing_recipient: the carrier has no email on file.' },
      recipient: '',
      link: '',
      linkExpiresAt: null,
    }
  }

  const token = s(agreement.sign_token)
  if (!token) {
    return {
      outcome: { kind: 'failed', jobId: 0, error: 'This agreement has no active sign link — issue it again from the agreement panel.' },
      recipient,
      link: '',
      linkExpiresAt: null,
    }
  }

  const company = await loadCompanyProfile(admin)
  const link = `${siteUrl}/sign/agreement/${token}`
  const expiresLabel = agreement.token_expires_at
    ? new Date(String(agreement.token_expires_at)).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Chicago' })
    : 'soon'
  const variant = `rev${Number(agreement.revision ?? 1)}`
  const linkExpiresAt = agreement.token_expires_at ? String(agreement.token_expires_at) : null
  let bypassIdempotency = false
  if (args.resend && !isTest) {
    const resendKey = buildIdempotencyKey({ type: 'agreement_email', relatedType: 'agreement', relatedId: args.agreementId, variant, recipient })
    const { data: prior } = await admin.from('job_log').select('id').eq('idempotency_key', resendKey).eq('status', 'succeeded').limit(1)
    bypassIdempotency = Array.isArray(prior) && prior.length > 0
  }

  const outcome = await runEmailJob({
    admin,
    type: 'agreement_email',
    relatedId: args.agreementId,
    relatedType: 'agreement',
    recipient,
    variant,
    actor: args.actor ?? null,
    isTest,
    bypassIdempotency,
    meta: { revision: Number(agreement.revision ?? 1), test: isTest, resend: bypassIdempotency },
    buildMessage: async () => {
      const { subject, html } = buildAgreementLinkEmail({ company, carrierName, link, expiresLabel })
      return { to: [recipient], subject, html }
    },
  })
  return { outcome, recipient, link, linkExpiresAt }
}

// Shared: the "signed copy" email — sent to the carrier AND to
// billing@unitedworldexpressinc.com after an agreement or RateCon is countersigned.
//
// One call per recipient (two jobs per signing). The attachment is the SIGNED
// PDF downloaded from the private `documents` bucket — the exact bytes of the
// stored document, never a re-render. Idempotent per (type, related, revision,
// recipient): a retry or a double-invoke never double-sends. Email failure
// never rolls back a signature (callers run this AFTER their commit point).




// ============================================================================
// UNITED WORLD EXPRESS — Rate Confirmation PDF renderer (pdf-lib, DejaVu Sans embedded)
//
// Matches the sample Rate Confirmation (PRO # 3928289): US Letter, sans-serif,
// header/footer chrome on every page, sections laid out as in the sample.
// Text flows across pages — page breaks are NOT hard-coded except to start
// SPECIAL INSTRUCTIONS (page 2) and the masthead repeat (page 3), exactly as
// the sample is staged. All box content paginates via flowBox().
//
// Security: every user-supplied string passes through sanitizeText() (control
// characters, zero-widths and BOMs stripped) and is drawn as literal text —
// never HTML. Template HTML is parsed into text+bold runs by parseBlockHtml().
// ============================================================================
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1'
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1'
import {
  DEJAVU_SANS_B64,
  DEJAVU_SANS_BOLD_B64,
  DEJAVU_SANS_OBLIQUE_B64,
  DEJAVU_SANS_BOLD_OBLIQUE_B64,
} from './assets/dejavu.ts'

// United World Express brand mark — the square UWE lockup used on every PDF
// letterhead. Embedded base64 so the edge functions can load it without file IO.
export const UWE_LOGO_PNG_BASE64 =
  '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'

export const UWE_LOGO_WIDTH_PX = 1024
export const UWE_LOGO_HEIGHT_PX = 1024

/** Decoded PNG bytes for pdf-lib's embedPng(). */
export function uweLogoBytes(): Uint8Array {
  const binary = atob(UWE_LOGO_PNG_BASE64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}



// ── Constants ───────────────────────────────────────────────────────────────
const PAGE_W = 612
const PAGE_H = 792
const MARGIN = 29
const CONTENT_W = PAGE_W - MARGIN * 2
const CONTENT_BOTTOM = 52
const CONTENT_TOP = PAGE_H - 46

const INK = rgb(0.08, 0.08, 0.08)
const BAR = rgb(0.2, 0.2, 0.2) // #333 section bars
const LABEL_BG = rgb(0.925, 0.925, 0.925) // light gray label cells / bars
const YELLOW = rgb(0.992, 0.945, 0.769) // special instructions / dispatch notes
const YELLOW_EDGE = rgb(0.35, 0.35, 0.35)
const BLUE = rgb(0.902, 0.941, 0.98) // payment options box
const BLUE_EDGE = rgb(0.45, 0.56, 0.67)
const SUPPLEMENT_BG = rgb(1, 1, 1)
const SUPPLEMENT_EDGE = rgb(0.4, 0.4, 0.4)
const GOLD = rgb(0.42, 0.36, 0.05) // "must appear on all invoices"
const HIGHLIGHT = rgb(0.98, 0.92, 0.62) // pale marker behind the gold line
const GRAY = rgb(0.42, 0.42, 0.42)
const HAIRLINE = rgb(0.55, 0.55, 0.55)
const ROW_LINE = rgb(0.35, 0.35, 0.35)

// ── Sanitization ────────────────────────────────────────────────────────────
export function sanitizeText(input: unknown): string {
  if (input == null) return ''
  return String(input)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00AD/g, '')
}

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
}

// ── Types ───────────────────────────────────────────────────────────────────
export interface RateconStopInput {
  label: string
  pickupAddress: string
  deliveryAddress: string
  appointmentDate: string
  appointmentTime: string
  hours: string
  contactPhone: string
  pieces: string
  weight: string
}

export interface RateconRenderInput {
  proNumber: string
  laneTitle: string
  fromName: string
  fromPhone: string
  fromEmail: string
  carrierName: string
  carrierMc: string
  carrierPhone: string
  carrierDot: string
  carrierDriverName: string
  carrierDriverCell: string
  carrierTruck: string
  carrierTrailer: string
  miles: string
  sizeType: string
  pieces: string
  weightLbs: string
  description: string
  hotLoad: string
  totalRateCents: number | null
  dispatchNotes: string
  stops: RateconStopInput[]
  // Legal text blocks (raw HTML from the template, sentinel-wrapped content only)
  specialInstructions: string
  remarks: string
  paymentOptions: string
  supplement: string
  // Document identity
  confirmationDate: Date
  docId: string
  // Company identity from company_profile (chrome: masthead, footer, bill-to)
  company: CompanyProfile
  // When present, the PDF is the SIGNED rendering: the drawn signature is
  // stamped above the carrier signature line (pages 2 and 5), with the typed
  // signer name and date printed under it. Everything else — confirmation
  // date, Doc ID, legal text — stays identical to the issued rendering.
  signature?: RateconSignature
}

/** Drawn signature + signer identity for the signed rendering. */
export interface RateconSignature {
  pngBytes: Uint8Array
  /** The typed full name as entered on the sign page (2..120 chars). */
  signerName: string
  signedAt: Date
}

interface EmbeddedSignature {
  image: PDFImage
  signerName: string
  /** "MM/DD/YYYY HH:mm:ss" (America/Chicago; zone label carried in `zoneLabel`). */
  timestamp: string
  /** MM/DD/YYYY */
  dateOnly: string
  /** "CST" / "CDT" — the Central zone label used on the doc. */
  zoneLabel: string
}

interface Fonts {
  regular: PDFFont
  bold: PDFFont
  italic: PDFFont
  boldItalic: PDFFont
}

const b64ToBytes = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

async function makeFonts(doc: PDFDocument): Promise<Fonts> {
  const [regular, bold, italic, boldItalic] = await Promise.all([
    doc.embedFont(b64ToBytes(DEJAVU_SANS_B64), { subset: true }),
    doc.embedFont(b64ToBytes(DEJAVU_SANS_BOLD_B64), { subset: true }),
    doc.embedFont(b64ToBytes(DEJAVU_SANS_OBLIQUE_B64), { subset: true }),
    doc.embedFont(b64ToBytes(DEJAVU_SANS_BOLD_OBLIQUE_B64), { subset: true }),
  ])
  return { regular, bold, italic, boldItalic }
}

// ── Text helpers ────────────────────────────────────────────────────────────
const widthOf = (font: PDFFont, text: string, size: number) => font.widthOfTextAtSize(text, size)

const moneyFromCents = (cents: number | null): string => {
  if (cents == null) return '—'
  const whole = Math.floor(Math.abs(cents) / 100).toString()
  const frac = String(Math.abs(cents) % 100).padStart(2, '0')
  let grouped = ''
  for (let i = 0; i < whole.length; i++) {
    if (i > 0 && (whole.length - i) % 3 === 0) grouped += ','
    grouped += whole[i]
  }
  return `${cents < 0 ? '-' : ''}$${grouped}.${frac}`
}

/** Wrap text to lines; words longer than the width are hard-split by character. */
function wrapText(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const words = sanitizeText(text).split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const word of words) {
    const candidate = cur ? `${cur} ${word}` : word
    if (widthOf(font, candidate, size) <= maxW) { cur = candidate; continue }
    if (cur) { lines.push(cur); cur = '' }
    if (widthOf(font, word, size) <= maxW) { cur = word; continue }
    // hard-split the overlong word
    let chunk = ''
    for (const ch of word) {
      if (widthOf(font, chunk + ch, size) > maxW && chunk) { lines.push(chunk); chunk = ch } else chunk += ch
    }
    cur = chunk
  }
  if (cur) lines.push(cur)
  return lines.length > 0 ? lines : ['']
}

/** Business zone for every rate-con timestamp: Chicago (CST/CDT). */
export const RATECON_TIME_ZONE = 'America/Chicago'

/** "CST" / "CDT" for an instant, so summer docs don't claim CST. */
export const zoneLabel = (date: Date): string =>
  new Intl.DateTimeFormat('en-US', { timeZone: RATECON_TIME_ZONE, timeZoneName: 'short' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName')?.value ?? 'CT'

/** MM/DD/YYYY HH:mm:ss in America/Chicago (Central), with its CST/CDT label. */
export function confirmationParts(date: Date): { full: string; box: string; dateOnly: string; zoneLabel: string } {
  const fmt = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { timeZone: RATECON_TIME_ZONE, hour12: false, ...opts })
  const h24 = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { timeZone: RATECON_TIME_ZONE, hour12: false, ...opts })
  const timeParts = h24({ hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date)
  const timeStr = timeParts
    .map((part) => (part.type === 'hour' && part.value === '24' ? '00' : part.value))
    .join('')
  const full = `${fmt({ month: '2-digit', day: '2-digit', year: 'numeric' }).format(date)} ${timeStr}`
  const box = `${fmt({ month: '2-digit', day: '2-digit', year: '2-digit' }).format(date)} ${timeStr}`
  return {
    full,
    box,
    zoneLabel: zoneLabel(date),
    dateOnly: new Intl.DateTimeFormat('en-CA', {
      timeZone: RATECON_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date),
  }
}

// ── HTML-ish block parsing ──────────────────────────────────────────────────
interface Run {
  text: string
  bold: boolean
}
interface Block {
  kind: 'h3' | 'p' | 'li'
  runs: Run[]
}

function parseRuns(html: string): Run[] {
  const out: Run[] = []
  // Split on <br> first — they are hard line breaks.
  const segments = sanitizeText(html).split(/<br\s*\/?>/gi)
  for (const segment of segments) {
    const tokenRe = /<(strong|b)>([\s\S]*?)<\/\1>/gi
    let last = 0
    let match: RegExpExecArray | null
    const push = (text: string, bold: boolean) => {
      const clean = decodeEntities(text.replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').trim()
      if (clean) out.push({ text: clean, bold })
    }
    while ((match = tokenRe.exec(segment))) {
      push(segment.slice(last, match.index), false)
      push(match[2], true)
      last = tokenRe.lastIndex
    }
    push(segment.slice(last), false)
    out.push({ text: '\n', bold: false }) // segment break
  }
  if (out.length > 0) out.pop() // trailing segment break
  return out
}

export function parseBlockHtml(htmlRaw: string): Block[] {
  const src = sanitizeText(htmlRaw).replace(/<!--[\s\S]*?-->/g, '')
  const blocks: Block[] = []
  const tagRe = /<(h2|h3|p|ul|ol)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi
  let match: RegExpExecArray | null
  while ((match = tagRe.exec(src))) {
    const tag = match[1].toLowerCase()
    const inner = match[3]
    if (tag === 'h2') continue // section bars are drawn by the renderer
    if (tag === 'ul' || tag === 'ol') {
      const liRe = /<li(\s[^>]*)?>([\s\S]*?)<\/li>/gi
      let li: RegExpExecArray | null
      while ((li = liRe.exec(inner))) blocks.push({ kind: 'li', runs: parseRuns(li[2]) })
      continue
    }
    const parsed = parseRuns(inner)
    blocks.push({
      kind: tag === 'h3' ? 'h3' : 'p',
      runs: tag === 'h3' ? parsed.map((run) => ({ ...run, bold: true })) : parsed,
    })
  }
  const orphan = src.replace(/<(h2|h3|p|ul|ol)(\s[^>]*)?>[\s\S]*?<\/\1>/gi, ' ').trim()
  if (orphan) blocks.push({ kind: 'p', runs: parseRuns(orphan) })
  return blocks
}

// ── Word wrapping over mixed bold/regular runs ──────────────────────────────
interface TextToken {
  text: string
  bold: boolean
  font: PDFFont
}

function wrapRuns(
  runs: Run[],
  size: number,
  maxWidth: number,
  fonts: Fonts,
): TextToken[][] {
  // Split runs on hard newlines into line groups first.
  const groups: Run[][] = [[]]
  for (const run of runs) {
    const parts = run.text.split('\n')
    parts.forEach((part, idx) => {
      if (idx > 0) groups.push([])
      if (part.trim()) groups[groups.length - 1].push({ text: part, bold: run.bold })
    })
  }

  const spaceW = widthOf(fonts.regular, ' ', size)
  const lines: TextToken[][] = []
  for (const group of groups) {
    let cur: TextToken[] = []
    let curW = 0
    for (const run of group) {
      const font = run.bold ? fonts.bold : fonts.regular
      const words = run.text.split(/\s+/).filter(Boolean)
      for (let word of words) {
        // hard-split words that can never fit on their own line
        while (widthOf(font, word, size) > maxWidth) {
          let idx = 0
          while (idx < word.length && widthOf(font, word.slice(0, idx + 1), size) <= maxWidth) idx += 1
          const head = word.slice(0, Math.max(1, idx))
          if (cur.length > 0) { lines.push(cur); cur = []; curW = 0 }
          lines.push([{ text: head, bold: run.bold, font }])
          word = word.slice(Math.max(1, idx))
        }
        const w = widthOf(font, word, size)
        const add = (cur.length ? spaceW : 0) + w
        if (curW + add > maxWidth && cur.length > 0) {
          lines.push(cur)
          cur = []
          curW = 0
        }
        cur.push({ text: (cur.length ? ' ' : '') + word, bold: run.bold, font })
        curW += cur.length === 1 ? w : spaceW + w
      }
    }
    lines.push(cur)
  }
  return lines
}

// ── Layout engine ───────────────────────────────────────────────────────────
interface StyledLine {
  tokens: TextToken[]
  height: number
  spaceBefore: number
  indent: number
}


class Layout {
  private doc: PDFDocument
  fonts: Fonts
  logo: import('npm:pdf-lib@1.17.1').PDFImage | null
  pro: string
  confirmStr: string
  company: CompanyProfile
  page!: PDFPage
  y = 0
  pageCount = 0

  constructor(doc: PDFDocument, fonts: Fonts, pro: string, confirmStr: string, logo: import('npm:pdf-lib@1.17.1').PDFImage | null, company: CompanyProfile) {
    this.doc = doc
    this.fonts = fonts
    this.logo = logo
    this.company = company
    this.pro = sanitizeText(pro).replace(/[\r\n]+/g, ' ')
    this.confirmStr = sanitizeText(confirmStr)
    this.addPage()
  }

  addPage(): PDFPage {
    this.page = this.doc.addPage([PAGE_W, PAGE_H])
    this.pageCount += 1
    this.drawChrome(this.page)
    this.y = CONTENT_TOP
    return this.page
  }

  private drawChrome(page: PDFPage) {
    const { fonts, pro, confirmStr } = this
    // Top line
    const companyName = sanitizeText(this.company.legalName)
    const leftCaption = companyName ? `${companyName} - Rate Confirmation` : 'Rate Confirmation'
    let captionSize = 9
    while (captionSize > 6.5 && widthOf(fonts.boldItalic, leftCaption, captionSize) > PAGE_W / 2) {
      captionSize -= 0.5
    }
    page.drawText(leftCaption, {
      x: MARGIN, y: PAGE_H - 16, size: captionSize, font: fonts.boldItalic, color: INK,
    })
    const right = `PRO #: ${pro}`
    page.drawText(right, {
      x: PAGE_W - MARGIN - widthOf(fonts.boldItalic, right, 9),
      y: PAGE_H - 16, size: 9, font: fonts.boldItalic, color: INK,
    })
    page.drawLine({ start: { x: MARGIN, y: PAGE_H - 21 }, end: { x: PAGE_W - MARGIN, y: PAGE_H - 21 }, thickness: 0.8, color: INK })
    // Footer
    page.drawLine({ start: { x: MARGIN, y: 40 }, end: { x: PAGE_W - MARGIN, y: 40 }, thickness: 0.8, color: INK })
    // Sample wraps the zone label onto the second line of the footer cell — reproduce.
    const zoneMatch = /\(([A-Za-z]{2,5})\)\s*$/.exec(confirmStr)
    const zoneTag = zoneMatch ? `(${zoneMatch[1]})` : '(CT)'
    const confirmMain = confirmStr.replace(/\s*\([A-Za-z]{2,5}\)\s*$/, '')
    page.drawText(`Confirmation Date: ${confirmMain}`, {
      x: MARGIN, y: 28, size: 7.5, font: fonts.boldItalic, color: INK,
    })
    page.drawText(zoneTag, {
      x: MARGIN, y: 19, size: 7.5, font: fonts.boldItalic, color: INK,
    })
    page.drawText(sanitizeText(this.company.legalName), {
      x: 300, y: 28, size: 7.5, font: fonts.boldItalic, color: INK,
    })
  }

  /** Ensure at least `needed` points remain; otherwise break the page. */
  ensure(needed: number): boolean {
    if (this.y - needed < CONTENT_BOTTOM) {
      this.addPage()
      return true
    }
    return false
  }

  drawSectionBar(text: string) {
    this.ensure(24)
    const h = 18
    this.page.drawRectangle({ x: MARGIN, y: this.y - h, width: CONTENT_W, height: h, color: BAR })
    this.page.drawText(sanitizeText(text).toUpperCase(), {
      x: MARGIN + 6,
      y: this.y - h / 2 - 3.2,
      size: 9,
      font: this.fonts.bold,
      color: rgb(1, 1, 1),
    })
    this.y -= h + 7
  }

  drawThickRule(thickness: number, gapAfter: number) {
    this.page.drawLine({
      start: { x: MARGIN, y: this.y - 2 },
      end: { x: PAGE_W - MARGIN, y: this.y - 2 },
      thickness,
      color: INK,
    })
    this.y -= thickness + 2 + gapAfter
  }

  drawDashedRule(gapBefore: number, gapAfter: number) {
    this.y -= gapBefore
    const y = this.y
    const dash = 5
    const gap = 3
    for (let x = MARGIN; x < PAGE_W - MARGIN; x += dash + gap) {
      this.page.drawLine({
        start: { x, y },
        end: { x: Math.min(x + dash, PAGE_W - MARGIN), y },
        thickness: 0.8,
        color: GRAY,
      })
    }
    this.y -= gapAfter
  }

  drawHairlineRule(gapBefore: number, gapAfter: number) {
    this.y -= gapBefore
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: PAGE_W - MARGIN, y: this.y },
      thickness: 0.5,
      color: HAIRLINE,
    })
    this.y -= gapAfter
  }
}

// ── Boxes ───────────────────────────────────────────────────────────────────
function drawTextBox(
  layout: Layout,
  x: number,
  width: number,
  label: string,
  lines: string[],
): void {
  const pad = 6
  const labelSize = 7
  const bodySize = 8
  const lineH = 10.6
  const cleanLines = lines.map(sanitizeText).filter((line) => line !== '')
  const height = pad + labelSize + 4 + cleanLines.length * lineH + pad - 2
  const y = layout.y - height
  layout.page.drawRectangle({ x, y, width, height, borderColor: INK, borderWidth: 0.9, color: rgb(1, 1, 1) })
  layout.page.drawText(label.toUpperCase(), { x: x + pad, y: y + height - pad - labelSize + 1, size: labelSize, font: layout.fonts.bold, color: INK })
  let cursor = y + height - pad - labelSize - 6 - bodySize
  for (const line of cleanLines) {
    layout.page.drawText(line, { x: x + pad, y: cursor, size: bodySize, font: layout.fonts.regular, color: INK })
    cursor -= lineH
  }
  layout.y -= height + 10
}

/** Draw a filled/bordered box around flowed paragraphs, continuing across pages. */
function drawFlowBox(
  layout: Layout,
  blocks: Block[],
  opts: {
    fill: typeof BLUE
    edge: typeof BLUE_EDGE
    size: number
    leading: number
    paraGap: number
    padX: number
    padY: number
    liIndent?: number
  },
) {
  const { fonts } = layout
  const width = CONTENT_W - opts.padX * 2
  const liIndent = opts.liIndent ?? 10
  const bullet: TextToken = { text: '•  ', bold: false, font: fonts.regular }
  const lines: StyledLine[] = []
  for (const block of blocks) {
    if (block.runs.length === 0) continue
    const isH3 = block.kind === 'h3'
    const isLi = block.kind === 'li'
    const lineWidth = isLi ? width - liIndent : width
    const wrapped = wrapRuns(block.runs, opts.size, lineWidth, fonts)
    wrapped.forEach((tokens, idx) => {
      const toks = isLi && idx === 0 ? [bullet, ...tokens] : tokens
      lines.push({
        tokens: toks,
        height: opts.leading,
        spaceBefore: idx === 0 ? (lines.length === 0 ? 0 : isH3 ? 7 : opts.paraGap) : 0,
        indent: isLi ? liIndent : 0,
      })
    })
  }
  if (lines.length === 0) {
    // Empty box — keep a visible empty shell as in the sample.
    const y = layout.y - 30
    layout.page.drawRectangle({ x: MARGIN, y, width: CONTENT_W, height: 30, color: opts.fill, borderColor: opts.edge, borderWidth: 0.9 })
    layout.y = y - 10
    return
  }

  let idx = 0
  while (idx < lines.length) {
    const top = layout.y
    let used = 0
    const seg: StyledLine[] = []
    while (idx < lines.length) {
      const line = lines[idx]
      const need = line.spaceBefore + line.height
      if (top - used - need < CONTENT_BOTTOM + opts.padY) break
      used += need
      seg.push(line)
      idx += 1
    }
    if (seg.length === 0) {
      // Nothing fits on this page — break and retry.
      layout.addPage()
      continue
    }
    const isLast = idx >= lines.length
    const boxHeight = used + opts.padY * 2
    const boxY = top - boxHeight
    layout.page.drawRectangle({
      x: MARGIN,
      y: boxY,
      width: CONTENT_W,
      height: boxHeight,
      color: opts.fill,
      borderColor: opts.edge,
      borderWidth: 0.9,
    })
    let cursor = top - opts.padY
    for (const line of seg) {
      cursor -= line.spaceBefore
      let x = MARGIN + opts.padX + line.indent
      for (const token of line.tokens) {
        layout.page.drawText(token.text, {
          x,
          y: cursor - line.height + 2.5,
          size: opts.size,
          font: token.font,
          color: INK,
        })
        x += widthOf(token.font, token.text, opts.size)
      }
      cursor -= line.height
    }
    layout.y = boxY
    if (!isLast) layout.addPage()
  }
  layout.y -= 10
}

// ── Tables ──────────────────────────────────────────────────────────────────
function drawGrid(
  layout: Layout,
  spec: {
    columns: number[] // widths in points, should sum to CONTENT_W
    rows: Array<{
      cells: Array<{ text: string; bold: boolean; fill?: typeof LABEL_BG; colSpan?: number }>
      height?: number
    }>
    labelFill?: typeof LABEL_BG
  },
) {
  const rowLine = ROW_LINE
  const bodySize = 7.6
  const pad = 4
  const colX: number[] = [MARGIN]
  for (const w of spec.columns.slice(0, -1)) colX.push(colX[colX.length - 1] + w)

  const totalH = spec.rows.reduce((sum, r) => sum + (r.height ?? 22), 0)
  const startPage = layout.pageCount
  layout.ensure(Math.min(totalH, 260) + 4) // break before big tables if they can't fit reasonably
  const tableTop = layout.y

  for (const row of spec.rows) {
    // first pass: wrap every cell so the row can grow to fit its tallest cell
    const covered = new Array(spec.columns.length - 1).fill(false)
    const prepared: Array<{
      cell: { text: string; bold: boolean; fill?: typeof LABEL_BG; colSpan?: number }
      cx: number
      cw: number
      lines: string[]
    }> = []
    {
      let ci = 0
      for (const cell of row.cells) {
        const span = cell.colSpan ?? 1
        for (let c = ci; c < ci + span - 1; c++) covered[c] = true
        const cw = spec.columns.slice(ci, ci + span).reduce((a, b) => a + b, 0)
        const cx = colX[ci]
        const font = cell.bold ? layout.fonts.bold : layout.fonts.regular
        const lines = wrapText(cell.text, font, bodySize, cw - pad * 2)
        prepared.push({ cell, cx, cw, lines })
        ci += span
      }
    }
    const lineH = bodySize + 2.4
    const maxLines = Math.max(...prepared.map((p) => p.lines.length), 1)
    const rh = Math.max(row.height ?? 22, maxLines * lineH + 8)
    layout.ensure(rh)
    const rowY = layout.y - rh
    for (const { cell, cx, cw, lines } of prepared) {
      const fill = cell.fill
      if (fill) {
        layout.page.drawRectangle({ x: cx, y: rowY, width: cw, height: rh, color: fill })
      }
      const font = cell.bold ? layout.fonts.bold : layout.fonts.regular
      const blockH = lines.length * lineH
      let ty = rowY + (rh + blockH) / 2 - bodySize + 1
      for (const line of lines) {
        layout.page.drawText(line, { x: cx + pad, y: ty, size: bodySize, font, color: INK })
        ty -= lineH
      }
    }
    // grid lines
    layout.page.drawLine({ start: { x: MARGIN, y: rowY }, end: { x: PAGE_W - MARGIN, y: rowY }, thickness: 0.7, color: rowLine })
    for (let c = 0; c < spec.columns.length - 1; c++) {
      if (covered[c]) continue
      const x = colX[c] + spec.columns[c]
      layout.page.drawLine({ start: { x, y: rowY }, end: { x, y: rowY + rh }, thickness: 0.7, color: rowLine })
    }
    layout.y = rowY
  }
  if (layout.pageCount === startPage) {
    // top border + outer border only when the table didn't straddle a page break
    layout.page.drawLine({ start: { x: MARGIN, y: tableTop }, end: { x: PAGE_W - MARGIN, y: tableTop }, thickness: 0.7, color: rowLine })
    layout.page.drawRectangle({ x: MARGIN, y: layout.y, width: CONTENT_W, height: tableTop - layout.y, borderColor: rowLine, borderWidth: 0.9 })
  }
  layout.y -= 12
}

// ── Masthead (page 3 repeat) ────────────────────────────────────────────────
function drawGrayBar(layout: Layout, text: string, size: number) {
  const { page, fonts } = layout
  const barH = 20
  page.drawRectangle({ x: MARGIN, y: layout.y - barH, width: CONTENT_W, height: barH, color: LABEL_BG })
  const clean = sanitizeText(text)
  page.drawText(clean, {
    x: (PAGE_W - widthOf(fonts.bold, clean, size)) / 2,
    y: layout.y - barH / 2 - size / 2 + 1.5,
    size,
    font: fonts.bold,
    color: INK,
  })
  layout.y -= barH + 8
}

function drawMasthead(layout: Layout, opts: { withLogo: boolean; input: RateconRenderInput }) {
  const { page, fonts } = layout
  const name = sanitizeText(opts.input.company.legalName)
  const addr = sanitizeText(opts.input.company.address)
  let nameSize = 13.5
  while (nameSize > 9 && widthOf(fonts.bold, name, nameSize) > CONTENT_W - (opts.withLogo ? 96 : 0)) {
    nameSize -= 0.5
  }
  if (opts.withLogo) {
    drawLogo(layout, MARGIN, CONTENT_TOP - 2)
    // Centered wordmark sits below the logo band (as in the sample)
    page.drawText(name, {
      x: (PAGE_W - widthOf(fonts.bold, name, nameSize)) / 2,
      y: CONTENT_TOP - 62,
      size: nameSize,
      font: fonts.bold,
      color: INK,
    })
    const addrSize = 7.5
    page.drawText(addr, {
      x: (PAGE_W - widthOf(fonts.regular, addr, addrSize)) / 2,
      y: CONTENT_TOP - 76,
      size: addrSize,
      font: fonts.regular,
      color: INK,
    })
    // Operating authority (MC / USDOT) sits under the address on every page.
    const authoritySize = 7
    // Round 14: the primary phone rides with the authority line so every issued
    // RateConfirmation carries a callable number on page 1.
    page.drawText(AUTHORITY_PHONE_LINE, {
      x: (PAGE_W - widthOf(fonts.bold, AUTHORITY_PHONE_LINE, authoritySize)) / 2,
      y: CONTENT_TOP - 88,
      size: authoritySize,
      font: fonts.bold,
      color: GRAY,
    })
    layout.y = CONTENT_TOP - 94
  } else {
    page.drawText(name, {
      x: (PAGE_W - widthOf(fonts.bold, name, nameSize)) / 2,
      y: CONTENT_TOP - 13,
      size: nameSize,
      font: fonts.bold,
      color: INK,
    })
    const addrSize = 7.5
    page.drawText(addr, {
      x: (PAGE_W - widthOf(fonts.regular, addr, addrSize)) / 2,
      y: CONTENT_TOP - 27,
      size: addrSize,
      font: fonts.regular,
      color: INK,
    })
    const authoritySize = 7
    // Round 14: the primary phone rides with the authority line so every issued
    // RateConfirmation carries a callable number on page 1.
    page.drawText(AUTHORITY_PHONE_LINE, {
      x: (PAGE_W - widthOf(fonts.bold, AUTHORITY_PHONE_LINE, authoritySize)) / 2,
      y: CONTENT_TOP - 38,
      size: authoritySize,
      font: fonts.bold,
      color: GRAY,
    })
    layout.y = CONTENT_TOP - 44
  }
  drawGrayBar(layout, `PRO #: ${opts.input.proNumber}`, 10.5)
}

// The UNITED WORLD EXPRESS mark (red square · white inner outline · UWE),
// embedded as a PNG so pdf-lib can place it without a font dependency.
function drawLogo(layout: Layout, x: number, topY: number) {
  const logoH = 44
  const logoW = (logoH * UWE_LOGO_WIDTH_PX) / UWE_LOGO_HEIGHT_PX
  if (layout.logo) {
    layout.page.drawImage(layout.logo, { x, y: topY - logoH, width: logoW, height: logoH })
  }
}

// ── Signature blocks ────────────────────────────────────────────────────────
function drawSignatureLine(
  layout: Layout,
  opts: { caption: string; subLine?: string; rightCaption: string; signature?: EmbeddedSignature },
) {
  const signed = opts.signature
  layout.ensure(signed ? 64 : 52)
  const { page, fonts } = layout
  const lineY = layout.y - (signed ? 34 : 26)
  const lineW = 230
  if (signed) {
    // Drawn signature above the line, aspect preserved, ~22pt tall.
    const targetH = 22
    const dims = signed.image.scale(1)
    const ratio = dims.width / dims.height
    const drawH = targetH
    const drawW = Math.min(150, drawH * ratio)
    page.drawImage(signed.image, { x: MARGIN, y: lineY + 3, width: drawW, height: drawH })
  }
  page.drawLine({ start: { x: MARGIN, y: lineY }, end: { x: MARGIN + lineW, y: lineY }, thickness: 0.9, color: INK })
  page.drawText(sanitizeText(opts.caption), { x: MARGIN, y: lineY - 11, size: 8, font: fonts.regular, color: INK })
  // Under the line: typed signer name (left) — falls back to subLine as before.
  const underCaption = signed ? signed.signerName : opts.subLine
  if (underCaption) {
    page.drawText(sanitizeText(underCaption), { x: MARGIN, y: lineY - 21, size: 8, font: signed ? fonts.bold : fonts.regular, color: INK })
  }
  if (signed) {
    const stamp = `Signed electronically · ${signed.timestamp} (${signed.zoneLabel})`
    page.drawText(sanitizeText(stamp), { x: MARGIN, y: lineY - 31, size: 6.5, font: fonts.regular, color: GRAY })
  }
  const right = sanitizeText(opts.rightCaption)
  page.drawText(right, {
    x: PAGE_W - MARGIN - widthOf(fonts.regular, right, 8),
    y: lineY - 11,
    size: 8,
    font: fonts.regular,
    color: INK,
  })
  layout.y = lineY - ((underCaption || signed) ? 34 : 20)
}

function drawInvoiceGoldLine(layout: Layout, pro: string, centered = true) {
  const { page, fonts } = layout
  layout.ensure(46)
  const text = `PRO # ${sanitizeText(pro)} must appear on all Invoices`
  const size = 9
  const tw = widthOf(fonts.bold, text, size)
  const x = centered ? (PAGE_W - tw) / 2 : MARGIN
  // pale highlight behind the gold text
  page.drawRectangle({ x: x - 4, y: layout.y - size - 3, width: tw + 8, height: size + 6, color: HIGHLIGHT })
  page.drawText(text, { x, y: layout.y - size, size, font: fonts.bold, color: GOLD })
  layout.y -= size + 8
}

function drawGrayNote(layout: Layout, text: string, centered = true) {
  const clean = sanitizeText(text)
  const size = 7.5
  const tw = widthOf(layout.fonts.regular, clean, size)
  layout.page.drawText(clean, {
    x: centered ? (PAGE_W - tw) / 2 : MARGIN,
    y: layout.y - size,
    size,
    font: layout.fonts.regular,
    color: GRAY,
  })
  layout.y -= size + 4
}

// ── Main composition ────────────────────────────────────────────────────────
export async function generateRateconPdf(
  input: RateconRenderInput,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  doc.setTitle(`Rate Confirmation — PRO # ${sanitizeText(input.proNumber)}`)
  doc.setProducer(sanitizeText(input.company.legalName))
  const fonts = await makeFonts(doc)
  const logo = await doc.embedPng(b64ToBytes(UWE_LOGO_PNG_BASE64))

  const confirm = confirmationParts(input.confirmationDate)
  let embeddedSignature: EmbeddedSignature | undefined
  if (input.signature) {
    const signedParts = confirmationParts(input.signature.signedAt)
    embeddedSignature = {
      image: await doc.embedPng(input.signature.pngBytes),
      signerName: input.signature.signerName,
      timestamp: signedParts.full,
      dateOnly: signedParts.dateOnly,
      zoneLabel: signedParts.zoneLabel,
    }
  }
  const layout = new Layout(doc, fonts, input.proNumber, `${confirm.full} (${confirm.zoneLabel})`, logo, input.company)
  const s = (v: unknown) => sanitizeText(v)

  // ─── PAGE 1 ─────────────────────────────────────────────────────────────
  drawMasthead(layout, { withLogo: true, input })
  drawGrayBar(layout, s(input.laneTitle), 10)
  layout.drawThickRule(4, 12)

  // Two stacked bordered boxes, left half
  const halfW = CONTENT_W / 2 - 6
  const boxTop = layout.y
  drawTextBox(layout, MARGIN, halfW, 'From', [s(input.fromName), s(input.fromPhone), s(input.fromEmail)])
  drawTextBox(layout, MARGIN, halfW, 'Date & Time', [`${confirm.box} (${confirm.zoneLabel})`, 'Rate Confirmation'])
  layout.y = Math.min(layout.y, boxTop) // ensure deterministic
  // DATE & TIME box height differs from FROM — stack them snug (sample shows stacked)
  // (drawTextBox already descends y sequentially — nothing else to do)

  layout.drawSectionBar('CARRIER INFORMATION')
  drawGrid(layout, {
    columns: [166, 108, 166, CONTENT_W - 166 - 108 - 166],
    rows: [
      { cells: [
        { text: 'Carrier Name', bold: true, fill: LABEL_BG },
        { text: s(input.carrierName), bold: false },
        { text: 'MC #', bold: true, fill: LABEL_BG },
        { text: s(input.carrierMc), bold: false },
      ]},
      { cells: [
        { text: 'Phone', bold: true, fill: LABEL_BG },
        { text: s(input.carrierPhone), bold: false },
        { text: 'DOT #', bold: true, fill: LABEL_BG },
        { text: s(input.carrierDot), bold: false },
      ]},
      { cells: [
        { text: 'Driver Name', bold: true, fill: LABEL_BG },
        { text: s(input.carrierDriverName), bold: false },
        { text: 'Driver Cell #', bold: true, fill: LABEL_BG },
        { text: s(input.carrierDriverCell), bold: false },
      ]},
      { cells: [
        { text: 'Truck #', bold: true, fill: LABEL_BG },
        { text: s(input.carrierTruck), bold: false },
        { text: 'Trailer #', bold: true, fill: LABEL_BG },
        { text: s(input.carrierTrailer), bold: false },
      ]},
    ],
  })

  layout.drawSectionBar('LOAD DETAILS')
  drawGrid(layout, {
    columns: [166, 108, 166, CONTENT_W - 166 - 108 - 166],
    rows: [
      { cells: [
        { text: 'Miles', bold: true, fill: LABEL_BG },
        { text: s(input.miles), bold: false },
        { text: 'Size & Type', bold: true, fill: LABEL_BG },
        { text: s(input.sizeType), bold: false },
      ]},
      { cells: [
        { text: 'Pieces', bold: true, fill: LABEL_BG },
        { text: s(input.pieces), bold: false },
        { text: 'Weight', bold: true, fill: LABEL_BG },
        { text: s(input.weightLbs), bold: false },
      ]},
      { cells: [
        { text: 'Description', bold: true, fill: LABEL_BG },
        { text: s(input.description), bold: false, colSpan: 3 },
      ]},
      { cells: [
        { text: 'Hot Load', bold: true, fill: LABEL_BG },
        { text: s(input.hotLoad), bold: false },
        { text: 'Total Rate', bold: true, fill: LABEL_BG },
        { text: moneyFromCents(input.totalRateCents), bold: false },
      ]},
    ],
  })

  layout.drawSectionBar('STOPS')
  drawStopsTable(layout, input.stops)

  layout.drawSectionBar('DISPATCH NOTES')
  drawNotesBox(layout, s(input.dispatchNotes))

  // ─── PAGE 2 ─────────────────────────────────────────────────────────────
  layout.addPage()
  layout.drawSectionBar('SPECIAL INSTRUCTIONS')
  drawFlowBox(layout, parseBlockHtml(input.specialInstructions), {
    fill: YELLOW, edge: YELLOW_EDGE, size: 7.8, leading: 11.3, paraGap: 5, padX: 10, padY: 8,
  })

  layout.drawDashedRule(10, 14)
  drawSignatureLine(layout, {
    caption: 'Carrier Signature',
    rightCaption: `Date: ${embeddedSignature?.dateOnly ?? confirm.dateOnly}`,
    signature: embeddedSignature,
  })
  layout.y -= 16
  drawSignatureLine(layout, { caption: input.company.legalName ? `${sanitizeText(input.company.legalName)} Representative` : 'Representative', rightCaption: `Doc ID: ${s(input.docId)}` })
  layout.drawHairlineRule(10, 10)
  drawInvoiceGoldLine(layout, input.proNumber)
  drawGrayNote(layout, 'Send Carrier Bills to the Address Above')

  // ─── PAGE 3 ─────────────────────────────────────────────────────────────
  layout.addPage()
  drawMasthead(layout, { withLogo: false, input })
  layout.drawThickRule(4, 12)
  drawTextBox(layout, MARGIN, halfW, 'From', [s(input.fromName), s(input.fromPhone), s(input.fromEmail)])
  drawTextBox(layout, MARGIN, halfW, 'Carrier', [
    s(input.carrierName),
    s(input.carrierPhone),
    `MC # ${s(input.carrierMc)}`,
    `DOT # ${s(input.carrierDot)}`,
  ])
  layout.drawSectionBar('REMARKS')
  drawFlowBox(layout, parseBlockHtml(input.remarks), {
    fill: YELLOW, edge: YELLOW_EDGE, size: 7.8, leading: 11.3, paraGap: 5, padX: 10, padY: 8,
  })
  layout.drawSectionBar('PAYMENT OPTIONS')
  drawFlowBox(layout, parseBlockHtml(input.paymentOptions), {
    fill: BLUE, edge: BLUE_EDGE, size: 7.6, leading: 11.6, paraGap: 5, padX: 10, padY: 8,
  })

  // ─── SUPPLEMENT (flows onto pages 4–5) ──────────────────────────────────
  layout.drawSectionBar(`${input.company.legalName ? `${sanitizeText(input.company.legalName)} ` : ''}MASTER MOTOR CARRIER AGREEMENT SUPPLEMENT`)
  drawFlowBox(layout, parseBlockHtml(input.supplement), {
    fill: SUPPLEMENT_BG, edge: SUPPLEMENT_EDGE, size: 6.9, leading: 9.3, paraGap: 3.5, padX: 10, padY: 8,
  })

  // ─── Final signature block (keep together) ───────────────────────────────
  layout.ensure(160)
  layout.drawDashedRule(6, 16)
  drawSignatureLine(layout, {
    caption: 'Carrier Signature',
    subLine: s(input.carrierName),
    rightCaption: `Date: ${embeddedSignature?.dateOnly ?? confirm.dateOnly}`,
    signature: embeddedSignature,
  })
  layout.y -= 10
  drawSignatureLine(layout, { caption: sanitizeText(input.company.legalName), rightCaption: `Date: ${confirm.dateOnly}` })
  layout.drawHairlineRule(6, 10)
  drawInvoiceGoldLine(layout, input.proNumber)
  drawGrayNote(layout, `Send Carrier Bills to: ${sanitizeText(input.company.address)}`)
  drawGrayNote(layout, `Doc ID: ${s(input.docId)}`)

  const bytes = await doc.save()
  return { bytes, pageCount: doc.getPageCount() }
}

// ── STOPS table (dark header) ───────────────────────────────────────────────
function drawStopsTable(layout: Layout, stops: RateconStopInput[]) {
  const header = ['Stop', 'Pickup Address', 'Delivery Address', 'Appointment', 'Hours', 'Contact', 'Pieces', 'Weight']
  const widths = [88, 99, 99, 96, 36, 54, 36, CONTENT_W - 88 - 99 - 99 - 96 - 36 - 54 - 36]
  const colX: number[] = [MARGIN]
  for (const w of widths.slice(0, -1)) colX.push(colX[colX.length - 1] + w)
  const pad = 4
  const bodySize = 6.6
  const headerSize = 7.2

  const wrapCell = (text: string, font: PDFFont, width: number): string[] =>
    wrapText(text, font, bodySize, width - pad * 2)

  const totalHeader = 18
  const startPage = layout.pageCount
  layout.ensure(totalHeader + 30)
  const tableTop = layout.y
  // header row
  const headerY = layout.y - totalHeader
  layout.page.drawRectangle({ x: MARGIN, y: headerY, width: CONTENT_W, height: totalHeader, color: BAR })
  for (let c = 0; c < header.length; c++) {
    layout.page.drawText(header[c], {
      x: colX[c] + pad,
      y: headerY + totalHeader / 2 - 2.6,
      size: headerSize,
      font: layout.fonts.bold,
      color: rgb(1, 1, 1),
    })
  }
  layout.y = headerY

  const lineH = bodySize + 2
  for (const rawStop of stops) {
    const stop = {
      label: sanitizeText(rawStop.label),
      pickupAddress: sanitizeText(rawStop.pickupAddress),
      deliveryAddress: sanitizeText(rawStop.deliveryAddress),
      appointmentDate: sanitizeText(rawStop.appointmentDate),
      appointmentTime: sanitizeText(rawStop.appointmentTime),
      hours: sanitizeText(rawStop.hours),
      contactPhone: sanitizeText(rawStop.contactPhone),
      pieces: sanitizeText(rawStop.pieces),
      weight: sanitizeText(rawStop.weight),
    }
    const cells = [
      wrapCell(stop.label, layout.fonts.regular, widths[0]),
      wrapCell(stop.pickupAddress, layout.fonts.regular, widths[1]),
      wrapCell(stop.deliveryAddress, layout.fonts.regular, widths[2]),
      wrapCell([stop.appointmentDate, stop.appointmentTime].filter(Boolean).join(' '), layout.fonts.regular, widths[3]),
      wrapCell(stop.hours, layout.fonts.regular, widths[4]),
      wrapCell(stop.contactPhone, layout.fonts.regular, widths[5]),
      wrapCell(stop.pieces, layout.fonts.regular, widths[6]),
      wrapCell(stop.weight, layout.fonts.regular, widths[7]),
    ]
    const maxLines = Math.max(...cells.map((c) => c.length))
    const rowH = Math.max(20, maxLines * lineH + 7)
    layout.ensure(rowH)
    const rowY = layout.y - rowH
    for (let c = 0; c < cells.length; c++) {
      const font = layout.fonts.regular
      let ty = rowY + rowH - 4 - bodySize
      for (const line of cells[c]) {
        layout.page.drawText(line, { x: colX[c] + pad, y: ty, size: bodySize, font, color: INK })
        ty -= lineH
      }
    }
    layout.page.drawLine({ start: { x: MARGIN, y: rowY }, end: { x: PAGE_W - MARGIN, y: rowY }, thickness: 0.7, color: ROW_LINE })
    for (let c = 0; c < widths.length - 1; c++) {
      const x = colX[c] + widths[c]
      layout.page.drawLine({ start: { x, y: rowY }, end: { x, y: rowY + rowH }, thickness: 0.7, color: ROW_LINE })
    }
    layout.y = rowY
  }
  // outer border + full-height vertical separators (same page only)
  const tableBottom = layout.y
  if (layout.pageCount === startPage) {
    layout.page.drawRectangle({ x: MARGIN, y: tableBottom, width: CONTENT_W, height: tableTop - tableBottom, borderColor: ROW_LINE, borderWidth: 0.9 })
    for (let c = 0; c < widths.length - 1; c++) {
      const x = colX[c] + widths[c]
      layout.page.drawLine({ start: { x, y: tableBottom }, end: { x, y: tableTop }, thickness: 0.7, color: ROW_LINE })
    }
  }
  layout.y = tableBottom - 12
}

// ── DISPATCH NOTES box (yellow, grows with content; sample shows an empty shell) ──
function drawNotesBox(layout: Layout, notes: string) {
  const clean = sanitizeText(notes).trim()
  if (!clean) {
    const height = 38
    layout.ensure(height + 4)
    const y = layout.y - height
    layout.page.drawRectangle({
      x: MARGIN, y, width: CONTENT_W, height,
      color: YELLOW, borderColor: YELLOW_EDGE, borderWidth: 0.9,
    })
    layout.y = y - 10
    return
  }
  const blocks = clean
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => ({ kind: 'p' as const, runs: [{ text: line, bold: false }] }))
  drawFlowBox(layout, blocks, {
    fill: YELLOW, edge: YELLOW_EDGE, size: 7.8, leading: 11.3, paraGap: 3.5, padX: 10, padY: 8,
  })
}

// Shared: builds the "Rate Confirmation signed" confirmation email HTML.
// Gmail-safe, table layout, inline CSS — same conventions as ratecon_email.ts.
// Pure string work; no I/O and no secrets. Attached document (the signed
// PDF) is the attachment; the body carries the signer identity + document
// identity only.



export type SignedEmailCopy = 'carrier' | 'billing' | 'owner'

const telHref = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`

export function buildSignedConfirmationEmail(args: {
  company: CompanyProfile
  carrierName: string
  pro: string
  revision: number
  docId: string
  signerName: string
  signedAtFull: string // "MM/DD/YYYY HH:mm:ss" (America/Chicago)
  copy: SignedEmailCopy
}): { subject: string; html: string } {
  const { company, copy } = args
  const esc = escapeHtml

  // Owner notification — deliberately plain, like the desk is used to:
  // "Signed Rate Confirmation – <PRO>" with the signed PDF attached and a
  // single sentence of body copy. No marketing furniture.
  if (copy === 'owner') {
    return {
      subject: `Signed Rate Confirmation – ${args.pro}`,
      html: `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Signed Rate Confirmation</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#111111;padding:16px 0;">
<p style="margin:0;">Carrier has signed the rate confirmation.</p>
</div>
</body></html>`,
    }
  }

  const safePro = esc(args.pro)
  const safeName = esc(args.signerName)
  const safeCarrier = esc(args.carrierName)
  const safeDocId = esc(args.docId)
  const safeSignedAt = esc(args.signedAtFull)
  const safeRevision = esc(String(args.revision))
  const subject =
    copy === 'carrier'
      ? `Signed Rate Confirmation – ${args.pro}`
      : `RateCon Signed – ${args.pro} – ${args.carrierName}`

  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()]
    .filter(Boolean)
    .map((p) => `<a href="${telHref(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`)
    .join(' | ')

  const bodyLine =
    copy === 'carrier'
      ? `The Rate Confirmation for PRO # <strong>${safePro}</strong> (revision ${safeRevision}) has been signed electronically by <strong>${safeName}</strong> on ${safeSignedAt} (CT). A copy of the signed document is attached as a PDF.`
      : `<strong>${safeName}</strong> (${safeCarrier}) signed the Rate Confirmation for PRO # <strong>${safePro}</strong> (revision ${safeRevision}, Doc ID ${safeDocId}) on ${safeSignedAt} (CT). The signed document is attached as a PDF. This mailbox received a copy for the records.`

  const closing =
    copy === 'carrier'
      ? 'Please keep this email and the attached PDF for your records. If anything looks wrong, reply to this email or contact dispatch.'
      : 'No action is required. The signed PDF is stored in the documents bucket and referenced from the RateCon record.'

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(company.address)}`

  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="en" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;word-spacing:normal;background-color:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Signed — ${esc(company.legalName)} Rate Confirmation PRO # ${safePro}. Signed copy attached.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px;">
        <tr>
          <td align="center" bgcolor="#000000" style="background-color:#000000;padding:32px 32px 28px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(company.legalName)}</div>
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Rate Confirmation — Signed</div>
          </td>
        </tr>
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">${copy === 'carrier' ? `Dear ${safeCarrier},` : 'Records,'}</p>
            <p style="margin:0 0 16px;">${bodyLine}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#fffbeb;border-left:4px solid #d97706;margin:0 0 18px;">
              <tr>
                <td style="padding:12px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78350f;">
                  <strong style="color:#92400e;">SIGNATURE ON FILE:</strong> ${safeName} · ${safeSignedAt} (CT) · Revision ${safeRevision} · Doc ID ${safeDocId}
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
            <div><strong style="color:#374151;">Phone:</strong> ${footerPhones || '—'}</div>
            <div><strong style="color:#374151;">Email:</strong> <a href="mailto:${esc(company.emailOnboarding)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailOnboarding)}</a> | <a href="mailto:${esc(company.emailBilling)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailBilling)}</a></div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`

  return { subject, html }
}

// Shared (pure): builds the "Master Agreement — signed" confirmation email
// HTML. Mirrors ratecon_signed_email.ts (Gmail-safe, table layout, inline
// CSS). The signed PDF is the attachment; the body carries the signer
// identity + document identity only.



export type SignedEmailCopy = 'carrier' | 'billing'

const telHref = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`

export function buildAgreementSignedEmail(args: {
  company: CompanyProfile
  carrierName: string
  revision: number
  signerName: string
  signedAtFull: string // "MM/DD/YYYY HH:mm:ss (Central) — America/Chicago
  copy: SignedEmailCopy
}): { subject: string; html: string } {
  const { company, copy } = args
  const esc = escapeHtml
  const safeName = esc(args.signerName)
  const safeCarrier = esc(args.carrierName)
  const safeSignedAt = esc(args.signedAtFull)
  const safeRevision = esc(String(args.revision))
  const subject =
    copy === 'carrier'
      ? `Master Agreement — Signed`
      : `SIGNED: Master Agreement (${args.carrierName})`

  const footerPhones = [company.emailPhone1.trim(), company.emailPhone2.trim()]
    .filter(Boolean)
    .map((p) => `<a href="${telHref(p)}" style="color:#6b7280;text-decoration:none;">${esc(p)}</a>`)
    .join(' | ')

  const bodyLine =
    copy === 'carrier'
      ? `Your Carrier Master Agreement (revision ${safeRevision}) has been signed electronically by <strong>${safeName}</strong> on ${safeSignedAt}. A copy of the signed document is attached as a PDF.`
      : `<strong>${safeName}</strong> (${safeCarrier}) signed the Carrier Master Agreement (revision ${safeRevision}) on ${safeSignedAt}. The signed document is attached as a PDF. This mailbox received a copy for the records.`

  const closing =
    copy === 'carrier'
      ? 'Please keep this email and the attached PDF for your records. If anything looks wrong, reply to this email or contact onboarding.'
      : 'No action is required. The signed PDF is stored in the documents bucket and referenced from the agreement record.'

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
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:4px;text-transform:uppercase;color:#c7c7cc;margin-top:8px;">Master Agreement — Signed</div>
          </td>
        </tr>
        <tr>
          <td bgcolor="#f5f5f5" style="background-color:#f5f5f5;padding:28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#1f2937;">
            <p style="margin:0 0 14px;">${copy === 'carrier' ? `Dear ${safeCarrier},` : 'our team records,'}</p>
            <p style="margin:0 0 16px;">${bodyLine}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#fffbeb;border-left:4px solid #d97706;margin:0 0 18px;">
              <tr>
                <td style="padding:12px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78350f;">
                  <strong style="color:#92400e;">SIGNATURE ON FILE:</strong> ${safeName} · ${safeSignedAt} · Revision ${safeRevision}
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
            <div><strong style="color:#374151;">Phone:</strong> ${footerPhones || '—'}</div>
            <div><strong style="color:#374151;">Email:</strong> <a href="mailto:${esc(company.emailOnboarding)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailOnboarding)}</a> | <a href="mailto:${esc(company.emailBilling)}" style="color:#6b7280;text-decoration:none;">${esc(company.emailBilling)}</a></div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`

  return { subject, html }
}




/** Where the company's signed copy lands — delivery routing, not display data. */
export const BILLING_INBOX = mailboxFor('billing')

export type SignedCopyRelatedType = 'ratecon' | 'agreement'

const s = (value: unknown): string => String(value ?? '').trim()

export interface SendSignedCopyArgs {
  admin?: Admin
  relatedType: SignedCopyRelatedType
  relatedId: string
  /** Resolved recipient. When absent, derived from the entity (carrier) or billing@. */
  recipientOverride?: string | null
  /** Role hint for the email copy; inferred from recipient vs billing inbox when absent. */
  copyHint?: 'carrier' | 'billing' | 'owner' | null
  /** Signer identity (carrier-signed) — used for meta only; content re-reads the entity. */
  signerName?: string | null
  actor?: string | null
  /** Work already done by the caller (pdf/upload ms) — merged into job_log timings. */
  timing?: { pdf_ms?: number; upload_ms?: number; db_ms?: number }
  /** The signed PDF that was just rendered: skip the Storage round trip when known. */
  pdf?: { base64: string; filename?: string } | null
}

export async function sendSignedCopyEmail(args: SendSignedCopyArgs): Promise<EmailJobOutcome> {
  const admin = args.admin ?? serviceClient()
  const table = args.relatedType === 'ratecon' ? 'ratecons' : 'agreements'
  const selectCols =
    args.relatedType === 'ratecon'
      ? 'id, carrier_id, pro_number, revision, doc_id, field_snapshot, signed_at, signer_name, signed_pdf_path, status'
      : 'id, carrier_id, field_snapshot, signed_at, signed_name, signed_pdf_path, status, revision'
  const { data: entity, error } = await admin.from(table).select(selectCols).eq('id', args.relatedId).maybeSingle()
  if (error) {
    await logTerminalFailure(admin, { type: 'signed_copy_email', relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: `${table} lookup failed: ${error.message}`, actor: args.actor ?? null })
    return { kind: 'failed', jobId: 0, error: sanitizeJobError(`${table} lookup failed: ${error.message}`) }
  }
  if (!entity) {
    await logTerminalFailure(admin, { type: 'signed_copy_email', relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: `${args.relatedType} ${args.relatedId} not found.`, actor: args.actor ?? null })
    return { kind: 'failed', jobId: 0, error: `${args.relatedType} ${args.relatedId} not found.` }
  }
  if (entity.status !== 'signed') {
    await logTerminalFailure(admin, { type: 'signed_copy_email', relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: `${args.relatedType} is ${entity.status} — only signed documents get a signed-copy email.`, actor: args.actor ?? null })
    return { kind: 'failed', jobId: 0, error: `${args.relatedType} is ${entity.status} — only signed documents get a signed-copy email.` }
  }
  const signedPath = s(entity.signed_pdf_path)
  if (!signedPath) {
    await logTerminalFailure(admin, { type: 'signed_copy_email', relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, error: 'The signed PDF path is missing from the record — cannot attach it.', actor: args.actor ?? null })
    return { kind: 'failed', jobId: 0, error: 'The signed PDF path is missing from the record — cannot attach it.' }
  }

  // Recipient + copy role
  const snapshot = (entity.field_snapshot ?? {}) as Record<string, unknown>
  let carrierName = sanitizeText(snapshot.carrier_name) || sanitizeText(snapshot.carrier_legal_name)
  let carrierEmail = sanitizeText(snapshot.carrier_email)
  if ((!carrierName || !carrierEmail) && entity.carrier_id) {
    const { data: carrier } = await admin
      .from('carriers')
      .select('legal_name, email')
      .eq('id', entity.carrier_id)
      .maybeSingle()
    if (!carrierName) carrierName = s(carrier?.legal_name)
    if (!carrierEmail) carrierEmail = s(carrier?.email)
  }
  carrierName = carrierName || 'Carrier'
  const variant = `rev${Number(entity.revision ?? 1)}`

  const jobRecipient = s(args.recipientOverride) || null
  const inferCopy = (recipient: string): 'carrier' | 'billing' | 'owner' =>
    args.copyHint === 'carrier' || args.copyHint === 'billing' || args.copyHint === 'owner'
      ? args.copyHint
      : recipient.toLowerCase() === BILLING_INBOX
        ? 'billing'
        : 'carrier'
  // 'owner' is the single internal copy — it goes to billing@, the RateCon desk.
  const ownerInbox = BILLING_INBOX
  const recipient =
    jobRecipient ??
    (args.copyHint === 'owner' ? ownerInbox : args.copyHint === 'billing' ? BILLING_INBOX : carrierEmail)
  if (!recipient) {
    await logTerminalFailure(admin, { type: 'signed_copy_email', relatedId: args.relatedId, relatedType: args.relatedType, recipient: null, variant, error: 'missing_recipient: the carrier has no email on file.', actor: args.actor ?? null, meta: { role: args.copyHint ?? 'carrier' } })
    return { kind: 'failed', jobId: 0, error: 'missing_recipient: the carrier has no email on file.' }
  }
  const copy = inferCopy(recipient)

  const company = await loadCompanyProfile(admin)
  const revision = Number(entity.revision ?? 1)
  const pro = s(snapshot.pro_number) || s(entity.pro_number)
  const docId = s(entity.doc_id)
  const signerName =
    s(args.signerName) ||
    (args.relatedType === 'ratecon' ? s((entity as Record<string, unknown>).signer_name as string | null) : s(entity.signed_name)) ||
    'Carrier'
  const signedAtIso = s(entity.signed_at) || new Date().toISOString()
  const signedParts = confirmationParts(new Date(signedAtIso))
  const filename =
    (args.copyHint === 'owner' || copy === 'owner') && pro
      ? `Signed-${pro.replace(/[^A-Za-z0-9_-]+/g, '')}.pdf`
      : signedPath.split('/').pop() ?? `signed-${args.relatedType}.pdf`

  return runEmailJob({
    admin,
    type: 'signed_copy_email',
    relatedId: args.relatedId,
    relatedType: args.relatedType,
    recipient,
    variant,
    actor: args.actor ?? null,
    flow: 'billing',
    profile: company,
    timing: args.timing,
    meta: { role: copy, filename, signed_pdf_path: signedPath, pro_number: pro || null, revision },
    buildMessage: async () => {
      let contentBase64 = args.pdf?.base64 ?? ''
      if (!contentBase64) {
        const { data: blob, error: downloadError } = await admin.storage.from('documents').download(signedPath)
        if (downloadError || !blob) {
          throw new Error(`signed_pdf_download_failed: ${downloadError?.message ?? 'empty download'}`)
        }
        contentBase64 = bytesToBase64(await blob.arrayBuffer())
      }
      const built =
        args.relatedType === 'ratecon'
          ? buildSignedConfirmationEmail({
              company,
              carrierName,
              pro,
              revision,
              docId,
              signerName,
              signedAtFull: signedParts.full,
              copy,
            })
          : buildAgreementSignedEmail({
              company,
              carrierName,
              revision,
              signerName,
              signedAtFull: signedParts.full,
              copy,
            })
      return {
        to: [recipient],
        subject: built.subject,
        html: built.html,
        attachments: [{ filename, contentBase64, contentType: 'application/pdf' }],
      }
    },
  })
}

// Shared: the delivery confirmation notice — sent to STAFF (never the
// carrier) when a load is marked Delivered: load, PRO #, carrier, delivery
// time. One job_log row per staff recipient; idempotent per load+recipient.
// Email failure NEVER blocks or rolls back the status change (callers run
// this after the load update commits, fire-and-forget from the UI).







const s = (value: unknown): string => String(value ?? '').trim()
const BILLING_INBOX = mailboxFor('billing')

/** Every staff member with owner/dispatch/billing gets the notice; falls back to billing@. */
export async function resolveDeliveryRecipients(admin: Admin): Promise<string[]> {
  const { data: roleRows, error } = await admin
    .from('user_roles')
    .select('user_id, role')
    .in('role', ['owner', 'dispatch', 'billing'])
  if (error) {
    console.error('delivery-notice: user_roles lookup failed:', error.message)
    return [BILLING_INBOX]
  }
  const userIds = [...new Set((roleRows ?? []).map((row: { user_id: string }) => row.user_id))]
  if (userIds.length === 0) return [BILLING_INBOX]
  const { data: profiles, error: profileError } = await admin
    .from('profiles')
    .select('id, email')
    .in('id', userIds)
  if (profileError) {
    console.error('delivery-notice: profiles lookup failed:', profileError.message)
    return [BILLING_INBOX]
  }
  const emails = [...new Set((profiles ?? []).map((p: { email: string | null }) => s(p.email).toLowerCase()).filter(Boolean))]
  return emails.length > 0 ? emails : [BILLING_INBOX]
}

export function buildDeliveryNotice(args: {
  company: { legalName: string; address: string; phone: string; email: string }
  loadName: string
  pro: string | null
  carrierName: string
  deliveredAtFull: string
}): { subject: string; html: string } {
  const esc = escapeHtml
  const pro = args.pro ? esc(args.pro) : null
  const subject = `Delivered — ${args.loadName}${pro ? ` · PRO # ${args.pro}` : ''}`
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
          ${pro ? `<tr><td style="color:#6b7280;padding-right:14px;">PRO #</td><td><strong>${pro}</strong></td></tr>` : ''}
          <tr><td style="color:#6b7280;padding-right:14px;">Carrier</td><td><strong>${esc(args.carrierName)}</strong></td></tr>
          <tr><td style="color:#6b7280;padding-right:14px;">Delivered</td><td><strong>${esc(args.deliveredAtFull)}</strong></td></tr>
        </table>
        <p style="margin:14px 0 0;font-size:12px;color:#4b5563;">Log proof of delivery (POD) on the load page and mark the paperwork reviewed.</p>
      </td></tr>
      <tr><td style="border-top:1px solid #e5e5e5;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:18px;color:#6b7280;">${esc(args.company.legalName)} · ${esc(args.company.address)}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`
  return { subject, html }
}

export interface SendDeliveryEmailArgs {
  admin?: Admin
  loadId: string
  recipientOverride?: string | null
  actor?: string | null
}

/**
 * Send the notice to one recipient. When recipientOverride is absent the
 * caller passes the staff address to notify — or, to notify ALL staff, call
 * resolveDeliveryRecipients and invoke once per recipient.
 */
export async function sendDeliveryEmail(args: SendDeliveryEmailArgs): Promise<EmailJobOutcome> {
  const admin = args.admin ?? serviceClient()
  const { data: load, error } = await admin
    .from('loads')
    .select('id, tracking_id, pro_number, carrier_id, updated_at')
    .eq('id', args.loadId)
    .maybeSingle()
  if (error) return { kind: 'failed', jobId: 0, error: `loads lookup failed: ${error.message}` }
  if (!load) return { kind: 'failed', jobId: 0, error: 'Load not found.' }

  let carrierName = 'Carrier'
  if (load.carrier_id) {
    const { data: carrier } = await admin
      .from('carriers')
      .select('legal_name')
      .eq('id', load.carrier_id)
      .maybeSingle()
    carrierName = s(carrier?.legal_name) || 'Carrier'
  }
  const company = await loadCompanyProfile(admin)
  const pro = s(load.pro_number) || null
  const deliveredAt = load.updated_at ? new Date(String(load.updated_at)) : new Date()
  // Delivery stamps are Chicago (Central) time, labelled CST/CDT as appropriate.
  const deliveryZone = 'America/Chicago'
  const deliveryZoneTag =
    new Intl.DateTimeFormat('en-US', { timeZone: deliveryZone, timeZoneName: 'short' })
      .formatToParts(deliveredAt)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'CT'
  const deliveredAtFull = `${deliveredAt.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', timeZone: deliveryZone })} ${deliveredAt.toLocaleTimeString('en-US', { hour12: false, timeZone: deliveryZone })} (${deliveryZoneTag})`
  const loadName = s(load.tracking_id) || String(load.id)

  const recipient = s(args.recipientOverride)
  if (!recipient) return { kind: 'failed', jobId: 0, error: 'missing_recipient: no staff recipient resolved.' }

  return runEmailJob({
    admin,
    type: 'delivery_email',
    relatedId: args.loadId,
    relatedType: 'load',
    recipient,
    variant: 'delivered',
    actor: args.actor ?? null,
    meta: { pro_number: pro, tracking_id: loadName, carrier: carrierName },
    buildMessage: async () => {
      const { subject, html } = buildDeliveryNotice({
        company: { legalName: company.legalName, address: company.address, phone: company.phone, email: company.email },
        loadName,
        pro,
        carrierName,
        deliveredAtFull,
      })
      return { to: [recipient], subject, html }
    },
  })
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const auth = await requireStaffRole(req, ['owner', 'dispatch'])
  if (auth instanceof Response) return auth

  let body: { job_id?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Request body must be JSON: { "job_id": <number> }' }, 400)
  }
  const jobId = Number(body.job_id)
  if (!Number.isInteger(jobId) || jobId <= 0) return json({ error: 'job_id must be a positive integer' }, 400)

  let admin
  try {
    admin = serviceClient()
  } catch (err) {
    return jsonError((err as Error).message, 500)
  }

  const { data: job, error } = await admin
    .from('job_log')
    .select('id, type, related_id, related_type, recipient, status, attempts, meta')
    .eq('id', jobId)
    .maybeSingle()
  if (error) return json({ error: `job_log lookup failed: ${error.message}` }, 500)
  if (!job) return json({ error: `Job #${jobId} not found` }, 404)
  if (job.status === 'succeeded') {
    return json({ ok: true, outcome: 'already_sent', message: 'This job already succeeded — the email was NOT re-sent.' })
  }
  if (job.status === 'pending') {
    return json({ ok: false, outcome: 'pending', message: 'This job is marked pending (possibly in flight). Refresh and try again if it does not resolve.' }, 409)
  }

  const recipient = typeof job.recipient === 'string' ? job.recipient : null
  if (!recipient) return json({ ok: false, outcome: 'failed', message: 'The job has no recipient on record — it cannot be retried.' }, 422)

  // Dispatch by job type. The senders reuse the same idempotency key (same
  // type/variant/recipient), so attempts increments instead of duplicating.
  let outcome: EmailJobOutcome | null = null
  let failure = 'Unsupported job type.'
  const relatedId = String(job.related_id ?? '')
  const relatedType = String(job.related_type ?? '').toLowerCase()

  switch (job.type) {
    case 'ratecon_email': {
      if (!relatedId) break
      const result = await sendRateconEmail({ admin, rateconId: relatedId, actor: auth.userId, recipientOverride: recipient })
      if (result.ok && result.kind === 'sent') outcome = { kind: 'sent', jobId, messageId: result.messageId }
      else if (result.ok) outcome = { kind: 'duplicate', jobId }
      else if (result.missing_secret) outcome = { kind: 'missing_secret', jobId, missing: [] }
      else outcome = { kind: 'failed', jobId, error: result.error }
      break
    }
    case 'agreement_email': {
      if (!relatedId) break
      const result = await sendAgreementEmail({ admin, agreementId: relatedId, actor: auth.userId, recipientOverride: recipient })
      outcome = result.outcome
      break
    }
    case 'signed_copy_email': {
      if (!relatedId) break
      const normalized: 'ratecon' | 'agreement' = relatedType.startsWith('agreement') ? 'agreement' : 'ratecon'
      outcome = await sendSignedCopyEmail({ admin, relatedType: normalized, relatedId, recipientOverride: recipient, actor: auth.userId })
      break
    }
    case 'delivery_email': {
      if (!relatedId) break
      outcome = await sendDeliveryEmail({ admin, loadId: relatedId, recipientOverride: recipient, actor: auth.userId })
      break
    }
    default:
      break
  }

  if (!outcome) return json({ ok: false, outcome: 'failed', message: failure }, 422)

  const label =
    outcome.kind === 'sent' ? 'sent'
    : outcome.kind === 'duplicate' ? 'already_sent'
    : outcome.kind === 'missing_secret' ? 'missing_secret'
    : 'failed'
  const message =
    label === 'sent' ? 'Email sent.'
    : label === 'already_sent' ? 'This revision was already sent — no second email went out.'
    : label === 'missing_secret' ? 'SMTP secrets are still missing — set SMTP_* in Supabase, then retry.'
    : 'error' in outcome ? outcome.error : 'The retry failed.'
  return json({ ok: label === 'sent' || label === 'already_sent', outcome: label, message })
})
