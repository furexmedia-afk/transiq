import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Building2,
  CalendarClock,
  ChevronLeft,
  Download,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UploadCloud,
  User,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { formatDateISO, formatDateLong, formatMoney } from '@/lib/adminFormat'
import { AgreementPanel } from '@/components/admin/AgreementPanel'
import { insuranceStatus } from '@/lib/insurance'
import {
  CARRIER_DOC_ACCEPT,
  CARRIER_DOC_LABELS,
  CARRIER_DOC_TYPES,
  validateCarrierDocFile,
} from '@/lib/carrierDocs'
import type { DocumentType, LoadStatus } from '@/lib/database.types'
import {
  AdminCard,
  Field,
  PageTitle,
  Pill,
  SelectInput,
  loadStatusTone,
} from '@/components/admin/ui'
import { cn } from '@/lib/utils'

interface CarrierRow {
  id: string
  legal_name: string
  mc_number: string | null
  dot_number: string | null
  address: string | null
  phone: string | null
  email: string | null
  contact_name: string | null
  insurance_expiry: string | null
  created_at: string | null
}
interface EquipmentRow { id: string; truck_number: string | null; trailer_number: string | null; equipment_type: string | null }
interface DriverRow { id: string; name: string; phone: string | null; license_info: string | null }
interface LoadRow {
  id: string
  tracking_id: string
  pro_number: string | null
  status: LoadStatus
  start_date: string | null
  round_trip_rate_cents: number
  created_at: string
}
interface CarrierDocumentRow {
  id: string
  doc_type: DocumentType
  version: number
  storage_path: string
  review_status: string
  created_at: string | null
}

export default function CarrierDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { roles, user } = useAuth()
  const canWrite = roles.some((role) => role === 'owner' || role === 'dispatch')

  const [carrier, setCarrier] = useState<CarrierRow | null>(null)
  const [equipment, setEquipment] = useState<EquipmentRow[]>([])
  const [drivers, setDrivers] = useState<DriverRow[]>([])
  const [loads, setLoads] = useState<LoadRow[]>([])
  const [loadCount, setLoadCount] = useState(0)
  const [documents, setDocuments] = useState<CarrierDocumentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [fatalError, setFatalError] = useState<string | null>(null)

  const [docType, setDocType] = useState<DocumentType>('w9')
  const [docFile, setDocFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [docBusy, setDocBusy] = useState<string | null>(null)

  const refreshDocuments = useCallback(async (carrierId: string) => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('documents')
      .select('id, doc_type, version, storage_path, review_status, created_at')
      .eq('carrier_id', carrierId)
      .is('load_id', null)
      .order('doc_type')
      .order('version', { ascending: false })
    if (error) {
      toast.error(`Could not load carrier documents: ${error.message}`)
      return
    }
    setDocuments((data ?? []) as CarrierDocumentRow[])
  }, [])

  useEffect(() => {
    if (!supabase || !id) {
      setLoading(false)
      return
    }
    let cancelled = false
    void (async () => {
      const [carrierRes, equipmentRes, driversRes, loadsRes, loadsCountRes] = await Promise.all([
        supabase.from('carriers').select('*').eq('id', id).single(),
        supabase.from('equipment').select('id, truck_number, trailer_number, equipment_type').eq('carrier_id', id),
        supabase.from('drivers').select('id, name, phone, license_info').eq('carrier_id', id).order('name'),
        supabase
          .from('loads')
          .select('id, tracking_id, pro_number, status, start_date, round_trip_rate_cents, created_at')
          .eq('carrier_id', id)
          .order('created_at', { ascending: false })
          .limit(8),
        supabase.from('loads').select('id', { count: 'exact', head: true }).eq('carrier_id', id),
      ])
      if (cancelled) return
      if (carrierRes.error || !carrierRes.data) {
        const message = carrierRes.error?.message ?? 'Carrier not found.'
        setFatalError(message)
        toast.error(message)
        setLoading(false)
        return
      }
      setCarrier(carrierRes.data as CarrierRow)
      setEquipment((equipmentRes.data ?? []) as EquipmentRow[])
      setDrivers((driversRes.data ?? []) as DriverRow[])
      setLoads((loadsRes.data ?? []) as LoadRow[])
      setLoadCount(loadsCountRes.count ?? 0)
      setLoading(false)
      void refreshDocuments(id)
    })()
    return () => {
      cancelled = true
    }
  }, [id, refreshDocuments])

  const insurance = useMemo(() => insuranceStatus(carrier?.insurance_expiry ?? null), [carrier?.insurance_expiry])

  const handleDocSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!file) return
    const problem = validateCarrierDocFile(file)
    if (problem) {
      toast.error(problem)
      return
    }
    setDocFile(file)
  }

  const uploadDocument = async () => {
    if (!supabase || !carrier || !docFile) {
      if (!docFile) toast.error('Pick a file to upload.')
      return
    }
    setUploading(true)
    const safeName = docFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `carrier/${carrier.id}/${docType}/${Date.now()}-${safeName}`
    const { error: uploadError } = await supabase.storage.from('documents').upload(path, docFile, {
      upsert: false,
      contentType: docFile.type || 'application/octet-stream',
    })
    if (uploadError) {
      toast.error(`Upload failed: ${uploadError.message}`)
      setUploading(false)
      return
    }
    const { data: existing } = await supabase
      .from('documents')
      .select('version')
      .eq('carrier_id', carrier.id)
      .is('load_id', null)
      .eq('doc_type', docType)
      .order('version', { ascending: false })
      .limit(1)
    const nextVersion = ((existing?.[0]?.version as number | undefined) ?? 0) + 1
    const { error: docError } = await supabase.from('documents').insert({
      carrier_id: carrier.id,
      load_id: null,
      doc_type: docType,
      version: nextVersion,
      storage_path: path,
      uploaded_by: user?.id ?? null,
    })
    setUploading(false)
    if (docError) {
      toast.error(`File uploaded but registering it failed: ${docError.message} (file at ${path})`)
      return
    }
    toast.success(`${CARRIER_DOC_LABELS[docType]} v${nextVersion} stored — previous versions kept`)
    setDocFile(null)
    void refreshDocuments(carrier.id)
  }

  const openDocument = async (doc: CarrierDocumentRow) => {
    if (!supabase) return
    setDocBusy(doc.id)
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(doc.storage_path, 120)
    setDocBusy(null)
    if (error || !data?.signedUrl) {
      toast.error(`Could not open the file: ${error?.message ?? 'unknown error'}`)
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  const latestVersionByType = useMemo(() => {
    const map = new Map<string, number>()
    for (const doc of documents) {
      const best = map.get(doc.doc_type)
      if (best === undefined || doc.version > best) map.set(doc.doc_type, doc.version)
    }
    return map
  }, [documents])

  if (!isSupabaseConfigured) {
    return (
      <div role="alert" className="rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
        Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
        <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
      </div>
    )
  }

  if (loading) {
    return (
      <AdminCard className="p-8">
        <div className="flex items-center justify-center gap-3 text-sm font-semibold text-body">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading carrier…
        </div>
      </AdminCard>
    )
  }
  if (fatalError || !carrier) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-danger-line/80 bg-danger-soft px-6 py-5">
        <p className="text-[13px] font-semibold text-danger-ink">{fatalError ?? 'Carrier not found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/admin/carriers')}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-danger-line px-4 text-[10px] font-bold uppercase tracking-widest text-danger-ink hover:bg-danger-soft"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Back to Carriers
        </button>
      </div>
    )
  }

  const insuranceBanner =
    insurance.state === 'expired'
      ? { tone: 'red' as const, icon: ShieldAlert, text: `Insurance expired ${formatDateLong(carrier.insurance_expiry)} — ${insurance.label.toLowerCase()}. Request an updated certificate.` }
      : insurance.state === 'expiring'
        ? { tone: 'amber' as const, icon: ShieldAlert, text: `Insurance expires ${formatDateLong(carrier.insurance_expiry)} — ${insurance.label.toLowerCase()}. Request an updated certificate before dispatching.` }
        : insurance.state === 'ok'
          ? { tone: 'green' as const, icon: ShieldCheck, text: `Insurance valid until ${formatDateLong(carrier.insurance_expiry)} (${insurance.label.toLowerCase()}).` }
          : { tone: 'gray' as const, icon: ShieldAlert, text: 'No insurance expiry on file.' }
  const InsuranceIcon = insuranceBanner.icon

  return (
    <div className="mx-auto max-w-6xl">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<Building2 className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title={carrier.legal_name} />
        <div className="flex items-center gap-2">
          <Link
            to="/admin/carriers"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/30 hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Carriers
          </Link>
          {canWrite && (
            <Link
              to={`/admin/carriers/${carrier.id}/edit`}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
            </Link>
          )}
        </div>
      </div>

      {/* Insurance banner */}
      <div
        role={insurance.state === 'ok' ? 'status' : 'alert'}
        className={cn(
          'mb-5 flex items-start gap-3 rounded-2xl border px-5 py-4',
          insuranceBanner.tone === 'red' && 'border-danger-line/80 bg-danger-soft',
          insuranceBanner.tone === 'amber' && 'border-warning-line/80 bg-warning-soft',
          insuranceBanner.tone === 'green' && 'border-success-line/70 bg-success-soft',
          insuranceBanner.tone === 'gray' && 'border-ink/[0.08] bg-ink/[0.03]',
        )}
      >
        <InsuranceIcon
          className={cn(
            'mt-0.5 h-5 w-5 shrink-0',
            insuranceBanner.tone === 'red' && 'text-danger-ink',
            insuranceBanner.tone === 'amber' && 'text-warning-ink',
            insuranceBanner.tone === 'green' && 'text-success-ink',
            insuranceBanner.tone === 'gray' && 'text-muted',
          )}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-[12px] font-extrabold text-ink">Insurance Certificate</p>
          <p className="mt-0.5 text-[11px] font-medium leading-5 text-ink">{insuranceBanner.text}</p>
        </div>
      </div>

      {/* Company meta */}
      <AdminCard className="mb-5 grid gap-4 px-6 py-5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Building2, label: 'MC / DOT', value: [carrier.mc_number, carrier.dot_number].filter(Boolean).join(' · ') || '—' },
          { icon: User, label: 'Contact', value: carrier.contact_name ?? '—' },
          { icon: Phone, label: 'Phone', value: carrier.phone ?? '—' },
          { icon: Mail, label: 'Email', value: carrier.email ?? '—' },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-start gap-3">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">{label}</span>
              <span className="mt-1 block truncate text-[12px] font-semibold text-ink" title={value}>{value}</span>
            </span>
          </div>
        ))}
        <div className="flex items-start gap-3 sm:col-span-2">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">Address</span>
            <span className="mt-1 block text-[12px] font-semibold text-ink">{carrier.address ?? '—'}</span>
          </span>
        </div>
        <div className="flex items-start gap-3">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">Loads</span>
            <span className="mt-1 block text-[12px] font-semibold tabular-nums text-ink">{loadCount} total</span>
          </span>
        </div>
      </AdminCard>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Equipment */}
        <AdminCard className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
            <h2 className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
              <Truck className="h-4 w-4 text-ink" aria-hidden="true" /> Equipment
              <span className="rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-0.5 text-[9px] font-bold text-body">{equipment.length}</span>
            </h2>
          </div>
          {equipment.length === 0 ? (
            <p className="px-5 py-8 text-center text-[11px] font-medium text-muted">
              No equipment recorded. It can be added from the load form (inline quick-add).
            </p>
          ) : (
            <ul className="divide-y divide-ink/[0.05]">
              {equipment.map((unit) => (
                <li key={unit.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <span className="text-[12px] font-extrabold text-ink">
                    {unit.truck_number ?? '—'}
                    {unit.trailer_number && <span className="font-medium text-body"> / {unit.trailer_number}</span>}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-body">
                    {unit.equipment_type ?? '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        {/* Drivers */}
        <AdminCard className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
            <h2 className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
              <User className="h-4 w-4 text-ink" aria-hidden="true" /> Drivers
              <span className="rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-0.5 text-[9px] font-bold text-body">{drivers.length}</span>
            </h2>
          </div>
          {drivers.length === 0 ? (
            <p className="px-5 py-8 text-center text-[11px] font-medium text-muted">
              No drivers recorded. They can be added from the load form (inline quick-add).
            </p>
          ) : (
            <ul className="divide-y divide-ink/[0.05]">
              {drivers.map((driver) => (
                <li key={driver.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <span className="text-[12px] font-extrabold text-ink">{driver.name}</span>
                  <span className="text-right text-[11px] text-body">
                    <span className="block tabular-nums">{driver.phone ?? '—'}</span>
                    <span className="block text-[9px] uppercase tracking-wide text-muted">{driver.license_info ?? ''}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>

      {/* Loads */}
      <AdminCard className="mt-5 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
          <h2 className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
            <Truck className="h-4 w-4 text-ink" aria-hidden="true" /> Recent Loads
            <span className="rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-0.5 text-[9px] font-bold text-body">{loadCount}</span>
          </h2>
          <Link
            to={`/admin/loads?carrier=${carrier.id}`}
            className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:text-ink"
          >
            View all →
          </Link>
        </div>
        {loads.length === 0 ? (
          <p className="px-5 py-8 text-center text-[11px] font-medium text-muted">No loads for this carrier yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              <div className="grid grid-cols-[minmax(110px,1.2fr)_110px_minmax(90px,1fr)_110px_120px_88px] items-center gap-x-3 border-b border-ink/[0.08] bg-ink/[0.02] px-5 py-2.5">
                {['# Tracking ID', 'Status', 'PRO #', 'Start Date', '$ Round-Trip', ''].map((heading) => (
                  <span key={heading} className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-body">{heading}</span>
                ))}
              </div>
              {loads.map((load) => (
                <button
                  key={load.id}
                  type="button"
                  onClick={() => navigate(`/admin/loads/${load.id}/edit`)}
                  className="grid w-full grid-cols-[minmax(110px,1.2fr)_110px_minmax(90px,1fr)_110px_120px_88px] items-center gap-x-3 border-b border-ink/[0.05] px-5 py-3 text-left transition last:border-0 hover:bg-ink/[0.02]"
                >
                  <span className="text-[12px] font-extrabold text-ink">#{(load.pro_number || load.tracking_id).replace(/^#/, '')}</span>
                  <span><Pill tone={loadStatusTone(load.status)}>{load.status.replace('_', ' ')}</Pill></span>
                  <span className="truncate font-mono text-[10px] text-body">{load.pro_number ?? '—'}</span>
                  <span className="text-[11px] tabular-nums text-ink">{formatDateISO(load.start_date)}</span>
                  <span className="text-[12px] font-bold tabular-nums text-ink">{formatMoney(load.round_trip_rate_cents)}</span>
                  <span className="text-[9px] font-extrabold uppercase tracking-[0.18em] text-muted">Edit →</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </AdminCard>

      {/* Documents */}
      <AdminCard className="mt-5 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
          <h2 className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
            <FileText className="h-4 w-4 text-ink" aria-hidden="true" /> Documents
            <span className="rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-0.5 text-[9px] font-bold text-body">{documents.length}</span>
          </h2>
        </div>

        {/* Upload row */}
        <div className="flex flex-col gap-3 border-b border-ink/[0.06] bg-ink/[0.02] px-5 py-4 sm:flex-row sm:items-end">
          <Field label="Document Type" htmlFor="carrier_doc_type" className="sm:w-56">
            <SelectInput id="carrier_doc_type" value={docType} onChange={(e) => setDocType(e.target.value as DocumentType)} disabled={!canWrite || uploading}>
              {CARRIER_DOC_TYPES.map((type) => (
                <option key={type} value={type}>{CARRIER_DOC_LABELS[type]}</option>
              ))}
            </SelectInput>
          </Field>
          <label
            htmlFor="carrier_doc_file"
            className={cn(
              'flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-ink/[0.2] bg-white px-4 text-[11px] font-semibold text-body transition hover:border-ink/40',
              (!canWrite || uploading) && 'pointer-events-none opacity-50',
            )}
          >
            <UploadCloud className="h-4 w-4" aria-hidden="true" />
            <span className="max-w-[280px] truncate">{docFile ? docFile.name : 'Choose PDF or image…'}</span>
            <input id="carrier_doc_file" type="file" accept={CARRIER_DOC_ACCEPT} className="sr-only" onChange={handleDocSelect} disabled={!canWrite || uploading} />
          </label>
          <button
            type="button"
            onClick={() => void uploadDocument()}
            disabled={!canWrite || uploading || !docFile}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-ink px-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
            Upload
          </button>
        </div>

        {/* Document list */}
        {documents.length === 0 ? (
          <p className="px-5 py-8 text-center text-[11px] font-medium text-muted">
            No carrier documents yet. Upload a W-9 or insurance certificate above — old versions are kept automatically.
          </p>
        ) : (
          <ul className="divide-y divide-ink/[0.05]">
            {documents.map((doc) => {
              const isCurrent = latestVersionByType.get(doc.doc_type) === doc.version
              const fileName = doc.storage_path.split('/').pop() ?? doc.storage_path
              return (
                <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-ink">
                      <Pill tone="gray">{CARRIER_DOC_LABELS[doc.doc_type]}</Pill>
                      <span className="font-mono text-[11px] text-body">v{doc.version}</span>
                      {isCurrent && <Pill tone="green">Current</Pill>}
                      <span className="rounded-full border border-ink/10 bg-ink/[0.03] px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.15em] text-body">
                        {doc.review_status}
                      </span>
                    </p>
                    <p className="mt-1 max-w-[300px] truncate text-[10px] text-body sm:max-w-[480px]" title={fileName}>
                      {fileName} · {formatDateLong(doc.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openDocument(doc)}
                    disabled={docBusy === doc.id}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-ink/[0.12] px-3 text-[10px] font-bold text-ink transition hover:border-ink/30 hover:text-ink disabled:opacity-50"
                  >
                    {docBusy === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    View
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </AdminCard>

      {/* Master Agreement */}
      <AgreementPanel carrier={carrier} canWrite={canWrite} />
    </div>
  )
}
