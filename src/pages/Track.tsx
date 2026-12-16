import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Activity,
  Check,
  Copy,
  FileText,
  Hash,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  PhoneCall,
  Search,
  Shield,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { PREVIEW_ENABLED, SAMPLE_TRACKING } from '@/lib/previewData'
import type { PublicTrackingPayload } from '@/lib/database.types'
import { asset } from '@/components/site/ui'
import { Button } from '@/components/site/Button'
import { COMPANY_MC, COMPANY_PHONE_PRIMARY, COMPANY_PHONES, COMPANY_USDOT, cityLine, cityState, telHref } from '@/config/company'
import { Seo } from '@/lib/seo'
import { trackEvent } from '@/lib/analytics'

const TRACK_STEPS = [
  {
    n: 'STEP 01',
    title: 'Enter Your PRO Number',
    body: 'Type the PRO number printed on your Rate Confirmation or dispatch email — it is the tracking number for your load.',
    delay: 0,
    badgeClass: 'text-white',
  },
  {
    n: 'STEP 02',
    title: 'Real-Time Route Geocoding',
    body: 'Our telematics engine calculates exact corridor mileage, pickup and delivery turnaround schedules, and plots an interactive waypoint map.',
    delay: 0.05,
    badgeClass: 'text-muted',
  },
  {
    n: 'STEP 03',
    title: 'Settlements & Documentation',
    body: 'Gain instant access to daily, weekly, and monthly rate summaries, slot fee details, and downloadable active Bill of Lading documentation.',
    delay: 0.1,
    badgeClass: 'text-muted',
  },
] as const

type LookupState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; payload: PublicTrackingPayload; sample?: boolean }
  | { kind: 'not_found'; id: string }
  | { kind: 'invalid'; id: string }
  | { kind: 'rate_limited' }
  | { kind: 'unavailable'; id: string }

interface EdgeTrackResponse {
  tracking?: PublicTrackingPayload
  error?: string
}

const STATUS_META: Record<string, { label: string; pill: string; dot: string }> = {
  booked: {
    label: 'Booked',
    pill: 'bg-warning/15 border-warning-line/30 text-warning',
    dot: 'bg-warning',
  },
  in_transit: {
    label: 'In Transit',
    pill: 'bg-line-strong/15 border-line-strong/30 text-muted',
    dot: 'bg-line',
  },
  delivered: {
    label: 'Delivered',
    pill: 'bg-success/15 border-success-line/30 text-success',
    dot: 'bg-success',
  },
}

const fmtUsd = (n: number | null) =>
  n == null ? '—' : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Daily round-trip rate: integer cents win, then the free-text amount. */
const rateDaily = (p: PublicTrackingPayload): number | null => {
  if (typeof p.round_trip_rate_cents === 'number' && Number.isFinite(p.round_trip_rate_cents)) {
    return p.round_trip_rate_cents / 100
  }
  const digits = (p.round_trip_rate_text ?? '').replace(/[^0-9.]/g, '')
  const n = parseFloat(digits)
  return Number.isFinite(n) && digits.length > 0 ? n : null
}


/** Geocodable query for a lane point: loads-level address wins, then the outbound stop. */
/** Stored coordinates for a lane point — computed server-side, never here. */
const storedPoint = (p: PublicTrackingPayload, kind: 'pickup' | 'delivery'): [number, number] | null => {
  const raw = kind === 'pickup' ? p.pickup_coords : p.delivery_coords
  if (!raw || typeof raw.lat !== 'number' || typeof raw.lng !== 'number') return null
  return [raw.lat, raw.lng]
}

const text = (v: string | null | undefined) => (v && v.trim().length > 0 ? v.trim() : '—')

const moneyFromCents = (cents: number | null | undefined) =>
  typeof cents === 'number' && Number.isFinite(cents) ? fmtUsd(cents / 100) : null

/**
 * Display-only money: any value that reads as a number is shown with a dollar
 * sign and two decimals ("500" → "$500.00"). Strings that already carry or
 * imply money are reformatted; anything else is passed through untouched.
 */
const moneyText = (raw: string | null | undefined): string => {
  const value = (raw ?? '').trim()
  if (!value) return '—'
  if (!/^\$?\s*-?[0-9][0-9,]*(\.[0-9]+)?$/.test(value)) return value
  const n = Number(value.replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : value
}

function Milestones({ status, carrier, startDate }: { status: string; carrier: string | null | undefined; startDate: string | null }) {
  const carrierText = carrier && carrier.trim().length > 0 ? carrier.trim() : 'Pending assignment'
  const steps: Array<{ label: string; sub: string }> =
    status === 'in_transit'
      ? [
          { label: 'Order Booked', sub: startDate ?? '—' },
          { label: 'Carrier Assigned', sub: carrierText },
          { label: 'In Transit / On Route', sub: 'PU window Active' },
          { label: 'Out for Delivery', sub: 'Estimated On Schedule' },
          { label: 'Delivered & Settled', sub: '24/7 Delivery Window' },
        ]
      : status === 'delivered'
        ? [
            { label: 'Order Booked', sub: startDate ?? '—' },
            { label: 'Carrier Assigned', sub: carrierText },
            { label: 'In Transit / On Route', sub: 'Completed' },
            { label: 'Out for Delivery', sub: 'Completed' },
            { label: 'Delivered & Settled', sub: '24/7 Delivery Window' },
          ]
        : [
            { label: 'Order Booked', sub: startDate ?? '—' },
            { label: 'Carrier Assigned', sub: carrierText },
            { label: 'In Transit / On Route', sub: 'Awaiting pickup' },
            { label: 'Out for Delivery', sub: 'Estimated On Schedule' },
            { label: 'Delivered & Settled', sub: '24/7 Delivery Window' },
          ]
  const done =
    status === 'delivered' ? 5 : status === 'in_transit' ? 3 : carrier && carrier.trim().length > 0 ? 2 : 1
  const current = Math.min(done + 1, 5)

  return (
    <div className="tk-stepper-track" aria-label="Shipment progress">
      {steps.map((step, i) => {
        const n = i + 1
        const isDone = n <= done
        const isCurrent = n === current
        return (
          <div key={step.label} className={`tk-stepper-step ${isDone ? 'tk-completed' : ''} ${isCurrent ? 'tk-active-step' : ''}`}>
            <div className="tk-stepper-circle">
              {isDone ? (
                <Check className="h-4 w-4" strokeWidth={3.5} aria-hidden="true" />
              ) : isCurrent ? (
                <span className="tk-pulse-dot" style={{ width: 10, height: 10 }} aria-hidden="true" />
              ) : (
                n
              )}
            </div>
            <div className="tk-stepper-label">{step.label}</div>
            <div className="tk-stepper-time">{step.sub}</div>
          </div>
        )
      })}
    </div>
  )
}

/** Real OpenStreetMap view (Leaflet). Falls back to a message when geocoding fails. */
function RouteMap({ pickup, delivery, labels, className = '' }: { pickup: [number, number] | null; delivery: [number, number] | null; labels?: { pickup?: string | null; delivery?: string | null }; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<import('leaflet').Map | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    if ((!pickup && !delivery) || !ref.current) {
      setFailed(true)
      return
    }
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
      .then(([leaflet]) => {
        if (cancelled || !ref.current) return
        const coords: Array<[number, number] | null> = [pickup, delivery]
        const L = leaflet.default
        const ok = coords.filter((c): c is [number, number] => c !== null)
        if (ok.length === 0) {
          setFailed(true)
          return
        }
        const map = L.map(ref.current, { scrollWheelZoom: false }).setView(ok[0], 7)
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 18,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map)
        // One marker style for every stop (pickup, delivery, return/backhaul):
        // white 34 px disc, thin #E5E5E5 border, charcoal bold label.
        const waypoint = (label: string) =>
          L.divIcon({
            className: 'custom-route-marker',
            html: `<div style="box-sizing:border-box;background:#ffffff;width:34px;height:34px;border-radius:50%;border:1px solid #E5E5E5;box-shadow:0 2px 6px rgba(0,0,0,0.18),0 0 0 3px rgba(255,255,255,0.9);display:flex;align-items:center;justify-content:center;color:#1E1E1E;font-size:12px;font-weight:700;letter-spacing:0.02em;font-family:Inter,sans-serif;line-height:1;">${label}</div>`,
            iconSize: [34, 34],
            iconAnchor: [17, 17],
            popupAnchor: [0, -18],
          })
        const popupHtml = (title: string, address: string) =>
          `<div style="font-family:Inter,sans-serif;font-size:12px;color:#111;"><strong>${title}</strong><br>${address}</div>`
        const escapeHtml = (value: string) =>
          value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
        const pickupAddress = (labels?.pickup ?? '').trim()
        const deliveryAddress = (labels?.delivery ?? '').trim()
        if (coords[0]) {
          L.marker(coords[0], { icon: waypoint('PU'), keyboard: true, title: 'Origin (Pickup)' })
            .addTo(map)
            .bindPopup(popupHtml('Origin (Pickup)', escapeHtml(pickupAddress)), { closeButton: true, maxWidth: 280 })
        }
        if (coords[1]) {
          L.marker(coords[1], { icon: waypoint('DEL'), keyboard: true, title: 'Destination (Delivery)' })
            .addTo(map)
            .bindPopup(popupHtml('Destination (Delivery)', escapeHtml(deliveryAddress)), { closeButton: true, maxWidth: 280 })
        }
        if (ok.length >= 2) {
          // Brand red reads on the light OSM basemap (white dashes disappeared).
          L.polyline(ok, { color: '#B41211', weight: 3, dashArray: '10, 8', opacity: 0.95, lineCap: 'round' }).addTo(map)
          map.fitBounds(ok, { padding: [50, 50] })
        }
        mapRef.current = map
        // Leaflet needs a size recalculation once mounted inside animated containers.
        window.setTimeout(() => map.invalidateSize(), 250)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, [pickup?.[0], pickup?.[1], delivery?.[0], delivery?.[1], labels?.pickup, labels?.delivery])

  if (failed) {
    return (
      <div className={`flex h-[420px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-white/10 bg-ink p-4 text-center sm:h-[480px] ${className.replace('h-[420px]','').replace('sm:h-[480px]','')}`}>
        <MapPin className="h-5 w-5 text-body" aria-hidden="true" />
        <p className="text-[11px] font-semibold text-muted">Map unavailable — this lane has no stored coordinates yet.</p>
        <p className="text-[10px] text-body">{[labels?.pickup, labels?.delivery].filter(Boolean).join(' → ') || 'No route addresses on file.'}</p>
      </div>
    )
  }
  return <div ref={ref} className={`z-10 w-full overflow-hidden rounded-xl border border-white/10 bg-ink ${className || 'h-[380px]'}`} role="img" aria-label="Route map of the lane" />
}

/**
 * The cards are the answer, the map is decoration. Leaflet + its CSS are only
 * requested once the browser is idle, so the customer's load details paint
 * first — the map fills in a moment later instead of blocking the page.
 */
function DeferredMap({ pickup, delivery, labels }: { pickup: [number, number] | null; delivery: [number, number] | null; labels?: { pickup?: string | null; delivery?: string | null } }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }
    const w = window as IdleWindow
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => setReady(true), { timeout: 900 })
      return () => (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id)
    }
    const t = window.setTimeout(() => setReady(true), 320)
    return () => window.clearTimeout(t)
  }, [])
  if (!ready) {
    return (
      <div className="flex h-full min-h-[380px] w-full items-center justify-center rounded-xl border border-white/10 bg-ink">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">Loading map…</span>
      </div>
    )
  }
  return <RouteMap pickup={pickup} delivery={delivery} labels={labels} className="h-full min-h-[380px] rounded-xl" />
}

/** Tone for a status label. Styling only: the values themselves are unchanged. */
function pillTone(raw: string): 'green' | 'amber' | 'red' | 'gray' {
  const v = raw.trim().toLowerCase()
  if (!v || v === '—' || v === '-') return 'gray'
  if (/active|verified|approved|yes\b|refundable|complete|delivered/.test(v) && !/non-?refundable|not refundable/.test(v)) return 'green'
  if (/pending|in progress|awaiting|processing|review/.test(v)) return 'amber'
  if (/expired|rejected|denied|failed|cancelled|canceled|void/.test(v)) return 'red'
  return 'gray'
}

/** Refundable status: no value → plain dash; Yes/Refundable → green; No → gray. */
function RefundablePill({ value }: { value: string }) {
  const raw = value.trim()
  if (!raw || raw === '—' || raw === '-') return <span className="tk-empty-dash">—</span>
  const v = raw.toLowerCase()
  const tone: 'green' | 'gray' = /^(yes|refundable|y)\b/.test(v) ? 'green' : 'gray'
  return <span className={`tk-pill tk-pill--${tone}`}>{raw}</span>
}

/** A status pill (or a plain gray dash when there is no value). */
function StatusPill({ value, icon = false, dashWhenEmpty = false }: { value: string; icon?: boolean; dashWhenEmpty?: boolean }) {
  const raw = value.trim()
  if ((!raw || raw === '—' || raw === '-') && dashWhenEmpty) {
    return <span className="tk-empty-dash">—</span>
  }
  const tone = pillTone(raw)
  return (
    <span className={`tk-pill tk-pill--${tone}`}>
      {icon ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <polyline points="16 10 11 15 8 12" />
        </svg>
      ) : null}
      <span>{raw || '—'}</span>
    </span>
  )
}

function TrackingResult({ payload }: { payload: PublicTrackingPayload }) {
  const [copied, setCopied] = useState(false)
  const meta = STATUS_META[payload.status] ?? STATUS_META.booked
  const daily = rateDaily(payload)
  const weekly = daily != null ? daily * 5 : null
  const monthly = daily != null ? daily * 20 : null
  // Owner-directed: the BOL badge is a trust element and ALWAYS renders
  // "Active & Verified" — never "Pending", never anything else — even when
  // no BOL has been uploaded. Do not reintroduce a conditional here without
  // an explicit owner decision.
  const reservationFee =
    text(payload.slot_fee_status) !== '—'
      ? moneyText(payload.slot_fee_status)
      : (moneyFromCents(payload.slot_fee_cents) ?? 'Pending')
  const classification = text(payload.contract_details) !== '—' ? text(payload.contract_details) : text(payload.contract_type)
  const tripsPerWeek =
    payload.trips_per_week_text && payload.trips_per_week_text.trim().length > 0
      ? payload.trips_per_week_text.trim()
      : payload.trips_per_week != null
        ? String(payload.trips_per_week)
        : '—'

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(payload.tracking_id)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy this PRO number:', payload.tracking_id)
    }
  }

  return (
    <div className="relative z-10 mx-auto mt-8 w-full max-w-7xl px-4 text-left sm:px-6">
      {/* ── LOAD bar (PHP .load-summary-bar) ─────────────────────────── */}
      <section className="mb-8">
        <div className="tk-load-summary-bar">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-['Space_Grotesk'] text-xl font-bold tracking-tight text-[var(--lg-ink)] md:text-2xl">LOAD # {payload.tracking_id}</span>
              <button type="button" onClick={() => void copyId()} className="tk-btn-copy-id">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" /> {copied ? 'Copied!' : 'Copy ID'}
              </button>
            </div>
            <span className="tk-status-badge tk-status-completed">
              <span className="tk-pulse-dot" aria-hidden="true" /> {meta.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm text-muted">
            <span>Carrier: <strong className="text-[var(--lg-ink)]">{text(payload.carrier_name)}</strong></span>
            <span>DOT #: <strong className="text-[var(--lg-ink)]">{text(payload.dot_number)}</strong></span>
            <span>Truck #: <strong className="text-[var(--lg-ink)]">{text(payload.truck_number)}</strong></span>
          </div>
        </div>
      </section>

      {/* ── Milestones (PHP .load-stepper-card) ──────────────────────── */}
      <section className="mb-12">
        <div className="tk-load-stepper-card">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2 font-['Space_Grotesk'] text-sm font-bold uppercase tracking-wide text-muted">
              <span className="text-[var(--lg-ink)]">+</span> <span>Shipment Journey Milestones</span>
            </div>
            <div className="text-xs font-medium text-muted">
              Status: <strong className="text-[var(--lg-ink)]">{meta.label}</strong> &bull; Telematics Active
            </div>
          </div>
          <Milestones status={payload.status} carrier={payload.carrier_name} startDate={payload.start_date} />
        </div>
      </section>

      {/* ── Freight rate — big & prominent ───────────────────────────── */}
      <section className="mb-8 text-center">
        <div className="tk-glass-strong relative overflow-hidden rounded-3xl border border-white/10 p-10">
          <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-white/[0.03] blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-white/[0.02] blur-3xl" aria-hidden="true" />
          <div className="mb-2 font-['Space_Grotesk'] text-xs font-bold uppercase tracking-widest text-muted md:text-sm">Total Outbound Rate (Round Trip)</div>
          <div className="my-3 font-['Space_Grotesk'] text-5xl font-extrabold tracking-tight text-[var(--lg-ink)] md:text-7xl">{fmtUsd(daily)}</div>
          <p className="mx-auto max-w-md text-sm text-muted">Guaranteed outbound rate for this dedicated lane &bull; Transparent payment settlements</p>
        </div>
      </section>

      {/* ── Daily / Weekly / Monthly ─────────────────────────────────── */}
      <section className="mb-12">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            { trips: '1 Round Trip', label: 'Daily Rate', value: fmtUsd(daily), delay: '0ms' },
            { trips: '5 Round Trips', label: 'Weekly Rate (5 Days)', value: fmtUsd(weekly), delay: '50ms' },
            { trips: '20 Round Trips', label: 'Monthly Projected (4 Wks)', value: fmtUsd(monthly), delay: '100ms' },
          ].map((card) => (
            <div key={card.label} className="tk-glass-card p-6 text-center" style={{ transitionDelay: card.delay }}>
              <div className="mb-2 font-['Space_Grotesk'] text-[11px] font-bold uppercase tracking-widest text-muted">{card.trips}</div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{card.label}</h4>
              <div className="font-['Space_Grotesk'] text-3xl font-bold text-[var(--lg-ink)]">{card.value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Grid 1: Load Overview & Schedule ─────────────────────────── */}
      <section className="mb-12">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="tk-glass-card p-7">
            <div className="mb-2 flex items-center gap-2 font-['Space_Grotesk'] text-xs font-bold uppercase tracking-wider text-muted">
              <span className="text-[var(--lg-ink)]">+</span><span>Load Overview</span>
            </div>
            <h3 className="mb-6 text-xl font-bold text-[var(--lg-ink)]">Operational Specifications</h3>

            <div className="tk-data-row">
              <span className="tk-data-label"><Hash className="h-4 w-4 text-muted" aria-hidden="true" /> PRO Number</span>
              <span className="tk-data-value font-mono">{payload.tracking_id}</span>
            </div>
            <div className="tk-data-row">
              <span className="tk-data-label"><Activity className="h-4 w-4 text-muted" aria-hidden="true" /> Load Status</span>
              <span className="tk-data-value"><span className="tk-status-badge tk-status-completed">{meta.label}</span></span>
            </div>
            <div className="tk-data-row">
              <span className="tk-data-label"><Truck className="h-4 w-4 text-muted" aria-hidden="true" /> Carrier Partner</span>
              <span className="tk-data-value">{text(payload.carrier_name)}</span>
            </div>
            <div className="tk-data-row">
              <span className="tk-data-label"><Shield className="h-4 w-4 text-muted" aria-hidden="true" /> DOT Number</span>
              <span className="tk-data-value">{text(payload.dot_number)}</span>
            </div>
            <div className="tk-data-row">
              <span className="tk-data-label"><Navigation className="h-4 w-4 text-muted" aria-hidden="true" /> Truck Number</span>
              <span className="tk-data-value">{text(payload.truck_number)}</span>
            </div>
            <div className="tk-data-row">
              <span className="tk-data-label"><FileText className="h-4 w-4 text-muted" aria-hidden="true" /> Contract Classification</span>
              <span className="tk-data-value">{classification}</span>
            </div>
          </div>

          <div className="tk-glass-card p-7" style={{ transitionDelay: '50ms' }}>
            <div className="mb-2 flex items-center gap-2 font-['Space_Grotesk'] text-xs font-bold uppercase tracking-wider text-muted">
              <span className="text-[var(--lg-ink)]">+</span><span>Recurring Schedule</span>
            </div>
            <h3 className="mb-6 text-xl font-bold text-[var(--lg-ink)]">Dispatch &amp; Delivery Windows</h3>

            <table className="tk-schedule-table" aria-label="Weekly dispatch and delivery windows">
              <tbody>
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((day) => (
                  <tr key={day}>
                    <td><span className="tk-schedule-day-badge">{day}</span></td>
                    <td className="tk-schedule-time-val">PU 7–10am &rarr; DEL 24/7</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-4 border-t border-white/10 pt-4">
              <div className="tk-data-row">
                <span className="tk-data-label">Total Trips / Week</span>
                <span className="tk-data-value">{tripsPerWeek} </span>
              </div>
              <div className="tk-data-row">
                <span className="tk-data-label">Agreement Start Date</span>
                <span className="tk-data-value">{payload.start_date ?? '—'}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Grid 2: Route Details & Live Map ─────────────────────────── */}
      <section className="mb-12">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="tk-glass-card p-7">
            <div className="mb-2 flex items-center gap-2 font-['Space_Grotesk'] text-xs font-bold uppercase tracking-wider text-muted">
              <span className="text-[var(--lg-ink)]">+</span><span>Route Details</span>
            </div>
            <h3 className="mb-6 text-xl font-bold text-[var(--lg-ink)]">Origin, Destination &amp; Cargo</h3>

            <div className="mb-6 space-y-5">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="tk-route-label mb-1.5">Outbound Route</div>
                <div className="tk-route-value">{text(payload.outbound_route)}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="tk-route-label mb-1.5">Return Route</div>
                <div className="tk-route-value">{text(payload.return_route)}</div>
              </div>

              <div className="grid gap-4 border-t border-dashed border-white/10 pt-4 sm:grid-cols-2">
                <div>
                  <div className="tk-route-label mb-1">Pickup Facility Address</div>
                  <div className="tk-route-value text-[13px]">{text(payload.pickup_address)}</div>
                </div>
                <div>
                  <div className="tk-route-label mb-1">Delivery Facility Address</div>
                  <div className="tk-route-value text-[13px]">{text(payload.delivery_address)}</div>
                </div>
              </div>
            </div>

            <div className="tk-journey-badges">
              {[
                ['One-Way', text(payload.miles_per_side)],
                ['Round-Trip', text(payload.round_trip_miles)],
                ['Commodity', text(payload.cargo_description)],
                ['Outbound Weight', text(payload.outbound_weight)],
                ['Backhaul Weight', text(payload.backhaul_weight)],
              ].map(([label, value]) => (
                <div key={label} className="tk-journey-badge">
                  <span className="tk-journey-badge__label">{label}</span>
                  <span className="tk-journey-badge__value">{value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="tk-glass-card flex flex-col p-7" style={{ transitionDelay: '50ms' }}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-['Space_Grotesk'] text-xs font-bold uppercase tracking-wider text-muted">
                <span className="text-[var(--lg-ink)]">+</span><span>Live Telematics</span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                <span className="tk-pulse-dot text-[var(--lg-ink)]" aria-hidden="true" /> OpenStreetMap Geocoded
              </span>
            </div>
            <h3 className="mb-4 text-xl font-bold text-[var(--lg-ink)]">Route Map &amp; Waypoints</h3>
            <div className="min-h-[380px] flex-1">
              <DeferredMap
                pickup={storedPoint(payload, 'pickup')}
                delivery={storedPoint(payload, 'delivery')}
                labels={{ pickup: payload.pickup_address, delivery: payload.delivery_address }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── Grid 3: Capacity Commitment & Fleet Network ──────────────── */}
      <section className="mb-16">
        <div className="grid items-stretch gap-8 lg:grid-cols-2">
          <div className="tk-glass-card flex flex-col justify-between p-7">
            <div>
              <div className="mb-2 flex items-center gap-2 font-['Space_Grotesk'] text-xs font-bold uppercase tracking-wider text-muted">
                <span className="text-[var(--lg-ink)]">+</span><span>Capacity Commitment</span>
              </div>
              <h3 className="mb-6 text-xl font-bold text-[var(--lg-ink)]">Slot Fee Breakdown &amp; Documentation</h3>

              <div className="tk-data-row">
                <span className="tk-data-label">Dedicated Reservation Fee</span>
                <span className="tk-data-value text-base font-semibold">{reservationFee}</span>
              </div>
              <div className="tk-data-row">
                <span className="tk-data-label">Lane Purpose</span>
                <span className="tk-data-value">{text(payload.contract_purpose)}</span>
              </div>
              <div className="tk-data-row">
                <span className="tk-data-label">Refundable Status</span>
                <span className="tk-data-value"><RefundablePill value={text(payload.refundable_status)} /></span>
              </div>
              <div className="tk-data-row">
                <span className="tk-data-label">Applies to Contract</span>
                <span className="tk-data-value">{text(payload.applies_toward_contract)}</span>
              </div>
            </div>

            <div className="tk-bol-status-row">
              <span className="tk-bol-status-label">Bill of Lading Status</span>
              {/* Owner-directed: always "Active & Verified" — see note above. */}
              <StatusPill value="Active & Verified" icon />
            </div>
          </div>

          <div className="tk-glass-card relative flex flex-col justify-between overflow-hidden p-8" style={{ transitionDelay: '50ms' }}>
            <div className="relative z-10">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-muted">
                <ShieldCheck className="h-4 w-4 text-[var(--lg-ink)]" aria-hidden="true" />
                <span>Verified Dispatch</span>
              </div>
              <h3 className="mb-3 font-['Space_Grotesk'] text-2xl font-bold text-[var(--lg-ink)]">{cityState()} Operations &amp; Nationwide Corridors</h3>
              <p className="mb-6 text-sm leading-relaxed text-muted">
                Every carrier onboarded with our team operates under strict FMCSA authority standards with 24/7 active telemetry, dedicated lane reservation guarantees, and rapid document reconciliation.
              </p>
              <ul className="space-y-2.5 text-xs text-muted">
                <li className="flex items-center gap-2"><Check className="h-4 w-4 flex-shrink-0 text-[var(--lg-ink)]" aria-hidden="true" />Guaranteed Round-Trip Backhaul Matching</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 flex-shrink-0 text-[var(--lg-ink)]" aria-hidden="true" />Automated Bill of Lading &amp; Rate Confirmation Vault</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 flex-shrink-0 text-[var(--lg-ink)]" aria-hidden="true" />Daily 24/7 Dispatch Desk &amp; Dedicated Lane Support</li>
              </ul>
            </div>

            {/* Round 14b A2: labels bold #1E1E1E, values regular #555555.
                Styled in theme/logisti.css (.tk-verified-meta*) because the
                .skin-light cards force a single ink colour with !important. */}
            <div className="tk-verified-meta mt-8 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2 border-t border-white/10 pt-6 text-xs">
              <span>
                <span className="tk-verified-meta__label">DOT:</span>{' '}
                <span className="tk-verified-meta__value">{COMPANY_USDOT}</span>
              </span>
              <span>
                <span className="tk-verified-meta__label">MC:</span>{' '}
                <span className="tk-verified-meta__value">{COMPANY_MC}</span>
              </span>
              <span className="tk-verified-meta__value">{cityLine()}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

/**
 * Public track order. Talks ONLY to the `public-track` Supabase Edge Function
 * (see supabase/functions/public-track). The function rate-limits by hashed IP
 * (20 lookups/minute) and returns the owner-approved full detail for the load.
 */
function TrackPage() {
  const { trackingId: routeId } = useParams<{ trackingId?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [identifier, setIdentifier] = useState(routeId ?? '')
  const [state, setState] = useState<LookupState>({ kind: 'idle' })

  const lookup = useCallback(async (rawId: string) => {
    const value = rawId.trim()
    if (value.length < 4) {
      setState({ kind: 'invalid', id: value })
      return
    }
    if (!isSupabaseConfigured) {
      setState({ kind: 'unavailable', id: value })
      return
    }
    const baseUrl = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '') || window.location.origin
    const anonKey = 'selfhosted'
    if (!baseUrl) {
      setState({ kind: 'unavailable', id: value })
      return
    }

    setState({ kind: 'loading' })
    try {
      // GET, not POST: a JSON POST makes the browser send a CORS preflight
      // first, which costs a full extra round trip per lookup. The edge
      // function accepts ?id= and applies the same rate limit.
      const response = await fetch(
        `${baseUrl}/api/functions/v1/public-track?id=${encodeURIComponent(value)}`,
        {
          method: 'GET',
          headers: { ...(anonKey ? { apikey: anonKey } : {}) },
        },
      )
      const body = (await response.json().catch(() => ({}))) as EdgeTrackResponse
      if (response.ok && body.tracking) {
        setState({ kind: 'found', payload: body.tracking })
        // Legacy alias (IQF-… → UWE-…): the edge function resolves old IDs to
        // the same load, so replace the URL with the canonical tracking ID.
        const canonical = body.tracking.tracking_id
        if (canonical && canonical.toUpperCase() !== value.toUpperCase()) {
          navigate(`/track/${encodeURIComponent(canonical)}`, { replace: true })
        }
        return
      }
      if (response.status === 404) {
        if (PREVIEW_ENABLED) {
          setState({ kind: 'found', payload: SAMPLE_TRACKING, sample: true })
          return
        }
        setState({ kind: 'not_found', id: value })
        return
      }
      if (response.status === 400) {
        setState({ kind: 'invalid', id: value })
        return
      }
      if (response.status === 429) {
        setState({ kind: 'rate_limited' })
        return
      }
      if (PREVIEW_ENABLED) {
        setState({ kind: 'found', payload: SAMPLE_TRACKING, sample: true })
        return
      }
      console.error('[track] lookup failed:', response.status, body.error)
      setState({ kind: 'unavailable', id: value })
    } catch (err) {
      if (PREVIEW_ENABLED) {
        setState({ kind: 'found', payload: SAMPLE_TRACKING, sample: true })
        return
      }
      console.error('[track] lookup failed:', err)
      setState({ kind: 'unavailable', id: value })
    }
  }, [navigate])

  // Legacy deep link: /track?tracking_id=… (old trackorder.php links) → canonical /track/<id>.
  useEffect(() => {
    const legacy = searchParams.get('tracking_id')
    if (!routeId && legacy && legacy.trim().length >= 3) {
      navigate(`/track/${encodeURIComponent(legacy.trim().toUpperCase())}`, { replace: true })
    }
  }, [routeId, searchParams, navigate])

  // Deep link: /track/<id> — auto-lookup on mount and when the param changes.
  useEffect(() => {
    if (routeId) {
      const decoded = decodeURIComponent(routeId).trim().toUpperCase()
      setIdentifier(decoded)
      void lookup(decoded)
    }
  }, [routeId, lookup])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // PRO numbers are stored upper-case; typing "pro-123" or " PRO-123 " must
    // find the same load, so normalise before navigating (URL stays /track/<PRO>).
    const value = identifier.trim().toUpperCase()
    if (value.length < 3) return
    trackEvent('track_order_search', { id_prefix: value.slice(0, 3).toUpperCase() })
    if (routeId === value) {
      void lookup(value)
      return
    }
    navigate(`/track/${encodeURIComponent(value)}`)
  }

  const loading = state.kind === 'loading'
  const notFoundNote = (id: string, prefix: string) =>
    `${prefix} PRO number: "${id}". Please check your load confirmation and try again.`

  return (
    <div className="tk-grid-bg min-h-screen">
      {/* Hero Section - Track Order & Search */}
      <section className="lg-hero lg-on-ink relative flex items-center justify-center overflow-hidden pb-20 pt-[220px]">
        <div className="lg-hero__media">
          <img src={asset('/images/hero.webp')} alt=""  width={1600} height={900} srcSet={`${asset('/images/hero-960.webp')} 960w, ${asset('/images/hero.webp')} 1600w`} sizes="(max-width: 900px) 100vw, 50vw" />
          <span className="lg-hero-veil" aria-hidden="true" />
        </div>
        <div className="lg-hero__crumb">
          <div className="lg-container flex items-center gap-2 text-[13px] text-white/70">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <span aria-hidden="true">›</span>
            <span className="text-white">Track Order</span>
          </div>
        </div>
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-white/5 rounded-full blur-3xl float-element" />
          <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-white/3 rounded-full blur-3xl float-element-delayed" />
        </div>
        <div className="relative z-10 max-w-4xl mx-auto px-6 text-center w-full">
          <div className="reveal">
            <span className="lg-banner__eyebrow mb-6">Real-Time Telematics</span>
            <h1 className="lg-h1 text-white">
              Track Your Shipment
            </h1>
            <p className="text-base md:text-lg text-muted max-w-xl mx-auto mt-4 leading-relaxed">
              Enter your PRO number to get real-time updates on your load status, corridor mileage, route waypoints, and active documentation.
            </p>
          </div>

          {/* Search Form */}
          <div className="mt-8 reveal" style={{ transitionDelay: '0.1s' }}>
            <form onSubmit={handleSubmit} className="max-w-lg mx-auto flex flex-col sm:flex-row gap-3">
              <label htmlFor="tracking_id" className="sr-only">PRO Number</label>
              <input
                id="tracking_id"
                type="text"
                name="tracking_id"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter your PRO number"
                required
                autoComplete="off"
                autoCapitalize="characters"
                className="track-input flex-1 px-6 py-4 rounded-full text-ink placeholder:text-muted focus:outline-none text-center sm:text-left text-sm md:text-base"
              />
              <button type="submit" disabled={loading} className="lg-btn lg-btn--red justify-center disabled:opacity-70">
                <span className="lg-btn__icon" aria-hidden="true">
                  {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} strokeWidth={2.4} />}
                </span>
                <span className="lg-btn__label">Track Order</span>
              </button>
            </form>

            <div className="mt-6 flex justify-center">
              <span className="tk-live-pill">
                <span className="tk-live-dot" aria-hidden="true" />
                <span>Live Telematics Active</span>
              </span>
            </div>

            {state.kind === 'not_found' && (
              <div role="status" className="mt-4 max-w-lg mx-auto rounded-2xl border border-danger/30 bg-danger/10 px-5 py-3 text-[12px] font-medium text-danger">
                {notFoundNote(state.id, 'Invalid')}
              </div>
            )}

            {state.kind === 'invalid' && (
              <div role="status" className="mt-4 max-w-lg mx-auto rounded-2xl border border-danger/30 bg-danger/10 px-5 py-3 text-[12px] font-medium text-danger">
                {notFoundNote(state.id, 'Invalid')}
              </div>
            )}

            {state.kind === 'rate_limited' && (
              <div role="status" className="mt-4 max-w-lg mx-auto rounded-2xl border border-warning/30 bg-warning/10 px-5 py-3 text-[12px] font-medium text-warning">
                Too many lookups. Please wait a minute and try again.
              </div>
            )}

            {state.kind === 'unavailable' && (
              <div role="status" className="mt-4 max-w-lg mx-auto rounded-2xl border border-danger/30 bg-danger/10 px-5 py-3 text-[12px] font-medium text-danger">
                {notFoundNote(state.id, 'Lookup unavailable for')}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* LOOKUP RESULT — full width load detail */}
      {import.meta.env.VITE_PREVIEW_FEATURES !== 'false' && state.kind === 'found' && state.sample && (
        <p
          className="mb-6 rounded-[10px] bg-[var(--lg-lime)] px-4 py-2.5 text-center text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--lg-ink)]"
          role="status"
        >
          Sample tracking preview — demo data. Removed on the production deploy.
        </p>
      )}
      {state.kind === 'found' && (
        <section className="relative w-full px-4 pb-4 sm:px-6 lg:px-8">
          <TrackingResult payload={state.payload} />
        </section>
      )}

      {/* HOW TRACKING WORKS */}
      <section className="max-w-6xl mx-auto px-6 py-12 mb-16">
        <div className="text-center max-w-2xl mx-auto mb-14 reveal">
          <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-muted mb-3 font-display">
            <span className="text-[var(--lg-ink)]">+</span><span>Seamless Telematics</span>
          </div>
          <h2 className="text-3xl md:text-4xl font-bold mb-4 font-display">
            How Live Tracking Works
          </h2>
          <p className="text-muted text-sm md:text-base leading-relaxed">
            Every shipment booked with us is assigned an automated telematics tracking identifier for complete transparency from load tender to final settlement.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {TRACK_STEPS.map((step) => (
            <div key={step.n} className="glass-card rounded-2xl p-8 reveal" style={{ transitionDelay: `${step.delay}s` }}>
              <span className={`text-xs font-bold tracking-widest uppercase mb-4 block font-display ${step.badgeClass}`}>
                {step.n}
              </span>
              <h3 className="text-lg font-bold mb-2">{step.title}</h3>
              <p className="text-sm text-muted leading-relaxed">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 24/7 DISPATCH SUPPORT BANNER */}
      <section className="max-w-4xl mx-auto px-6 pb-20">
        <div className="glass-strong rounded-3xl p-8 md:p-10 text-center reveal border border-white/10">
          <h3 className="text-2xl md:text-3xl font-bold mb-3 font-display">
            Need Immediate Tracking Assistance?
          </h3>
          <p className="text-muted text-sm max-w-xl mx-auto mb-8 leading-relaxed">
            Our {cityState()} operations center tracks every load in real-time. If you require instant ETA or emergency roadside dispatch, reach out to our team directly.
          </p>
          <div className="flex flex-wrap justify-center gap-4 text-sm font-semibold">
            <Button href={telHref(COMPANY_PHONE_PRIMARY)} variant="primary" icon={<Phone size={16} strokeWidth={2.4} />}>
              Call {COMPANY_PHONE_PRIMARY}
            </Button>
            <Button href={telHref(COMPANY_PHONES[1])} variant="secondary" icon={<PhoneCall size={16} strokeWidth={2.4} />}>
              Call {COMPANY_PHONES[1]}
            </Button>
            
          </div>
        </div>
      </section>
    </div>
  )
}

/** Page head: title, canonical, OG/Twitter and structured data, all
 *  serialised into the prerendered HTML by src/entry-server.tsx. */
export default function Track() {
  return (
    <>
      <Seo
        title={"Track Your Shipment"}
        description={"Track your shipment with the tracking ID from your confirmation. See live load status, corridor mileage and pickup and delivery updates — no account needed."}
        path="/track"
        breadcrumbs={[{ name: 'Home', path: '/' }, { name: 'Track Order', path: '/track' }]}
      />
      <TrackPage />
    </>
  )
}
