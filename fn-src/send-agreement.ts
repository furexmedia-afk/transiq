// United World Express — send-agreement edge function (staff: owner/dispatch only)
//
// POST /functions/v1/send-agreement   { "agreement_id": "<uuid>" }
//
// 1. Ensures the unsigned PDF exists (renders it if missing).
// 2. Generates a single-use 256-bit sign token with a 14-day expiry and
//    marks the agreement 'sent'.
// 3. Emails the carrier their signing link via our SMTP mailbox
//    (SMTP_* secrets). Every click of "Send for Signature" is an explicit
//    staff action — the email always goes out (a fresh token is minted),
//    logged in job_log. Automatic paths (Retry) never bypass the succeeded
//    guard. If SMTP is not configured (or the send fails) the link is
//    returned to staff with a Copy button — the agreement stays 'sent' and
//    the job is logged missing_secret / failed in /admin/jobs for Retry.
//
// Secrets (owner-set): SUPABASE_*, SMTP_HOST, SMTP_PORT (465), SMTP_USER,
//   SMTP_PASS, SMTP_FROM_NAME / SMTP_FROM_EMAIL (optional),
//   PUBLIC_SITE_URL (optional, default https://unitedworldexpressinc.com).
// Deploy:  supabase functions deploy send-agreement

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


const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const TOKEN_TTL_DAYS = 14

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function generateToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function maskToken(token: string): string {
  return `${token.slice(0, 8)}…${token.slice(-4)}`
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const auth = await requireStaffRole(req, ['owner', 'dispatch'])
  if (auth instanceof Response) return auth

  let body: { agreement_id?: unknown; test?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Request body must be JSON: { "agreement_id": "<uuid>" }' }, 400)
  }
  const agreementId = typeof body.agreement_id === 'string' ? body.agreement_id.trim() : ''
  if (!/^[0-9a-f-]{36}$/i.test(agreementId)) return json({ error: 'agreement_id must be a UUID' }, 400)
  const isTest = body.test === true
  if (isTest && !auth.email) return json({ error: 'Your staff account has no email address on file — cannot send a test.' }, 400)

  let admin
  try {
    admin = serviceClient()
  } catch (err) {
    return jsonError((err as Error).message, 500)
  }

  const { data: agreement, error } = await admin
    .from('agreements')
    .select('id, carrier_id, template_id, template_version, field_snapshot, status, sign_token, token_expires_at, pdf_path, signed_pdf_path, revision, created_at')
    .eq('id', agreementId)
    .maybeSingle()
  if (error) return json({ error: `Agreement lookup failed: ${error.message}` }, 500)
  if (!agreement) return json({ error: 'Agreement not found' }, 404)

  const record = agreement as AgreementRecord
  if (record.status === 'signed') return json({ error: 'This agreement is already signed.' }, 409)
  if (record.status === 'voided') return json({ error: 'This agreement was voided — revise it to create a new one.' }, 410)

  // 1) ensure the unsigned PDF exists
  const rendered = await renderAndStore(admin, record)
  if ('error' in rendered) return json({ error: rendered.error }, rendered.status)

  // 2) token: reuse while valid (never break a link that is out with the
  //    carrier), else mint fresh + 14-day expiry. Drafts flip to 'sent' —
  //    in both cases (the link must be signable).
  const existingToken = typeof record.sign_token === 'string' ? String(record.sign_token).trim() : ''
  const existingExpiry = record.token_expires_at ? new Date(String(record.token_expires_at)) : null
  const tokenUsable =
    existingToken !== '' && existingExpiry !== null && !Number.isNaN(existingExpiry.getTime()) && existingExpiry.getTime() > Date.now()

  let token: string
  let expiresAt: Date
  if (tokenUsable && existingExpiry) {
    token = existingToken
    expiresAt = existingExpiry
    if (record.status === 'draft') {
      const { error: flipError } = await admin
        .from('agreements')
        .update({ status: 'sent' })
        .eq('id', record.id)
        .eq('status', 'draft')
      if (flipError) return json({ error: `Could not flag the agreement as sent: ${flipError.message}` }, 500)
    }
  } else {
    token = generateToken()
    expiresAt = new Date(Date.now() + TOKEN_TTL_DAYS * 86_400_000)
    const { data: updated, error: updateError } = await admin
      .from('agreements')
      .update({ status: 'sent', sign_token: token, token_expires_at: expiresAt.toISOString() })
      .eq('id', record.id)
      .in('status', ['draft', 'sent'])
      .select('id')
    if (updateError) return json({ error: `Could not flag the agreement as sent: ${updateError.message}` }, 500)
    if (!updated || updated.length === 0) {
      return json({ error: 'Agreement changed state while sending — please retry.' }, 409)
    }
  }

  const siteUrl = (Deno.env.get('PUBLIC_SITE_URL') ?? 'https://unitedworldexpressinc.com').replace(/\/+$/, '')
  const link = `${siteUrl}/sign/agreement/${token}`

  // 3) email via the shared sender (SMTP, job-logged). Failure or missing
  //    secrets NEVER fail the issue — staff get the link to copy.
  const result = isTest
    ? await sendAgreementEmail({ admin, agreementId: record.id, actor: auth.userId, testTo: auth.email })
    : await sendAgreementEmail({ admin, agreementId: record.id, actor: auth.userId, resend: true })
  const response: Record<string, unknown> = {
    ok: true,
    link,
    masked_token: maskToken(token),
    expires_at: expiresAt.toISOString(),
    emailed: false,
    test: isTest,
  }
  if (result.outcome.kind === 'sent') {
    response.emailed = true
    response.recipient = result.recipient
  } else if (result.outcome.kind === 'missing_secret') {
    response.warning = 'SMTP is not configured on the server — the email was NOT sent. Copy the link and send it to the carrier manually, or set the SMTP_* secrets in Supabase and Retry from /admin/jobs.'
  } else if (result.outcome.kind === 'failed') {
    response.warning = `The email could not be sent (${result.outcome.error}). The link still works — copy it and send it to the carrier manually, or Retry from /admin/jobs.`
  }
  return json(response)
})
