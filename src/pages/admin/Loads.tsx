import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { formatDateISO, formatMoney } from '@/lib/adminFormat'
import { fetchLoads, type LoadListItem } from '@/lib/loadsQuery'
import { embedOne } from '@/lib/embeds'
import { AdminCard, PageTitle, Pill, SelectInput, TextInput, loadStatusTone } from '@/components/admin/ui'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 10

const COLUMN_GRID =
  'grid grid-cols-[minmax(110px,1.1fr)_minmax(96px,0.9fr)_104px_minmax(160px,1.6fr)_104px_120px_88px] items-center gap-x-3'

const STATUS_FILTERS = [
  { value: 'all', label: 'All statuses' },
  { value: 'booked', label: 'Booked' },
  { value: 'in_transit', label: 'In transit' },
  { value: 'delivered', label: 'Delivered' },
] as const

export default function Loads() {
  const navigate = useNavigate()
  const { roles } = useAuth()
  const canWrite = roles.some((role) => role === 'owner' || role === 'dispatch')

  const [searchParams, setSearchParams] = useSearchParams()
  const q = searchParams.get('q') ?? ''
  const status = searchParams.get('status') ?? 'all'
  const carrierId = searchParams.get('carrier') ?? 'all'
  const from = searchParams.get('from') ?? ''
  const to = searchParams.get('to') ?? ''
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const [carriers, setCarriers] = useState<{ id: string; legal_name: string }[]>([])
  const [rows, setRows] = useState<LoadListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [queryInput, setQueryInput] = useState(q)

  const patchParams = useCallback(
    (patch: Record<string, string>) => {
      const next = new URLSearchParams(searchParams)
      for (const [key, value] of Object.entries(patch)) {
        if (value === '' || (key === 'status' && value === 'all') || (key === 'carrier' && value === 'all')) {
          next.delete(key)
        } else {
          next.set(key, value)
        }
      }
      if (!('page' in patch)) next.delete('page') // any filter change resets to page 1
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  // Debounce the free-text search into the URL.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (queryInput !== q) patchParams({ q: queryInput.trim() })
    }, 250)
    return () => window.clearTimeout(handle)
  }, [queryInput, q, patchParams])

  // Carrier dropdown options
  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    supabase
      .from('carriers')
      .select('id, legal_name')
      .order('legal_name')
      .then(({ data, error: carriersError }) => {
        if (cancelled) return
        if (carriersError) {
          toast.error(`Could not load carriers: ${carriersError.message}`)
          return
        }
        setCarriers((data ?? []) as { id: string; legal_name: string }[])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { rows: data, error: fetchError } = await fetchLoads({ q, status, carrierId, from, to })
    setRows(data)
    setError(fetchError)
    setLoading(false)
  }, [q, status, carrierId, from, to])

  useEffect(() => {
    void load()
  }, [load])

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const clampedPage = Math.min(page, pageCount)
  const pageRows = useMemo(
    () => rows.slice((clampedPage - 1) * PAGE_SIZE, clampedPage * PAGE_SIZE),
    [rows, clampedPage],
  )
  const showingFrom = rows.length === 0 ? 0 : (clampedPage - 1) * PAGE_SIZE + 1
  const showingTo = Math.min(rows.length, clampedPage * PAGE_SIZE)

  const hasFilters = q !== '' || status !== 'all' || carrierId !== 'all' || from !== '' || to !== ''
  const clearFilters = () => {
    setQueryInput('')
    setSearchParams(new URLSearchParams(), { replace: true })
  }

  const pageNumbers = useMemo(() => {
    const window = 2
    const start = Math.max(1, Math.min(clampedPage - window, pageCount - window * 2))
    const end = Math.min(pageCount, start + window * 2)
    const numbers: number[] = []
    for (let n = Math.max(1, start); n <= end; n++) numbers.push(n)
    return numbers
  }, [clampedPage, pageCount])

  return (
    <div>
      {!isSupabaseConfigured && (
        <div role="alert" className="mb-4 rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
          Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<ListChecks className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Loads" />
        {canWrite && (
          <Link
            to="/admin/loads/new"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-4 text-[11px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add New Load
          </Link>
        )}
      </div>

      {/* Filter bar */}
      <AdminCard className="mb-4 flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="loads_search" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
            Search
          </label>
          <Search className="pointer-events-none absolute left-3.5 top-[38px] h-4 w-4 text-muted" aria-hidden="true" />
          <TextInput
            id="loads_search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Tracking ID, PRO # or carrier…"
            className="h-11 pl-10"
            autoComplete="off"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:contents">
          <div>
            <label htmlFor="filter_status" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
              Status
            </label>
            <SelectInput id="filter_status" value={status} onChange={(e) => patchParams({ status: e.target.value })} className="h-11">
              {STATUS_FILTERS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <label htmlFor="filter_carrier" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
              Carrier
            </label>
            <SelectInput id="filter_carrier" value={carrierId} onChange={(e) => patchParams({ carrier: e.target.value })} className="h-11">
              <option value="all">All carriers</option>
              {carriers.map((c) => (
                <option key={c.id} value={c.id}>{c.legal_name}</option>
              ))}
            </SelectInput>
          </div>
          <div>
            <label htmlFor="filter_from" className="mb-1.5 flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
              <CalendarDays className="h-3 w-3" aria-hidden="true" /> From
            </label>
            <TextInput id="filter_from" type="date" value={from} onChange={(e) => patchParams({ from: e.target.value })} className="h-11" />
          </div>
          <div>
            <label htmlFor="filter_to" className="mb-1.5 block text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">
              To
            </label>
            <TextInput id="filter_to" type="date" value={to} onChange={(e) => patchParams({ to: e.target.value })} className="h-11" />
          </div>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/30 hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" /> Clear
          </button>
        )}
      </AdminCard>

      {/* Records */}
      {error && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-danger-line/80 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger-ink">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-danger-line px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide hover:bg-danger-soft"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      <AdminCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[1080px]">
            {/* Header */}
            <div className={cn(COLUMN_GRID, 'border-b border-ink/[0.08] bg-ink/[0.02] px-5 py-3.5')}>
              {['# Tracking ID', 'PRO #', 'Status', 'Carrier', 'Start Date', '$ Round-Trip Rate', 'Action'].map((heading) => (
                <span key={heading} className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-body">
                  {heading}
                </span>
              ))}
            </div>

            {loading ? (
              <div className="space-y-3 px-5 py-6">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-xl bg-ink/[0.05]" />
                ))}
              </div>
            ) : pageRows.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <Truck className="mx-auto h-10 w-10 text-muted" strokeWidth={1.5} aria-hidden="true" />
                <p className="mt-4 text-sm font-bold text-ink">{hasFilters ? 'No loads match these filters' : 'No loads yet'}</p>
                <p className="mt-1 text-xs text-body">
                  {hasFilters ? 'Loosen the filters or clear them.' : 'Create the first load to start building the board.'}
                </p>
              </div>
            ) : (
              pageRows.map((row) => {
                const carrier = embedOne(row.carriers)
                return (
                  <div
                    key={row.id}
                    className={cn(COLUMN_GRID, 'border-b border-ink/[0.05] px-5 py-4 last:border-0 transition hover:bg-ink/[0.02]')}
                  >
                    <span className="text-[13px] font-extrabold tracking-tight text-ink">#{(row.pro_number || row.tracking_id).replace(/^#/, '')}</span>
                    <span className="truncate font-mono text-[11px] text-body" title={row.pro_number ?? ''}>
                      {row.pro_number ?? '—'}
                    </span>
                    <span>
                      <Pill tone={loadStatusTone(row.status)}>{row.status.replace('_', ' ')}</Pill>
                    </span>
                    <span className="truncate text-[12px] font-medium leading-4 text-ink" title={carrier?.legal_name ?? row.carrier_name ?? ''}>
                      {carrier?.legal_name ?? row.carrier_name ?? '—'}
                    </span>
                    <span className="text-[12px] tabular-nums text-ink">{formatDateISO(row.start_date)}</span>
                    <span className="text-[13px] font-extrabold tabular-nums text-ink">{formatMoney(row.round_trip_rate_cents)}</span>
                    <span>
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/loads/${row.id}/edit`)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.12] bg-white px-3 text-[10px] font-bold text-ink transition hover:border-ink/30 hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                      </button>
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Pagination footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.06] px-5 py-3">
          <p className="text-[11px] font-semibold tabular-nums text-body">
            {rows.length === 0 ? '0 loads' : `Showing ${showingFrom}–${showingTo} of ${rows.length} load${rows.length === 1 ? '' : 's'}`}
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
            {pageNumbers.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => patchParams({ page: String(n) })}
                aria-current={n === clampedPage ? 'page' : undefined}
                className={cn(
                  'h-8 w-8 rounded-lg border text-[11px] font-bold tabular-nums transition',
                  n === clampedPage
                    ? 'border-ink bg-ink text-white'
                    : 'border-ink/[0.12] text-body hover:text-ink',
                )}
              >
                {n}
              </button>
            ))}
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
    </div>
  )
}
