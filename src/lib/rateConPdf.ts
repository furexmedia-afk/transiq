import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import { PAYMENT_OPTIONS_BLOCK, TERMS_AND_CONDITIONS, RATECON_SENDER } from '@/lib/rateConBoilerplate'

/** Everything the PDF prints — already-resolved display strings. */
export interface RateConPdfData {
  docId: string
  dateOfLines: string
  fromName: string
  fromPhone: string
  fromEmail: string
  proNumber: string
  generatedAt: string
  daysOfLanes: string
  carrierName: string
  carrierPhone: string
  mcNumber: string
  dotNumber: string
  driverName: string
  truckNumber: string
  trailerNumber: string
  driverCell: string
  miles: string
  sizeType: string
  pieces: string
  description: string
  weightLbs: string
  hotLoad: string
  lineHaulRate: string
  totalRate: string
  pickupAddress: string
  deliveryAddress: string
  outboundHours: string
  outboundContact: string
  outboundApptDate: string
  outboundApptTime: string
  outboundPieces: string
  outboundWeight: string
  dispatchNotes: string
  returnPickupAddress: string
  returnDeliveryAddress: string
  returnHours: string
  returnContact: string
  returnApptDate: string
  returnApptTime: string
  returnPieces: string
  returnWeight: string
  specialInstructions: string
  remarks: string
  carrierSignature: string
  signatureDate: string
  recipientEmail: string
  companyAddress: string
}

const MARGIN = 42
const PAGE_WIDTH = 612
const PAGE_HEIGHT = 792
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2

export async function generateRateConPdf(data: RateConPdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)

  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  let y = PAGE_HEIGHT - MARGIN

  const ensureSpace = (needed: number) => {
    if (y - needed < MARGIN) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
      y = PAGE_HEIGHT - MARGIN
    }
  }

  const rule = (offset = 6) => {
    ensureSpace(14)
    page.drawLine({
      start: { x: MARGIN, y: y - offset },
      end: { x: PAGE_WIDTH - MARGIN, y: y - offset },
      thickness: 0.7,
      color: rgb(0.85, 0.85, 0.85),
    })
    y -= offset + 6
  }

  const gap = (n = 8) => {
    y -= n
  }

  const text = (value: string, size = 10, font: PDFFont = regular, color = rgb(0, 0, 0)) => {
    ensureSpace(size + 6)
    page.drawText(value, { x: MARGIN, y: y - size, size, font, color })
    y -= size + 3
  }

  const centered = (value: string, size = 10, font: PDFFont = regular, color = rgb(0, 0, 0)) => {
    ensureSpace(size + 6)
    const width = font.widthOfTextAtSize(value, size)
    page.drawText(value, { x: (PAGE_WIDTH - width) / 2, y: y - size, size, font, color })
    y -= size + 3
  }

  const wrap = (value: string, size: number, font: PDFFont, maxWidth = CONTENT_WIDTH): string[] => {
    const words = value.split(/\s+/)
    const lines: string[] = []
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate
      } else {
        if (line) lines.push(line)
        // hard-break very long tokens
        let token = word
        while (font.widthOfTextAtSize(token, size) > maxWidth) {
          let cut = token.length
          while (cut > 1 && font.widthOfTextAtSize(token.slice(0, cut), size) > maxWidth) cut -= 1
          lines.push(token.slice(0, cut))
          token = token.slice(cut)
        }
        line = token
      }
    }
    if (line) lines.push(line)
    return lines
  }

  const paragraph = (value: string, size = 8.5, font: PDFFont = regular, inset = 0, color = rgb(0.15, 0.15, 0.15)) => {
    for (const rawLine of value.split('\n')) {
      if (rawLine.trim() === '') {
        gap(size * 0.9)
        continue
      }
      for (const line of wrap(rawLine, size, font, CONTENT_WIDTH - inset * 2)) {
        ensureSpace(size + 4)
        page.drawText(line, { x: MARGIN + inset, y: y - size, size, font, color })
        y -= size + 2.5
      }
    }
  }

  /** Six-cell info grid (2 rows x 3 cols) with small caps labels. */
  const infoGrid = (cells: Array<[string, string]>) => {
    const cellWidth = CONTENT_WIDTH / 3
    const rows = Math.ceil(cells.length / 3)
    for (let r = 0; r < rows; r += 1) {
      ensureSpace(34)
      const rowCells = cells.slice(r * 3, r * 3 + 3)
      let x = MARGIN
      for (const [label, value] of rowCells) {
        page.drawText(label.toUpperCase(), { x, y: y - 6, size: 6, font: bold, color: rgb(0.45, 0.45, 0.45) })
        page.drawText((value || '—').slice(0, 64), { x, y: y - 19, size: 9, font: regular, color: rgb(0.1, 0.1, 0.1) })
        x += cellWidth
      }
      y -= 34
    }
  }

  const sectionTitle = (title: string) => {
    ensureSpace(30)
    gap(4)
    page.drawText(title.toUpperCase(), { x: MARGIN, y: y - 9, size: 8, font: bold, color: rgb(0.1, 0.1, 0.1) })
    rule(12)
  }

  // ── Document header ──────────────────────────────────────────────────────
  centered('Rate Confirmation System', 15, bold)
  centered('Complete all fields to generate Rate Confirmation', 8, regular, rgb(0.4, 0.4, 0.4))
  gap(2)
  centered(`Doc ID: ${data.docId}`, 7.5, regular, rgb(0.45, 0.45, 0.45))
  rule(4)
  gap(2)

  // ── Header information ───────────────────────────────────────────────────
  sectionTitle('Header Information')
  infoGrid([
    ['Days of Lanes', data.daysOfLanes],
    ['PRO #', data.proNumber || '—'],
    ['Date & Time (EST)', data.generatedAt],
    ['From', data.fromName],
    ['Phone', data.fromPhone],
    ['Email', data.fromEmail],
  ])

  // ── Carrier information ──────────────────────────────────────────────────
  sectionTitle('Carrier Information')
  infoGrid([
    ['Carrier Name', data.carrierName],
    ['Phone', data.carrierPhone],
    ['MC #', data.mcNumber],
    ['DOT #', data.dotNumber],
    ['Driver Name', data.driverName],
    ['Truck #', data.truckNumber],
    ['Trailer #', data.trailerNumber],
    ['Driver Cell #', data.driverCell],
  ])

  // ── Load details ─────────────────────────────────────────────────────────
  sectionTitle('Load Details')
  infoGrid([
    ['Miles', data.miles],
    ['Size & Type', data.sizeType],
    ['Pieces', data.pieces],
    ['Description', data.description],
    ['Weight (lbs)', data.weightLbs],
    ['Hot Load', data.hotLoad],
  ])

  // ── Rate information ─────────────────────────────────────────────────────
  sectionTitle('Rate Information')
  infoGrid([
    ['Line Haul Rate ($)', data.lineHaulRate],
    ['Total Rate USD ($)', data.totalRate],
    ['Date of Lines', data.dateOfLines],
  ])

  // ── Route blocks ─────────────────────────────────────────────────────────
  const routeBlock = (title: string, pickup: string, delivery: string, hours: string, contact: string, apptDate: string, apptTime: string, pieces: string, weight: string) => {
    sectionTitle(title)
    infoGrid([
      ['Pickup Address', pickup],
      ['Delivery Address', delivery],
      ['Hours', hours],
      ['Phone / Contact', contact],
      ['Appointment Date', apptDate],
      ['Appointment Time', apptTime],
      ['Pieces', pieces],
      ['Weight', weight],
    ])
  }
  routeBlock('Outbound Route', data.pickupAddress, data.deliveryAddress, data.outboundHours, data.outboundContact, data.outboundApptDate, data.outboundApptTime, data.outboundPieces, data.outboundWeight)

  if (data.dispatchNotes.trim()) {
    sectionTitle('Dispatch Notes')
    paragraph(data.dispatchNotes, 8, regular, 4)
  }

  routeBlock('Return Route', data.returnPickupAddress, data.returnDeliveryAddress, data.returnHours, data.returnContact, data.returnApptDate, data.returnApptTime, data.returnPieces, data.returnWeight)

  // ── Special instructions ─────────────────────────────────────────────────
  sectionTitle('Special Instructions & Requirements')
  paragraph(data.specialInstructions, 8, regular, 4)

  // ── Remarks ──────────────────────────────────────────────────────────────
  sectionTitle('Remarks')
  paragraph(data.remarks, 8, regular, 4)

  // ── Payment options ──────────────────────────────────────────────────────
  sectionTitle('Payment Options')
  for (const introLine of PAYMENT_OPTIONS_BLOCK.intro) {
    paragraph(introLine, 8, bold, 2, rgb(0.12, 0.12, 0.12))
    gap(2)
  }
  gap(2)
  for (const section of PAYMENT_OPTIONS_BLOCK.sections) {
    text(section.heading, 7, bold, rgb(0.45, 0.45, 0.45))
    paragraph(section.body, 8, regular, 2)
    gap(3)
  }

  // ── Terms & conditions ───────────────────────────────────────────────────
  sectionTitle('Terms & Conditions')
  paragraph(TERMS_AND_CONDITIONS, 7.5, regular, 2, rgb(0.2, 0.2, 0.2))

  // ── Signatures ───────────────────────────────────────────────────────────
  sectionTitle('Signatures')
  gap(26)
  ensureSpace(90)
  page.drawLine({
    start: { x: MARGIN, y: y },
    end: { x: PAGE_WIDTH - MARGIN, y },
    thickness: 0.8,
    dashArray: [4, 4],
    color: rgb(0.6, 0.6, 0.6),
  })
  y -= 10
  text('BROKER ADDRESS', 6.5, bold, rgb(0.45, 0.45, 0.45))
  text(data.companyAddress || RATECON_SENDER.address, 10, regular)
  gap(6)
  text('CARRIER SIGNATURE', 6.5, bold, rgb(0.45, 0.45, 0.45))
  text(data.carrierSignature || '________________________', 11, regular)
  gap(2)
  text(`DATE: ${data.signatureDate || '—'}`, 9, regular)
  if (data.recipientEmail) {
    gap(2)
    text(`USER EMAIL (FOR PDF SENDING): ${data.recipientEmail}`, 8, regular, rgb(0.35, 0.35, 0.35))
  }
  gap(4)
  text(`Note: PRO # ${data.proNumber || '____________'} must appear on all Invoices`, 8, bold)
  gap(2)
  text(`Doc ID: ${data.docId}`, 8, regular, rgb(0.35, 0.35, 0.35))

  // ── Page numbers ─────────────────────────────────────────────────────────
  const pages = doc.getPages()
  pages.forEach((p, index) => {
    p.drawText(`Rate Confirmation · ${data.docId} · Page ${index + 1} of ${pages.length}`, {
      x: MARGIN,
      y: 18,
      size: 6.5,
      font: regular,
      color: rgb(0.6, 0.6, 0.6),
    })
  })

  return doc.save()
}

/** Triggers a client-side download of the generated PDF. */
/** Blob URL for a generated PDF — caller owns the URL and must revoke it. */
export function createPdfObjectUrl(bytes: Uint8Array): string {
  const copy = new Uint8Array(bytes)
  const blob = new Blob([copy.buffer as ArrayBuffer], { type: 'application/pdf' })
  return URL.createObjectURL(blob)
}

export function downloadRateConPdf(bytes: Uint8Array, fileName: string) {
  const url = createPdfObjectUrl(bytes)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.rel = 'noopener'
  anchor.click()
  // Defer revocation — revoking synchronously can cancel the download before it starts.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
