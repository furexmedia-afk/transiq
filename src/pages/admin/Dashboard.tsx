import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CalendarClock,
  CheckCircle2,
  ListChecks,
  Loader2,
  PackageOpen,
  Pencil,
  FileSignature,
  Inbox,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  ArrowRight,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { formatMoney, formatDateISO } from '@/lib/adminFormat'
import { fetchLoads, fetchStatusCounts, type LoadListItem } from '@/lib/loadsQuery'
import { embedOne } from '@/lib/embeds'
import {
  AdminCard,
  PageTitle,
  Pill,
  loadStatusTone,
} from '@/components/admin/ui'
import { cn } from '@/lib/utils'

const ROW_GRID =
  'grid grid-cols-[minmax(96px,1fr)_104px_minmax(150px,1.5fr)_96px_86px_110px_104px_112px] items-center gap-x-3'

const STATUS_CARDS = [
  { status: 'booked', label: 'Booked', icon: PackageOpen, tone: 'amber' as const },
  { status: 'in_transit', label: 'In Transit', icon: Truck, tone: 'blue' as const },
  { status: 'delivered', label: 'Delivered', icon: CheckCircle2, tone: 'green' as const },
]

export default function Dashboard() {
  const navigate = useNavigate()
  const { roles } = useAuth()
  const canWrite = roles.some((role) => role === 'owner' || role === 'dispatch')

  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [loads, setLoads] = useState<LoadListItem[]>([])
  const [counts, setCounts] = useState<{ booked: number | null; in_transit: number | null; delivered: number | null }>({
    booked: null,
    in_transit: null,
    delivered: null,
  })
  const [rateConCount, setRateConCount] = useState<number | null>(null)
  const [agreementCounts, setAgreementCounts] = useState<{ total: number; v2: number } | null>(null)
  const [dispatchCounts, setDispatchCounts] = useState<{ total: number; signed: number } | null>(null)
  const [quoteCounts, setQuoteCounts] = useState<{ total: number; fresh: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LoadListItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Debounce the search box
  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQuery(query.trim()), 250)
    return () => window.clearTimeout(handle)
  }, [query])

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const [statusCounts, { rows, error: fetchError }, rateConsRes] = await Promise.all([
      fetchStatusCounts(),
      fetchLoads({ q: debouncedQuery, limit: debouncedQuery ? 50 : 10 }),
      supabase.from('rate_cons').select('id', { count: 'exact', head: true }),
    ])
    setCounts(statusCounts)
    setLoads(rows)
    setRateConCount(rateConsRes.error ? null : rateConsRes.count ?? 0)
    if (fetchError) setError(fetchError)
    setLoading(false)
  }, [debouncedQuery])

  useEffect(() => {
    void load()
  }, [load])

  // Carrier agreements executed from the public pages (Standard $500 / V2 $1,000)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return
    let cancelled = false
    void (async () => {
      const [all, v2] = await Promise.all([
        supabase.from('carrier_agreement_submissions').select('id', { count: 'exact', head: true }),
        supabase.from('carrier_agreement_submissions').select('id', { count: 'exact', head: true }).eq('agreement_variant', 'v2'),
      ])
      if (cancelled) return
      setAgreementCounts({ total: all.count ?? 0, v2: v2.count ?? 0 })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Website quote requests (round 14b A4) — total + how many are still New
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return
    let cancelled = false
    void (async () => {
      const [all, fresh] = await Promise.all([
        supabase.from('quote_requests').select('id', { count: 'exact', head: true }),
        supabase.from('quote_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      ])
      if (cancelled) return
      setQuoteCounts({ total: all.count ?? 0, fresh: fresh.count ?? 0 })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Dispatch service agreements (staff-created, client signs online)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return
    let cancelled = false
    void (async () => {
      const [all, signed] = await Promise.all([
        supabase.from('dispatch_agreements').select('id', { count: 'exact', head: true }),
        supabase.from('dispatch_agreements').select('id', { count: 'exact', head: true }).eq('status', 'signed'),
      ])
      if (cancelled) return
      setDispatchCounts({ total: all.count ?? 0, signed: signed.count ?? 0 })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const confirmDelete = async () => {
    if (!deleteTarget || !supabase) return
    setDeleting(true)
    const { error: deleteError } = await supabase.from('loads').delete().eq('id', deleteTarget.id)
    setDeleting(false)
    setDeleteTarget(null)
    if (deleteError) {
      toast.error(`Delete failed: ${deleteError.message}`)
      return
    }
    toast.success(`Load #${(deleteTarget.pro_number || deleteTarget.tracking_id).replace(/^#/, '')} deleted`)
    void load()
  }

  const searching = debouncedQuery.length >= 2
  const visibleLoads = useMemo(() => (searching ? loads : loads.slice(0, 10)), [loads, searching])

  return (
    <div>
      {/* Backend missing notice */}
      {!isSupabaseConfigured && (
        <div
          role="alert"
          className="mb-5 rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium leading-5 text-warning-ink"
        >
          Backend not connected yet — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to{' '}
          <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart. Live numbers appear once the Step 2 migration is applied.
        </div>
      )}

      {/* Status count cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STATUS_CARDS.map(({ status, label, icon: Icon, tone }) => (
          <button
            key={status}
            type="button"
            onClick={() => navigate(`/admin/loads?status=${status}`)}
            className="group rounded-2xl border border-ink/[0.06] bg-white p-5 text-left shadow-[0_18px_50px_-24px_rgba(15,23,42,0.35)] outline-none transition hover:border-ink/15 focus-visible:ring-2 focus-visible:ring-ink/60 sm:p-6"
            aria-label={`View ${label} loads`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink/[0.05] transition group-hover:bg-ink/[0.08]">
              <Icon className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
            </div>
            <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.25em] text-body">
              {label}
            </p>
            <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight text-ink">
              {counts[status as keyof typeof counts] ?? '—'}
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted transition group-hover:text-ink">
              <Pill tone={tone}>{label}</Pill>
            </p>
          </button>
        ))}

        <Link
          to="/admin/agreements"
          className="group rounded-2xl border border-ink/[0.06] bg-white p-5 shadow-[0_18px_50px_-24px_rgba(15,23,42,0.35)] outline-none transition hover:border-ink/15 focus-visible:ring-2 focus-visible:ring-ink/60 sm:p-6"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink/[0.05] transition group-hover:bg-ink/[0.08]">
            <FileSignature className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.25em] text-body">
            Carrier Agreements
          </p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight text-ink">
            {agreementCounts?.total ?? '—'}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted transition group-hover:text-ink">
            <Pill tone="gray">Standard – $500</Pill>
            <Pill tone="red">V2 – $1,000</Pill>
          </p>
        </Link>

        <Link
          to="/admin/dispatch-agreements"
          className="group rounded-2xl border border-ink/[0.06] bg-white p-5 shadow-[0_18px_50px_-24px_rgba(15,23,42,0.35)] outline-none transition hover:border-ink/15 focus-visible:ring-2 focus-visible:ring-ink/60 sm:p-6"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink/[0.05] transition group-hover:bg-ink/[0.08]">
            <FileSignature className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.25em] text-body">
            Dispatch Agreements
          </p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight text-ink">
            {dispatchCounts?.total ?? '—'}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted transition group-hover:text-ink">
            <Pill tone="gray">Sent</Pill>
            <Pill tone="green">{dispatchCounts ? `${dispatchCounts.signed} signed` : 'Signed'}</Pill>
          </p>
        </Link>

        <Link
          to="/admin/ratecons"
          className="group rounded-2xl border border-ink/[0.06] bg-white p-5 shadow-[0_18px_50px_-24px_rgba(15,23,42,0.35)] outline-none transition hover:border-ink/15 focus-visible:ring-2 focus-visible:ring-ink/60 sm:p-6"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink/[0.05] transition group-hover:bg-ink/[0.08]">
            <Receipt className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.25em] text-body">
            Rate Confirmations
          </p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight text-ink">
            {rateConCount ?? '—'}
          </p>
          <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.18em] text-muted transition group-hover:text-ink">
            View History →
          </p>
        </Link>

        <Link
          to="/admin/quotes"
          className="group rounded-2xl border border-ink/[0.06] bg-white p-5 shadow-[0_18px_50px_-24px_rgba(15,23,42,0.35)] outline-none transition hover:border-ink/15 focus-visible:ring-2 focus-visible:ring-ink/60 sm:p-6"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink/[0.05] transition group-hover:bg-ink/[0.08]">
            <Inbox className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.25em] text-body">
            Quote Requests
          </p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight text-ink">
            {quoteCounts?.total ?? '—'}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted transition group-hover:text-ink">
            <Pill tone={quoteCounts && quoteCounts.fresh > 0 ? 'red' : 'gray'}>
              {quoteCounts ? `${quoteCounts.fresh} new` : 'New → Contacted → Closed'}
            </Pill>
          </p>
        </Link>
      </div>

      {/* Loads table */}
      <div className="mt-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <PageTitle
            icon={<ListChecks className="h-6 w-6" strokeWidth={2} aria-hidden="true" />}
            title={searching ? `Loads matching “${debouncedQuery}”` : 'Recent Loads'}
          />
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64 sm:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tracking ID, PRO # or carrier…"
                aria-label="Search loads by tracking ID, PRO number or carrier name"
                className="h-11 w-full rounded-xl border border-ink/[0.08] bg-surface pl-10 pr-9 text-[13px] font-medium text-ink outline-none transition placeholder:text-muted focus:border-ink/25 focus:bg-white focus:ring-2 focus:ring-ink/50"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-ink/[0.05] hover:text-ink"
                >
                  ×
                </button>
              )}
            </div>
            <Link
              to="/admin/loads"
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-ink transition hover:border-ink/30 hover:text-ink"
            >
              View All Loads <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {error && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-danger-line/80 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger-ink">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-danger-line px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide hover:bg-danger-soft"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
            </button>
          </div>
        )}

        <AdminCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[1120px]">
              {/* Header row */}
              <div className={cn(ROW_GRID, 'border-b border-ink/[0.08] bg-ink/[0.02] px-5 py-3.5')}>
                {['# Tracking ID', 'Status', 'Carrier', 'PRO #', '$ Round-Trip Rate', 'Start Date', 'Action'].map((heading) => (
                  <span
                    key={heading}
                    className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-body"
                  >
                    {heading}
                  </span>
                ))}
              </div>

              {/* Rows */}
              {loading ? (
                <div className="space-y-3 px-5 py-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-ink/[0.05]" />
                  ))}
                </div>
              ) : visibleLoads.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <Truck className="mx-auto h-10 w-10 text-muted" strokeWidth={1.5} aria-hidden="true" />
                  <p className="mt-4 text-sm font-bold text-ink">
                    {searching ? 'No loads match that search' : 'No loads yet'}
                  </p>
                  <p className="mt-1 text-xs text-body">
                    {searching
                      ? 'Try a different tracking ID, PRO number or carrier.'
                      : 'Add your first load to start building the board.'}
                  </p>
                  {!searching && canWrite && (
                    <Link
                      to="/admin/loads/new"
                      className="mt-5 inline-flex h-11 items-center rounded-xl bg-brand px-5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-white shadow-[0_14px_30px_-18px_rgba(180,18,17,0.9)] transition hover:bg-brand-dark"
                    >
                      + Add New Load
                    </Link>
                  )}
                </div>
              ) : (
                visibleLoads.map((loadRow) => {
                  const carrier = embedOne(loadRow.carriers)
                  const driver = embedOne(loadRow.drivers)
                  return (
                    <div
                      key={loadRow.id}
                      className={cn(ROW_GRID, 'border-b border-ink/[0.05] px-5 py-4 last:border-0 hover:bg-ink/[0.02]')}
                    >
                      <span className="text-[13px] font-extrabold tracking-tight text-ink">
                        #{(loadRow.pro_number || loadRow.tracking_id).replace(/^#/, '')}
                      </span>
                      <span>
                        <Pill tone={loadStatusTone(loadRow.status)}>{loadRow.status.replace('_', ' ')}</Pill>
                      </span>
                      <span className="text-[12px] font-medium leading-4 text-ink">
                        {carrier?.legal_name ?? loadRow.carrier_name ?? driver?.name ?? loadRow.driver_name ?? '—'}
                      </span>
                      <span className="truncate font-mono text-[11px] text-body" title={loadRow.pro_number ?? ''}>
                        {loadRow.pro_number ?? '—'}
                      </span>
                      <span className="text-[13px] font-extrabold tabular-nums text-ink">
                        {formatMoney(loadRow.round_trip_rate_cents)}
                      </span>
                      <span className="text-[12px] tabular-nums text-ink">
                        {formatDateISO(loadRow.start_date)}
                      </span>
                      <span className="flex flex-col items-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/loads/${loadRow.id}/edit`)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.12] bg-white px-3 text-[10px] font-bold text-ink transition hover:border-ink/30 hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(loadRow)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.12] bg-white px-3 text-[10px] font-bold text-ink transition hover:border-danger-line hover:text-danger-ink"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                          </button>
                        )}
                      </span>
                    </div>
                  )
                })
              )}
            </div>
          </div>
          {!searching && loads.length > 0 && (
            <div className="flex items-center justify-between gap-3 border-t border-ink/[0.06] px-5 py-3">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /> Latest first · showing {visibleLoads.length}
              </p>
              <Link to="/admin/loads" className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:text-ink">
                View all →
              </Link>
            </div>
          )}
        </AdminCard>
      </div>

      {/* Delete confirmation overlay */}
      {deleteTarget && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Delete load"
          className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm"
        >
          <AdminCard className="w-full max-w-md p-6">
            <h2 className="text-base font-extrabold text-ink">
              Delete #{deleteTarget.pro_number || deleteTarget.tracking_id}?
            </h2>
            <p className="mt-2 text-[12px] leading-5 text-body">
              This permanently removes the load, its stops and its Rate Confirmation record. This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-xl border border-ink/[0.12] px-4 text-[11px] font-bold uppercase tracking-widest text-ink hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-danger-ink px-4 text-[11px] font-bold uppercase tracking-widest text-white hover:bg-danger-ink disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Delete
              </button>
            </div>
          </AdminCard>
        </div>
      )}
    </div>
  )
}
