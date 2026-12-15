import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileSignature, FileText, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { AdminCard, PageTitle, Pill } from '@/components/admin/ui'
import { CARRIER_AGREEMENT_COLUMNS, type CarrierAgreementRow } from '@/lib/carrierAgreements'
import { executedAtLabel, emailStatusLabel, emailStatusTone, laneOptionLabel } from '@/lib/carrierAgreementAdmin'
import { formatUsd, variantAdminLabel } from '@/lib/carrierAgreementVariant'

/** Detail view of one executed public carrier agreement. */
export default function CarrierAgreementDetail() {
  const { id } = useParams<{ id: string }>()
  const [row, setRow] = useState<CarrierAgreementRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !id) {
      setLoading(false)
      return
    }
    const { data, error: queryError } = await supabase
      .from('carrier_agreement_submissions')
      .select(CARRIER_AGREEMENT_COLUMNS)
      .eq('id', id)
      .maybeSingle()
    if (queryError) setError(queryError.message)
    else setRow((data as CarrierAgreementRow | null) ?? null)
    setLoading(false)
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const openPdf = useCallback(async () => {
    if (!supabase) return
    if (!row?.pdf_path) {
      toast.error('No PDF was stored for this submission.')
      return
    }
    const { data, error: signError } = await supabase.storage.from('documents').createSignedUrl(row.pdf_path, 120)
    if (signError || !data?.signedUrl) {
      toast.error(`Could not open the PDF: ${signError?.message ?? 'unknown error'}`)
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }, [row])

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-1 py-10 text-[12px] font-semibold text-body">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading agreement…
      </div>
    )
  }

  if (error || !row) {
    return (
      <div>
        <PageTitle icon={<FileSignature className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Carrier Agreement" />
        <AdminCard className="p-6">
          <p className="text-[12px] font-semibold text-danger-ink">
            {error ? `Could not load this agreement: ${error}` : 'This agreement could not be found.'}
          </p>
          <Link to="/admin/agreements" className="mt-4 inline-flex items-center gap-2 text-[12px] font-bold text-ink hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to carrier agreements
          </Link>
        </AdminCard>
      </div>
    )
  }

  const variant = row.agreement_variant === 'v2' ? 'v2' : 'standard'
  const fields: Array<[string, string]> = [
    ['Carrier name', row.carrier_name],
    ['Company', row.company_name ?? '—'],
    ['Email', row.email],
    ['Phone', row.phone ?? '—'],
    ['MC number', row.carrier_mc ?? '—'],
    ['U.S. DOT number', row.carrier_dot ?? '—'],
    ['Driver license', row.license_number ?? '—'],
    ['Truck number', row.truck_number ?? '—'],
    ['Lane option', laneOptionLabel(row.tier)],
    ['Refundable deposit', row.deposit_amount > 0 ? formatUsd(row.deposit_amount) : 'No deposit required'],
    ['Payment method', row.payment_method ?? '—'],
    ['Add-on services', row.services && row.services.length > 0 ? row.services.join(' • ') : 'None selected'],
    ['Signature', row.signature ?? '—'],
    ['Printed name', row.print_name ?? '—'],
    ['Executed', executedAtLabel(row)],
    ['Executed PDF', row.pdf_filename ?? '—'],
  ]

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <PageTitle icon={<FileSignature className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title={row.carrier_name} />
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/agreements"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink/[0.12] bg-white px-3 text-[11px] font-bold text-ink transition hover:border-ink/25 sm:px-4"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All agreements
          </Link>
          <button
            type="button"
            onClick={() => void openPdf()}
            disabled={!row.pdf_path}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-3 text-[11px] font-bold text-white transition hover:bg-ink-deep disabled:opacity-40 sm:px-4"
          >
            <FileText className="h-4 w-4" aria-hidden="true" /> Open executed PDF
          </button>
        </div>
      </div>

      <AdminCard className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-ink/[0.06] pb-4">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-body">Agreement version</span>
          <Pill tone={variant === 'v2' ? 'red' : 'gray'}>{variantAdminLabel(row.agreement_variant)}</Pill>
          <Pill tone={emailStatusTone(row.email_status)}>Email {emailStatusLabel(row.email_status)}</Pill>
          <span className="ml-auto text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">ID {row.id.slice(0, 8)}</span>
        </div>

        <dl className="mt-2 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
          {fields.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-4 border-b border-ink/[0.05] py-2.5">
              <dt className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">{label}</dt>
              <dd className={`max-w-[62%] text-right text-[12px] font-semibold ${label === 'Refundable deposit' ? 'text-ink' : 'text-ink'}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </AdminCard>
    </div>
  )
}
