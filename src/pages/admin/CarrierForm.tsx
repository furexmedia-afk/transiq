import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  Building2,
  ChevronLeft,
  Loader2,
  MapPin,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import {
  EMPTY_CARRIER_FORM,
  carrierFormSchema,
  carrierIssues,
  type CarrierFormValues,
} from '@/lib/carrierForm'
import { insuranceStatus } from '@/lib/insurance'
import {
  AdminCard,
  Field,
  PageTitle,
  Pill,
  SectionHeader,
  TextArea,
  TextInput,
} from '@/components/admin/ui'

const trimOrNull = (value: string) => {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export default function CarrierForm() {
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { roles } = useAuth()
  const canWrite = roles.some((role) => role === 'owner' || role === 'dispatch')

  const [form, setForm] = useState<CarrierFormValues>(EMPTY_CARRIER_FORM)
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [formIssues, setFormIssues] = useState<string[]>([])
  const [fatalError, setFatalError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !id) {
      setLoading(false)
      return
    }
    let cancelled = false
    supabase
      .from('carriers')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error || !data) {
          const message = error?.message ?? 'Carrier not found.'
          setFatalError(message)
          toast.error(message)
          setLoading(false)
          return
        }
        const c = data as Record<string, unknown>
        setForm({
          legal_name: String(c.legal_name ?? ''),
          mc_number: String(c.mc_number ?? ''),
          dot_number: String(c.dot_number ?? ''),
          contact_name: String(c.contact_name ?? ''),
          phone: String(c.phone ?? ''),
          email: String(c.email ?? ''),
          address: String(c.address ?? ''),
          insurance_expiry: String(c.insurance_expiry ?? ''),
        })
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const set = <K extends keyof CarrierFormValues>(key: K, value: CarrierFormValues[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setFormIssues([])
  }

  const insurancePreview = useMemo(() => insuranceStatus(form.insurance_expiry || null), [form.insurance_expiry])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) {
      toast.error('Backend not connected — set VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.')
      return
    }
    const parsed = carrierFormSchema.safeParse(form)
    if (!parsed.success) {
      const issues = carrierIssues(parsed.error)
      setFormIssues(issues)
      toast.error(issues[0] ?? 'Please fix the highlighted fields.')
      return
    }
    const data = parsed.data
    setFormIssues([])

    const payload = {
      legal_name: data.legal_name,
      mc_number: trimOrNull(data.mc_number),
      dot_number: trimOrNull(data.dot_number),
      contact_name: trimOrNull(data.contact_name),
      phone: trimOrNull(data.phone),
      email: trimOrNull(data.email),
      address: trimOrNull(data.address),
      insurance_expiry: data.insurance_expiry || null,
    }

    setSaving(true)
    try {
      if (isEdit && id) {
        const { error } = await supabase.from('carriers').update(payload).eq('id', id)
        if (error) throw new Error(error.message)
        toast.success('Carrier updated', { description: payload.legal_name })
        navigate(`/admin/carriers/${id}`, { replace: true })
      } else {
        const { data: inserted, error } = await supabase
          .from('carriers')
          .insert(payload)
          .select('id')
          .single()
        if (error) throw new Error(error.message)
        toast.success('Carrier created', { description: payload.legal_name })
        navigate(`/admin/carriers/${(inserted as { id: string }).id}`, { replace: true })
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save the carrier.'
      toast.error(message)
      setSaving(false)
    }
  }

  const disabled = !canWrite || !isSupabaseConfigured || saving

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle
        icon={<Building2 className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />}
        title={isEdit ? 'Edit Carrier' : 'Add Carrier'}
      />

      <button
        type="button"
        onClick={() => navigate(isEdit && id ? `/admin/carriers/${id}` : '/admin/carriers')}
        className="mb-4 inline-flex h-9 items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:text-ink"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {isEdit ? 'Back to carrier' : 'Back to Carriers'}
      </button>

      {!isSupabaseConfigured && (
        <div role="alert" className="mb-4 rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
          Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
        </div>
      )}
      {!canWrite && (
        <div role="alert" className="mb-4 rounded-2xl border border-line/70 bg-surface-pale px-5 py-4 text-[12px] font-medium text-ink">
          Your role is read-only for carriers. Ask an owner or dispatch to make changes.
        </div>
      )}
      {fatalError && (
        <div role="alert" className="mb-4 rounded-2xl border border-danger-line/80 bg-danger-soft px-5 py-3 text-[12px] font-medium text-danger-ink">{fatalError}</div>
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
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading carrier…
          </div>
        </AdminCard>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
          <AdminCard className="px-5 py-6 sm:px-8 sm:py-7">
            {/* ── COMPANY ─────────────────────────────────────────── */}
            <SectionHeader icon={<Building2 className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Company" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Legal Name *" htmlFor="legal_name" className="sm:col-span-2">
                <TextInput id="legal_name" required value={form.legal_name} onChange={(e) => set('legal_name', e.target.value)} placeholder="Acme Trucking LLC" readOnly={disabled} autoComplete="off" />
              </Field>
              <Field label="MC Number" htmlFor="mc_number">
                <TextInput id="mc_number" value={form.mc_number} onChange={(e) => set('mc_number', e.target.value)} placeholder="MC 900001" readOnly={disabled} autoComplete="off" />
              </Field>
              <Field label="DOT Number" htmlFor="dot_number">
                <TextInput id="dot_number" value={form.dot_number} onChange={(e) => set('dot_number', e.target.value)} placeholder="9000011" inputMode="numeric" readOnly={disabled} autoComplete="off" />
              </Field>
            </div>

            {/* ── CONTACT ─────────────────────────────────────────── */}
            <SectionHeader icon={<User className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Contact" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Contact Name" htmlFor="contact_name">
                <TextInput id="contact_name" value={form.contact_name} onChange={(e) => set('contact_name', e.target.value)} placeholder="Dispatch contact" readOnly={disabled} autoComplete="off" />
              </Field>
              <Field label="Phone" htmlFor="phone">
                <TextInput id="phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="(555) 010-0000" readOnly={disabled} autoComplete="off" />
              </Field>
              <Field label="Email" htmlFor="email" className="sm:col-span-2">
                <TextInput id="email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="dispatch@carrier.example" readOnly={disabled} autoComplete="off" />
              </Field>
              <Field label="Address" htmlFor="address" className="sm:col-span-2">
                <TextArea id="address" rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Street, city, state, ZIP" readOnly={disabled} />
              </Field>
            </div>

            {/* ── COMPLIANCE ──────────────────────────────────────── */}
            <SectionHeader icon={<ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.5} />} title="Compliance" />
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <Field label="Insurance Expiry" htmlFor="insurance_expiry" className="sm:w-64">
                <TextInput id="insurance_expiry" type="date" value={form.insurance_expiry} onChange={(e) => set('insurance_expiry', e.target.value)} readOnly={disabled} />
              </Field>
              <div className="flex items-center gap-3 pb-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-muted">Status</span>
                {form.insurance_expiry ? (
                  <Pill tone={insurancePreview.state === 'expired' ? 'red' : insurancePreview.state === 'expiring' ? 'amber' : 'green'}>
                    {insurancePreview.state === 'none' ? '—' : insurancePreview.label}
                  </Pill>
                ) : (
                  <Pill tone="gray">No date</Pill>
                )}
              </div>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] font-medium text-muted">
              <MapPin className="h-3 w-3" aria-hidden="true" /> Carriers expiring within 30 days are highlighted on the carriers board.
            </p>

            {/* SAVE */}
            <button
              type="submit"
              disabled={disabled}
              className="mt-7 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-[12px] font-extrabold uppercase tracking-[0.3em] text-white shadow-[0_18px_40px_-14px_rgba(0,0,0,0.55)] transition hover:bg-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Save className="h-5 w-5" aria-hidden="true" />}
              {isEdit ? 'Save Carrier' : 'Create Carrier'}
            </button>
          </AdminCard>
        </form>
      )}
    </div>
  )
}
