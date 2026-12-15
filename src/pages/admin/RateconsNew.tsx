import { useEffect, useMemo, useState } from 'react'
import { COMPANY_ADDRESS, COMPANY_PHONE_PRIMARY } from '@/config/company'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ChevronLeft,
  FileText,
  Info,
  Loader2,
  Lock,
  PenLine,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
  Truck,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { callStaffFunction } from '@/lib/functions'
import { CARRIER_SEND_ENABLED } from '@/lib/carrierSend'
import { todayISOCentral } from '@/lib/time'
import { centsToInputValue, parseDollarsToCents } from '@/lib/adminFormat'
import {
  APPOINTMENT_TIMEZONES,
  DEFAULT_TIMEZONE,
  RATE_CON_BLOCK_KEYS,
  RATE_CON_BLOCK_LABELS,
  extractRateconBlocks,
  stopRowAddress,
  utcIsoToWall,
  validateAppointment,
  wallTimeToUtcIso,
  type RateconBlockKey,
  type RateconRow,
  type RateconStopRow,
} from '@/lib/ratecons'
import type { DocumentTemplateRow } from '@/lib/agreements'
import {
  AdminCard,
  Field,
  PageTitle,
  SelectInput,
  TextArea,
  TextInput,
} from '@/components/admin/ui'
import { cn } from '@/lib/utils'

const FROM_IDENTITY = {
  name: '',
  phone: COMPANY_PHONE_PRIMARY as string,
  email: '',
}

const newStop = (label: string): RateconStopRow => ({
  key: crypto.randomUUID(),
  label,
  pickup_address: '',
  delivery_address: '',
  appointment_date: '',
  appointment_time: '',
  appointment_tz: DEFAULT_TIMEZONE,
  hours: '',
  contact_phone: '',
  pieces: '',
  weight_lbs: '',
})

const defaultStops = (): RateconStopRow[] => [newStop('Outbound Route'), newStop('Return Route')]

const emptyForm = () => ({
  proNumber: '',
  laneTitle: '',
  fromName: FROM_IDENTITY.name,
  fromPhone: FROM_IDENTITY.phone,
  fromEmail: FROM_IDENTITY.email,
  carrierName: '',
  carrierMc: '',
  carrierPhone: '',
  carrierDot: '',
  carrierDriverName: '',
  carrierDriverCell: '',
  carrierTruck: '',
  carrierTrailer: '',
  carrierEmail: '',
  miles: '',
  sizeType: '',
  pieces: '',
  weightLbs: '',
  description: '',
  hotLoad: 'No',
  totalRate: '',
  lineHaulRate: '',
  daysOfLanes: '',
  dispatchNotes: '',
  companyAddress: '',
  carrierSignature: '',
  signatureDate: todayISOCentral(),
})

type FormState = ReturnType<typeof emptyForm>

const intOrNull = (raw: string): number | null => {
  const value = raw.trim()
  return /^\d+$/.test(value) ? Number(value) : null
}

/** Read a numeric snapshot value back into the form. */
const snapString = (snapshot: Record<string, unknown>, key: string): string => {
  const value = snapshot[key]
  return value == null ? '' : String(value)
}

export default function RateconsNew() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, isOwner, isStaff } = useAuth()

  const loadIdParam = searchParams.get('load_id')
  const rateconIdParam = searchParams.get('ratecon_id')
  const [form, setForm] = useState<FormState>(() => emptyForm())
  const [companyLocked, setCompanyLocked] = useState(false)
  const [carrierQuery, setCarrierQuery] = useState('')
  const [carrierResults, setCarrierResults] = useState<{ id: string; legal_name: string; mc_number: string | null; dot_number: string | null; phone: string | null }[]>([])
  const [carrierPickerOpen, setCarrierPickerOpen] = useState(false)
  const [carrierSearching, setCarrierSearching] = useState(false)

  // Company profile (owner-editable at /admin/company) — seeds the FROM block
  // for new drafts. Saved drafts keep their snapshot identity.
  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    supabase
      .from('company_profile')
      .select('legal_name, phone, email')
      .eq('id', true)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data?.legal_name) return
        setCompanyLocked(true)
        setForm((prev) => ({
          ...prev,
          fromName: prev.fromName === FROM_IDENTITY.name ? data.legal_name : prev.fromName,
          fromPhone: prev.fromPhone === FROM_IDENTITY.phone ? (data.phone ?? '') : prev.fromPhone,
          fromEmail: prev.fromEmail === FROM_IDENTITY.email ? (data.email ?? '') : prev.fromEmail,
        }))
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Carrier picker: search the carriers table; selecting fills the carrier fields.
  useEffect(() => {
    if (!supabase) return
    const q = carrierQuery.trim()
    if (q.length < 2) {
      setCarrierResults([])
      setCarrierSearching(false)
      return
    }
    let cancelled = false
    setCarrierSearching(true)
    const client = supabase
    const handle = window.setTimeout(() => {
      const pattern = `%${q.replace(/[%_]/g, '')}%`
      client
        .from('carriers')
        .select('id, legal_name, mc_number, dot_number, phone')
        .or(`legal_name.ilike.${pattern},mc_number.ilike.${pattern},dot_number.ilike.${pattern}`)
        .order('legal_name', { ascending: true })
        .limit(8)
        .then(({ data, error }) => {
          if (cancelled) return
          setCarrierResults(error ? [] : (data ?? []))
          setCarrierSearching(false)
        })
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [carrierQuery])

  const [stops, setStops] = useState<RateconStopRow[]>(() => defaultStops())
  const [loadingPrefill, setLoadingPrefill] = useState(true)
  const [loadNotFound, setLoadNotFound] = useState(false)
  const [linkedLoad, setLinkedLoad] = useState<{ id: string; tracking_id: string } | null>(null)
  const [linkedCarrierId, setLinkedCarrierId] = useState<string | null>(null)
  const [template, setTemplate] = useState<DocumentTemplateRow | null>(null)
  const [templateChecked, setTemplateChecked] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [savedStatus, setSavedStatus] = useState<{ revision: number; status: string; templateVersion: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [formErrors, setFormErrors] = useState<string[]>([])
  const [stopErrors, setStopErrors] = useState<Record<string, string>>({})
  // A Rev N+1 draft created by an interrupted "Edit & Resend" — retried, it is
  // updated rather than duplicated.
  const [reviseDraft, setReviseDraft] = useState<{ id: string; revision: number } | null>(null)
  // Per-document legal text — initialized from the prefill override (if any)
  // else from the active template; editable inline below.
  const [legalText, setLegalText] = useState<Record<RateconBlockKey, string> | null>(null)
  const [prefillOverrides, setPrefillOverrides] = useState<Record<string, string> | null>(null)
  const [updateTemplateToo, setUpdateTemplateToo] = useState(false)
  const reviseMode = Boolean(savedId && savedStatus && savedStatus.status === 'issued')

  const pickCarrier = (carrier: { id: string; legal_name: string; mc_number: string | null; dot_number: string | null; phone: string | null }) => {
    setForm((prev) => ({
      ...prev,
      carrierName: carrier.legal_name,
      carrierMc: carrier.mc_number ?? '',
      carrierPhone: carrier.phone ?? '',
      carrierDot: carrier.dot_number ?? '',
    }))
    setLinkedCarrierId(carrier.id)
    setCarrierPickerOpen(false)
    setCarrierQuery('')
    setCarrierResults([])
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const setStop = (key: string, patch: Partial<RateconStopRow>) =>
    setStops((prev) => prev.map((stop) => (stop.key === key ? { ...stop, ...patch } : stop)))

  // ── Load: active ratecon template (always), then the draft or the load ──────
  useEffect(() => {
    if (!supabase) {
      setLoadingPrefill(false)
      setTemplateChecked(true)
      return
    }
    let cancelled = false
    void (async () => {
      const { data: templateRow, error: templateError } = await supabase
        .from('document_templates')
        .select('id, type, name, version, body_html, is_active, created_by, created_at')
        .eq('type', 'ratecon')
        .eq('is_active', true)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (cancelled) return
      if (templateError) {
        toast.error(`Could not load the RateCon template: ${templateError.message}`)
      }
      setTemplate((templateRow as DocumentTemplateRow | null) ?? null)
      setTemplateChecked(true)

      if (rateconIdParam) {
        const { data: existing, error } = await supabase
          .from('ratecons')
          .select('id, load_id, carrier_id, pro_number, revision, template_version, field_snapshot, status, doc_id, pdf_path, signed_pdf_path, issued_at, signed_at, signer_name, created_by, created_at, updated_at')
          .eq('id', rateconIdParam)
          .maybeSingle()
        if (cancelled) return
        if (error || !existing) {
          toast.error(error?.message ?? 'Draft not found.')
          setLoadingPrefill(false)
          return
        }
        const row = existing as RateconRow
        const snapshot = (row.field_snapshot ?? {}) as Record<string, unknown>
        const storedOverrides = snapshot.legal_overrides
        setPrefillOverrides(
          storedOverrides && typeof storedOverrides === 'object' && !Array.isArray(storedOverrides)
            ? (storedOverrides as Record<string, string>)
            : null,
        )
        setForm({
          proNumber: snapString(snapshot, 'pro_number'),
          laneTitle: snapString(snapshot, 'lane_title'),
          fromName: snapString(snapshot, 'from_name') || FROM_IDENTITY.name,
          fromPhone: snapString(snapshot, 'from_phone') || FROM_IDENTITY.phone,
          fromEmail: snapString(snapshot, 'from_email') || FROM_IDENTITY.email,
          carrierName: snapString(snapshot, 'carrier_name'),
          carrierMc: snapString(snapshot, 'carrier_mc'),
          carrierPhone: snapString(snapshot, 'carrier_phone'),
          carrierDot: snapString(snapshot, 'carrier_dot'),
          carrierDriverName: snapString(snapshot, 'carrier_driver_name'),
          carrierDriverCell: snapString(snapshot, 'carrier_driver_cell'),
          carrierTruck: snapString(snapshot, 'carrier_truck'),
          carrierTrailer: snapString(snapshot, 'carrier_trailer'),
          carrierEmail: snapString(snapshot, 'carrier_email'),
          miles: snapString(snapshot, 'miles'),
          sizeType: snapString(snapshot, 'size_type'),
          pieces: snapString(snapshot, 'pieces'),
          weightLbs: snapString(snapshot, 'weight_lbs'),
          description: snapString(snapshot, 'description'),
          hotLoad: snapString(snapshot, 'hot_load') === 'Yes' ? 'Yes' : 'No',
          totalRate: snapshot.total_rate_cents == null ? '' : centsToInputValue(Number(snapshot.total_rate_cents)),
          lineHaulRate: snapshot.line_haul_rate_cents == null ? '' : centsToInputValue(Number(snapshot.line_haul_rate_cents)),
          daysOfLanes: snapString(snapshot, 'days_of_lanes'),
          dispatchNotes: snapString(snapshot, 'dispatch_notes'),
          companyAddress: snapString(snapshot, 'company_address'),
          carrierSignature: snapString(snapshot, 'carrier_signature'),
          signatureDate: snapString(snapshot, 'signature_date') || todayISOCentral(),
        })
        const savedStops = Array.isArray(snapshot.stops) ? (snapshot.stops as Record<string, unknown>[]) : []
        setStops(
          savedStops.length > 0
            ? savedStops.map((stop) => ({
                key: crypto.randomUUID(),
                label: snapString(stop, 'label'),
                pickup_address: snapString(stop, 'pickup_address'),
                delivery_address: snapString(stop, 'delivery_address'),
                appointment_date: snapString(stop, 'appointment_date'),
                appointment_time: snapString(stop, 'appointment_time'),
                appointment_tz: snapString(stop, 'appointment_tz') || DEFAULT_TIMEZONE,
                hours: snapString(stop, 'hours'),
                contact_phone: snapString(stop, 'contact_phone'),
                pieces: snapString(stop, 'pieces'),
                weight_lbs: snapString(stop, 'weight_lbs'),
              }))
            : defaultStops(),
        )
        setSavedId(row.id)
        setLinkedCarrierId(row.carrier_id)
        setSavedStatus({ revision: row.revision, status: row.status, templateVersion: row.template_version })
        if (row.load_id) {
          const { data: linked } = await supabase.from('loads').select('id, tracking_id').eq('id', row.load_id).maybeSingle()
          if (!cancelled && linked) setLinkedLoad(linked as { id: string; tracking_id: string })
        }
        setLoadingPrefill(false)
        return
      }

      if (loadIdParam) {
        const { data: load, error } = await supabase
          .from('loads')
          .select('id, tracking_id, pro_number, round_trip_rate_cents, cargo_description, cargo_weight, contract_details, carrier_id, driver_id, equipment_id, dot_number, carrier_name, driver_name, truck_number, outbound_route, return_route, miles_per_side, round_trip_miles, outbound_weight, backhaul_weight')
          .eq('id', loadIdParam)
          .maybeSingle()
        if (cancelled) return
        if (error || !load) {
          setLoadNotFound(true)
          setLoadingPrefill(false)
          return
        }
        setLinkedLoad({ id: load.id as string, tracking_id: load.tracking_id as string })
        setLinkedCarrierId((load.carrier_id as string | null) ?? null)

        const [carrierRes, driverRes, equipmentRes, stopsRes] = await Promise.all([
          load.carrier_id
            ? supabase.from('carriers').select('id, legal_name, mc_number, dot_number, phone, email').eq('id', load.carrier_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          load.driver_id
            ? supabase.from('drivers').select('id, name, phone').eq('id', load.driver_id).maybeSingle()
            : load.carrier_id
              ? supabase.from('drivers').select('id, name, phone').eq('carrier_id', load.carrier_id).limit(2)
              : Promise.resolve({ data: null, error: null }),
          load.equipment_id
            ? supabase.from('equipment').select('id, truck_number, trailer_number, equipment_type').eq('id', load.equipment_id).maybeSingle()
            : load.carrier_id
              ? supabase.from('equipment').select('id, truck_number, trailer_number, equipment_type').eq('carrier_id', load.carrier_id).limit(2)
              : Promise.resolve({ data: null, error: null }),
          supabase.from('load_stops').select('leg, stop_order, stop_type, address, city, state, zip, appointment_start, mileage').eq('load_id', load.id).order('leg').order('stop_order'),
        ])
        if (cancelled) return

        const carrier = carrierRes.data as { legal_name: string; mc_number: string | null; dot_number: string | null; phone: string | null; email: string | null } | null
        const driverSingle = !Array.isArray(driverRes.data) ? (driverRes.data as { name: string; phone: string | null } | null) : null
        const driverList = Array.isArray(driverRes.data) ? (driverRes.data as { name: string; phone: string | null }[]) : []
        const driver = driverSingle ?? (driverList.length === 1 ? driverList[0] : null)
        const equipmentSingle = !Array.isArray(equipmentRes.data) ? (equipmentRes.data as { truck_number: string | null; trailer_number: string | null; equipment_type: string | null } | null) : null
        const equipmentList = Array.isArray(equipmentRes.data) ? (equipmentRes.data as { truck_number: string | null; trailer_number: string | null; equipment_type: string | null }[]) : []
        const equipment = equipmentSingle ?? (equipmentList.length === 1 ? equipmentList[0] : null)
        const loadStops = (stopsRes.data ?? []) as {
          leg: 'outbound' | 'return'
          stop_order: number
          stop_type: 'pickup' | 'delivery'
          address: string | null
          city: string | null
          state: string | null
          zip: string | null
          appointment_start: string | null
          mileage: number | null
        }[]

        const milesTotal = loadStops.reduce((sum, stop) => sum + (stop.mileage ?? 0), 0)
        setForm((prev) => ({
          ...prev,
          proNumber: (load.pro_number as string | null) ?? '',
          laneTitle: (load.contract_details as string | null) ?? (((load.outbound_route as string | null) ?? '') || ''),
          carrierName: carrier?.legal_name ?? ((load.carrier_name as string | null) ?? ''),
          carrierMc: carrier?.mc_number ?? '',
          carrierPhone: carrier?.phone ?? '',
          carrierDot: carrier?.dot_number ?? ((load.dot_number as string | null) ?? ''),
          carrierEmail: carrier?.email ?? '',
          carrierDriverName: driver?.name ?? ((load.driver_name as string | null) ?? ''),
          carrierDriverCell: driver?.phone ?? '',
          carrierTruck: equipment?.truck_number ?? ((load.truck_number as string | null) ?? ''),
          carrierTrailer: equipment?.trailer_number ?? '',
          sizeType: equipment?.equipment_type ?? '',
          miles: milesTotal > 0 ? String(milesTotal) : ((load.round_trip_miles as string | null) ?? ''),
          weightLbs: ((load.outbound_weight as string | null) ?? '').trim() !== '' ? String(load.outbound_weight) : (load.cargo_weight == null ? '' : String(load.cargo_weight)),
          description: (load.cargo_description as string | null) ?? '',
          totalRate: centsToInputValue((load.round_trip_rate_cents as number) ?? null),
        }))

        const stopFor = (leg: 'outbound' | 'return') => {
          const legStops = loadStops.filter((stop) => stop.leg === leg)
          const pickup = legStops.find((stop) => stop.stop_type === 'pickup') ?? legStops[0]
          const delivery = [...legStops].reverse().find((stop) => stop.stop_type === 'delivery') ?? legStops[legStops.length - 1]
          const appointmentSource = pickup?.appointment_start ?? delivery?.appointment_start ?? null
          const wall = appointmentSource ? utcIsoToWall(appointmentSource, DEFAULT_TIMEZONE) : null
          return {
            key: crypto.randomUUID(),
            label: leg === 'outbound' ? 'Outbound Route' : 'Return Route',
            pickup_address: pickup ? stopRowAddress(pickup) : '',
            delivery_address: delivery ? stopRowAddress(delivery) : '',
            appointment_date: wall?.date ?? '',
            appointment_time: wall?.time ?? '',
            appointment_tz: DEFAULT_TIMEZONE,
            hours: '',
            contact_phone: '',
            pieces: '',
            weight_lbs: '',
          }
        }
        setStops([stopFor('outbound'), stopFor('return')])
        setLoadingPrefill(false)
        return
      }

      setLoadingPrefill(false)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadIdParam, rateconIdParam])

  // ── Legal blocks come from the active template (owner-editable, versioned) ──
  const blocks = useMemo(() => (template ? extractRateconBlocks(template.body_html) : null), [template])
  const missingBlocks = useMemo(
    () => (blocks ? RATE_CON_BLOCK_KEYS.filter((key) => !blocks[key]) : []),
    [blocks],
  )

  const legalDoc = useMemo(() => {
    if (!legalText) return ''
    const sections = RATE_CON_BLOCK_KEYS.map((key) => legalText[key]).filter((section) => section.trim() !== '').join('\n')
    const banner =
      template && /PROVISIONAL/i.test(template.body_html)
        ? '<div style="border:2px solid #d97706;background:#fffbeb;color:#92400e;padding:10px 12px;border-radius:10px;font:700 11px Arial,sans-serif;margin-bottom:14px">PROVISIONAL LEGAL TEXT — template v' +
          (template?.version ?? 1) +
          ' transcribed from portal screenshots; truncations marked […]. Replace with the canonical sample PDF via the Template Library.</div>'
        : ''
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      body{font-family:Georgia,'Times New Roman',serif;color:#111;margin:0;padding:18px 20px;font-size:11px;line-height:1.5}
      h2{font-family:Arial,Helvetica,sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:.06em;border-bottom:1px solid #d8d8d8;padding-bottom:3px;margin:16px 0 5px}
      h3{font-family:Arial,Helvetica,sans-serif;font-size:10px;margin:10px 0 3px}
      p{margin:5px 0} ul{margin:5px 0 5px 18px;padding:0}
    </style></head><body>${banner}${sections}</body></html>`
  }, [legalText, template])

  // Initialize the editable legal text once the template (and any prefill
  // overrides) are known.
  useEffect(() => {
    if (legalText !== null) return
    if (!blocks) return
    const next = {} as Record<RateconBlockKey, string>
    for (const key of RATE_CON_BLOCK_KEYS) {
      const override =
        prefillOverrides && Object.prototype.hasOwnProperty.call(prefillOverrides, key) && typeof prefillOverrides[key] === 'string'
          ? prefillOverrides[key]
          : null
      next[key] = override ?? (blocks[key] ?? '')
    }
    setLegalText(next)
  }, [blocks, prefillOverrides, legalText])

  const legalDirty = useMemo(() => {
    if (!legalText || !blocks) return false
    return RATE_CON_BLOCK_KEYS.some((key) => (legalText[key] ?? '').trim() !== (blocks[key] ?? '').trim())
  }, [legalText, blocks])

  // ── Save draft ──────────────────────────────────────────────────────────────
  const buildAndValidate = (options?: { dropLegalOverrides?: boolean }): { snapshot: Record<string, unknown>; errors: string[] } => {
    const errors: string[] = []
    const stopErrs: Record<string, string> = {}
    stops.forEach((stop, index) => {
      const label = stop.label.trim() || `Stop ${index + 1}`
      const message = validateAppointment(label, stop.appointment_date, stop.appointment_time)
      if (message) {
        errors.push(message)
        stopErrs[stop.key] = message
      }
    })

    const rateCents = form.totalRate.trim() === '' ? null : parseDollarsToCents(form.totalRate)
    if (form.totalRate.trim() !== '' && rateCents === null) {
      errors.push('Total Rate must be a valid, non-negative dollar amount (e.g. 1850.00).')
    }
    if (form.lineHaulRate.trim() !== '' && parseDollarsToCents(form.lineHaulRate) === null) {
      errors.push('Line Haul Rate must be a valid, non-negative dollar amount (e.g. 1200.00).')
    }
    const miles = form.miles.trim() === '' ? null : intOrNull(form.miles)
    if (form.miles.trim() !== '' && miles === null) errors.push('Miles must be a whole number ≥ 0.')
    const pieces = form.pieces.trim() === '' ? null : intOrNull(form.pieces)
    if (form.pieces.trim() !== '' && pieces === null) errors.push('Pieces must be a whole number ≥ 0.')
    const weightLbs = form.weightLbs.trim() === '' ? null : intOrNull(form.weightLbs)
    if (form.weightLbs.trim() !== '' && weightLbs === null) errors.push('Weight (lbs) must be a whole number ≥ 0.')
    stops.forEach((stop, index) => {
      const label = stop.label.trim() || `Stop ${index + 1}`
      const stopPieces = stop.pieces.trim() === '' ? null : intOrNull(stop.pieces)
      if (stop.pieces.trim() !== '' && stopPieces === null) errors.push(`${label}: pieces must be a whole number ≥ 0.`)
      const stopWeight = stop.weight_lbs.trim() === '' ? null : intOrNull(stop.weight_lbs)
      if (stop.weight_lbs.trim() !== '' && stopWeight === null) errors.push(`${label}: weight must be a whole number ≥ 0.`)
    })
    if (!template) {
      errors.push('No active “Rate Confirmation” template — an owner must create it in the Template Library first.')
    }

    const snapshot: Record<string, unknown> = {
      pro_number: form.proNumber.trim(),
      lane_title: form.laneTitle.trim(),
      from_name: form.fromName.trim(),
      from_phone: form.fromPhone.trim(),
      from_email: form.fromEmail.trim(),
      carrier_name: form.carrierName.trim(),
      carrier_mc: form.carrierMc.trim(),
      carrier_phone: form.carrierPhone.trim(),
      carrier_dot: form.carrierDot.trim(),
      carrier_driver_name: form.carrierDriverName.trim(),
      carrier_driver_cell: form.carrierDriverCell.trim(),
      carrier_truck: form.carrierTruck.trim(),
      carrier_trailer: form.carrierTrailer.trim(),
      carrier_email: form.carrierEmail.trim(),
      miles,
      size_type: form.sizeType.trim(),
      pieces,
      weight_lbs: weightLbs,
      description: form.description.trim(),
      hot_load: form.hotLoad === 'Yes' ? 'Yes' : 'No',
      total_rate_cents: rateCents,
      days_of_lanes: form.daysOfLanes.trim(),
      line_haul_rate_cents: form.lineHaulRate.trim() === '' ? null : parseDollarsToCents(form.lineHaulRate),
      company_address: form.companyAddress.trim(),
      carrier_signature: form.carrierSignature.trim(),
      signature_date: form.signatureDate.trim(),
      dispatch_notes: form.dispatchNotes.trim(),
      stops: stops.map((stop) => ({
        label: stop.label.trim(),
        pickup_address: stop.pickup_address.trim(),
        delivery_address: stop.delivery_address.trim(),
        appointment_date: stop.appointment_date.trim(),
        appointment_time: stop.appointment_time.trim(),
        appointment_tz: stop.appointment_tz,
        appointment_iso:
          stop.appointment_date.trim() && stop.appointment_time.trim()
            ? wallTimeToUtcIso(stop.appointment_date.trim(), stop.appointment_time.trim(), stop.appointment_tz)
            : null,
        hours: stop.hours.trim(),
        contact_phone: stop.contact_phone.trim(),
        pieces: stop.pieces.trim() === '' ? null : intOrNull(stop.pieces),
        weight_lbs: stop.weight_lbs.trim() === '' ? null : intOrNull(stop.weight_lbs),
      })),
    }
    if (legalText && blocks && !options?.dropLegalOverrides) {
      const legalOverrides: Record<string, string> = {}
      for (const key of RATE_CON_BLOCK_KEYS) {
        const next = legalText[key] ?? ''
        const current = blocks[key] ?? ''
        if (next.trim() !== current.trim()) legalOverrides[key] = next
      }
      if (Object.keys(legalOverrides).length > 0) snapshot.legal_overrides = legalOverrides
    }
    setStopErrors(stopErrs)
    return { snapshot, errors }
  }

  const replaceBlock = (html: string, key: RateconBlockKey, replacement: string): string | null => {
    const re = new RegExp(`(<!--\\s*block:${key}\\s*-->)[\\s\\S]*?(<!--\\s*/block\\s*-->)`, 'i')
    if (!re.test(html)) return null
    return html.replace(re, `$1\n${replacement}\n$2`)
  }

  /** Owner "also update the shared template": save the edited sections as a NEW
      template version (never overwrite history), mirroring TemplateEditor.save. */
  const bumpTemplateVersion = async (): Promise<{ version: number; bodyHtml: string; bumped: boolean } | { error: string }> => {
    if (!supabase || !user || !template || !legalText) return { error: 'No template loaded.' }
    let patched = template.body_html
    const skipped: string[] = []
    for (const key of RATE_CON_BLOCK_KEYS) {
      const next = (legalText[key] ?? '').trim()
      const current = (blocks?.[key] ?? '').trim()
      if (next === current) continue
      const replaced = replaceBlock(patched, key, next)
      if (replaced === null) skipped.push(key)
      else patched = replaced
    }
    if (skipped.length > 0) {
      return {
        error: `Cannot update the shared template: the ${skipped.map((k) => k.replace(/_/g, ' ')).join(', ')} block sentinel is missing from it. Untick the box — the change stays with this document only.`,
      }
    }
    if (patched.trim() === template.body_html.trim()) return { version: template.version, bodyHtml: patched, bumped: false }

    const { data: siblings, error: siblingsError } = await supabase
      .from('document_templates')
      .select('id, version, is_active')
      .eq('type', 'ratecon')
      .eq('name', template.name)
    if (siblingsError) return { error: `Could not load template versions: ${siblingsError.message}` }
    const rows = (siblings ?? []) as { id: string; version: number; is_active: boolean }[]
    const nextVersion = rows.reduce((max, row) => Math.max(max, row.version), 0) + 1
    const previouslyActive = rows.filter((row) => row.is_active)
    if (previouslyActive.length > 0) {
      const { error: deactivateError } = await supabase
        .from('document_templates')
        .update({ is_active: false })
        .in('id', previouslyActive.map((row) => row.id))
      if (deactivateError) return { error: `Could not deactivate the current version: ${deactivateError.message}` }
    }
    const { error: insertError } = await supabase.from('document_templates').insert({
      type: 'ratecon',
      name: template.name,
      version: nextVersion,
      body_html: patched,
      is_active: true,
      created_by: user.id,
    })
    if (insertError) {
      if (previouslyActive.length > 0) {
        await supabase.from('document_templates').update({ is_active: true }).in('id', previouslyActive.map((row) => row.id))
      }
      return { error: `Could not save template v${nextVersion}: ${insertError.message}` }
    }
    return { version: nextVersion, bodyHtml: patched, bumped: true }
  }

  // ── Edit & Resend: issue Rev N+1 from an issued RateCon ────────────────────
  const reviseAndIssue = async (
    source: { revision: number; templateVersion: number },
    snapshot: Record<string, unknown>,
    options?: { send?: boolean },
  ): Promise<string | null> => {
    if (!supabase || !user) return null
    const nextRevision = source.revision + 1
    try {
      // 1) create the Rev N+1 draft (or refresh the one from an earlier attempt)
      let draftId = reviseDraft?.id ?? null
      if (draftId) {
        const { error: updateError } = await supabase
          .from('ratecons')
          .update({ pro_number: form.proNumber.trim() || null, field_snapshot: snapshot })
          .eq('id', draftId)
          .eq('status', 'draft')
        if (updateError) {
          toast.error(`Could not update the Rev ${nextRevision} draft: ${updateError.message}`)
          return null
        }
      } else {
        const { data, error } = await supabase
          .from('ratecons')
          .insert({
            load_id: linkedLoad?.id ?? null,
            carrier_id: linkedCarrierId,
            pro_number: form.proNumber.trim() || null,
            template_version: source.templateVersion,
            field_snapshot: snapshot,
            status: 'draft',
            revision: nextRevision,
            created_by: user.id,
          })
          .select('id, revision')
          .single()
        if (error) {
          toast.error(`Could not create Rev ${nextRevision}: ${error.message}`)
          return null
        }
        draftId = (data as { id: string }).id
        setReviseDraft({ id: draftId, revision: nextRevision })
      }

      // 2) issue it — renders the PDF, flips the new row to status 'issued'
      // The render now runs in the background: the call returns "generating"
      // and the PDF lands a couple of seconds later. The send below waits for
      // it server-side, so nothing here has to block on the render.
      const issue = await callStaffFunction<{ error?: string; path?: string; status?: string }>('generate-ratecon-pdf', { ratecon_id: draftId })
      if (!issue.ok) {
        toast.error(
          `Rev ${nextRevision} is saved as a draft, but the PDF issue failed: ${issue.data.error ?? `HTTP ${issue.status}`}. ` +
            `Rev ${source.revision} is untouched and stays ACTIVE — the carrier still sees it. Fix the problem and click the button again.`,
        )
        return null
      }

      // 3) Rev ${source.revision} stays ACTIVE — never superseded. It remains
      //    signable until voided or its link expires.

      // 4) email the new sign link (skipped while carrier sends are disabled,
      //    or when the caller sends the carrier copy itself)
      if (options?.send !== false && CARRIER_SEND_ENABLED) {
        const send = await callStaffFunction<{ error?: string; recipient?: string }>('send-ratecon-email', { ratecon_id: draftId })
        if (send.ok) {
          toast.success(`Rev ${nextRevision} issued and emailed — Rev ${source.revision} stays ACTIVE.`)
        } else {
          toast.error(`Rev ${nextRevision} is issued, but the email failed: ${send.data.error ?? `HTTP ${send.status}`}. Resend it from RateCon History.`)
        }
      } else {
        toast.success(`Rev ${nextRevision} issued — Rev ${source.revision} stays ACTIVE. Carrier sends are disabled, so email the new sign link from RateCon History once approved.`)
      }
      setReviseDraft(null)
      if (options?.send === false) return draftId
      navigate('/admin/ratecons')
      return draftId
    } catch (err) {
      toast.error(`Edit & Resend failed: ${err instanceof Error ? err.message : String(err)}`)
      return null
    }
  }

  /**
   * Persistence shared by “Save Draft” and “Generate & Send RateCon”.
   * Returns the row that the PDF/email step should act on, or null on failure.
   */
  const persistDraft = async (): Promise<{ id: string; revision: number; alreadyIssued: boolean } | null> => {
    if (!supabase || !user) return null
    // Optional owner action: save the edited legal sections as a NEW version
    // of the shared template, so this RateCon pins the version it renders from.
    let templateVersionForSave = template?.version ?? 1
    let dropLegalOverrides = false
    if (updateTemplateToo && isOwner && template && legalDirty) {
      const bump = await bumpTemplateVersion()
      if ('error' in bump) {
        toast.error(bump.error)
        return null
      }
      if (bump.bumped) {
        templateVersionForSave = bump.version
        dropLegalOverrides = true
        setTemplate({ ...template, version: bump.version, body_html: bump.bodyHtml })
        setUpdateTemplateToo(false)
        toast.success(`Shared template updated — v${bump.version} is now active for future RateCons.`)
      }
    }
    const { snapshot, errors } = buildAndValidate({ dropLegalOverrides })
    setFormErrors(errors)
    if (errors.length > 0) {
      toast.error(errors[0])
      return null
    }

    // Editing an already-issued RateCon → issue Rev N+1 (the caller decides
    // whether the carrier copy goes out from here or from reviseAndIssue).
    if (savedId && savedStatus && savedStatus.status !== 'draft') {
      if (savedStatus.status !== 'issued') {
        toast.error(`This RateCon is ${savedStatus.status} — it is frozen and cannot be revised.`)
        return null
      }
      const nextId = await reviseAndIssue(
        { revision: savedStatus.revision, templateVersion: templateVersionForSave },
        snapshot,
        { send: false },
      )
      if (!nextId) return null
      return { id: nextId, revision: savedStatus.revision + 1, alreadyIssued: true }
    }

    if (savedId) {
      const { error } = await supabase
        .from('ratecons')
        .update({
          pro_number: form.proNumber.trim() || null,
          template_version: templateVersionForSave,
          field_snapshot: snapshot,
        })
        .eq('id', savedId)
      if (error) {
        toast.error(`Could not update the draft: ${error.message}`)
        return null
      }
      return { id: savedId, revision: savedStatus?.revision ?? 1, alreadyIssued: false }
    }

    const { data, error } = await supabase
      .from('ratecons')
      .insert({
        load_id: linkedLoad?.id ?? null,
        carrier_id: linkedCarrierId,
        pro_number: form.proNumber.trim() || null,
        template_version: templateVersionForSave,
        field_snapshot: snapshot,
        status: 'draft',
        created_by: user.id,
      })
      .select('id, revision')
      .single()
    if (error) {
      toast.error(`Could not save the draft: ${error.message}`)
      return null
    }
    const row = data as { id: string; revision: number }
    setSavedId(row.id)
    setSavedStatus({ revision: row.revision, status: 'draft', templateVersion: templateVersionForSave })
    return { id: row.id, revision: row.revision, alreadyIssued: false }
  }

  const saveDraft = async () => {
    if (!supabase || !user) return
    setSaving(true)
    try {
      const persisted = await persistDraft()
      if (!persisted) return
      if (persisted.alreadyIssued) {
        toast.success(`Rev ${persisted.revision} issued — Rev ${persisted.revision - 1} stays ACTIVE.`)
        navigate('/admin/ratecons')
        return
      }
      toast.success(`Draft saved — Rev ${persisted.revision}`)
      navigate(`/admin/ratecons/new?ratecon_id=${persisted.id}`, { replace: true })
    } finally {
      setSaving(false)
    }
  }

  /**
   * ONE action for the whole document: generate the PDF, record it in RateCon
   * History as an issued RateCon, then email the exact PDF + sign link to the
   * carrier (client) AND to the signed-in staff member's own inbox.
   */
  const generateAndSend = async () => {
    if (!supabase || !user) return
    setSaving(true)
    try {
      const persisted = await persistDraft()
      if (!persisted) return

      // 1) render + store the PDF, flip the row to issued (History row)
      if (!persisted.alreadyIssued) {
        const issue = await callStaffFunction<{ error?: string; path?: string }>('generate-ratecon-pdf', {
          ratecon_id: persisted.id,
        })
        if (!issue.ok) {
          toast.error(
            `The RateCon is saved as a draft (Rev ${persisted.revision}) but the PDF could not be generated: ` +
              `${issue.data.error ?? `HTTP ${issue.status}`}. Fix the problem and click Generate & Send again.`,
          )
          return
        }
      }

      // 2) carrier (client) copy
      let carrierNote = 'Carrier copy was NOT emailed — carrier sends are disabled.'
      const carrierEmail = form.carrierEmail.trim()
      if (CARRIER_SEND_ENABLED) {
        if (!carrierEmail) {
          carrierNote = 'Carrier copy was NOT emailed — add the carrier email address first.'
        } else {
          const send = await callStaffFunction<{ error?: string; recipient?: string; missing_secret?: boolean; kind?: string }>(
            'send-ratecon-email',
            { ratecon_id: persisted.id },
          )
          if (send.ok) {
            carrierNote = `Emailed to the carrier (${send.data.recipient ?? carrierEmail}).`
          } else {
            const detail = send.data.error ?? `HTTP ${send.status}`
            carrierNote = send.data.missing_secret
              ? 'Carrier copy failed — SMTP is not configured on the server (see /admin/jobs).'
              : `Carrier copy failed: ${detail} (retry from RateCon History).`
          }
        }
      }

      // 3) my own copy — the carrier send already BCCs the single company copy
      //    into the onboarding mailbox, so no second "test" email here (that is
      //    what used to land twice).
      const selfNote = 'Your copy goes to the onboarding mailbox.'

      toast.success(`RateCon Rev ${persisted.revision} generated and saved to RateCon History.`, {
        description: `${carrierNote} ${selfNote}`,
        duration: 9000,
      })
      navigate('/admin/ratecons')
    } catch (err) {
      toast.error(`Generate & Send failed: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setSaving(false)
    }
  }

  const removeStop = (key: string) =>
    setStops((prev) => (prev.length <= 1 ? prev : prev.filter((stop) => stop.key !== key)))

  const addStop = () => setStops((prev) => [...prev, newStop(`Route ${prev.length + 1}`)])

  // ── Render ─────────────────────────────────────────────────────────────────
  if (!isSupabaseConfigured) {
    return (
      <div role="alert" className="rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
        Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
        <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
      </div>
    )
  }

  if (loadingPrefill) {
    return (
      <AdminCard className="p-8">
        <div className="flex items-center justify-center gap-3 text-sm font-semibold text-body">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading…
        </div>
      </AdminCard>
    )
  }

  if (loadNotFound) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-danger-line/80 bg-danger-soft px-6 py-5">
        <p className="text-[13px] font-semibold text-danger-ink">Load not found — the link may be stale.</p>
        <button
          type="button"
          onClick={() => navigate('/admin/ratecons/new', { replace: true })}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-danger-line px-4 text-[10px] font-bold uppercase tracking-widest text-danger-ink hover:bg-danger-soft"
        >
          Start a standalone RateCon
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<FileText className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Rate Confirmation" />
        <Link
          to={linkedLoad ? `/admin/loads/${linkedLoad.id}/edit` : '/admin/ratecons'}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/30 hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {linkedLoad ? 'Back to load' : 'RateCon history'}
        </Link>
      </div>

      {/* Context banner */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-ink/[0.08] bg-white px-4 py-2.5 text-[11px] font-medium text-body">
        <span className="inline-flex items-center gap-1.5">
          <Truck className="h-3.5 w-3.5" aria-hidden="true" />
          {linkedLoad ? (
            <>Linked to load <Link className="font-bold text-ink underline" to={`/admin/loads/${linkedLoad.id}/edit`}>#{linkedLoad.tracking_id}</Link></>
          ) : (
            'Standalone RateCon'
          )}
        </span>
        {savedId && savedStatus && (
          <span className="inline-flex items-center gap-1.5 text-body">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Rev {savedStatus.revision} · {savedStatus.status} · saved against template v{savedStatus.templateVersion}
          </span>
        )}
        {!savedId && (
          <span className="inline-flex items-center gap-1.5 text-muted">
            <Info className="h-3.5 w-3.5" aria-hidden="true" /> Unsaved draft
          </span>
        )}
      </div>

      {/* Revise-mode callout — shown when editing an issued RateCon */}
      {reviseMode && savedStatus && (
        <div role="alert" className="mb-4 flex flex-wrap items-start gap-3 rounded-2xl border border-warning-line/80 bg-warning-soft px-5 py-4">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning-ink" aria-hidden="true" />
          <p className="text-[11px] font-medium leading-5 text-warning-ink">
            <span className="font-extrabold uppercase">Editing Rev {savedStatus.revision} — issued.</span>{' '}
            Saving issues <span className="font-bold">Rev {savedStatus.revision + 1}</span>: it renders a new PDF.
            Rev {savedStatus.revision} <span className="font-bold">stays ACTIVE</span> — the carrier’s current sign
            link keeps working until it expires or you void the revision, and{' '}
            {CARRIER_SEND_ENABLED
              ? 'emails the carrier a fresh sign link'
              : 'prepares a fresh sign link — carrier sends are currently disabled, so email it from RateCon History once approved'}
            .
          </p>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void generateAndSend()
        }}
        className="flex flex-col gap-5"
      >
        {/* ── HEADER ─────────────────────────────────────────────────────── */}
        <AdminCard className="px-6 py-5">
          <h2 className="mb-4 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
            <span className="text-muted">H</span> Header
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="PRO #" htmlFor="pro_number">
              <TextInput id="pro_number" value={form.proNumber} onChange={(e) => set('proNumber', e.target.value)} placeholder="PRO-00000" autoComplete="off" />
            </Field>
            <Field label="Days of Lanes" htmlFor="days_of_lanes">
              <TextInput id="days_of_lanes" inputMode="numeric" value={form.daysOfLanes} onChange={(e) => set('daysOfLanes', e.target.value)} placeholder="e.g. 23" autoComplete="off" />
            </Field>
            <Field label="Lane / Load title" htmlFor="lane_title" className="sm:col-span-2">
              <TextInput id="lane_title" value={form.laneTitle} onChange={(e) => set('laneTitle', e.target.value)} placeholder="60 Days Dedicated Lane" autoComplete="off" />
            </Field>
          </div>
        </AdminCard>

        {/* ── FROM (company contact) ──────────────────────────────────────── */}
        <AdminCard className="px-6 py-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">From (company contact)</h2>
            {companyLocked && (
              <Link to="/admin/company" className="inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-muted transition hover:text-ink">
                <Lock className="h-3 w-3" aria-hidden="true" /> Filled from Company settings — edit there
              </Link>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Dispatcher name" htmlFor="from_name">
              <TextInput id="from_name" value={form.fromName} onChange={(e) => set('fromName', e.target.value)} readOnly={companyLocked} className={companyLocked ? 'opacity-70' : undefined} autoComplete="organization" />
            </Field>
            <Field label="Phone" htmlFor="from_phone">
              <TextInput id="from_phone" value={form.fromPhone} onChange={(e) => set('fromPhone', e.target.value)} readOnly={companyLocked} className={companyLocked ? 'opacity-70' : undefined} autoComplete="tel" />
            </Field>
            <Field label="Email" htmlFor="from_email">
              <TextInput id="from_email" type="email" value={form.fromEmail} onChange={(e) => set('fromEmail', e.target.value)} readOnly={companyLocked} className={companyLocked ? 'opacity-70' : undefined} autoComplete="email" />
            </Field>
          </div>
        </AdminCard>

        {/* ── CARRIER INFORMATION ─────────────────────────────────────────── */}
        <AdminCard className="px-6 py-5">
          <h2 className="mb-4 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">Carrier Information</h2>
          <div className="relative mb-4">
            <label htmlFor="carrier_picker" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
              Find carrier from the dashboard
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                id="carrier_picker"
                value={carrierQuery}
                onChange={(e) => {
                  setCarrierQuery(e.target.value)
                  setCarrierPickerOpen(true)
                }}
                onFocus={() => setCarrierPickerOpen(true)}
                onBlur={(e) => {
                  if (!e.currentTarget.parentElement?.parentElement?.contains(e.relatedTarget as Node | null)) {
                    setCarrierPickerOpen(false)
                  }
                }}
                placeholder="Search name, MC # or DOT # — fields stay empty until you pick…"
                autoComplete="off"
                className="h-11 w-full rounded-xl border border-ink/[0.08] bg-surface pl-10 pr-3 text-[13px] font-medium text-ink outline-none transition placeholder:text-muted focus:border-ink/25 focus:bg-white focus:ring-2 focus:ring-ink/50"
              />
            </div>
            {carrierPickerOpen && (carrierSearching || carrierResults.length > 0) && (
              <ul
                role="listbox"
                aria-label="Carrier results"
                className="absolute z-20 mt-1.5 max-h-72 w-full overflow-auto rounded-xl border border-ink/10 bg-white py-1.5 shadow-[0_18px_50px_-20px_rgba(15,23,42,0.45)]"
              >
                {carrierSearching && (
                  <li className="flex items-center gap-2 px-4 py-2 text-[11px] font-semibold text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Searching…
                  </li>
                )}
                {carrierResults.map((carrier) => (
                  <li key={carrier.id} role="option" aria-selected="false">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pickCarrier(carrier)}
                      className="flex w-full flex-col gap-0.5 px-4 py-2 text-left transition hover:bg-surface-pale"
                    >
                      <span className="text-[12px] font-bold text-ink">{carrier.legal_name}</span>
                      <span className="text-[10px] font-medium text-body">
                        {carrier.mc_number ? `MC ${carrier.mc_number}` : 'No MC'} · {carrier.dot_number ? `DOT ${carrier.dot_number}` : 'No DOT'}{carrier.phone ? ` · ${carrier.phone}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1.5 text-[9px] font-semibold uppercase tracking-widest text-muted">
              Fills Carrier Name, MC #, Phone and DOT # from the carriers table — driver, truck and trailer stay empty until dispatched.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Carrier Name" htmlFor="carrier_name" className="sm:col-span-2">
              <TextInput id="carrier_name" value={form.carrierName} onChange={(e) => set('carrierName', e.target.value)} placeholder="BT12 TRUCKING LLC" autoComplete="organization" />
            </Field>
            <Field label="MC #" htmlFor="carrier_mc">
              <TextInput id="carrier_mc" value={form.carrierMc} onChange={(e) => set('carrierMc', e.target.value)} placeholder="1143014" autoComplete="off" />
            </Field>
            <Field label="Phone" htmlFor="carrier_phone">
              <TextInput id="carrier_phone" value={form.carrierPhone} onChange={(e) => set('carrierPhone', e.target.value)} placeholder="(210) 371-0131" autoComplete="tel" />
            </Field>
            <Field label="DOT #" htmlFor="carrier_dot">
              <TextInput id="carrier_dot" value={form.carrierDot} onChange={(e) => set('carrierDot', e.target.value)} placeholder="3481883" autoComplete="off" />
            </Field>
            <Field label="Driver Name" htmlFor="driver_name">
              <TextInput id="driver_name" value={form.carrierDriverName} onChange={(e) => set('carrierDriverName', e.target.value)} placeholder="DRIVER NAME" autoComplete="name" />
            </Field>
            <Field label="Driver Cell #" htmlFor="driver_cell">
              <TextInput id="driver_cell" value={form.carrierDriverCell} onChange={(e) => set('carrierDriverCell', e.target.value)} placeholder="(210) 331-6806" autoComplete="tel" />
            </Field>
            <Field label="Truck #" htmlFor="truck">
              <TextInput id="truck" value={form.carrierTruck} onChange={(e) => set('carrierTruck', e.target.value)} placeholder="021" autoComplete="off" />
            </Field>
            <Field label="Trailer #" htmlFor="trailer">
              <TextInput id="trailer" value={form.carrierTrailer} onChange={(e) => set('carrierTrailer', e.target.value)} placeholder="—" autoComplete="off" />
            </Field>
            <Field label="Carrier email (RateCon is sent here)" htmlFor="carrier_email" className="sm:col-span-2">
              <TextInput id="carrier_email" type="email" value={form.carrierEmail} onChange={(e) => set('carrierEmail', e.target.value)} placeholder="dispatch@carrier.com" autoComplete="email" />
            </Field>
          </div>
        </AdminCard>

        {/* ── LOAD DETAILS ────────────────────────────────────────────────── */}
        <AdminCard className="px-6 py-5">
          <h2 className="mb-4 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">Load Details</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Miles" htmlFor="miles">
              <TextInput id="miles" inputMode="numeric" value={form.miles} onChange={(e) => set('miles', e.target.value)} placeholder="127" autoComplete="off" />
            </Field>
            <Field label="Size & Type" htmlFor="size_type">
              <TextInput id="size_type" value={form.sizeType} onChange={(e) => set('sizeType', e.target.value)} placeholder="26 box truck" autoComplete="off" />
            </Field>
            <Field label="Pieces" htmlFor="pieces">
              <TextInput id="pieces" inputMode="numeric" value={form.pieces} onChange={(e) => set('pieces', e.target.value)} placeholder="2" autoComplete="off" />
            </Field>
            <Field label="Weight (lbs)" htmlFor="weight_lbs">
              <TextInput id="weight_lbs" inputMode="numeric" value={form.weightLbs} onChange={(e) => set('weightLbs', e.target.value)} placeholder="7000" autoComplete="off" />
            </Field>
            <Field label="Description" htmlFor="description">
              <TextInput id="description" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="FREIGHT" autoComplete="off" />
            </Field>
            <Field label="Hot Load" htmlFor="hot_load">
              <SelectInput id="hot_load" value={form.hotLoad} onChange={(e) => set('hotLoad', e.target.value)}>
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </SelectInput>
            </Field>
            <Field label="Line Haul Rate (USD)" htmlFor="line_haul_rate">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-bold text-muted">$</span>
                <TextInput id="line_haul_rate" inputMode="decimal" className="pl-7 tabular-nums" value={form.lineHaulRate} onChange={(e) => set('lineHaulRate', e.target.value)} placeholder="1200.00" autoComplete="off" />
              </div>
            </Field>
            <Field label="Total Rate (USD)" htmlFor="total_rate" className="sm:col-span-2 lg:col-span-1">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-bold text-muted">$</span>
                <TextInput id="total_rate" inputMode="decimal" className="pl-7 tabular-nums" value={form.totalRate} onChange={(e) => set('totalRate', e.target.value)} placeholder="1850.00" autoComplete="off" />
              </div>
            </Field>
          </div>
        </AdminCard>

        {/* ── STOPS ───────────────────────────────────────────────────────── */}
        <AdminCard className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-6 py-4">
            <h2 className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">Stops</h2>
            <button
              type="button"
              onClick={addStop}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ink/[0.12] px-3 text-[9px] font-extrabold uppercase tracking-[0.18em] text-body transition hover:border-ink/30 hover:text-ink"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add stop
            </button>
          </div>
          <div className="flex flex-col divide-y divide-ink/[0.05]">
            {stops.map((stop, index) => {
              const stopError = stopErrors[stop.key]
              return (
                <div key={stop.key} className="px-6 py-5">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-ink/10 bg-ink/[0.03] text-[9px] text-body">{index + 1}</span>
                      {stop.label || `Stop ${index + 1}`}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeStop(stop.key)}
                      disabled={stops.length <= 1}
                      aria-label="Remove stop"
                      title="Remove stop"
                      className="rounded-lg p-1.5 text-muted transition hover:bg-danger-soft hover:text-danger-ink disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Stop label" htmlFor={`stop_${index}_label`} className="sm:col-span-2">
                      <TextInput id={`stop_${index}_label`} value={stop.label} onChange={(e) => setStop(stop.key, { label: e.target.value })} placeholder="Outbound Route" autoComplete="off" />
                    </Field>
                    <Field label="Pickup Address" htmlFor={`stop_${index}_pickup`} className="sm:col-span-2">
                      <TextInput id={`stop_${index}_pickup`} value={stop.pickup_address} onChange={(e) => setStop(stop.key, { pickup_address: e.target.value })} placeholder="AVP4 — 360 RESEARCH DRIVE, PITTSTON PA 18640" autoComplete="street-address" />
                    </Field>
                    <Field label="Delivery Address" htmlFor={`stop_${index}_delivery`} className="sm:col-span-2">
                      <TextInput id={`stop_${index}_delivery`} value={stop.delivery_address} onChange={(e) => setStop(stop.key, { delivery_address: e.target.value })} placeholder="360 RESEARCH DRIVE, PITTSTON PA 18640" autoComplete="street-address" />
                    </Field>
                    <Field label="Appointment date" htmlFor={`stop_${index}_appt_date`}>
                      <TextInput
                        id={`stop_${index}_appt_date`}
                        type="date"
                        aria-invalid={Boolean(stopError)}
                        className={cn(stopError && 'border-danger-line ring-2 ring-danger-line')}
                        value={stop.appointment_date}
                        onChange={(e) => setStop(stop.key, { appointment_date: e.target.value })}
                      />
                    </Field>
                    <Field label="Appointment time" htmlFor={`stop_${index}_appt_time`}>
                      <TextInput
                        id={`stop_${index}_appt_time`}
                        type="time"
                        aria-invalid={Boolean(stopError)}
                        className={cn(stopError && 'border-danger-line ring-2 ring-danger-line')}
                        value={stop.appointment_time}
                        onChange={(e) => setStop(stop.key, { appointment_time: e.target.value })}
                      />
                    </Field>
                    <Field label="Time zone" htmlFor={`stop_${index}_appt_tz`}>
                      <SelectInput id={`stop_${index}_appt_tz`} value={stop.appointment_tz} onChange={(e) => setStop(stop.key, { appointment_tz: e.target.value })}>
                        {APPOINTMENT_TIMEZONES.map((tz) => (
                          <option key={tz.value} value={tz.value}>{tz.label}</option>
                        ))}
                      </SelectInput>
                    </Field>
                    <Field label="Hours" htmlFor={`stop_${index}_hours`}>
                      <TextInput id={`stop_${index}_hours`} value={stop.hours} onChange={(e) => setStop(stop.key, { hours: e.target.value })} placeholder="0800-1100" autoComplete="off" />
                    </Field>
                    <Field label="Contact (phone)" htmlFor={`stop_${index}_contact`}>
                      <TextInput id={`stop_${index}_contact`} value={stop.contact_phone} onChange={(e) => setStop(stop.key, { contact_phone: e.target.value })} placeholder="CHEMY FULFILLMENT — (555) 000-0000" autoComplete="tel" />
                    </Field>
                    <Field label="Pieces" htmlFor={`stop_${index}_pieces`}>
                      <TextInput id={`stop_${index}_pieces`} inputMode="numeric" value={stop.pieces} onChange={(e) => setStop(stop.key, { pieces: e.target.value })} placeholder="2" autoComplete="off" />
                    </Field>
                    <Field label="Weight" htmlFor={`stop_${index}_weight`}>
                      <TextInput id={`stop_${index}_weight`} inputMode="numeric" value={stop.weight_lbs} onChange={(e) => setStop(stop.key, { weight_lbs: e.target.value })} placeholder="7000" autoComplete="off" />
                    </Field>
                  </div>
                  {stopError && (
                    <p role="alert" className="mt-3 rounded-lg border border-danger-line/70 bg-danger-soft px-3 py-2 text-[10px] font-semibold text-danger-ink">
                      {stopError}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </AdminCard>

        {/* ── DISPATCH NOTES ─────────────────────────────────────────────── */}
        <AdminCard className="px-6 py-5">
          <h2 className="mb-4 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">Dispatch Notes</h2>
          <TextArea id="dispatch_notes" rows={3} value={form.dispatchNotes} onChange={(e) => set('dispatchNotes', e.target.value)} placeholder="MacroPoint tracking required for duration of THIS SHIPMENT…" aria-label="Dispatch notes" />
        </AdminCard>

        {/* ── LEGAL TEXT (editable per document; optional shared-template bump) ── */}
        <AdminCard className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.06] px-6 py-4">
            <div className="flex items-center gap-2">
              <PenLine className="h-4 w-4 text-body" aria-hidden="true" />
              <h2 className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
                RateCon Legal Text{template && <span className="ml-2 font-mono normal-case tracking-normal text-muted">template v{template.version}</span>}
              </h2>
            </div>
            {isOwner && (
              <Link to="/admin/templates" className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:text-ink">
                Template Library →
              </Link>
            )}
          </div>
          <div className="px-6 py-4">
            {!templateChecked || !template || !legalText ? (
              <p role="alert" className="rounded-xl border border-warning-line/70 bg-warning-soft px-4 py-4 text-[11px] font-medium leading-5 text-warning-ink">
                {!templateChecked
                  ? 'Loading the RateCon template…'
                  : !template
                    ? 'No active “Rate Confirmation” template. An owner must create it in the Template Library before RateCons can be saved.'
                    : 'Loading the legal text…'}
              </p>
            ) : (
              <div className="space-y-4">
                <p className="text-[10px] leading-5 text-body">
                  The written sections are editable for <span className="font-bold text-ink">this RateCon</span> — edits are frozen into the
                  PDF when it is issued. Clear a section to remove it from this document only. HTML is used (same as the template).
                </p>
                {missingBlocks.length > 0 && (
                  <p role="alert" className="rounded-xl border border-warning-line/70 bg-warning-soft px-4 py-3 text-[10px] font-medium leading-5 text-warning-ink">
                    The shared template is missing sentinel blocks: {missingBlocks.map((key) => key.replace(/_/g, ' ')).join(', ')}. Type the
                    text here — it still applies to this RateCon (and a cleared section stays cleared).
                  </p>
                )}
                {RATE_CON_BLOCK_KEYS.map((key) => (
                  <div key={key}>
                    <label htmlFor={`legal-${key}`} className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.2em] text-body">
                      {RATE_CON_BLOCK_LABELS[key]}
                    </label>
                    <TextArea
                      id={`legal-${key}`}
                      rows={key === 'master_agreement_supplement' ? 12 : 5}
                      value={legalText[key] ?? ''}
                      onChange={(e) => setLegalText((prev) => (prev ? { ...prev, [key]: e.target.value } : prev))}
                      aria-label={RATE_CON_BLOCK_LABELS[key]}
                      spellCheck={false}
                      className="font-mono text-[10px] leading-5"
                    />
                  </div>
                ))}
                {isOwner && legalDirty && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-ink/[0.08] bg-ink/[0.03] px-4 py-3 text-[11px] font-medium leading-5 text-ink transition hover:border-ink/20">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-black"
                      checked={updateTemplateToo}
                      onChange={(e) => setUpdateTemplateToo(e.target.checked)}
                    />
                    <span>
                      Also update the shared template — save these changes as{' '}
                      <strong>template v{template.version + 1}</strong> (new version; history is never overwritten). This RateCon will render from the
                      new version, and all future RateCons will start with this text.
                    </span>
                  </label>
                )}
                <iframe title="RateCon legal text preview" sandbox="" srcDoc={legalDoc} className="h-[420px] w-full rounded-xl border border-ink/[0.08] bg-surface" />
              </div>
            )}
          </div>
        </AdminCard>

        {/* ── SIGNATURES ─────────────────────────────────────────────────── */}
        <AdminCard className="px-6 py-5">
          <h2 className="mb-4 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
            <PenLine className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" /> Signatures
          </h2>
          <div aria-hidden="true" className="mb-4 border-t border-dashed border-ink/20" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Broker address (printed on the PDF)" htmlFor="company_address" className="sm:col-span-2">
              <TextInput id="company_address" value={form.companyAddress} onChange={(e) => set('companyAddress', e.target.value)} placeholder={COMPANY_ADDRESS} autoComplete="off" />
            </Field>
            <Field label="Carrier signature" htmlFor="carrier_signature">
              <TextInput id="carrier_signature" value={form.carrierSignature} onChange={(e) => set('carrierSignature', e.target.value)} placeholder="Enter carrier signature" autoComplete="off" />
            </Field>
            <Field label="Signature date" htmlFor="signature_date">
              <TextInput id="signature_date" type="date" value={form.signatureDate} onChange={(e) => set('signatureDate', e.target.value)} />
            </Field>
          </div>
        </AdminCard>

        {/* ── Validation summary ─────────────────────────────────────────── */}
        {formErrors.length > 0 && (
          <div role="alert" className="rounded-2xl border border-danger-line/80 bg-danger-soft px-5 py-4">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-danger-ink">Fix before saving</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] font-medium text-danger-ink">
              {formErrors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}

        {/* ── Action bar ─────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3 border-t border-ink/[0.08] pt-4 pb-10 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[9px] font-medium uppercase leading-4 tracking-[0.18em] text-muted">
            {reviseMode && savedStatus
              ? `Issues Rev ${savedStatus.revision + 1}, saves it to History, and emails it to you and the carrier — Rev ${savedStatus.revision} stays ACTIVE`
              : 'Generates the PDF, saves it to RateCon History, and emails it to you and the carrier'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving || !isStaff}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-ink px-6 text-[10px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              {saving ? 'Generating…' : 'Generate & Send RateCon'}
            </button>
            <button
              type="button"
              onClick={() => void saveDraft()}
              disabled={saving || !isStaff}
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-ink/[0.15] px-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-ink transition hover:border-ink/30 hover:bg-ink/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" /> Save Draft
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
