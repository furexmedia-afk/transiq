/**
 * Web rendering of the Rate Confirmation — mirrors the server-side PDF layout
 * (supabase/functions/_shared/ratecon_pdf.ts) section for section, so what the
 * carrier sees on /sign/ratecon/:token is the same document they just
 * downloaded. Pages that flow in the PDF (3 → 5) are reproduced as five fixed
 * boxes; the supplement is split between pages 4 and 5 with a line estimate
 * (no content is ever dropped — worst case a page box runs taller).
 */
import { formatMoney } from '@/lib/adminFormat'
import type { Block, RateconSignInfo, RateconSnapshotStop } from '@/lib/rateconSign'

const INK = '#141414'
const BAR = '#333333'
const LABEL_BG = '#ececec'
const YELLOW = '#fdf1c4'
const YELLOW_EDGE = '#595959'
const BLUE = '#e6f0fa'
const BLUE_EDGE = '#738fa8'
const GOLD = '#6b5c0e'
const HIGHLIGHT = '#faeb9e'
const GRAY_NOTE = '#6b6b6b'
const HAIRLINE = '#8c8c8c'

const DOC_FONT = { fontFamily: 'Helvetica, Arial, sans-serif' } as const

const str = (value: unknown): string => (value == null ? '' : String(value).trim())

const money = (value: unknown): string => {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? formatMoney(n) : '—'
}

/** Split runs (bold/regular + hard newlines) into renderable nodes. */
function Runs({ runs }: { runs: Block['runs'] }) {
  return (
    <>
      {runs.map((run, i) => {
        const parts = run.text.split('\n')
        const nodes = parts.map((part, j) => (
          <span key={`${i}-${j}`}>
            {j > 0 && <br />}
            {part}
          </span>
        ))
        return run.bold ? <strong key={i}>{nodes}</strong> : <span key={i}>{nodes}</span>
      })}
    </>
  )
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((block, i) => {
        if (block.kind === 'h3') {
          return (
            <p key={i} className="mt-2 font-extrabold first:mt-0">
              <Runs runs={block.runs} />
            </p>
          )
        }
        if (block.kind === 'li') {
          return (
            <div key={i} className="mt-1 flex items-start gap-1.5 pl-3">
              <span aria-hidden="true">•</span>
              <span>
                <Runs runs={block.runs} />
              </span>
            </div>
          )
        }
        return (
          <p key={i} className="mt-1.5 first:mt-0">
            <Runs runs={block.runs} />
          </p>
        )
      })}
    </>
  )
}

function FlowBox({ blocks, tone }: { blocks: Block[]; tone: 'yellow' | 'blue' | 'white' }) {
  const palette =
    tone === 'yellow'
      ? { backgroundColor: YELLOW, borderColor: YELLOW_EDGE }
      : tone === 'blue'
        ? { backgroundColor: BLUE, borderColor: BLUE_EDGE }
        : { backgroundColor: '#ffffff', borderColor: '#666666' }
  return (
    <div
      className="border px-2.5 py-2 text-[8px] leading-[1.45]"
      style={{ ...palette, color: INK }}
    >
      <Blocks blocks={blocks} />
    </div>
  )
}

function SectionBar({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="px-2 py-[5px] text-[9px] font-extrabold uppercase tracking-[0.09em] text-white"
      style={{ backgroundColor: BAR }}
    >
      {children}
    </div>
  )
}

function HeaderLine({ pro, legalName }: { pro: string; legalName: string }) {
  return (
    <div className="flex items-baseline justify-between border-b-[1.5px] pb-[3px]" style={{ borderColor: INK }}>
      <span className="text-[8.5px] font-bold italic" style={{ color: INK }}>
        {legalName} - Rate Confirmation
      </span>
      <span className="text-[8.5px] font-bold italic" style={{ color: INK }}>
        PRO #: {pro}
      </span>
    </div>
  )
}

function FooterLine({ confirmFull, legalName }: { confirmFull: string; legalName: string }) {
  return (
    <div className="mt-2 border-t-[1.5px] pt-[3px]" style={{ borderColor: INK }}>
      <div className="flex items-start justify-between gap-4 text-[7px] font-bold italic leading-[1.3]" style={{ color: INK }}>
        <span>
          Confirmation Date: {confirmFull}
          <br />
          (EST)
        </span>
        <span className="w-[42%]">{legalName}</span>
      </div>
    </div>
  )
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <section
      className="rounded-[3px] border border-muted bg-white px-3 py-2.5 shadow-[0_1px_4px_rgba(15,23,42,0.12)] sm:px-5 sm:py-3.5"
      style={DOC_FONT}
    >
      {children}
    </section>
  )
}

function PageDivider({ page }: { page: number }) {
  return (
    <div aria-hidden="true" className="flex items-center gap-3 py-1">
      <span className="h-px flex-1 bg-surface-pale" />
      <span className="text-[8px] font-bold uppercase tracking-[0.3em] text-body">Page {page} of 5</span>
      <span className="h-px flex-1 bg-surface-pale" />
    </div>
  )
}

function Masthead({ info, withLogo }: { info: RateconSignInfo; withLogo: boolean }) {
  const { legalName, address } = info.company
  return (
    <div className="pt-1">
      {withLogo && (
        <img
          src="/logo-uwe.svg"
          alt="Company logo"
          className="h-11 w-auto sm:h-12"
          width={67}
          height={46}
        />
      )}
      <div className="mt-0.5 text-center">
        <div className="text-[14px] font-extrabold leading-tight" style={{ color: INK }}>
          {legalName}
        </div>
        <div className="mt-0.5 text-[7px] tracking-wide" style={{ color: INK }}>
          {address}
        </div>
      </div>
    </div>
  )
}

function GrayBar({ text, size = 12 }: { text: string; size?: number }) {
  return (
    <div
      className="py-[5px] text-center font-extrabold"
      style={{ backgroundColor: LABEL_BG, color: INK, fontSize: `${size}px` }}
    >
      {text}
    </div>
  )
}

function MiniBox({ label, lines }: { label: string; lines: string[] }) {
  const clean = lines.map(str).filter((l) => l !== '')
  return (
    <div className="w-full border-[1.5px] px-2 py-1.5 sm:w-[47%]" style={{ borderColor: INK, color: INK }}>
      <div className="text-[7px] font-extrabold uppercase tracking-[0.08em]">{label}</div>
      <div className="mt-1 text-[8px] leading-[1.4]">
        {clean.map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
    </div>
  )
}

function DetailGrid({ cells }: { cells: Array<{ text: string; label?: boolean; colSpan?: number }> }) {
  return (
    <div className="grid grid-cols-[1.15fr_1fr_1.1fr_1fr] gap-px border text-[8px] leading-snug" style={{ backgroundColor: '#595959', borderColor: '#595959' }}>
      {cells.map((cell, i) => {
        const style: React.CSSProperties = cell.colSpan ? { gridColumn: `span ${cell.colSpan}` } : {}
        return cell.label ? (
          <div key={i} className="px-1.5 py-[4px] font-bold" style={{ ...style, backgroundColor: LABEL_BG, color: INK }}>
            {cell.text}
          </div>
        ) : (
          <div key={i} className="bg-white px-1.5 py-[4px]" style={{ ...style, color: INK }}>
            {cell.text || '\u00A0'}
          </div>
        )
      })}
    </div>
  )
}

const label = (text: string) => ({ text, label: true })
const val = (text: string, colSpan?: number) => ({ text, colSpan })

function StopsTable({ stops }: { stops: RateconSnapshotStop[] }) {
  const cols = ['12.5%', '14.5%', '14.5%', '18%', '7%', '11%', '7.5%', '']
  return (
    <div className="overflow-x-auto border" style={{ borderColor: '#595959' }}>
      <table className="w-full min-w-[640px] table-fixed border-collapse text-[7px]" style={{ color: INK }}>
        <colgroup>
          {cols.map((w, i) => (
            <col key={i} style={w ? { width: w } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {['Stop', 'Pickup Address', 'Delivery Address', 'Appointment', 'Hours', 'Contact', 'Pieces', 'Weight'].map((h) => (
              <th key={h} className="border px-1.5 py-[5px] text-left text-[7.5px] font-bold text-white" style={{ borderColor: BAR, backgroundColor: BAR }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {stops.map((stop, i) => (
            <tr key={i}>
              {[
                str(stop.label),
                str(stop.pickup_address),
                str(stop.delivery_address),
                [str(stop.appointment_date), str(stop.appointment_time)].filter(Boolean).join(' '),
                str(stop.hours),
                str(stop.contact_phone),
                str(stop.pieces),
                str(stop.weight_lbs),
              ].map((cell, j) => (
                <td key={j} className="border px-1.5 py-[4px] align-top" style={{ borderColor: '#595959' }}>
                  {cell || '\u00A0'}
                </td>
              ))}
            </tr>
          ))}
          {stops.length === 0 && (
            <tr>
              <td colSpan={8} className="border px-1.5 py-2 text-center text-body" style={{ borderColor: '#595959' }}>
                No stops on file.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function NotesBox({ notes }: { notes: string }) {
  const lines = str(notes)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '')
  return (
    <div className="min-h-[40px] border p-2 text-[8px] leading-[1.45]" style={{ backgroundColor: YELLOW, borderColor: YELLOW_EDGE, color: INK }}>
      {lines.map((line, i) => (
        <p key={i} className="mt-0.5 first:mt-0">
          {line}
        </p>
      ))}
    </div>
  )
}

function SignatureRow({ caption, subLine, right }: { caption: string; subLine?: string; right?: string }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <div className="w-[200px] border-t-[1.5px] pt-[3px] text-[8px]" style={{ borderColor: INK, color: INK }}>
          {caption}
        </div>
        {subLine && (
          <div className="mt-[1px] text-[8px]" style={{ color: INK }}>
            {subLine}
          </div>
        )}
      </div>
      {right && (
        <div className="text-[8px]" style={{ color: INK }}>
          {right}
        </div>
      )}
    </div>
  )
}

const DashedRule = () => <div className="my-3 border-t-2 border-dashed" style={{ borderColor: HAIRLINE }} />
const Hairline = () => <div className="my-2 border-t" style={{ borderColor: HAIRLINE }} />

function GoldLine({ pro }: { pro: string }) {
  return (
    <div className="mt-2 flex justify-center">
      <span className="px-2 py-[2px] text-[8px] font-extrabold" style={{ backgroundColor: HIGHLIGHT, color: GOLD }}>
        PRO # {pro} must appear on all Invoices
      </span>
    </div>
  )
}

const GrayNote = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-1 text-center text-[7.5px]" style={{ color: GRAY_NOTE }}>
    {children}
  </p>
)

/** Line-estimate split of the supplement between pages 4 and 5 (content never dropped). */
function splitSupplement(blocks: Block[]): [Block[], Block[]] {
  const units = blocks.map((b) => {
    const text = b.runs.map((r) => r.text).join(' ')
    const cpl = 175
    const lines = Math.max(1, Math.ceil(text.length / cpl))
    return lines + (b.kind === 'h3' ? 1.1 : 0) + 0.45
  })
  const total = units.reduce((a, b) => a + b, 0)
  const budget = Math.max(6, Math.ceil(total * 0.6))
  let acc = 0
  let idx = 0
  while (idx < blocks.length) {
    const next = acc + units[idx]
    if (next > budget && idx > 0) break
    acc = next
    idx += 1
  }
  // Never leave a heading orphaned at the bottom of page 4.
  if (idx > 0 && idx < blocks.length && blocks[idx - 1].kind === 'h3') idx -= 1
  if (idx >= blocks.length) return [blocks, []]
  return [blocks.slice(0, idx), blocks.slice(idx)]
}

export default function RateconDocument({ info }: { info: RateconSignInfo }) {
  const s = (k: string) => str(info.snapshot[k])
  const pro = info.pro_number
  const legalName = info.company.legalName
  const confirmFull = info.confirmation.full
  const dateOnly = info.confirmation.date_only
  const docId = info.doc_id
  const carrierName = s('carrier_name')
  const stops = Array.isArray(info.snapshot.stops) ? (info.snapshot.stops as RateconSnapshotStop[]) : []
  const [supplementPage4, supplementPage5] = splitSupplement(info.blocks.master_agreement_supplement)

  return (
    <div className="flex flex-col">
      {/* ─── PAGE 1 ─────────────────────────────────────────── */}
      <Page>
        <HeaderLine pro={pro} legalName={legalName} />
        <Masthead info={info} withLogo />
        <div className="mt-1.5 space-y-1.5">
          <GrayBar text={`PRO #: ${pro}`} size={12} />
          {s('lane_title') && <GrayBar text={s('lane_title')} size={11} />}
        </div>
        <div className="my-2 h-[3px]" style={{ backgroundColor: INK }} />
        <div className="flex flex-col gap-1.5">
          <MiniBox label="From" lines={[s('from_name'), s('from_phone'), s('from_email')]} />
          <MiniBox label="Date & Time" lines={[`${confirmFull} (EST)`, 'Rate Confirmation']} />
        </div>
        <div className="mt-2.5">
          <SectionBar>Carrier Information</SectionBar>
          <DetailGrid
            cells={[
              label('Carrier Name'), val(s('carrier_name')), label('MC #'), val(s('carrier_mc')),
              label('Phone'), val(s('carrier_phone')), label('DOT #'), val(s('carrier_dot')),
              label('Driver Name'), val(s('carrier_driver_name')), label('Driver Cell #'), val(s('carrier_driver_cell')),
              label('Truck #'), val(s('carrier_truck')), label('Trailer #'), val(s('carrier_trailer')),
            ]}
          />
        </div>
        <div className="mt-2.5">
          <SectionBar>Load Details</SectionBar>
          <DetailGrid
            cells={[
              label('Miles'), val(s('miles')), label('Size & Type'), val(s('size_type')),
              label('Pieces'), val(s('pieces')), label('Weight'), val(s('weight_lbs')),
              label('Description'), val(s('description'), 3),
              label('Hot Load'), val(s('hot_load') || 'No'), label('Total Rate'), val(money(info.snapshot.total_rate_cents)),
            ]}
          />
        </div>
        <div className="mt-2.5">
          <SectionBar>Stops</SectionBar>
          <StopsTable stops={stops} />
        </div>
        <div className="mt-2.5">
          <SectionBar>Dispatch Notes</SectionBar>
          <NotesBox notes={s('dispatch_notes')} />
        </div>
        <FooterLine confirmFull={confirmFull} legalName={legalName} />
      </Page>
      <PageDivider page={1} />

      {/* ─── PAGE 2 ─────────────────────────────────────────── */}
      <Page>
        <HeaderLine pro={pro} legalName={legalName} />
        <div className="mt-2.5">
          <SectionBar>Special Instructions</SectionBar>
          <FlowBox blocks={info.blocks.special_instructions} tone="yellow" />
        </div>
        <DashedRule />
        <SignatureRow caption="Carrier Signature" right={`Date: ${dateOnly}`} />
        <div className="h-4" />
        <SignatureRow caption={`${legalName} Representative`} right={`Doc ID: ${docId}`} />
        <Hairline />
        <GoldLine pro={pro} />
        <GrayNote>Send Carrier Bills to the Address Above</GrayNote>
        <FooterLine confirmFull={confirmFull} legalName={legalName} />
      </Page>
      <PageDivider page={2} />

      {/* ─── PAGE 3 ─────────────────────────────────────────── */}
      <Page>
        <HeaderLine pro={pro} legalName={legalName} />
        <Masthead info={info} withLogo={false} />
        <div className="my-2 h-[3px]" style={{ backgroundColor: INK }} />
        <div className="flex flex-col gap-1.5">
          <MiniBox label="From" lines={[s('from_name'), s('from_phone'), s('from_email')]} />
          <MiniBox
            label="Carrier"
            lines={[carrierName, s('carrier_phone'), `MC # ${s('carrier_mc')}`, `DOT # ${s('carrier_dot')}`]}
          />
        </div>
        <div className="mt-2.5">
          <SectionBar>Remarks</SectionBar>
          <FlowBox blocks={info.blocks.remarks} tone="yellow" />
        </div>
        <div className="mt-2.5">
          <SectionBar>Payment Options</SectionBar>
          <FlowBox blocks={info.blocks.payment_options} tone="blue" />
        </div>
        <FooterLine confirmFull={confirmFull} legalName={legalName} />
      </Page>
      <PageDivider page={3} />

      {/* ─── PAGE 4 ─────────────────────────────────────────── */}
      <Page>
        <HeaderLine pro={pro} legalName={legalName} />
        <div className="mt-2.5">
          <SectionBar>{legalName} Master Motor Carrier Agreement Supplement</SectionBar>
          {supplementPage4.length > 0 ? (
            <FlowBox blocks={supplementPage4} tone="white" />
          ) : (
            <p className="border border-body px-2.5 py-2 text-[8px] text-body">See supplement on next page.</p>
          )}
        </div>
        <FooterLine confirmFull={confirmFull} legalName={legalName} />
      </Page>
      <PageDivider page={4} />

      {/* ─── PAGE 5 ─────────────────────────────────────────── */}
      <Page>
        <HeaderLine pro={pro} legalName={legalName} />
        <div className="mt-2.5">
          {supplementPage5.length > 0 ? (
            <FlowBox blocks={supplementPage5} tone="white" />
          ) : (
            <p className="border border-body px-2.5 py-2 text-[8px] text-body">Supplement continues from previous page.</p>
          )}
        </div>
        <DashedRule />
        <SignatureRow caption="Carrier Signature" subLine={carrierName} right={`Date: ${dateOnly}`} />
        <div className="h-3.5" />
        <SignatureRow caption={legalName} right={`Date: ${dateOnly}`} />
        <Hairline />
        <GoldLine pro={pro} />
        <GrayNote>Send Carrier Bills to: {info.company.address}</GrayNote>
        <GrayNote>Doc ID: {docId}</GrayNote>
        <FooterLine confirmFull={confirmFull} legalName={legalName} />
      </Page>
    </div>
  )
}
