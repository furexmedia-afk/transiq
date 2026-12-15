import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Box,
  CirclePlus,
  DollarSign,
  FileText,
  Hash,
  Loader2,
  NotebookPen,
  Paperclip,
  Route as RouteIcon,
  Save,
  Truck,
  AlertCircle,
  History,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { centsToInputValue, parseDollarsToCents } from '@/lib/adminFormat'
import type { LoadStatus } from '@/lib/database.types'
import {
  LOAD_STATUSES,
  loadFormSchema,
  zodIssues,
} from '@/lib/loadForm'
import { TrackingUpdates } from '@/components/admin/TrackingUpdates'
import { LoadRatecons } from '@/components/admin/LoadRatecons'
import { LoadDocuments } from '@/components/admin/LoadDocuments'
import {
  AdminCard,
  Field,
  PageTitle,
  Pill,
  SectionHeader,
  SelectInput,
  TextArea,
  TextInput,
  loadStatusTone,
} from '@/components/admin/ui'

/**
 * Add / edit a load — FREE TEXT form (parity with the legacy add-load.php).
 *
 * Every field accepts whatever the dispatcher types; nothing is rejected
 * for format. The typed database columns (round_trip_rate_cents,
 * trips_per_week, cargo_weight) are still written best-effort so connected
 * tooling keeps working when values parse cleanly; the verbatim input is
 * always mirrored into the free-text columns added by migration
 * 20261201080000_load_free_text_fields.sql.
 *
 * Carrier / driver / truck are plain text here (carrier_name, driver_name,
 * truck_number) — they do NOT auto-link to the carrier/driver/equipment
 * tables. That preserves the legacy workflow; linkage can be re-introduced
 * later from the carrier/ratecon screens if wanted.
 */
interface LoadFormState {
  tracking_id: string
  pro_number: string
  dot_number: string
  status: LoadStatus
  carrier_name: string
  driver_name: string
  truck_number: string
  slot_fee_status: string
  trips_per_week: string
  round_trip_rate: string
  outbound_route: string
  return_route: string
  pickup_address: string
  delivery_address: string
  miles_per_side: string
  round_trip_miles: string
  cargo_description: string
  outbound_weight: string
  backhaul_weight: string
  start_date: string
  contract_type: string
  contract_purpose: string
  refundable_status: string
  applies_toward_contract: string
  notes: string
}

const EMPTY_FORM: LoadFormState = {
  tracking_id: '',
  pro_number: '',
  dot_number: '',
  status: 'booked',
  carrier_name: '',
  driver_name: '',
  truck_number: '',
  slot_fee_status: '',
  trips_per_week: '',
  round_trip_rate: '',
  outbound_route: '',
  return_route: '',
  pickup_address: '',
  delivery_address: '',
  miles_per_side: '',
  round_trip_miles: '',
  cargo_description: '',
  outbound_weight: '',
  backhaul_weight: '',
  start_date: '',
  contract_type: '',
  contract_purpose: '',
  refundable_status: '',
  applies_toward_contract: '',
  notes: '',
}

/** A PRO clash must read as a sentence, not as a Postgres error. */
function proConflictMessage(error: { code?: string; message?: string; details?: string } | null): string {
  if (!error) return 'Save failed.'
  const text = `${error.message ?? ''} ${error.details ?? ''}`
  if (error.code === '23505' && /tracking_id/i.test(text)) {
    return 'This tracking ID is already used by another load.'
  }
  if (error.code === '23505') return 'This PRO number is already used by another load.'
  if (/pro_required/.test(text)) return 'PRO number is required — it is the tracking number customers use.'
  if (/pro_invalid/.test(text)) return 'PRO number must be 3–30 characters: letters, numbers and dashes only.'
  return error.message ?? 'Save failed.'
}

const trimOrNull = (value: string) => {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}
const toIntOrNull = (value: string): number | null => {
  const t = value.trim().replace(/,/g, '')
  const n = Number.parseInt(t, 10)
  return t !== '' && Number.isFinite(n) && n >= 0 ? n : null
}
const safeName = (name: string): string => {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, '_')
  return clean.length > 80 ? clean.slice(-80) : clean || 'file'
}
const BOL_MAX_BYTES = 15 * 1024 * 1024
const BOL_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
])
const BOL_EXT = /\.(pdf|doc|docx|jpe?g|png)$/i
const BOL_ACCEPT =
  '.pdf,.doc,.docx,.jpg,.jpeg,.png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png'

const STATUS_LABEL: Record<LoadStatus, string> = {
  booked: 'Booked',
  in_transit: 'In transit',
  delivered: 'Delivered',
}

export default function AddLoad() {
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { roles, user } = useAuth()
  const canWrite = roles.some((role) => role === 'owner' || role === 'dispatch')

  const [form, setForm] = useState<LoadFormState>(EMPTY_FORM)
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [formIssues, setFormIssues] = useState<string[]>([])
  const [fatalError, setFatalError] = useState<string | null>(null)
  const [bolFile, setBolFile] = useState<File | null>(null)
  const bolInput = useRef<HTMLInputElement>(null)

  // Initial data load (edit mode)
  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    if (!id) {
      setLoading(false)
      return
    }
    let cancelled = false
    void (async () => {
      const { data: load, error: loadError } = await supabase.from('loads').select('*').eq('id', id).single()
      if (cancelled) return
      if (loadError || !load) {
        const message = loadError?.message ?? 'Load not found.'
        setFatalError(message)
        toast.error(message)
        setLoading(false)
        return
      }
      const l = load as Record<string, unknown>
      setForm({
        tracking_id: String(l.tracking_id ?? ''),
        pro_number: String(l.pro_number ?? ''),
        dot_number: String(l.dot_number ?? ''),
        status: (l.status as LoadStatus) ?? 'booked',
        carrier_name: String(l.carrier_name ?? ''),
        driver_name: String(l.driver_name ?? ''),
        truck_number: String(l.truck_number ?? ''),
        slot_fee_status: String(l.slot_fee_status ?? ''),
        trips_per_week: l.trips_per_week_text != null ? String(l.trips_per_week_text) : l.trips_per_week == null ? '' : String(l.trips_per_week),
        round_trip_rate: l.round_trip_rate_text != null ? String(l.round_trip_rate_text) : centsToInputValue(l.round_trip_rate_cents as number | null) ?? '',
        outbound_route: String(l.outbound_route ?? ''),
        return_route: String(l.return_route ?? ''),
        pickup_address: String(l.pickup_address ?? ''),
        delivery_address: String(l.delivery_address ?? ''),
        miles_per_side: String(l.miles_per_side ?? ''),
        round_trip_miles: String(l.round_trip_miles ?? ''),
        cargo_description: String(l.cargo_description ?? ''),
        outbound_weight: l.outbound_weight != null ? String(l.outbound_weight) : l.cargo_weight == null ? '' : String(l.cargo_weight),
        backhaul_weight: String(l.backhaul_weight ?? ''),
        start_date: String(l.start_date ?? ''),
        contract_type: String(l.contract_type ?? ''),
        contract_purpose: String(l.contract_purpose ?? ''),
        refundable_status: String(l.refundable_status ?? ''),
        applies_toward_contract: String(l.applies_toward_contract ?? ''),
        notes: String(l.notes ?? ''),
      })
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  const set = <K extends keyof LoadFormState>(key: K, value: LoadFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setFormIssues([])
  }

  const pickBolFile = (file: File | null) => {
    setBolFile(file)
    if (!file) return
    if (file.size > BOL_MAX_BYTES) {
      toast.error('File is larger than 15 MB.')
      setBolFile(null)
    }
  }

  /** Store the selected BOL on the load (documents table, doc_type 'bol'). */
  const uploadBol = async (loadId: string, file: File): Promise<void> => {
    if (!supabase || !user) return
    if (!BOL_TYPES.has(file.type) && !BOL_EXT.test(file.name)) {
      toast.error('Bill of Lading upload skipped — PDF, DOC/DOCX, JPG or PNG only.')
      return
    }
    const path = `bol/${loadId}/${Date.now()}-${safeName(file.name)}`
    const { error: uploadError } = await supabase.storage.from('documents').upload(path, file, {
      upsert: false,
      contentType: file.type || 'application/octet-stream',
    })
    if (uploadError) {
      toast.error(`BOL could not be stored: ${uploadError.message}`)
      return
    }
    const { data: existing } = await supabase
      .from('documents')
      .select('version')
      .eq('load_id', loadId)
      .eq('doc_type', 'bol')
      .order('version', { ascending: false })
      .limit(1)
    const nextVersion = (((existing as { version: number }[] | null)?.[0]?.version) ?? 0) + 1
    const { error: docError } = await supabase.from('documents').insert({
      load_id: loadId,
      carrier_id: null,
      doc_type: 'bol',
      version: nextVersion,
      storage_path: path,
      uploaded_by: user.id,
      review_status: 'pending',
    })
    if (docError) {
      toast.error(`BOL stored but could not be registered: ${docError.message}`)
      return
    }
    toast.success(`BOL v${nextVersion} uploaded — pending review.`)
  }

  // ── Submit ───────────────────────────────────────────────────────────────
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!supabase) {
      toast.error('Backend not connected — set VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.')
      return
    }

    const parsed = loadFormSchema.safeParse(form)
    if (!parsed.success) {
      const issues = zodIssues(parsed.error)
      setFormIssues(issues)
      toast.error(issues[0] ?? 'Please fix the highlighted fields.')
      return
    }
    setSaving(true)

    // Best-effort typed mirrors — free text is never rejected here.
    const roundTripCents = parseDollarsToCents(parsed.data.round_trip_rate)
    const payload = {
      tracking_id: trimOrNull(parsed.data.tracking_id),
      pro_number: trimOrNull(parsed.data.pro_number),
      dot_number: trimOrNull(parsed.data.dot_number),
      status: parsed.data.status,
      carrier_name: trimOrNull(parsed.data.carrier_name),
      driver_name: trimOrNull(parsed.data.driver_name),
      truck_number: trimOrNull(parsed.data.truck_number),
      slot_fee_status: trimOrNull(parsed.data.slot_fee_status),
      trips_per_week: toIntOrNull(parsed.data.trips_per_week),
      trips_per_week_text: trimOrNull(parsed.data.trips_per_week),
      round_trip_rate_cents: roundTripCents ?? 0,
      round_trip_rate_text: trimOrNull(parsed.data.round_trip_rate),
      outbound_route: trimOrNull(parsed.data.outbound_route),
      return_route: trimOrNull(parsed.data.return_route),
      pickup_address: trimOrNull(parsed.data.pickup_address),
      delivery_address: trimOrNull(parsed.data.delivery_address),
      miles_per_side: trimOrNull(parsed.data.miles_per_side),
      round_trip_miles: trimOrNull(parsed.data.round_trip_miles),
      cargo_description: trimOrNull(parsed.data.cargo_description),
      cargo_weight: toIntOrNull(parsed.data.outbound_weight),
      outbound_weight: trimOrNull(parsed.data.outbound_weight),
      backhaul_weight: trimOrNull(parsed.data.backhaul_weight),
      start_date: parsed.data.start_date || null,
      contract_type: trimOrNull(parsed.data.contract_type),
      contract_purpose: trimOrNull(parsed.data.contract_purpose),
      refundable_status: trimOrNull(parsed.data.refundable_status),
      applies_toward_contract: trimOrNull(parsed.data.applies_toward_contract),
      notes: trimOrNull(parsed.data.notes),
    }

    try {
      let loadId = id ?? null
      if (isEdit && id) {
        const { error: updateError } = await supabase.from('loads').update(payload).eq('id', id)
        if (updateError) throw new Error(proConflictMessage(updateError))
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from('loads')
          .insert({ ...payload, created_by: user?.id ?? null })
          .select('id, tracking_id')
          .single()
        if (insertError) throw new Error(proConflictMessage(insertError))
        loadId = (inserted as { id: string }).id
      }
      if (!loadId) throw new Error('Load id missing after save.')

      // BOL upload (optional) — best effort; the load is saved either way.
      if (bolFile) {
        await uploadBol(loadId, bolFile)
        setBolFile(null)
        if (bolInput.current) bolInput.current.value = ''
      }

      const shownPro = parsed.data.pro_number || parsed.data.tracking_id
      toast.success(isEdit ? 'Load updated' : 'Load created', {
        description: shownPro
          ? `#${shownPro} · ${STATUS_LABEL[parsed.data.status]}`
          : `Tracking ID issued · ${STATUS_LABEL[parsed.data.status]}`,
      })
      navigate('/admin/loads', { replace: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save the load.'
      toast.error(message)
      setSaving(false)
    }
  }

  const disabled = !canWrite || !isSupabaseConfigured || saving

  return (
    <div className="mx-auto max-w-4xl">
      <PageTitle
        icon={<CirclePlus className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />}
        title={isEdit ? `Edit Load ${form.pro_number || form.tracking_id}`.trim() : 'Add New Load'}
      />

      {!isSupabaseConfigured && (
        <div role="alert" className="mb-4 rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
          Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
        </div>
      )}
      {!canWrite && (
        <div role="alert" className="mb-4 rounded-2xl border border-line/70 bg-surface-pale px-5 py-4 text-[12px] font-medium text-ink">
          Your role is read-only for loads. Ask an owner or dispatch to make changes.
        </div>
      )}
      {fatalError && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-danger-line/80 bg-danger-soft px-5 py-3 text-[12px] font-medium text-danger-ink">
          <span>{fatalError}</span>
          <Link to="/admin/loads" className="rounded-lg border border-danger-line px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide hover:bg-danger-soft">
            Back to Loads
          </Link>
        </div>
      )}
      {formIssues.length > 0 && (
        <div role="alert" className="mb-4 rounded-2xl border border-danger-line/80 bg-danger-soft px-5 py-4">
          <p className="flex items-center gap-2 text-[12px] font-extrabold text-danger-ink">
            <AlertCircle className="h-4 w-4" aria-hidden="true" /> Please fix the following:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-9 text-[12px] font-medium leading-5 text-danger-ink">
            {formIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {loading ? (
        <AdminCard className="p-8">
          <div className="flex items-center justify-center gap-3 text-sm font-semibold text-body">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading load…
          </div>
        </AdminCard>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
          <AdminCard className="px-5 py-6 sm:px-8 sm:py-7">
            {/* ── BASIC INFO ─────────────────────────────────────────── */}
            <SectionHeader icon={<Hash className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Basic Info" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tracking ID" htmlFor="tracking_id">
                <TextInput
                  id="tracking_id"
                  value={form.tracking_id}
                  onChange={(e) => set('tracking_id', e.target.value.toUpperCase())}
                  placeholder="Enter tracking ID"
                  autoComplete="off"
                  className="font-mono"
                  readOnly={disabled}
                />
              </Field>
              <Field label="Load Status" htmlFor="status">
                <SelectInput id="status" value={form.status} onChange={(e) => set('status', e.target.value as LoadStatus)} disabled={disabled}>
                  {LOAD_STATUSES.map((s) => (
                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="PRO Number" htmlFor="pro_number" className="sm:col-span-2">
                <TextInput
                  id="pro_number"
                  value={form.pro_number}
                  onChange={(e) => set('pro_number', e.target.value.toUpperCase())}
                  placeholder="e.g. PRO-2026-0001 (leave blank if there is none)"
                  autoComplete="off"
                  className="font-mono"
                  readOnly={disabled}
                />
                <p className="mt-1.5 text-[11px] leading-4 text-muted">
                  Optional. Both the tracking ID and the PRO number open the load at /track — leave either blank and nothing is generated.
                </p>
              </Field>
            </div>

            {/* ── CARRIER DETAILS ────────────────────────────────────── */}
            <SectionHeader icon={<Truck className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Carrier Details" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {/* Carrier · DOT · Truck sit on one row, the way the desk's
                  original form had them. */}
              <Field label="Carrier" htmlFor="carrier_name" className="sm:col-span-2 lg:col-span-1">
                <TextInput id="carrier_name" value={form.carrier_name} onChange={(e) => set('carrier_name', e.target.value)} placeholder="Carrier name" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="DOT" htmlFor="dot_number" className="lg:col-span-1">
                <TextInput id="dot_number" value={form.dot_number} onChange={(e) => set('dot_number', e.target.value)} placeholder="DOT number" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Truck #" htmlFor="truck_number">
                <TextInput id="truck_number" value={form.truck_number} onChange={(e) => set('truck_number', e.target.value)} placeholder="Truck number" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Driver Name" htmlFor="driver_name">
                <TextInput id="driver_name" value={form.driver_name} onChange={(e) => set('driver_name', e.target.value)} placeholder="Driver name" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Slot Fee Status" htmlFor="slot_fee_status">
                <TextInput id="slot_fee_status" value={form.slot_fee_status} onChange={(e) => set('slot_fee_status', e.target.value)} placeholder="Slot fee status" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Total Trips in a Week" htmlFor="trips_per_week">
                <TextInput id="trips_per_week" value={form.trips_per_week} onChange={(e) => set('trips_per_week', e.target.value)} placeholder="Number of trips" autoComplete="off" readOnly={disabled} />
              </Field>
            </div>

            {/* ── ROUTE INFORMATION ───────────────────────────────────── */}
            <SectionHeader icon={<RouteIcon className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Route Information" />
            <div className="space-y-4">
              <Field label="Outbound Route" htmlFor="outbound_route">
                <TextArea id="outbound_route" rows={2} value={form.outbound_route} onChange={(e) => set('outbound_route', e.target.value)} placeholder="e.g. Greer, SC 29651 → Holly Hill, SC 29059 (or Pickup in Greer → Deliver in Holly Hill)" readOnly={disabled} />
              </Field>
              <Field label="Return Route" htmlFor="return_route">
                <TextArea id="return_route" rows={2} value={form.return_route} onChange={(e) => set('return_route', e.target.value)} placeholder="e.g. Holly Hill, SC 29059 → Greer, SC 29651 (or Pickup in Holly Hill → Deliver in Greer)" readOnly={disabled} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Pickup Address" htmlFor="pickup_address">
                  <TextInput id="pickup_address" value={form.pickup_address} onChange={(e) => set('pickup_address', e.target.value)} placeholder="Enter pickup address" autoComplete="off" readOnly={disabled} />
                </Field>
                <Field label="Delivery Address" htmlFor="delivery_address">
                  <TextInput id="delivery_address" value={form.delivery_address} onChange={(e) => set('delivery_address', e.target.value)} placeholder="Enter delivery address" autoComplete="off" readOnly={disabled} />
                </Field>
                <Field label="Each Side Miles" htmlFor="miles_per_side">
                  <TextInput id="miles_per_side" value={form.miles_per_side} onChange={(e) => set('miles_per_side', e.target.value)} placeholder="Miles per side" autoComplete="off" readOnly={disabled} />
                </Field>
                <Field label="Total Round Trip Miles" htmlFor="round_trip_miles">
                  <TextInput id="round_trip_miles" value={form.round_trip_miles} onChange={(e) => set('round_trip_miles', e.target.value)} placeholder="Total miles" autoComplete="off" readOnly={disabled} />
                </Field>
              </div>
            </div>

            {/* ── COMMODITY & WEIGHTS ─────────────────────────────────── */}
            <SectionHeader icon={<Box className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Commodity &amp; Weights" />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Commodity" htmlFor="cargo_description">
                <TextInput id="cargo_description" value={form.cargo_description} onChange={(e) => set('cargo_description', e.target.value)} placeholder="Type of commodity" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Outbound Weight (lbs)" htmlFor="outbound_weight">
                <TextInput id="outbound_weight" value={form.outbound_weight} onChange={(e) => set('outbound_weight', e.target.value)} placeholder="Weight in lbs" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Backhaul Weight (lbs)" htmlFor="backhaul_weight">
                <TextInput id="backhaul_weight" value={form.backhaul_weight} onChange={(e) => set('backhaul_weight', e.target.value)} placeholder="Weight in lbs" autoComplete="off" readOnly={disabled} />
              </Field>
            </div>

            {/* ── RATE & SCHEDULE ─────────────────────────────────────── */}
            <SectionHeader icon={<DollarSign className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Rate &amp; Schedule" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Total Amount Paid per Round Trip" htmlFor="round_trip_rate">
                <TextInput id="round_trip_rate" value={form.round_trip_rate} onChange={(e) => set('round_trip_rate', e.target.value)} placeholder="e.g. 1,890.00" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Start Date" htmlFor="start_date">
                <TextInput id="start_date" type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} readOnly={disabled} />
              </Field>
            </div>

            {/* ── CONTRACT DETAILS ────────────────────────────────────── */}
            <SectionHeader icon={<FileText className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Contract Details" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Contract Type" htmlFor="contract_type">
                <TextInput id="contract_type" value={form.contract_type} onChange={(e) => set('contract_type', e.target.value)} placeholder="Contract type" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Purpose" htmlFor="contract_purpose">
                <TextInput id="contract_purpose" value={form.contract_purpose} onChange={(e) => set('contract_purpose', e.target.value)} placeholder="Purpose" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Refundable Status" htmlFor="refundable_status">
                <TextInput id="refundable_status" value={form.refundable_status} onChange={(e) => set('refundable_status', e.target.value)} placeholder="Refundable status" autoComplete="off" readOnly={disabled} />
              </Field>
              <Field label="Applies Toward Contract" htmlFor="applies_toward_contract">
                <TextInput id="applies_toward_contract" value={form.applies_toward_contract} onChange={(e) => set('applies_toward_contract', e.target.value)} placeholder="Yes / No" autoComplete="off" readOnly={disabled} />
              </Field>
            </div>

            {/* ── NOTES ──────────────────────────────────────────────── */}
            <SectionHeader icon={<NotebookPen className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Notes" />
            <Field label="Internal Notes" htmlFor="notes">
              <TextArea id="notes" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Dispatch notes, slot fee terms…" readOnly={disabled} />
            </Field>

            {/* ── ATTACHMENT ─────────────────────────────────────────── */}
            <SectionHeader icon={<Paperclip className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Attachment" />
            <Field label="Upload Bill of Lading (optional)" htmlFor="bol_upload">
              <input
                ref={bolInput}
                id="bol_upload"
                type="file"
                accept={BOL_ACCEPT}
                className="hidden"
                onChange={(e) => pickBolFile(e.target.files?.[0] ?? null)}
                readOnly={disabled}
              />
              {bolFile ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-ink/[0.12] bg-ink/[0.02] px-4 py-3">
                  <span className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-ink">
                    <Paperclip className="h-4 w-4 shrink-0 text-body" aria-hidden="true" />
                    <span className="truncate">{bolFile.name}</span>
                    <span className="shrink-0 text-[10px] font-semibold text-muted">({(bolFile.size / 1024 / 1024).toFixed(1)} MB)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBolFile(null)
                      if (bolInput.current) bolInput.current.value = ''
                    }}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink/[0.12] text-muted transition hover:border-danger-line hover:text-danger-ink"
                    aria-label="Remove file"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => bolInput.current?.click()}
                  disabled={disabled}
                  className="flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-ink/[0.2] bg-ink/[0.02] px-4 py-6 text-center transition hover:border-ink/40 hover:bg-ink/[0.04] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Paperclip className="h-5 w-5 text-body" aria-hidden="true" />
                  <span className="text-[11px] font-semibold text-body">Click to upload PDF, DOC, JPG, or PNG</span>
                </button>
              )}
            </Field>

            {/* ── TRACKING UPDATES (edit mode) ─────────────────────────── */}
            {isEdit && (
              <>
                <SectionHeader icon={<History className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Tracking Updates" />
                <TrackingUpdates
                  loadId={id as string}
                  canWrite={canWrite && isSupabaseConfigured}
                  currentStatus={form.status}
                  onStatusAdvance={(next) => set('status', next)}
                />
              </>
            )}

            <div className="flex items-center justify-end pt-5">
              <span className="flex items-center gap-3 pr-1">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-muted">Preview</span>
                <Pill tone={loadStatusTone(form.status)}>{STATUS_LABEL[form.status]}</Pill>
              </span>
            </div>

            {/* SAVE */}
            <button
              type="submit"
              disabled={disabled}
              className="mt-2 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-[12px] font-extrabold uppercase tracking-[0.3em] text-white shadow-[0_18px_40px_-14px_rgba(0,0,0,0.55)] transition hover:bg-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Save className="h-5 w-5" aria-hidden="true" />}
              Save Load
            </button>
          </AdminCard>
        </form>
      )}

      {isEdit && id ? (
        <LoadDocuments loadId={id} carrierId={null} canWrite={canWrite && isSupabaseConfigured} />
      ) : null}
      {isEdit && id ? <LoadRatecons loadId={id} currentCarrierId={null} /> : null}
    </div>
  )
}
