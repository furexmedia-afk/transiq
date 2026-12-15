import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Building2,
  CreditCard,
  DollarSign,
  FileText,
  Info,
  Loader2,
  MessageSquare,
  Package,
  PenLine,
  Receipt,
  Send,
  RotateCcw,
  Route as RouteIcon,
} from 'lucide-react'
import { parseDollarsToCents } from '@/lib/adminFormat'
import {
  DISPATCH_NOTES_DEFAULT,
  RATECON_SENDER,
  PAYMENT_OPTIONS_BLOCK,
  REMARKS_DEFAULT,
  SPECIAL_INSTRUCTIONS_DEFAULT,
  TERMS_AND_CONDITIONS,
} from '@/lib/rateConBoilerplate'
import { supabase } from '@/lib/supabase'
import { callStaffFunction } from '@/lib/functions'
import { useAuth } from '@/lib/auth'
import {
  AdminCard,
  Field,
  PageTitle,
  SectionHeader,
  SelectInput,
  TextArea,
  TextInput,
} from '@/components/admin/ui'
import { nowInputValueCentral, todayISOCentral, appWallParts } from '@/lib/time'

/**
 * Standalone Rate Confirmation generator — the legacy add/ratecon.php tool.
 *
 * Opens directly into the full free-text form (no load selection anywhere);
 * anything typed prints on the PDF verbatim.
 *
 * ONE action — “Generate & Send RateCon”:
 *   1. persists the document as an issued ratecons row (Revision 1),
 *   2. renders + stores the PDF server-side (generate-ratecon-pdf),
 *   3. emails the exact PDF + sign link to the CARRIER (client), and
 *   4. emails the same PDF to the signed-in staff member.
 * The row is what RateCon History lists; both sends are logged in job_log.
 */
export interface RateConForm {
  pro_number: string
  date_of_lines: string
  from_name: string
  from_phone: string
  from_email: string
  generated_at: string
  carrier_name: string
  carrier_phone: string
  mc_number: string
  dot_number: string
  driver_name: string
  truck_number: string
  trailer_number: string
  driver_cell: string
  miles: string
  size_type: string
  pieces: string
  description: string
  load_weight_lbs: string
  hot_load: string
  line_haul_rate: string
  total_rate: string
  pickup_address: string
  delivery_address: string
  outbound_hours: string
  outbound_contact: string
  outbound_appointment_date: string
  outbound_appointment_time: string
  outbound_pieces: string
  outbound_weight_lbs: string
  dispatch_notes: string
  return_pickup_address: string
  return_delivery_address: string
  return_hours: string
  return_contact: string
  return_appointment_date: string
  return_appointment_time: string
  return_pieces: string
  return_weight_lbs: string
  special_instructions: string
  remarks: string
  signature_carrier: string
  signature_date: string
  carrier_email: string
  recipient_email: string
  company_address: string
}

const pad = (n: number) => String(n).padStart(2, '0')
/** All rate-con clock values are Chicago (Central) wall time. */
const nowLocalInput = () => nowInputValueCentral()
const todayIso = () => todayISOCentral()
/** Legacy-style doc id: DocID: YYYYMMDD/HHMMSS (assigned on open, Central time). */
const newDocId = () => {
  const p = appWallParts(new Date())
  const d = p ?? { year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0 }
  return `DocID: ${d.year}${pad(d.month)}${pad(d.day)}/${pad(d.hour)}${pad(d.minute)}${pad(d.second)}`
}

const EMPTY_FORM: RateConForm = {
  pro_number: '',
  date_of_lines: '',
  from_name: RATECON_SENDER.name,
  from_phone: RATECON_SENDER.phone,
  from_email: RATECON_SENDER.email,
  generated_at: nowLocalInput(),
  carrier_name: '',
  carrier_phone: '',
  mc_number: '',
  dot_number: '',
  driver_name: '',
  truck_number: '',
  trailer_number: '',
  driver_cell: '',
  miles: '',
  size_type: '',
  pieces: '',
  description: 'FREIGHT',
  load_weight_lbs: '',
  hot_load: 'No',
  line_haul_rate: '',
  total_rate: '',
  pickup_address: '',
  delivery_address: '',
  outbound_hours: '',
  outbound_contact: '',
  outbound_appointment_date: '',
  outbound_appointment_time: '',
  outbound_pieces: '',
  outbound_weight_lbs: '',
  dispatch_notes: DISPATCH_NOTES_DEFAULT,
  return_pickup_address: '',
  return_delivery_address: '',
  return_hours: '',
  return_contact: '',
  return_appointment_date: '',
  return_appointment_time: '',
  return_pieces: '',
  return_weight_lbs: '',
  special_instructions: SPECIAL_INSTRUCTIONS_DEFAULT,
  remarks: REMARKS_DEFAULT,
  signature_carrier: '',
  signature_date: todayIso(),
  carrier_email: '',
  recipient_email: '',
  company_address: RATECON_SENDER.address,
}

type BusyKind = 'idle' | 'generate' | 'email'

/**
 * Poll `ratecons.pdf_status` until the background render lands. Returns the
 * storage path, or a message the admin can act on.
 */
async function waitForRateconPdfReady(
  rateconId: string,
  timeoutMs = 90000,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const started = Date.now()
  for (;;) {
    const { data } = await supabase!
      .from('ratecons')
      .select('pdf_status, pdf_path, pdf_error')
      .eq('id', rateconId)
      .maybeSingle()
    const row = data as { pdf_status?: string; pdf_path?: string | null; pdf_error?: string | null } | null
    if (row?.pdf_path) return { ok: true, path: row.pdf_path }
    if (row?.pdf_status === 'failed') {
      return { ok: false, error: `PDF generation failed: ${row.pdf_error ?? 'renderer error'} — see Admin → Jobs.` }
    }
    if (Date.now() - started > timeoutMs) {
      return { ok: false, error: 'The PDF is taking longer than expected — it will appear in RateCon History once it is ready.' }
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
}

/** Poll job_log until `wanted` ratecon_email jobs for this record succeeded. */
async function waitForRateconEmails(
  rateconId: string,
  wanted: number,
  timeoutMs = 90000,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const started = Date.now()
  for (;;) {
    const { data } = await supabase!
      .from('job_log')
      .select('status, error')
      .eq('related_id', rateconId)
      .eq('type', 'ratecon_email')
    const rows = (data ?? []) as Array<{ status: string; error?: string | null }>
    const sent = rows.filter((r) => r.status === 'succeeded').length
    if (sent >= wanted) return { ok: true }
    // The mailbox can only send so much per hour (Hostinger caps it). That is a
    // pause, not a failure: the PDF is stored and the emails are one click away.
    if (rows.some((r) => /deferred|quota|ratelimit|451/i.test(r.error ?? ''))) {
      return {
        ok: false,
        error:
          'Sending is paused by the mailbox guard (burst limit or a short provider cooldown). The PDF is saved and the emails are listed in Admin → Jobs — resend from there in a few minutes.',
      }
    }
    if (rows.some((r) => r.status === 'failed')) {
      return { ok: false, error: 'An email failed — retry it from Admin → Jobs.' }
    }
    if (Date.now() - started > timeoutMs) {
      return { ok: false, error: 'The emails are still queued — check Admin → Jobs for the outcome.' }
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
}

export default function RateCon() {
  const { user } = useAuth()
  const [form, setForm] = useState<RateConForm>(EMPTY_FORM)
  const [docId] = useState<string>(newDocId)
  const [busy, setBusy] = useState<BusyKind>('idle')
  const [error, setError] = useState<string | null>(null)
  const [resultMsg, setResultMsg] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  // Background pipeline phases: the click answers instantly, so the screen has
  // to follow the work instead of blocking on it.
  const [phase, setPhase] = useState<'idle' | 'generating' | 'ready' | 'sending' | 'sent' | 'paused' | 'failed'>('idle')
  const resultRef = useRef<HTMLDivElement | null>(null)

  // Bring the outcome into view — the buttons sit at the very bottom of a long
  // form, so a status banner at the top is invisible to the operator.
  useEffect(() => {
    if (resultMsg && resultRef.current) {
      resultRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [resultMsg])

  const set = <K extends keyof RateConForm>(key: K, value: RateConForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setError(null)
  }


  /** field_snapshot in the server renderer's key vocabulary (plus the free-text
   *  blocks for the record) so the issued row renders/revises correctly later. */
  const buildSnapshot = (): Record<string, unknown> => {
    const text = (v: string) => v.trim()
    const stops: Record<string, unknown>[] = []
    const outboundFilled = [form.pickup_address, form.delivery_address, form.outbound_hours, form.outbound_contact, form.outbound_appointment_date, form.outbound_appointment_time, form.outbound_pieces, form.outbound_weight_lbs].some((v) => v.trim() !== '')
    if (outboundFilled) {
      stops.push({
        label: 'Outbound',
        pickup_address: text(form.pickup_address),
        delivery_address: text(form.delivery_address),
        appointment_date: form.outbound_appointment_date || null,
        appointment_time: form.outbound_appointment_time || null,
        hours: text(form.outbound_hours),
        contact_phone: text(form.outbound_contact),
        pieces: text(form.outbound_pieces),
        weight_lbs: text(form.outbound_weight_lbs),
      })
    }
    const returnFilled = [form.return_pickup_address, form.return_delivery_address, form.return_hours, form.return_contact, form.return_appointment_date, form.return_appointment_time, form.return_pieces, form.return_weight_lbs].some((v) => v.trim() !== '')
    if (returnFilled) {
      stops.push({
        label: 'Return',
        pickup_address: text(form.return_pickup_address),
        delivery_address: text(form.return_delivery_address),
        appointment_date: form.return_appointment_date || null,
        appointment_time: form.return_appointment_time || null,
        hours: text(form.return_hours),
        contact_phone: text(form.return_contact),
        pieces: text(form.return_pieces),
        weight_lbs: text(form.return_weight_lbs),
      })
    }
    return {
      pro_number: text(form.pro_number),
      from_name: text(form.from_name),
      from_phone: text(form.from_phone),
      from_email: text(form.from_email),
      carrier_name: text(form.carrier_name),
      carrier_phone: text(form.carrier_phone),
      carrier_mc: text(form.mc_number),
      carrier_dot: text(form.dot_number),
      carrier_driver_name: text(form.driver_name),
      carrier_driver_cell: text(form.driver_cell),
      carrier_truck: text(form.truck_number),
      carrier_trailer: text(form.trailer_number),
      carrier_email: text(form.carrier_email),
      recipient_email: text(form.recipient_email),
      miles: text(form.miles),
      size_type: text(form.size_type),
      pieces: text(form.pieces),
      weight_lbs: text(form.load_weight_lbs),
      description: text(form.description),
      hot_load: form.hot_load,
      total_rate_cents: parseDollarsToCents(form.total_rate),
      dispatch_notes: form.dispatch_notes,
      days_of_lanes: text(form.date_of_lines),
      special_instructions: form.special_instructions,
      remarks: form.remarks,
      stops,
    }
  }

  /**
   * THE action: generate → save to RateCon History → email the carrier (client)
   * AND the signed-in staff member. One click, one document.
   */
  const handleGenerateAndSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setResultMsg(null)
    setBusy('generate')
    try {
      if (!supabase) throw new Error('Backend not connected — check .env.local.')

      // 1) the active RateCon template version the document will render from
      const { data: templateRow, error: templateError } = await supabase
        .from('document_templates')
        .select('version')
        .eq('type', 'ratecon')
        .eq('is_active', true)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (templateError) throw new Error(`Could not load the ratecon template: ${templateError.message}`)
      const templateVersion = (templateRow as { version: number } | null)?.version
      if (!templateVersion) throw new Error('No active ratecon template found — cannot issue.')

      // 2) persist the document (this is the RateCon History row)
      const { data: inserted, error: insertError } = await supabase
        .from('ratecons')
        .insert({
          load_id: null,
          carrier_id: null,
          pro_number: form.pro_number.trim() || null,
          template_version: templateVersion,
          field_snapshot: buildSnapshot(),
          status: 'draft',
          created_by: user?.id ?? null,
        })
        .select('id')
        .single()
      if (insertError) throw new Error(`Could not save the RateCon: ${insertError.message}`)
      const rateconId = (inserted as { id: string }).id

      // 3) render in the background: the call answers immediately with
      //    "generating"; the screen follows ratecons.pdf_status and swaps to a
      //    View / Download link the moment the PDF lands. No page refresh.
      if (supabase) void supabase.from('loads').select('id').limit(0) // keep supabase non-null for TS below
      setPhase('generating')
      setResultMsg({ kind: 'info', text: 'Generating the PDF… this screen updates itself.' })
      const issue = await callStaffFunction<{ error?: string; status?: string; path?: string }>('generate-ratecon-pdf', {
        ratecon_id: rateconId,
      })
      if (!issue.ok) {
        setPhase('failed')
        throw new Error(
          `The RateCon is saved as a draft but the PDF could not be generated: ${
            issue.data.error ?? `HTTP ${issue.status}`
          }. Fix the problem and click Generate & Send again.`,
        )
      }

      let pdfPath = issue.data.path ?? null
      if (!pdfPath) {
        const ready = await waitForRateconPdfReady(rateconId)
        if (!ready.ok) {
          setPhase('failed')
          throw new Error(ready.error)
        }
        pdfPath = ready.path
      }
      setPhase('ready')
      if (pdfPath && supabase) {
        const { data: signed } = await supabase.storage.from('documents').createSignedUrl(pdfPath, 60 * 60)
        if (signed?.signedUrl) setPdfUrl(signed.signedUrl)
      }
      setResultMsg({ kind: 'ok', text: 'PDF ready — View / Download below. Queueing the emails…' })

      // 4) carrier (client) copy — queued, never blocking the click
      const carrierEmail = form.carrier_email.trim()
      let carrierNote = 'Carrier copy was not emailed — no carrier email was entered.'
      let queuedSends = 0
      if (carrierEmail) {
        const send = await callStaffFunction<{ error?: string; recipient?: string; missing_secret?: boolean; sending?: boolean }>(
          'send-ratecon-email',
          { ratecon_id: rateconId },
        )
        if (send.ok) queuedSends += 1
        carrierNote = send.ok
          ? `Carrier copy is on its way to ${carrierEmail}.`
          : send.data.missing_secret
            ? 'Carrier copy failed — SMTP is not configured on the server (see /admin/jobs).'
            : `Carrier copy failed: ${send.data.error ?? `HTTP ${send.status}`} (resend from RateCon History).`
      }

      // 5) my own copy: the server already BCCs the single company copy to the
      //    onboarding mailbox on every send, so the screen does not ask for a
      //    second "test" email — that is what used to arrive twice.
      const selfNote = 'Your copy goes to the onboarding mailbox.'

      // 6) "Sending…" → "Sent ✓" by watching the jobs the server writes
      if (queuedSends > 0) {
        setPhase('sending')
        setResultMsg({ kind: 'info', text: `PDF ready. Sending… ${carrierNote} ${selfNote}` })
        const sent = await waitForRateconEmails(rateconId, queuedSends)
        if (sent.ok) {
          setPhase('sent')
        } else if (/paused/i.test(sent.error)) {
          // A mailbox that is out of hourly budget is a pause, not a failure.
          setPhase('paused')
          setResultMsg({ kind: 'info', text: sent.error })
          return
        } else {
          setPhase('failed')
          throw new Error(sent.error)
        }
      }

      setResultMsg({
        kind: 'ok',
        text: `Sent ✓ — RateCon generated, saved to RateCon History, and the emails were accepted. ${carrierNote} ${selfNote}`,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generate & Send failed.')
    } finally {
      setBusy('idle')
    }
  }

  const formId = 'ratecon-form'
  return (
    <div className="mx-auto max-w-5xl">
      <PageTitle
        icon={<Receipt className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />}
        title="Rate Confirmation"
      />

      {error && (
        <div role="alert" className="mb-4 rounded-2xl border border-danger-line/80 bg-danger-soft px-5 py-3 text-[12px] font-medium text-danger-ink">
          {error}
        </div>
      )}

      <form id={formId} onSubmit={(e) => void handleGenerateAndSend(e)}>
        <AdminCard className="px-5 py-6 sm:px-8">
          {/* Title panel */}
          <div className="rounded-2xl border border-ink/[0.06] bg-ink/[0.03] px-4 py-5 text-center">
            <p className="text-base font-extrabold text-ink">Rate Confirmation System</p>
            <p className="mt-1 text-[11px] font-medium text-body">Complete all fields to generate Rate Confirmation</p>
          </div>

          {/* ── HEADER INFORMATION ─────────────────────────────────── */}
          <SectionHeader icon={<span className="text-[11px] font-black">H</span>} title="Header Information" />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Days of Lanes" htmlFor="date_of_lines">
              <TextInput id="date_of_lines" type="text" value={form.date_of_lines} onChange={(e) => set('date_of_lines', e.target.value)} placeholder="e.g. 23" inputMode="numeric" />
            </Field>
            <Field label="PRO #" htmlFor="pro_number">
              <TextInput id="pro_number" value={form.pro_number} onChange={(e) => set('pro_number', e.target.value)} placeholder="Enter PRO number" />
            </Field>
            <Field label="Date &amp; Time (Central / Chicago)" htmlFor="generated_at">
              <TextInput id="generated_at" type="datetime-local" value={form.generated_at} onChange={(e) => set('generated_at', e.target.value)} />
            </Field>
            <Field label="From" htmlFor="from_name">
              <TextInput id="from_name" value={form.from_name} onChange={(e) => set('from_name', e.target.value)} placeholder="Sender name" />
            </Field>
            <Field label="Phone" htmlFor="from_phone">
              <TextInput id="from_phone" value={form.from_phone} onChange={(e) => set('from_phone', e.target.value)} placeholder="Sender phone" />
            </Field>
            <Field label="Email" htmlFor="from_email">
              <TextInput id="from_email" type="email" value={form.from_email} onChange={(e) => set('from_email', e.target.value)} placeholder="Sender email" />
            </Field>
          </div>

          {/* ── CARRIER INFORMATION ─────────────────────────────────── */}
          <SectionHeader icon={<Building2 className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Carrier Information" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Carrier Name" htmlFor="carrier_name">
              <TextInput id="carrier_name" value={form.carrier_name} onChange={(e) => set('carrier_name', e.target.value)} placeholder="Carrier name" />
            </Field>
            <Field label="Phone" htmlFor="carrier_phone">
              <TextInput id="carrier_phone" value={form.carrier_phone} onChange={(e) => set('carrier_phone', e.target.value)} placeholder="Phone" />
            </Field>
            <Field label="MC #" htmlFor="mc_number">
              <TextInput id="mc_number" value={form.mc_number} onChange={(e) => set('mc_number', e.target.value)} placeholder="MC number" />
            </Field>
            <Field label="DOT #" htmlFor="dot_number">
              <TextInput id="dot_number" value={form.dot_number} onChange={(e) => set('dot_number', e.target.value)} placeholder="DOT number" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Driver Name" htmlFor="driver_name">
              <TextInput id="driver_name" value={form.driver_name} onChange={(e) => set('driver_name', e.target.value)} placeholder="Driver name" />
            </Field>
            <Field label="Truck #" htmlFor="truck_number">
              <TextInput id="truck_number" value={form.truck_number} onChange={(e) => set('truck_number', e.target.value)} placeholder="Truck #" />
            </Field>
            <Field label="Trailer #" htmlFor="trailer_number">
              <TextInput id="trailer_number" value={form.trailer_number} onChange={(e) => set('trailer_number', e.target.value)} placeholder="Trailer #" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Driver Cell #" htmlFor="driver_cell">
              <TextInput id="driver_cell" value={form.driver_cell} onChange={(e) => set('driver_cell', e.target.value)} placeholder="Driver cell" />
            </Field>
            <Field label="Carrier email (RateCon is sent here)" htmlFor="carrier_email" className="sm:col-span-2">
              <TextInput
                id="carrier_email"
                type="email"
                value={form.carrier_email}
                onChange={(e) => set('carrier_email', e.target.value)}
                placeholder="dispatch@carrier.com"
                autoComplete="email"
              />
            </Field>
          </div>

          {/* ── LOAD DETAILS ─────────────────────────────────────────── */}
          <SectionHeader icon={<Package className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Load Details" />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Miles" htmlFor="miles">
              <TextInput id="miles" value={form.miles} onChange={(e) => set('miles', e.target.value)} placeholder="Miles" inputMode="numeric" />
            </Field>
            <Field label="Size & Type" htmlFor="size_type">
              <TextInput id="size_type" value={form.size_type} onChange={(e) => set('size_type', e.target.value)} placeholder="e.g. 53 VAN" />
            </Field>
            <Field label="Pieces" htmlFor="pieces">
              <TextInput id="pieces" value={form.pieces} onChange={(e) => set('pieces', e.target.value)} placeholder="Pieces" inputMode="numeric" />
            </Field>
            <Field label="Description" htmlFor="description">
              <TextInput id="description" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="FREIGHT" />
            </Field>
            <Field label="Weight (lbs)" htmlFor="load_weight_lbs">
              <TextInput id="load_weight_lbs" value={form.load_weight_lbs} onChange={(e) => set('load_weight_lbs', e.target.value)} placeholder="Weight in lbs" inputMode="numeric" />
            </Field>
            <Field label="Hot Load" htmlFor="hot_load">
              <SelectInput id="hot_load" value={form.hot_load} onChange={(e) => set('hot_load', e.target.value)}>
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </SelectInput>
            </Field>
          </div>

          {/* ── RATE INFORMATION ─────────────────────────────────────── */}
          <SectionHeader icon={<DollarSign className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Rate Information" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Line Haul Rate ($)" htmlFor="line_haul_rate">
              <TextInput id="line_haul_rate" value={form.line_haul_rate} onChange={(e) => set('line_haul_rate', e.target.value)} placeholder="400.00" inputMode="decimal" />
            </Field>
            <Field label="Total Rate USD ($)" htmlFor="total_rate">
              <TextInput id="total_rate" value={form.total_rate} onChange={(e) => set('total_rate', e.target.value)} placeholder="400.00" inputMode="decimal" />
            </Field>
          </div>

          {/* ── OUTBOUND ROUTE ───────────────────────────────────────── */}
          <SectionHeader icon={<RouteIcon className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Outbound Route" />
          <p className="-mt-2 mb-3 text-[10px] font-medium text-muted">
            Route details print on the PDF exactly as typed.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pickup Address" htmlFor="pickup_address">
              <TextInput id="pickup_address" value={form.pickup_address} onChange={(e) => set('pickup_address', e.target.value)} placeholder="Pickup address / reference" />
            </Field>
            <Field label="Delivery Address" htmlFor="delivery_address">
              <TextInput id="delivery_address" value={form.delivery_address} onChange={(e) => set('delivery_address', e.target.value)} placeholder="Delivery address" />
            </Field>
            <Field label="Hours" htmlFor="outbound_hours">
              <TextInput id="outbound_hours" value={form.outbound_hours} onChange={(e) => set('outbound_hours', e.target.value)} placeholder="e.g. 0800-1100" />
            </Field>
            <Field label="Phone / Contact" htmlFor="outbound_contact">
              <TextInput id="outbound_contact" value={form.outbound_contact} onChange={(e) => set('outbound_contact', e.target.value)} placeholder="e.g. CHEMY FULFILLMENT" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Appointment Date" htmlFor="outbound_appointment_date">
              <TextInput id="outbound_appointment_date" type="date" value={form.outbound_appointment_date} onChange={(e) => set('outbound_appointment_date', e.target.value)} />
            </Field>
            <Field label="Appointment Time" htmlFor="outbound_appointment_time">
              <TextInput id="outbound_appointment_time" type="time" value={form.outbound_appointment_time} onChange={(e) => set('outbound_appointment_time', e.target.value)} />
            </Field>
            <Field label="Pieces" htmlFor="outbound_pieces">
              <TextInput id="outbound_pieces" value={form.outbound_pieces} onChange={(e) => set('outbound_pieces', e.target.value)} placeholder="Pieces" inputMode="numeric" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Weight" htmlFor="outbound_weight_lbs">
              <TextInput id="outbound_weight_lbs" value={form.outbound_weight_lbs} onChange={(e) => set('outbound_weight_lbs', e.target.value)} placeholder="Weight in lbs" inputMode="numeric" />
            </Field>
          </div>
          <div className="mt-4 rounded-2xl border border-ink/[0.07] bg-ink/[0.02] p-4">
            <Field label="Dispatch Notes" htmlFor="dispatch_notes">
              <TextArea id="dispatch_notes" rows={3} value={form.dispatch_notes} onChange={(e) => set('dispatch_notes', e.target.value)} />
            </Field>
          </div>

          {/* ── RETURN ROUTE ─────────────────────────────────────────── */}
          <SectionHeader icon={<RotateCcw className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Return Route" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pickup Address" htmlFor="return_pickup_address">
              <TextInput id="return_pickup_address" value={form.return_pickup_address} onChange={(e) => set('return_pickup_address', e.target.value)} placeholder="Pickup address / reference" />
            </Field>
            <Field label="Delivery Address" htmlFor="return_delivery_address">
              <TextInput id="return_delivery_address" value={form.return_delivery_address} onChange={(e) => set('return_delivery_address', e.target.value)} placeholder="Delivery address" />
            </Field>
            <Field label="Hours" htmlFor="return_hours">
              <TextInput id="return_hours" value={form.return_hours} onChange={(e) => set('return_hours', e.target.value)} placeholder="e.g. 0800-1530" />
            </Field>
            <Field label="Phone / Contact" htmlFor="return_contact">
              <TextInput id="return_contact" value={form.return_contact} onChange={(e) => set('return_contact', e.target.value)} placeholder="e.g. CHEMY FULFILLMENT" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Appointment Date" htmlFor="return_appointment_date">
              <TextInput id="return_appointment_date" type="date" value={form.return_appointment_date} onChange={(e) => set('return_appointment_date', e.target.value)} />
            </Field>
            <Field label="Appointment Time" htmlFor="return_appointment_time">
              <TextInput id="return_appointment_time" type="time" value={form.return_appointment_time} onChange={(e) => set('return_appointment_time', e.target.value)} />
            </Field>
            <Field label="Pieces" htmlFor="return_pieces">
              <TextInput id="return_pieces" value={form.return_pieces} onChange={(e) => set('return_pieces', e.target.value)} placeholder="Pieces" inputMode="numeric" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Weight" htmlFor="return_weight_lbs">
              <TextInput id="return_weight_lbs" value={form.return_weight_lbs} onChange={(e) => set('return_weight_lbs', e.target.value)} placeholder="Weight in lbs" inputMode="numeric" />
            </Field>
          </div>

          {/* ── SPECIAL INSTRUCTIONS & REQUIREMENTS ───────────────────── */}
          <SectionHeader icon={<Info className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Special Instructions & Requirements" />
          <TextArea rows={7} value={form.special_instructions} onChange={(e) => set('special_instructions', e.target.value)} aria-label="Special instructions and requirements" />

          {/* ── REMARKS ─────────────────────────────────────────────── */}
          <SectionHeader icon={<MessageSquare className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Remarks" />
          <TextArea rows={5} value={form.remarks} onChange={(e) => set('remarks', e.target.value)} aria-label="Remarks" />

          {/* ── PAYMENT OPTIONS (static boilerplate, printed on PDF) ── */}
          <SectionHeader icon={<CreditCard className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Payment Options" />
          <div className="rounded-2xl border-l-4 border-ink bg-ink/[0.03] p-4 text-[11px] leading-5 text-ink">
            {PAYMENT_OPTIONS_BLOCK.intro.map((line, i) => (
              <p key={i} className={i === 0 ? 'font-extrabold text-ink' : 'mt-2'}>
                {line}
              </p>
            ))}
            {PAYMENT_OPTIONS_BLOCK.sections.map((section) => (
              <div key={section.heading} className="mt-3">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.18em] text-body">{section.heading}</p>
                <p className="mt-0.5 whitespace-pre-line">{section.body}</p>
              </div>
            ))}
          </div>

          {/* ── TERMS & CONDITIONS (static boilerplate) ─────────────── */}
          <SectionHeader icon={<FileText className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Terms & Conditions" />
          <TextArea rows={10} value={TERMS_AND_CONDITIONS} readOnly aria-label="Terms and conditions" className="bg-ink/[0.02] text-[11px] leading-5" />

          {/* ── SIGNATURES ──────────────────────────────────────────── */}
          <SectionHeader icon={<PenLine className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Signatures" />
          <div aria-hidden="true" className="my-4 border-t-2 border-dashed border-ink/20" />
          <Field label="Company Address" htmlFor="company_address">
            <TextInput id="company_address" value={form.company_address} onChange={(e) => set('company_address', e.target.value)} />
          </Field>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Carrier Signature" htmlFor="signature_carrier">
              <TextInput id="signature_carrier" value={form.signature_carrier} onChange={(e) => set('signature_carrier', e.target.value)} placeholder="Enter carrier signature" />
            </Field>
            <Field label="Date" htmlFor="signature_date">
              <TextInput id="signature_date" type="date" value={form.signature_date} onChange={(e) => set('signature_date', e.target.value)} />
            </Field>
          </div>
          <div className="mt-4">
            <Field label="User Email (For PDF Sending)" htmlFor="recipient_email">
              <TextInput id="recipient_email" type="email" value={form.recipient_email} onChange={(e) => set('recipient_email', e.target.value)} placeholder="Enter email to receive PDF" />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border-l-4 border-ink bg-ink/[0.03] px-4 py-3 text-[12px] font-semibold text-ink">
            <span>Note: PRO #</span>
            <input
              aria-label="PRO number for invoice note"
              value={form.pro_number}
              onChange={(e) => set('pro_number', e.target.value)}
              placeholder="____________"
              className="h-9 w-40 rounded-lg border border-ink/[0.08] bg-white px-2 text-center font-mono text-[12px] outline-none focus:ring-2 focus:ring-ink/40"
            />
            <span>must appear on all Invoices</span>
          </div>
          <p className="mt-3 text-[11px] font-medium text-body">
            Doc ID: <span className="font-mono text-ink">{docId.replace(/^DocID:\s*/, "")}</span>
          </p>

          {/* ── GENERATE & SEND ─────────────────────────────────────── */}
          <button
            type="submit"
            disabled={busy !== 'idle'}
            className="mt-8 flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-brand text-[12px] font-extrabold uppercase tracking-[0.25em] text-white shadow-[0_20px_44px_-18px_rgba(180,18,17,0.9)] transition hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy === 'generate' ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-5 w-5" aria-hidden="true" />
            )}
            {busy === 'generate' ? 'Generating…' : 'Generate & Send RateCon'}
          </button>
          <p className="mt-3 text-center text-[10px] font-medium text-muted">
            Renders the PDF, saves it to RateCon History, and emails it to the carrier and to your own inbox.
          </p>

          <div className="mt-4 flex flex-col items-center gap-2">
            {pdfUrl && (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] font-bold text-brand underline underline-offset-2 hover:text-brand-dark"
              >
                View / Download PDF
              </a>
            )}
            {phase !== 'idle' && (
              <div className="w-full">
                <div
                  role="status"
                  aria-live="polite"
                  className={
                    phase === 'sent'
                      ? 'inline-flex items-center gap-2 rounded-full border border-success-line/70 bg-success-soft px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-success-ink'
                      : phase === 'failed'
                        ? 'inline-flex items-center gap-2 rounded-full border border-danger-line/70 bg-danger-soft px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-danger-ink'
                        : 'inline-flex items-center gap-2 rounded-full border border-line bg-surface-pale px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-ink'
                  }
                >
                  {(phase === 'generating' || phase === 'sending') && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                  {phase === 'generating'
                    ? 'Generating…'
                    : phase === 'ready'
                      ? 'PDF ready'
                      : phase === 'sending'
                        ? 'Sending…'
                        : phase === 'sent'
                          ? 'Sent ✓'
                          : phase === 'paused'
                            ? 'Sending paused'
                            : 'Needs attention'}
                </div>
              </div>
            )}
            {resultMsg && (
              <div ref={resultRef} className="w-full">
                <div
                  role={resultMsg.kind === 'err' ? 'alert' : 'status'}
                  className={
                    resultMsg.kind === 'ok'
                      ? 'rounded-2xl border border-success-line/80 bg-success-soft px-4 py-3 text-[12px] font-medium leading-5 text-success-ink'
                      : resultMsg.kind === 'err'
                        ? 'rounded-2xl border border-danger-line/80 bg-danger-soft px-4 py-3 text-[12px] font-medium leading-5 text-danger-ink'
                        : 'rounded-2xl border border-line/80 bg-surface-pale px-4 py-3 text-[12px] font-medium leading-5 text-ink'
                  }
                >
                  {resultMsg.text}
                </div>
              </div>
            )}
          </div>
        </AdminCard>
      </form>
    </div>
  )
}
