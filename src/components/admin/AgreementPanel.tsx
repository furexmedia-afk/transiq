import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  FileSignature,
  FileText,
  Loader2,
  Mail,
  PenLine,
  Send,
  Ban,
  RotateCcw,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { callStaffFunction } from '@/lib/functions'
import {
  DEFAULT_INSURANCE_REQUIREMENTS,
  DEFAULT_PAYMENT_TERMS,
  previewDocument,
  renderTemplate,
} from '@/lib/agreementTemplate'
import { AGREEMENT_STATUS_META, type AgreementRow, type DocumentTemplateRow } from '@/lib/agreements'
import { formatDateISO, formatDateLong } from '@/lib/adminFormat'
import { AdminCard, Field, Pill, TextArea, TextInput } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { todayISOCentral } from '@/lib/time'

interface CarrierInfo {
  id: string
  legal_name: string
  mc_number: string | null
  dot_number: string | null
  address: string | null
  email: string | null
}

interface SendResult {
  link: string
  masked_token: string
  expires_at: string
  emailed: boolean
  recipient?: string
  warning?: string
  test?: boolean
}

type WizardStep = 'template' | 'fields' | 'preview'

const todayISO = () => todayISOCentral()

export function AgreementPanel({ carrier, canWrite }: { carrier: CarrierInfo; canWrite: boolean }) {
  const { user } = useAuth()

  const [agreements, setAgreements] = useState<AgreementRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)

  const [wizardOpen, setWizardOpen] = useState(false)
  const [step, setStep] = useState<WizardStep>('template')
  const [templates, setTemplates] = useState<DocumentTemplateRow[]>([])
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [issuing, setIssuing] = useState(false)
  const [sendResult, setSendResult] = useState<SendResult | null>(null)
  const [copied, setCopied] = useState(false)

  const refresh = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    const { data, error } = await supabase
      .from('agreements')
      .select('id, carrier_id, template_id, template_version, field_snapshot, status, sign_token, token_expires_at, pdf_path, signed_pdf_path, signed_name, signed_title, signed_at, revision, created_by, created_at, updated_at')
      .eq('carrier_id', carrier.id)
      .order('revision', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) {
      toast.error(`Could not load agreements: ${error.message}`)
      setLoading(false)
      return
    }
    setAgreements((data ?? []) as AgreementRow[])
    setLoading(false)
  }, [carrier.id])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const loadTemplates = useCallback(async () => {
    if (!supabase) return
    setTemplatesLoading(true)
    const { data, error } = await supabase
      .from('document_templates')
      .select('id, type, name, version, body_html, is_active, created_by, created_at')
      .eq('type', 'master_agreement')
      .eq('is_active', true)
      .order('name')
    setTemplatesLoading(false)
    if (error) {
      toast.error(`Could not load templates: ${error.message}`)
      return
    }
    const rows = (data ?? []) as DocumentTemplateRow[]
    setTemplates(rows)
    setSelectedTemplateId((current) => current || rows[0]?.id || '')
  }, [])

  const openWizard = () => {
    setStep('template')
    setFields({
      carrier_legal_name: carrier.legal_name,
      carrier_mc_number: carrier.mc_number ?? '',
      carrier_dot_number: carrier.dot_number ?? '',
      carrier_address: carrier.address ?? '',
      effective_date: todayISO(),
      payment_terms: DEFAULT_PAYMENT_TERMS,
      insurance_requirements: DEFAULT_INSURANCE_REQUIREMENTS,
    })
    setWizardOpen(true)
    void loadTemplates()
  }

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  )

  const previewHtml = useMemo(
    () => (selectedTemplate ? previewDocument(renderTemplate(selectedTemplate.body_html, fields)) : ''),
    [selectedTemplate, fields],
  )

  const issue = async () => {
    if (!supabase || !user || !selectedTemplate) return
    setIssuing(true)
    try {
      const nextRevision = agreements.reduce((max, a) => Math.max(max, a.revision), 0) + 1
      const { data, error } = await supabase
        .from('agreements')
        .insert({
          carrier_id: carrier.id,
          template_id: selectedTemplate.id,
          template_version: selectedTemplate.version,
          field_snapshot: { ...fields },
          status: 'draft',
          revision: nextRevision,
          created_by: user.id,
        })
        .select('id')
        .single()
      if (error) {
        toast.error(`Could not create the agreement: ${error.message}`)
        return
      }
      const agreementId = String((data as { id: string }).id)
      // Render the PDF immediately so it is ready to view/send. If this
      // fails the draft is kept and staff can re-render from the list.
      const render = await callStaffFunction<{ path?: string }>('render-agreement', { agreement_id: agreementId })
      if (!render.ok) {
        toast.error(`Agreement issued, but the PDF render failed: ${render.data.error ?? `HTTP ${render.status}`}. Use "Render PDF" to retry.`)
      } else {
        toast.success('Agreement issued and rendered — review it, then send it for signature.')
      }
      setWizardOpen(false)
      await refresh()
    } finally {
      setIssuing(false)
    }
  }

  const viewPdf = async (path: string | null, label: string) => {
    if (!supabase) return
    if (!path) {
      toast.error(`No ${label} PDF yet — render the agreement first.`)
      return
    }
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 120)
    if (error || !data?.signedUrl) {
      toast.error(`Could not open the ${label} PDF: ${error?.message ?? 'unknown error'}`)
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  const sendForSignature = async (agreement: AgreementRow, test = false) => {
    setBusy(agreement.id)
    try {
      const result = await callStaffFunction<SendResult>('send-agreement', { agreement_id: agreement.id, ...(test ? { test: true } : {}) })
      if (!result.ok) {
        toast.error(result.data.error ?? `${test ? 'Test send' : 'Send'} failed (HTTP ${result.status})`)
        return
      }
      if (test) {
        setCopied(false)
        setSendResult(result.data)
        toast.success(result.data.emailed ? `Test email sent to ${result.data.recipient ?? 'you'}.` : 'Test prepared — see the warning below.')
      } else {
        setSendResult(result.data)
        setCopied(false)
      }
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const voidAgreement = async (agreement: AgreementRow) => {
    if (!supabase) return
    setBusy(agreement.id)
    try {
      const { data, error } = await supabase
        .from('agreements')
        .update({ status: 'voided' })
        .eq('id', agreement.id)
        .in('status', ['draft', 'sent'])
        .select('id')
      if (error) {
        toast.error(`Could not void: ${error.message}`)
        return
      }
      if (!data || data.length === 0) {
        toast.error('Only draft or sent agreements can be voided. Signed agreements stay immutable — use Revise instead.')
        return
      }
      toast.success('Agreement voided.')
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const reviseAgreement = async (agreement: AgreementRow) => {
    if (!supabase || !user) return
    const nextRevision = agreements.reduce((max, a) => Math.max(max, a.revision), 0) + 1
    setBusy(agreement.id)
    try {
      const { error } = await supabase.from('agreements').insert({
        carrier_id: agreement.carrier_id,
        template_id: agreement.template_id,
        template_version: agreement.template_version,
        field_snapshot: agreement.field_snapshot,
        status: 'draft',
        revision: nextRevision,
        created_by: user.id,
      })
      if (error) {
        toast.error(`Could not create revision: ${error.message}`)
        return
      }
      toast.success(`Revision ${nextRevision} created as a new draft — the previous agreement is kept.`)
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const renderPdf = async (agreement: AgreementRow) => {
    setBusy(agreement.id)
    try {
      const result = await callStaffFunction<{ path?: string }>('render-agreement', { agreement_id: agreement.id, force: true })
      if (!result.ok) {
        toast.error(result.data.error ?? `Render failed (HTTP ${result.status})`)
        return
      }
      toast.success('PDF rendered.')
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const copyLink = async () => {
    if (!sendResult) return
    try {
      await navigator.clipboard.writeText(sendResult.link)
      setCopied(true)
      toast.success('Signing link copied.')
    } catch {
      toast.error('Could not access the clipboard — select and copy the link manually.')
    }
  }

  const snapshotValuesOf = (agreement: AgreementRow): Record<string, string> =>
    Object.fromEntries(
      Object.entries(agreement.field_snapshot ?? {})
        .filter(([key, value]) => !key.startsWith('_') && value != null)
        .map(([key, value]) => [key, String(value)]),
    )

  return (
    <AdminCard className="mt-5 overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
        <h2 className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
          <FileSignature className="h-4 w-4 text-ink" aria-hidden="true" /> Master Agreement
          <span className="rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-0.5 text-[9px] font-bold text-body">{agreements.length}</span>
        </h2>
        {canWrite && (
          <button
            type="button"
            onClick={openWizard}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink px-4 text-[9px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft"
          >
            <PenLine className="h-4 w-4" aria-hidden="true" /> Create Agreement
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 px-5 py-8 text-[11px] font-semibold text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading agreements…
        </div>
      ) : agreements.length === 0 ? (
        <p className="px-5 py-8 text-center text-[11px] font-medium text-muted">
          No master agreement yet. Use “Create Agreement” to issue one — it starts as a draft, renders to a PDF, then goes out for signature.
        </p>
      ) : (
        <ul className="divide-y divide-ink/[0.05]">
          {agreements.map((agreement) => {
            const meta = AGREEMENT_STATUS_META[agreement.status]
            const values = snapshotValuesOf(agreement)
            const isBusy = busy === agreement.id
            return (
              <li key={agreement.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-ink">
                      <Pill tone={meta.tone}>{meta.label}</Pill>
                      <span className="font-mono text-[10px] text-body">Rev {agreement.revision}</span>
                      <span className="font-mono text-[10px] text-body">template v{agreement.template_version}</span>
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-body">
                      Effective {formatDateISO(values.effective_date || null)} · issued {formatDateLong(agreement.created_at)}
                    </p>
                    {agreement.status === 'signed' && (
                      <p className="mt-0.5 text-[10px] font-medium text-success-ink">
                        Signed by {agreement.signed_name ?? '—'}{agreement.signed_title ? `, ${agreement.signed_title}` : ''}
                        {agreement.signed_at ? ` · ${formatDateLong(agreement.signed_at)}` : ''}
                      </p>
                    )}
                    {agreement.status === 'sent' && agreement.token_expires_at && (
                      <p className="mt-0.5 text-[10px] font-medium text-warning-ink">
                        Signing link expires {formatDateLong(agreement.token_expires_at)}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void viewPdf(agreement.signed_pdf_path ?? agreement.pdf_path, agreement.signed_pdf_path ? 'signed' : 'unsigned')}
                      disabled={isBusy}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.12] px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-ink transition hover:border-ink/30 hover:text-ink disabled:opacity-50"
                      title={agreement.signed_pdf_path ? 'Open the signed PDF' : 'Open the unsigned PDF'}
                    >
                      {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <FileText className="h-3.5 w-3.5" aria-hidden="true" />}
                      {agreement.signed_pdf_path ? 'Signed PDF' : 'PDF'}
                    </button>
                    {agreement.status === 'signed' && agreement.signed_pdf_path && (
                      <button
                        type="button"
                        onClick={() => void viewPdf(agreement.signed_pdf_path, 'signed')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-success/40 bg-success-soft px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-success-ink transition hover:bg-success-soft"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download
                      </button>
                    )}
                    {canWrite && agreement.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => void renderPdf(agreement)}
                        disabled={isBusy}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.12] px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-ink transition hover:border-ink/30 hover:text-ink disabled:opacity-50"
                      >
                        Render
                      </button>
                    )}
                    {canWrite && (agreement.status === 'draft' || agreement.status === 'sent') && (
                      <button
                        type="button"
                        onClick={() => void sendForSignature(agreement)}
                        disabled={isBusy}
                        title="Send the signing link to the carrier"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-ink px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-white transition hover:bg-ink-soft disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
                        {agreement.status === 'sent' ? 'Re-send' : 'Send'}
                      </button>
                    )}
                    {canWrite && (agreement.status === 'draft' || agreement.status === 'sent') && (
                      <button
                        type="button"
                        onClick={() => void sendForSignature(agreement, true)}
                        disabled={isBusy}
                        title="Send the exact signing email to your own address — nothing else changes"
                        aria-label="Send test to myself"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.12] px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-ink transition hover:border-ink/30 hover:text-ink disabled:opacity-50"
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" /> Test
                      </button>
                    )}
                    {canWrite && (agreement.status === 'draft' || agreement.status === 'sent') && (
                      <button
                        type="button"
                        onClick={() => void voidAgreement(agreement)}
                        disabled={isBusy}
                        title="Void this agreement — it stays on record but can no longer be signed"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-danger-line/70 px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-danger-ink transition hover:bg-danger-soft disabled:opacity-50"
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Void
                      </button>
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => void reviseAgreement(agreement)}
                        disabled={isBusy}
                        title="Create a new revision (draft) — the current one is kept"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.12] px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-ink transition hover:border-ink/30 hover:text-ink disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Revise
                      </button>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* ── Create wizard modal ─────────────────────────────────────────── */}
      {wizardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create master agreement"
          className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm"
        >
          <AdminCard className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-6 py-4">
              <div>
                <p className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">Step {step === 'template' ? '1' : step === 'fields' ? '2' : '3'} of 3</p>
                <h2 className="text-base font-extrabold text-ink">
                  {step === 'template' ? 'Choose the template' : step === 'fields' ? 'Fill in the agreement fields' : 'Preview and issue'}
                </h2>
              </div>
              <button type="button" onClick={() => setWizardOpen(false)} aria-label="Close" className="rounded-lg p-2 text-body transition hover:bg-ink/5 hover:text-ink">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5">
              {step === 'template' && (
                <div className="flex flex-col gap-3">
                  {templatesLoading ? (
                    <div className="flex items-center justify-center gap-3 py-10 text-[11px] font-semibold text-muted">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading templates…
                    </div>
                  ) : templates.length === 0 ? (
                    <p className="rounded-xl border border-warning-line/70 bg-warning-soft px-4 py-6 text-center text-[11px] font-medium text-warning-ink">
                      No active master agreement template. An owner must create one in the Template Library first.
                    </p>
                  ) : (
                    templates.map((template) => {
                      const active = template.id === selectedTemplateId
                      return (
                        <button
                          key={template.id}
                          type="button"
                          onClick={() => setSelectedTemplateId(template.id)}
                          aria-pressed={active}
                          className={cn(
                            'flex items-center justify-between gap-4 rounded-xl border px-4 py-4 text-left transition',
                            active ? 'border-ink ring-2 ring-ink/80' : 'border-ink/[0.12] hover:border-ink/40',
                          )}
                        >
                          <span>
                            <span className="block text-[13px] font-extrabold text-ink">{template.name}</span>
                            <span className="mt-0.5 block text-[10px] font-medium text-body">
                              Version {template.version} · created {formatDateLong(template.created_at)}
                            </span>
                          </span>
                          {active && <Check className="h-5 w-5 shrink-0 text-ink" aria-hidden="true" />}
                        </button>
                      )
                    })
                  )}
                </div>
              )}

              {step === 'fields' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Carrier legal name" htmlFor="f_legal" className="sm:col-span-2">
                    <TextInput id="f_legal" value={fields.carrier_legal_name ?? ''} onChange={(e) => setFields({ ...fields, carrier_legal_name: e.target.value })} />
                  </Field>
                  <Field label="MC number" htmlFor="f_mc">
                    <TextInput id="f_mc" value={fields.carrier_mc_number ?? ''} onChange={(e) => setFields({ ...fields, carrier_mc_number: e.target.value })} placeholder="MC-123456" />
                  </Field>
                  <Field label="USDOT number" htmlFor="f_dot">
                    <TextInput id="f_dot" value={fields.carrier_dot_number ?? ''} onChange={(e) => setFields({ ...fields, carrier_dot_number: e.target.value })} placeholder="USDOT 7654321" />
                  </Field>
                  <Field label="Carrier address" htmlFor="f_addr" className="sm:col-span-2">
                    <TextInput id="f_addr" value={fields.carrier_address ?? ''} onChange={(e) => setFields({ ...fields, carrier_address: e.target.value })} placeholder="123 Industrial Pkwy, Chicago, IL 60632" />
                  </Field>
                  <Field label="Effective date" htmlFor="f_eff">
                    <TextInput id="f_eff" type="date" value={fields.effective_date ?? ''} onChange={(e) => setFields({ ...fields, effective_date: e.target.value })} />
                  </Field>
                  <div className="sm:col-span-2" />
                  <Field label="Payment terms" htmlFor="f_pay" className="sm:col-span-2">
                    <TextArea id="f_pay" rows={3} value={fields.payment_terms ?? ''} onChange={(e) => setFields({ ...fields, payment_terms: e.target.value })} />
                  </Field>
                  <Field label="Insurance requirements" htmlFor="f_ins" className="sm:col-span-2">
                    <TextArea id="f_ins" rows={3} value={fields.insurance_requirements ?? ''} onChange={(e) => setFields({ ...fields, insurance_requirements: e.target.value })} />
                  </Field>
                </div>
              )}

              {step === 'preview' && (
                <iframe
                  title="Agreement preview"
                  sandbox=""
                  srcDoc={previewHtml}
                  className="h-[55vh] w-full rounded-xl border border-ink/[0.1] bg-surface"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-ink/[0.06] bg-ink/[0.02] px-6 py-4">
              <button
                type="button"
                onClick={() => (step === 'fields' ? setStep('template') : step === 'preview' ? setStep('fields') : setWizardOpen(false))}
                className="h-10 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-bold uppercase tracking-widest text-ink transition hover:text-ink"
              >
                {step === 'template' ? 'Cancel' : 'Back'}
              </button>
              {step === 'preview' ? (
                <button
                  type="button"
                  onClick={() => void issue()}
                  disabled={issuing}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-6 text-[11px] font-extrabold uppercase tracking-widest text-white transition hover:bg-ink-soft disabled:opacity-60"
                >
                  {issuing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Issue agreement
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep(step === 'template' ? 'fields' : 'preview')}
                  disabled={step === 'template' && !selectedTemplate}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-6 text-[11px] font-extrabold uppercase tracking-widest text-white transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Continue
                </button>
              )}
            </div>
          </AdminCard>
        </div>
      )}

      {/* ── Send result modal (link to copy) ─────────────────────────── */}
      {sendResult && (
        <div role="dialog" aria-modal="true" aria-label="Signing link" className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm">
          <AdminCard className="w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Mail className="h-5 w-5 text-ink" aria-hidden="true" />
                <h2 className="text-base font-extrabold text-ink">{sendResult.test ? 'Test email' : sendResult.emailed ? 'Agreement sent' : 'Agreement ready to send'}</h2>
              </div>
              <button type="button" onClick={() => setSendResult(null)} aria-label="Close" className="rounded-lg p-1.5 text-body hover:text-ink">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {sendResult.emailed ? (
              <p className="mt-2 text-[12px] leading-5 text-body">
                {sendResult.test ? 'A test email with the exact signing link was sent to your own address' : <>An email with the signing link was sent to <strong>{sendResult.recipient}</strong></>}. The link is
                single-use and expires {formatDateLong(sendResult.expires_at)}.
              </p>
            ) : (
              <p className="mt-2 text-[12px] leading-5 text-warning-ink">{sendResult.warning ?? 'Email was not sent — copy the link and deliver it manually.'}</p>
            )}
            <div className="mt-4 flex items-stretch gap-2">
              <code className="min-w-0 flex-1 truncate rounded-xl border border-ink/[0.12] bg-ink/[0.03] px-3 py-2.5 text-[10px] leading-6 text-ink" title={sendResult.link}>
                {sendResult.link}
              </code>
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex h-auto shrink-0 items-center gap-1.5 rounded-xl border border-ink/[0.15] px-3 text-[10px] font-extrabold uppercase tracking-widest text-ink transition hover:border-ink/40 hover:text-ink"
              >
                {copied ? <Check className="h-4 w-4 text-success-ink" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="mt-2 text-[9px] font-medium uppercase tracking-[0.18em] text-muted">Token {sendResult.masked_token}</p>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={() => setSendResult(null)} className="h-10 rounded-xl bg-ink px-6 text-[11px] font-extrabold uppercase tracking-widest text-white hover:bg-ink-soft">
                Done
              </button>
            </div>
          </AdminCard>
        </div>
      )}
    </AdminCard>
  )
}
