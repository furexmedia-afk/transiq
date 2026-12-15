import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { formatDateISO } from '@/lib/adminFormat'
import { insuranceStatus, type InsuranceState } from '@/lib/insurance'
import {
  AdminCard,
  PageTitle,
  Pill,
  SelectInput,
  TextInput,
} from '@/components/admin/ui'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 10

const ROW_GRID =
  'grid grid-cols-[minmax(190px,2fr)_96px_96px_minmax(120px,1fr)_minmax(170px,1.4fr)_64px_150px] items-center gap-x-3'

type InsuranceFilter = 'all' | 'expiring' | 'expired'
type SortMode = 'insurance' | 'name'

interface CarrierRow {
  id: string
  legal_name: string
  mc_number: string | null
  dot_number: string | null
  contact_name: string | null
  phone: string | null
  email: string | null
  address: string | null
  insurance_expiry: string | null
  created_at: string | null
}

const FILTER_CHIPS: { value: InsuranceFilter; label: string }[] = [
  { value: 'all', label: 'All carriers' },
  { value: 'expiring', label: 'Expiring ≤ 30 days' },
  { value: 'expired', label: 'Expired' },
]

export default function Carriers() {
  const navigate = useNavigate()
  const { roles } = useAuth()
  const canWrite = roles.some((role) => role === 'owner' || role === 'dispatch')

  const [searchParams, setSearchParams] = useSearchParams()
  const q = searchParams.get('q') ?? ''
  const filter = (searchParams.get('filter') ?? 'all') as InsuranceFilter
  const sort = (searchParams.get('sort') ?? 'insurance') as SortMode
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const [rows, setRows] = useState<CarrierRow[]>([])
  const [loadCounts, setLoadCounts] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [queryInput, setQueryInput] = useState(q)

  const patchParams = useCallback(
    (patch: Record<string, string>) => {
      const next = new URLSearchParams(searchParams)
      for (const [key, value] of Object.entries(patch)) {
        const drop = value === '' || (key === 'filter' && value === 'all') || (key === 'sort' && value === 'insurance')
        if (drop) next.delete(key)
        else next.set(key, value)
      }
      if (!('page' in patch)) next.delete('page')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  // Debounce the free-text search
  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (queryInput !== q) patchParams({ q: queryInput.trim() })
    }, 250)
    return () => window.clearTimeout(handle)
  }, [queryInput, q, patchParams])

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    let query = supabase
      .from('carriers')
      .select('id, legal_name, mc_number, dot_number, contact_name, phone, email, address, insurance_expiry, created_at')
      .order('legal_name')
      .limit(500)
    const term = q.trim()
    if (term.length >= 2) {
      const pattern = `%${term}%`
      query = query.or(
        `legal_name.ilike.${pattern},mc_number.ilike.${pattern},dot_number.ilike.${pattern},contact_name.ilike.${pattern},email.ilike.${pattern}`,
      )
    }
    const [carriersRes, loadsRes] = await Promise.all([
      query,
      supabase.from('loads').select('carrier_id').limit(5000),
    ])
    if (carriersRes.error) {
      setError(carriersRes.error.message)
      setRows([])
    } else {
      setRows((carriersRes.data ?? []) as CarrierRow[])
    }
    if (!loadsRes.error) {
      const counts = new Map<string, number>()
      for (const row of (loadsRes.data ?? []) as { carrier_id: string | null }[]) {
        if (!row.carrier_id) continue
        counts.set(row.carrier_id, (counts.get(row.carrier_id) ?? 0) + 1)
      }
      setLoadCounts(counts)
    }
    setLoading(false)
  }, [q])

  useEffect(() => {
    void load()
  }, [load])

  // Derived views: insurance state, filter, sort
  const withStatus = useMemo(
    () => rows.map((row) => ({ row, insurance: insuranceStatus(row.insurance_expiry) })),
    [rows],
  )
  const filtered = useMemo(() => {
    let list = withStatus
    if (filter === 'expiring') list = list.filter(({ insurance }) => insurance.state === 'expiring')
    else if (filter === 'expired') list = list.filter(({ insurance }) => insurance.state === 'expired')
    const sorted = [...list]
    if (sort === 'insurance') {
      sorted.sort((a, b) => {
        const dateA = a.row.insurance_expiry ? Date.parse(a.row.insurance_expiry) : Number.POSITIVE_INFINITY
        const dateB = b.row.insurance_expiry ? Date.parse(b.row.insurance_expiry) : Number.POSITIVE_INFINITY
        return dateA - dateB
      })
    } else {
      sorted.sort((a, b) => a.row.legal_name.localeCompare(b.row.legal_name))
    }
    return sorted
  }, [withStatus, filter, sort])

  const counts = useMemo(() => {
    let expiring = 0
    let expired = 0
    for (const { insurance } of withStatus) {
      if (insurance.state === 'expiring') expiring += 1
      if (insurance.state === 'expired') expired += 1
    }
    return { total: withStatus.length, expiring, expired }
  }, [withStatus])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const clampedPage = Math.min(page, pageCount)
  const pageRows = useMemo(
    () => filtered.slice((clampedPage - 1) * PAGE_SIZE, clampedPage * PAGE_SIZE),
    [filtered, clampedPage],
  )
  const showingFrom = filtered.length === 0 ? 0 : (clampedPage - 1) * PAGE_SIZE + 1
  const showingTo = Math.min(filtered.length, clampedPage * PAGE_SIZE)

  const hasFilters = q !== '' || filter !== 'all'

  const insurancePill = (state: InsuranceState) => {
    if (state === 'expired') return <Pill tone="red">Expired</Pill>
    if (state === 'expiring') return <Pill tone="amber">≤ 30 days</Pill>
    if (state === 'ok') return <Pill tone="green">Valid</Pill>
    return <Pill tone="gray">No date</Pill>
  }

  return (
    <div>
      {!isSupabaseConfigured && (
        <div role="alert" className="mb-4 rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
          Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<Building2 className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Carriers" />
        {canWrite && (
          <Link
            to="/admin/carriers/new"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-4 text-[11px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add Carrier
          </Link>
        )}
      </div>

      {/* Summary chips */}
      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Total carriers', value: counts.total, tone: 'text-ink' },
          { label: 'Expiring ≤ 30 days', value: counts.expiring, tone: counts.expiring > 0 ? 'text-warning-ink' : 'text-ink' },
          { label: 'Expired', value: counts.expired, tone: counts.expired > 0 ? 'text-danger-ink' : 'text-ink' },
        ].map(({ label, value, tone }) => (
          <AdminCard key={label} className="px-4 py-3 sm:px-5 sm:py-4">
            <p className={cn('text-2xl font-extrabold tabular-nums leading-none', tone)}>{value}</p>
            <p className="mt-1.5 text-[8px] font-extrabold uppercase leading-tight tracking-[0.18em] text-body sm:text-[9px]">
              {label}
            </p>
          </AdminCard>
        ))}
      </div>

      {/* Toolbar */}
      <AdminCard className="mb-4 flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="carrier_search" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
            Search
          </label>
          <Search className="pointer-events-none absolute left-3.5 top-[38px] h-4 w-4 text-muted" aria-hidden="true" />
          <TextInput
            id="carrier_search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Legal name, MC #, DOT #, contact…"
            className="h-11 pl-10"
            autoComplete="off"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:flex lg:items-end">
          <div>
            <label htmlFor="carrier_filter" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
              Insurance
            </label>
            <SelectInput id="carrier_filter" value={filter} onChange={(e) => patchParams({ filter: e.target.value })} className="h-11">
              {FILTER_CHIPS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <label htmlFor="carrier_sort" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
              Sort
            </label>
            <SelectInput id="carrier_sort" value={sort} onChange={(e) => patchParams({ sort: e.target.value })} className="h-11">
              <option value="insurance">Insurance expiry ↑</option>
              <option value="name">Name A–Z</option>
            </SelectInput>
          </div>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setQueryInput(''); patchParams({ q: '', filter: 'all' }) }}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/30 hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" /> Clear
          </button>
        )}
      </AdminCard>

      {error && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-danger-line/80 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger-ink">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="rounded-lg border border-danger-line px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide hover:bg-danger-soft">
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <AdminCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[1080px]">
            <div className={cn(ROW_GRID, 'border-b border-ink/[0.08] bg-ink/[0.02] px-5 py-3.5')}>
              {['Legal Name', 'MC #', 'DOT #', 'Phone', 'Insurance Expiry', 'Loads', 'Action'].map((heading) => (
                <span key={heading} className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-body">
                  {heading}
                </span>
              ))}
            </div>

            {loading ? (
              <div className="space-y-3 px-5 py-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-ink/[0.05]" />
                ))}
              </div>
            ) : pageRows.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <Truck className="mx-auto h-10 w-10 text-muted" strokeWidth={1.5} aria-hidden="true" />
                <p className="mt-4 text-sm font-bold text-ink">
                  {hasFilters ? 'No carriers match' : 'No carriers yet'}
                </p>
                <p className="mt-1 text-xs text-body">
                  {hasFilters ? 'Loosen the filters or clear them.' : 'Add your first carrier to start assigning fleet.'}
                </p>
                {!hasFilters && canWrite && (
                  <Link
                    to="/admin/carriers/new"
                    className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-white hover:bg-ink-soft"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add Carrier
                  </Link>
                )}
              </div>
            ) : (
              pageRows.map(({ row, insurance }) => {
                const highlight =
                  insurance.state === 'expired'
                    ? 'bg-danger-soft/60 hover:bg-danger-soft'
                    : insurance.state === 'expiring'
                      ? 'bg-warning-soft/60 hover:bg-warning-soft'
                      : 'hover:bg-ink/[0.02]'
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => navigate(`/admin/carriers/${row.id}`)}
                    className={cn(ROW_GRID, 'w-full border-b border-ink/[0.05] px-5 py-4 text-left last:border-0 transition', highlight)}
                    aria-label={`Open ${row.legal_name}`}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-[13px] font-extrabold leading-4 text-ink">
                        {insurance.state !== 'ok' && insurance.state !== 'none' && (
                          <ShieldAlert
                            className={cn('h-4 w-4 shrink-0', insurance.state === 'expired' ? 'text-danger-ink' : 'text-warning-ink')}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{row.legal_name}</span>
                      </span>
                      {row.contact_name && (
                        <span className="mt-0.5 block truncate pl-6 text-[10px] font-medium text-body">
                          {row.contact_name}
                        </span>
                      )}
                    </span>
                    <span className="truncate font-mono text-[11px] text-body">{row.mc_number ?? '—'}</span>
                    <span className="truncate font-mono text-[11px] text-body">{row.dot_number ?? '—'}</span>
                    <span className="truncate text-[12px] text-ink">{row.phone ?? '—'}</span>
                    <span className="flex items-center gap-2">
                      {insurancePill(insurance.state)}
                      <span className="text-[11px] tabular-nums text-body">{formatDateISO(row.insurance_expiry)}</span>
                    </span>
                    <span className="text-[12px] font-bold tabular-nums text-ink">{loadCounts.get(row.id) ?? 0}</span>
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-muted">
                      View →
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.06] px-5 py-3">
          <p className="text-[11px] font-semibold tabular-nums text-body">
            {filtered.length === 0 ? '0 carriers' : `Showing ${showingFrom}–${showingTo} of ${filtered.length}`}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => patchParams({ page: String(Math.max(1, clampedPage - 1)) })}
              disabled={clampedPage <= 1}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/[0.12] text-body transition hover:text-ink disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="px-2 text-[11px] font-bold tabular-nums text-body">
              Page {clampedPage} of {pageCount}
            </span>
            <button
              type="button"
              onClick={() => patchParams({ page: String(Math.min(pageCount, clampedPage + 1)) })}
              disabled={clampedPage >= pageCount}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/[0.12] text-body transition hover:text-ink disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </AdminCard>

      <p className="mt-4 flex items-center justify-center gap-2 text-center text-[10px] font-medium uppercase tracking-[0.25em] text-muted">
        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /> Rows highlighted amber/red need attention
      </p>
    </div>
  )
}
