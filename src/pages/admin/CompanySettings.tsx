import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Building2, Info, Loader2, Lock, Mail, Save } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import {
  AdminCard,
  Field,
  PageTitle,
  TextInput,
} from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { formatDateTimeCentral } from '@/lib/time'
import { COMPANY_ADDRESS, COMPANY_EMAIL, COMPANY_LEGAL_NAME, COMPANY_PHONE, COMPANY_PHONE_PRIMARY, INSURANCE_OWNER_EMAIL, OWNER_COPY_SENDER_EMAIL } from '@/config/company'

interface CompanyForm {
  legal_name: string
  address: string
  phone: string
  email: string
  dispatch_label: string
  dispatch_phone: string
  dispatch_email: string
  email_phone_1: string
  email_phone_2: string
  email_onboarding: string
  email_billing: string
  sign_link_ttl_days: number
}

/**
 * Pre-filled from src/config/company.ts so the settings screen opens on the
 * live identity; owners can still override any field (the row is authoritative
 * for PDFs and emails once saved).
 */
const EMPTY_FORM: CompanyForm = {
  legal_name: COMPANY_LEGAL_NAME,
  address: COMPANY_ADDRESS,
  phone: COMPANY_PHONE,
  email: COMPANY_EMAIL,
  dispatch_label: 'Dispatch Team',
  dispatch_phone: '',
  dispatch_email: '',
  email_phone_1: '',
  email_phone_2: '',
  email_onboarding: '',
  email_billing: '',
  sign_link_ttl_days: 7,
}

export default function CompanySettings() {
  const { user, isOwner } = useAuth()

  const [form, setForm] = useState<CompanyForm>(EMPTY_FORM)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setForm(EMPTY_FORM)
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    const { data, error } = await supabase
      .from('company_profile')
      .select(
        'legal_name, address, phone, email, updated_at, dispatch_label, dispatch_phone, dispatch_email, email_phone_1, email_phone_2, email_onboarding, email_billing, sign_link_ttl_days',
      )
      .eq('id', true)
      .maybeSingle()
    if (error) {
      setLoadError(
        error.message.includes('company_profile')
          ? 'The company_profile table (or one of its new columns) is not set up yet — an owner must apply the latest migrations (20261201030000_company_profile.sql and 20261201040000_ratecon_email.sql) first.'
          : error.message,
      )
      setLoading(false)
      return
    }
    if (!data) {
      setLoadError('The company profile row is missing — re-apply the company_profile migration (it seeds the company row).')
      setLoading(false)
      return
    }
    setForm({
      legal_name: data.legal_name ?? '',
      address: data.address ?? '',
      phone: data.phone ?? '',
      email: data.email ?? '',
      dispatch_label: data.dispatch_label ?? 'Dispatch Team',
      dispatch_phone: data.dispatch_phone ?? '',
      dispatch_email: data.dispatch_email ?? '',
      email_phone_1: data.email_phone_1 ?? '',
      email_phone_2: data.email_phone_2 ?? '',
      email_onboarding: data.email_onboarding ?? '',
      email_billing: data.email_billing ?? '',
      sign_link_ttl_days: data.sign_link_ttl_days ?? 7,
    })
    setUpdatedAt(data.updated_at ?? null)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || !user || !isOwner) return
    const legalName = form.legal_name.trim()
    const address = form.address.trim()
    if (legalName.length < 2) {
      toast.error('Legal name is required (at least 2 characters).')
      return
    }
    if (address.length < 5) {
      toast.error('Address is required.')
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from('company_profile')
      .update({
        legal_name: legalName,
        address,
        phone: form.phone.trim(),
        email: form.email.trim(),
        dispatch_label: form.dispatch_label.trim() || 'Dispatch Team',
        dispatch_phone: form.dispatch_phone.trim(),
        dispatch_email: form.dispatch_email.trim(),
        email_phone_1: form.email_phone_1.trim(),
        email_phone_2: form.email_phone_2.trim(),
        email_onboarding: form.email_onboarding.trim(),
        email_billing: form.email_billing.trim(),
        sign_link_ttl_days: Math.min(30, Math.max(1, Math.trunc(Number(form.sign_link_ttl_days) || 7))),
        updated_by: user.id,
      })
      .eq('id', true)
    setSaving(false)
    if (error) {
      toast.error(`Could not save the company profile: ${error.message}`)
      return
    }
    toast.success('Company profile saved — new documents will use it.')
    void load()
  }

  const set = (key: keyof CompanyForm) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }))

  const setNumber = (key: 'sign_link_ttl_days') => (e: ChangeEvent<HTMLInputElement>) => {
    const n = Number(e.target.value)
    setForm((prev) => ({ ...prev, [key]: Number.isFinite(n) ? n : prev[key] }))
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<Building2 className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Company" />
      </div>

      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
        <AdminCard className="px-6 py-5">
          <h2 className="mb-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
            Company identity
          </h2>
          <p className="mb-4 text-[11px] font-medium leading-5 text-body">
            Printed on every generated document — the Rate Confirmation and master agreement PDFs
            (masthead, footer, bill-to lines, signature blocks) and the signature request email.
            Changes apply to <span className="font-bold text-ink">new renders only</span>; already-issued
            documents are frozen snapshots.
          </p>

          {!isOwner && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-warning-line/80 bg-warning-soft px-4 py-3 text-[11px] font-semibold text-warning-ink">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Only an owner can edit the company profile. You can view the current values.
            </div>
          )}

          {loadError && (
            <div role="alert" className="mb-4 rounded-xl border border-danger-line/80 bg-danger-soft px-4 py-3 text-[11px] font-semibold text-danger-ink">
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-3 py-8 text-sm font-semibold text-body">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading…
            </div>
          ) : (
            <div className="grid gap-4">
              <Field label="Legal name" htmlFor="legal_name">
                <TextInput id="legal_name" value={form.legal_name} onChange={set('legal_name')} readOnly={!isOwner} placeholder="Legal entity name" autoComplete="organization" />
              </Field>
              <Field label="Address (as printed on documents)" htmlFor="address">
                <TextInput id="address" value={form.address} onChange={set('address')} readOnly={!isOwner} placeholder={COMPANY_ADDRESS.toUpperCase()} autoComplete="street-address" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Phone" htmlFor="phone">
                  <TextInput id="phone" value={form.phone} onChange={set('phone')} readOnly={!isOwner} placeholder={COMPANY_PHONE_PRIMARY} autoComplete="tel" />
                </Field>
                <Field label="Email" htmlFor="email">
                  <TextInput id="email" type="email" value={form.email} onChange={set('email')} readOnly={!isOwner} placeholder="" autoComplete="email" />
                </Field>
              </div>
            </div>
          )}
        </AdminCard>

        <AdminCard className="px-6 py-5">
          <h2 className="mb-1 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
            <Mail className="h-4 w-4 text-body" aria-hidden="true" /> Email &amp; sign link
          </h2>
          <p className="mb-4 text-[11px] font-medium leading-5 text-body">
            Printed in the Rate Confirmation signature email — the dispatch contact block, the
            footer phones/inboxes — and the sign-link lifetime. Changes apply to newly sent emails only.
          </p>

          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Dispatch contact label" htmlFor="dispatch_label">
                <TextInput id="dispatch_label" value={form.dispatch_label} onChange={set('dispatch_label')} readOnly={!isOwner} placeholder="Dispatch Team" autoComplete="off" />
              </Field>
              <Field label="Dispatch phone" htmlFor="dispatch_phone">
                <TextInput id="dispatch_phone" value={form.dispatch_phone} onChange={set('dispatch_phone')} readOnly={!isOwner} placeholder={COMPANY_PHONE_PRIMARY} autoComplete="tel" />
              </Field>
              <Field label="Dispatch email" htmlFor="dispatch_email">
                <TextInput id="dispatch_email" type="email" value={form.dispatch_email} onChange={set('dispatch_email')} readOnly={!isOwner} placeholder="" autoComplete="email" />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Footer phone 1" htmlFor="email_phone_1">
                <TextInput id="email_phone_1" value={form.email_phone_1} onChange={set('email_phone_1')} readOnly={!isOwner} placeholder={COMPANY_PHONE_PRIMARY} autoComplete="tel" />
              </Field>
              <Field label="Footer phone 2 (optional)" htmlFor="email_phone_2">
                <TextInput id="email_phone_2" value={form.email_phone_2} onChange={set('email_phone_2')} readOnly={!isOwner} placeholder="Leave empty to hide" autoComplete="tel" />
              </Field>
              <Field label="Insurance / COI owner inbox (setting)" htmlFor="insurance-owner-email">
                <TextInput
                  id="insurance-owner-email"
                  type="email"
                  value={INSURANCE_OWNER_EMAIL}
                  readOnly
                  title="Set INSURANCE_OWNER_EMAIL in Supabase secrets to override"
                />
              </Field>
              <Field label="Owner-copy sender (never the inbox it is sent to)" htmlFor="owner-copy-sender">
                <TextInput
                  id="owner-copy-sender"
                  type="email"
                  value={OWNER_COPY_SENDER_EMAIL}
                  readOnly
                  title="Requires the notifications@ mailbox + SMTP_PASS_NOTIFICATIONS"
                />
              </Field>
              <Field label="Footer inbox 1 (onboarding)" htmlFor="email_onboarding">
                <TextInput id="email_onboarding" type="email" value={form.email_onboarding} onChange={set('email_onboarding')} readOnly={!isOwner} placeholder="" autoComplete="email" />
              </Field>
              <Field label="Footer inbox 2 (billing)" htmlFor="email_billing">
                <TextInput id="email_billing" type="email" value={form.email_billing} onChange={set('email_billing')} readOnly={!isOwner} placeholder="" autoComplete="email" />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sign link expires after (days, 1–30)" htmlFor="sign_link_ttl_days">
                <TextInput id="sign_link_ttl_days" type="number" min={1} max={30} step={1} inputMode="numeric" value={String(form.sign_link_ttl_days)} onChange={setNumber('sign_link_ttl_days')} readOnly={!isOwner} />
              </Field>
            </div>
          </div>
        </AdminCard>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            {updatedAt ? `Last updated ${formatDateTimeCentral(updatedAt)}` : 'Single row · no duplicates possible'}
          </p>
          {isOwner && (
            <button
              type="submit"
              disabled={saving || loading || !!loadError}
              className={cn(
                'inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-6 text-[10px] font-extrabold uppercase tracking-[0.22em] text-white transition',
                'hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40',
              )}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              Save company
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
