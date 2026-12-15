import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileSignature, FileText, Filter, RefreshCw, Search } from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { AdminCard, PageTitle, Pill, SelectInput, TextInput } from '@/components/admin/ui'
import { CARRIER_AGREEMENT_COLUMNS, type CarrierAgreementRow } from '@/lib/carrierAgreements'
import { executedAtLabel, emailStatusLabel, emailStatusTone, laneOptionLabel } from '@/lib/carrierAgreementAdmin'
import { AGREEMENT_VARIANTS, formatUsd, variantAdminLabel } from '@/lib/carrierAgreementVariant'

const ROW_GRID =
  'grid grid-cols-[112px_minmax(160px,1.4fr)_minmax(150px,1.3fr)_minmax(130px,1fr)_128px_92px_88px] items-center gap-x-4'

/**
 * Admin list of executed PUBLIC carrier agreements.
 *
 * Both agreement versions land here (the public pages post to the same edge
 * function), so the "Version" column is the way to tell a Standard ($500)
 * submission from a V2 ($1,000) one.
 */
export default function CarrierAgreements() {
  const [rows, setRows] = useState<CarrierAgreementRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [variantFilter, setVariantFilter] = useState<'all' | 'standard' | 'v2'>('all')

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    const { data, error: queryError } = await supabase
      .from('carrier_agreement_submissions')
      .select(CARRIER_AGREEMENT_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(500)
    if (queryError) {
      setError(queryError.message)
      toast.error(`Could not load carrier agreements: ${queryError.message}`)
    } else {
      setError(null)
      setRows((data ?? []) as CarrierAgreementRow[])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows.filter((row) => {
      if (variantFilter !== 'all' && (row.agreement_variant ?? 'standard') !== variantFilter) return false
      if (!needle) return true
      return [row.carrier_name, row.company_name, row.email, row.carrier_mc, row.carrier_dot, row.phone]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [rows, query, variantFilter])

  const counts = useMemo(
    () => ({
      standard: rows.filter((row) => (row.agreement_variant ?? 'standard') === 'standard').length,
      v2: rows.filter((row) => row.agreement_variant === 'v2').length,
    }),
    [rows],
  )

  const openPdf = useCallback(async (path: string | null) => {
    if (!supabase) return
    if (!path) {
      toast.error('No PDF was stored for this submission.')
      return
    }
    const { data, error: signError } = await supabase.storage.from('documents').createSignedUrl(path, 120)
    if (signError || !data?.signedUrl) {
      toast.error(`Could not open the PDF: ${signError?.message ?? 'unknown error'}`)
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }, [])

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <PageTitle
          icon={<FileSignature className="h-6 w-6" strokeWidth={2} aria-hidden="true" />}
          title="Carrier Agreements"
        />
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink/[0.12] bg-white px-3 text-[11px] font-bold text-ink transition hover:border-ink/25 disabled:opacity-40 sm:px-4"
          disabled={loading}
        >
          <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <AdminCard className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <TextInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Carrier, company, MC/DOT or email…"
              aria-label="Search carrier agreements"
              className="pl-10"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted" aria-hidden="true" />
            <SelectInput
              value={variantFilter}
              onChange={(event) => setVariantFilter(event.target.value as 'all' | 'standard' | 'v2')}
              aria-label="Filter by agreement version"
            >
              <option value="all">All versions ({rows.length})</option>
              <option value="standard">Standard – $500 ({counts.standard})</option>
              <option value="v2">V2 – $1,000 ({counts.v2})</option>
            </SelectInput>
          </div>
        </div>
      </AdminCard>

      <AdminCard className="mt-4 overflow-hidden">
        <div className={`${ROW_GRID} border-b border-ink/[0.06] bg-surface-pale px-5 py-3 text-[9px] font-extrabold uppercase tracking-[0.18em] text-body`}>
          <span>Executed</span>
          <span>Carrier / Company</span>
          <span>Contact</span>
          <span>Lane option</span>
          <span>Version</span>
          <span>Deposit</span>
          <span className="text-right">PDF</span>
        </div>

        {loading && rows.length === 0 && (
          <p className="px-5 py-10 text-center text-[12px] font-semibold text-body">Loading carrier agreements…</p>
        )}

        {!loading && error && (
          <p className="px-5 py-10 text-center text-[12px] font-semibold text-danger-ink">
            Could not load carrier agreements: {error}
          </p>
        )}

        {!loading && !error && filtered.length === 0 && (
          <p className="px-5 py-10 text-center text-[12px] font-semibold text-body">
            {rows.length === 0 ? 'No carrier agreements have been executed yet.' : 'No agreements match this filter.'}
          </p>
        )}

        {filtered.map((row) => {
          const variant = (row.agreement_variant ?? 'standard') as keyof typeof AGREEMENT_VARIANTS
          return (
            <div
              key={row.id}
              className={`${ROW_GRID} border-b border-ink/[0.06] px-5 py-3.5 last:border-b-0 hover:bg-surface-pale/60`}
            >
              <span className="text-[11px] font-semibold text-body">{executedAtLabel(row)}</span>
              <span className="min-w-0">
                <Link
                  to={`/admin/agreements/${row.id}`}
                  className="block truncate text-[13px] font-extrabold text-ink hover:underline"
                >
                  {row.carrier_name}
                </Link>
                <span className="block truncate text-[11px] text-body">{row.company_name || '—'}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-semibold text-ink">{row.email}</span>
                <span className="block truncate text-[11px] text-body">
                  {row.carrier_mc ? `MC ${row.carrier_mc}` : 'MC —'} · {row.carrier_dot ? `DOT ${row.carrier_dot}` : 'DOT —'}
                </span>
              </span>
              <span className="text-[11px] font-semibold text-body">{laneOptionLabel(row.tier)}</span>
              <span>
                <Pill tone={variant === 'v2' ? 'red' : 'gray'}>{variantAdminLabel(row.agreement_variant)}</Pill>
                <span className="mt-1 block text-[10px] font-semibold text-muted">
                  <Pill tone={emailStatusTone(row.email_status)}>{emailStatusLabel(row.email_status)}</Pill>
                </span>
              </span>
              <span className="text-[13px] font-extrabold tabular-nums text-ink">
                {row.deposit_amount > 0 ? formatUsd(row.deposit_amount) : '—'}
              </span>
              <span className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void openPdf(row.pdf_path)}
                  disabled={!row.pdf_path}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink/[0.12] bg-white text-body transition hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                  aria-label={`Open the executed PDF for ${row.carrier_name}`}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </button>
              </span>
            </div>
          )
        })}
      </AdminCard>

      <p className="mt-3 px-1 text-[11px] font-medium text-body">
        Showing {filtered.length} of {rows.length} executed agreements · deposits are resolved server-side from the
        agreement version and lane option.
      </p>
    </div>
  )
}
