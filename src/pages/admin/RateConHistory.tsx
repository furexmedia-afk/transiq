import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  DollarSign,
  FileSignature,
  FileText,
  History,
  PenLine,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  CheckCircle2,
} from 'lucide-react'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { formatDateISO, formatMoney } from '@/lib/adminFormat'
import { AdminCard, Pill, TextInput } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { embedOne } from '@/lib/embeds'
import { useAuth } from '@/lib/auth'
import { toast } from 'sonner'
import { RateconStatusBadge } from '@/components/admin/RateconStatusBadge'
import { displayRateconStatus } from '@/lib/rateconDisplay'

type HistoryStatus = 'issued' | 'signed' | 'superseded' | 'voided'
const FETCH_STATUSES: HistoryStatus[] = ['issued', 'signed', 'superseded', 'voided']

interface HistoryRow {
  id: string
  pro_number: string | null
  revision: number
  status: HistoryStatus
  doc_id: string
  pdf_path: string | null
  signed_pdf_path: string | null
  issued_at: string | null
  signed_at: string | null
  signer_name: string | null
  created_at: string
  token_expires_at: string | null
  field_snapshot: Record<string, unknown>
  loads: { tracking_id: string } | { tracking_id: string }[] | null
  carriers: { legal_name: string } | { legal_name: string }[] | null
}

// ── Legacy (pre-migration rate_cons) rows, shown collapsed at the bottom ─────
interface LegacyRateConRow {
  id: string
  doc_id: string
  load_id: string
  signature_carrier: string | null
  payment_status: string
  total_rate_cents: number | null
  created_at: string
  loads: {
    tracking_id: string
    pro_number: string | null
    carriers: { legal_name: string | null } | { legal_name: string | null }[] | null
    drivers: { name: string | null } | { name: string | null }[] | null
    equipment: { truck_number: string | null } | { truck_number: string | null }[] | null
  } | null
}

const LEGACY_ROW_GRID =
  'grid grid-cols-[minmax(120px,1.1fr)_minmax(170px,1.7fr)_minmax(140px,1.3fr)_minmax(110px,1fr)_110px] items-center gap-x-4'

const ACTION_BUTTON =
  'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink/[0.12] bg-white text-body transition hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-35'

const snapString = (snapshot: Record<string, unknown>, key: string): string => {
  const value = snapshot[key]
  return typeof value === 'string' ? value.trim() : ''
}
const snapNumber = (snapshot: Record<string, unknown>, key: string): number | null => {
  const value = snapshot[key]
  if (value == null) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** One stat card in the legacy design language (white card, gray icon tile). */
function StatCard({
  icon: Icon,
  value,
  label,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  value: string
  label: string
}) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-ink/[0.06] bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-ink/[0.04]">
        <Icon className="h-6 w-6 text-ink" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-2xl font-extrabold tabular-nums leading-none tracking-tight text-ink" title={value}>
          {value}
        </span>
        <span className="mt-1.5 block text-[10px] font-extrabold uppercase leading-tight tracking-[0.14em] text-body">
          {label}
        </span>
      </span>
    </div>
  )
}

export default function RateConHistory() {
  const navigate = useNavigate()
  const { roles } = useAuth()
  const canVoid = roles.includes('owner') || roles.includes('dispatch')

  const [rows, setRows] = useState<HistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  // Legacy panel state
  const [legacyRows, setLegacyRows] = useState<LegacyRateConRow[]>([])
  const [legacyLoading, setLegacyLoading] = useState(true)
  const [legacyError, setLegacyError] = useState<string | null>(null)
  const [legacyQuery, setLegacyQuery] = useState('')

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    const { data, error } = await supabase
      .from('ratecons')
      .select(
        'id, pro_number, revision, status, doc_id, pdf_path, signed_pdf_path, issued_at, signed_at, signer_name, created_at, token_expires_at, field_snapshot, loads(tracking_id), carriers(legal_name)',
      )
      .in('status', FETCH_STATUSES)
      .order('issued_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) {
      setLoadError(
        /ratecons|sign_token_revision|job_log/i.test(error.message)
          ? 'The ratecons tables are not set up yet — an owner must apply the pending migrations (20261201020000, 20261201030000, 20261201040000) first.'
          : error.message,
      )
      setRows([])
    } else {
      setRows((data ?? []) as unknown as HistoryRow[])
    }
    setLoading(false)
  }, [])

  const loadLegacy = useCallback(async () => {
    if (!supabase) {
      setLegacyLoading(false)
      return
    }
    setLegacyLoading(true)
    setLegacyError(null)
    const { data, error } = await supabase
      .from('rate_cons')
      .select('id, doc_id, load_id, signature_carrier, payment_status, total_rate_cents, created_at, loads!inner(tracking_id, pro_number, carriers(legal_name), drivers(name), equipment(truck_number))')
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) setLegacyError(error.message)
    else setLegacyRows((data ?? []) as unknown as LegacyRateConRow[])
    setLegacyLoading(false)
  }, [])

  useEffect(() => {
    void load()
    void loadLegacy()
  }, [load, loadLegacy])

  const carrierOf = useCallback((row: HistoryRow): string => {
    const snapshot = (row.field_snapshot ?? {}) as Record<string, unknown>
    const fromSnapshot = snapString(snapshot, 'carrier_name')
    return fromSnapshot || embedOne(row.carriers)?.legal_name || '—'
  }, [])


  const driverOf = useCallback((row: HistoryRow): string => snapString((row.field_snapshot ?? {}) as Record<string, unknown>, 'carrier_driver_name') || '—', [])
  const truckOf = useCallback((row: HistoryRow): string => snapString((row.field_snapshot ?? {}) as Record<string, unknown>, 'carrier_truck') || '—', [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((row) => {
      const snapshot = (row.field_snapshot ?? {}) as Record<string, unknown>
      const haystack = [
        row.pro_number,
        row.doc_id,
        snapString(snapshot, 'carrier_name'),
        snapString(snapshot, 'carrier_driver_name'),
        snapString(snapshot, 'carrier_truck'),
        embedOne(row.carriers)?.legal_name,
        embedOne(row.loads)?.tracking_id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [rows, query])

  // Stats mirror the legacy design: totals across every record on file.
  const totals = useMemo(() => {
    const freightCents = rows.reduce((sum, row) => sum + (snapNumber((row.field_snapshot ?? {}) as Record<string, unknown>, 'total_rate_cents') ?? 0), 0)
    const signed = rows.filter((row) => row.status === 'signed').length
    return { count: rows.length, freightCents, signed }
  }, [rows])

  const viewPdf = useCallback(async (path: string | null, label: string) => {
    if (!supabase) return
    if (!path) {
      toast.error(`No ${label} PDF is stored for this RateCon yet.`)
      return
    }
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 120)
    if (error || !data?.signedUrl) {
      toast.error(`Could not open the ${label} PDF: ${error?.message ?? 'unknown error'}`)
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }, [])

  const voidRow = useCallback(
    async (row: HistoryRow) => {
      if (!supabase || !canVoid) return
      if (displayRateconStatus(row.status, row.token_expires_at) !== 'active') {
        toast.error('Only active Rate Confirmations can be voided.')
        return
      }
      if (
        !window.confirm(
          `Void Rev ${row.revision} of PRO #${row.pro_number ?? row.doc_id}?\n\nThe carrier's signing link stops working immediately. Signed documents cannot be voided.`,
        )
      ) {
        return
      }
      setBusyId(`${row.id}:void`)
      const { data, error } = await supabase
        .from('ratecons')
        .update({ status: 'voided' })
        .eq('id', row.id)
        .in('status', ['issued', 'superseded'])
        .select('id')
      setBusyId(null)
      if (error) {
        toast.error(`Could not void: ${error.message}`)
        return
      }
      if (!data || data.length === 0) {
        toast.error('This RateCon is no longer active (it may have been signed) — refresh and check.')
      } else {
        toast.success(`Rev ${row.revision} voided. The signing link no longer works.`)
      }
      void load()
    },
    [canVoid, load],
  )

  const legacyFiltered = useMemo(() => {
    const q = legacyQuery.trim().toLowerCase()
    if (!q) return legacyRows
    return legacyRows.filter((row) =>
      [
        row.loads?.pro_number,
        row.loads?.tracking_id,
        embedOne(row.loads?.carriers ?? null)?.legal_name,
        embedOne(row.loads?.drivers ?? null)?.name,
        embedOne(row.loads?.equipment ?? null)?.truck_number,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [legacyRows, legacyQuery])

  const legacyTotals = useMemo(() => {
    const freightValue = legacyRows.reduce((sum, row) => sum + (row.total_rate_cents ?? 0), 0)
    const signed = legacyRows.filter((row) => Boolean(row.signature_carrier)).length
    return { count: legacyRows.length, freightValue, signed }
  }, [legacyRows])

  return (
    <div>
      {!isSupabaseConfigured && (
        <div role="alert" className="mb-5 rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
          Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
        </div>
      )}

      {/* ── Stat cards (legacy design language) ─────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={FileText} value={String(totals.count)} label="Total Rate Confirmations" />
        <StatCard icon={DollarSign} value={formatMoney(totals.freightCents, '$0.00')} label="Total Freight Value" />
        <StatCard icon={FileSignature} value={String(totals.signed)} label="Signed by Carrier" />
        <Link
          to="/admin/ratecon"
          className="flex items-center justify-center gap-2 rounded-2xl bg-brand p-5 text-sm font-extrabold uppercase tracking-[0.18em] text-white shadow-[0_10px_30px_-12px_rgba(180,18,17,0.8)] transition hover:bg-brand-dark"
        >
          <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" /> Create New Ratecon
        </Link>
      </div>

      {/* ── Rate Confirmation Records ───────────────────────────────────── */}
      <section className="mt-5 overflow-hidden rounded-2xl border border-ink/[0.06] bg-white shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-3 border-b border-danger-line bg-danger-soft px-6 py-3 text-[12px] font-medium text-danger-ink">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-danger-line px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide hover:bg-danger-soft"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/[0.06] px-6 py-5">
          <h2 className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-ink">
            <History className="h-5 w-5 text-ink" strokeWidth={2.2} aria-hidden="true" />
            Rate Confirmation Records
            <span className="rounded-full bg-ink/[0.06] px-2.5 py-1 text-[10px] font-bold tabular-nums text-body">
              {filtered.length}{filtered.length !== rows.length ? ` of ${rows.length}` : ''} record{rows.length === 1 ? '' : 's'}
            </span>
          </h2>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative w-full sm:w-80 lg:w-96">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by PRO #, Carrier, Driver, Truck…"
                aria-label="Search Rate Confirmation records"
                className="h-11 w-full rounded-xl border border-ink/[0.05] bg-ink/[0.03] pl-11 pr-4 text-[13px] font-medium text-ink outline-none transition placeholder:text-muted focus:border-ink/15 focus:bg-white focus:ring-2 focus:ring-ink/10"
              />
            </div>
            <button type="button" onClick={() => void load()} className={ACTION_BUTTON} title="Refresh" aria-label="Refresh">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1020px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink/[0.07]">
                <th className="px-6 py-3.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">PRO #</th>
                <th className="px-6 py-3.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">Carrier</th>
                <th className="px-6 py-3.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">Driver</th>
                <th className="px-6 py-3.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">Truck</th>
                <th className="px-6 py-3.5 text-right text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">Total Rate</th>
                <th className="px-6 py-3.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">Date</th>
                <th className="px-6 py-3.5 text-right text-[10px] font-extrabold uppercase tracking-[0.16em] text-body">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-ink/[0.05]">
                    <td colSpan={7} className="px-6 py-4">
                      <div className="h-9 animate-pulse rounded-xl bg-ink/[0.05]" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-14 text-center">
                    <FileText className="mx-auto h-10 w-10 text-muted" strokeWidth={1.5} aria-hidden="true" />
                    <p className="mt-4 text-sm font-bold text-ink">
                      {query.trim() ? 'No Rate Confirmations match your search' : 'No Rate Confirmations yet'}
                    </p>
                    <p className="mt-1 text-xs text-body">
                      {query.trim() ? 'Try a different PRO #, carrier, driver or truck.' : 'Issued Rate Confirmations will appear here.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const carrier = carrierOf(row)
                  const snapshot = (row.field_snapshot ?? {}) as Record<string, unknown>
                  const totalCents = snapNumber(snapshot, 'total_rate_cents')
                  const display = displayRateconStatus(row.status, row.token_expires_at)
                  const isActive = display === 'active'
                  const isSigned = row.status === 'signed'
                  const busy = busyId === `${row.id}:void`
                  const printPath = isSigned ? row.signed_pdf_path : row.pdf_path
                  return (
                    <tr
                      key={row.id}
                      className="border-b border-ink/[0.05] transition-colors hover:bg-ink/[0.02]"
                    >
                      <td className="px-6 py-4">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-extrabold tracking-tight text-ink">{row.pro_number ?? '—'}</span>
                          <RateconStatusBadge status={row.status} tokenExpiresAt={row.token_expires_at} showIcon className="px-2 py-0.5" />
                        </span>
                        <span className="mt-0.5 block font-mono text-[9px] text-muted">{row.doc_id}</span>
                      </td>
                      <td className="max-w-[260px] px-6 py-4">
                        <span className="block truncate text-[13px] font-extrabold text-ink" title={carrier}>{carrier}</span>
                      </td>
                      <td className="max-w-[220px] px-6 py-4">
                        <span className="block truncate text-[12px] font-medium text-body" title={driverOf(row)}>{driverOf(row)}</span>
                      </td>
                      <td className="px-6 py-4 text-[12px] font-medium text-body">{truckOf(row)}</td>
                      <td className="whitespace-nowrap px-6 py-4 text-right text-[15px] font-extrabold tabular-nums text-ink">
                        {totalCents == null ? '—' : formatMoney(totalCents)}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-[13px] font-semibold tabular-nums text-ink">
                        {formatDateISO(row.issued_at ?? row.created_at)}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            className={ACTION_BUTTON}
                            title={isSigned ? 'View / print the signed PDF' : 'View / print the issued PDF'}
                            aria-label={isSigned ? 'View / print the signed PDF' : 'View / print the issued PDF'}
                            disabled={!printPath || busy}
                            onClick={() => void viewPdf(printPath, isSigned ? 'signed' : 'issued')}
                          >
                            <Printer className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={ACTION_BUTTON}
                            title={
                              isActive
                                ? 'Edit & Resend — opens the form prefilled; UPDATE & RESEND emails the carrier automatically (issues Rev N+1; this revision stays ACTIVE)'
                                : 'Only active Rate Confirmations can be edited'
                            }
                            aria-label="Edit rate confirmation"
                            disabled={busy || !isActive}
                            onClick={() => navigate(`/admin/ratecons/new?ratecon_id=${row.id}`)}
                          >
                            <PenLine className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={cn(ACTION_BUTTON, 'hover:border-danger-line hover:text-danger-ink')}
                            title={
                              !canVoid
                                ? 'Only owner/dispatch can void a Rate Confirmation'
                                : isActive
                                  ? 'Void — the signing link stops working (owner/dispatch)'
                                  : 'Only active Rate Confirmations can be voided'
                            }
                            aria-label="Void RateCon"
                            disabled={busy || !canVoid || !isActive}
                            onClick={() => void voidRow(row)}
                          >
                            {busy ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-ink/[0.06] px-6 py-3 text-[9px] font-bold uppercase tracking-[0.18em] text-muted">
          RateCons are legal documents — nothing is deleted, void instead. Signed PDFs carry the carrier signature.
        </p>
      </section>

      {/* ── Legacy rate_cons panel (pre-migration records) ─────────────────── */}
      <details className="mt-5">
        <summary className="cursor-pointer select-none text-[11px] font-extrabold uppercase tracking-[0.22em] text-muted transition hover:text-body">
          Legacy Rate Confirmation records (pre-migration rate_cons table)
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <AdminCard className="flex items-center gap-4 p-4 sm:p-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ink/[0.05]">
              <Receipt className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-2xl font-extrabold tabular-nums leading-none text-ink">{legacyTotals.count}</span>
              <span className="mt-1.5 block text-[9px] font-extrabold uppercase leading-tight tracking-[0.18em] text-body">Legacy<br />Records</span>
            </span>
          </AdminCard>
          <AdminCard className="flex items-center gap-4 p-4 sm:p-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ink/[0.05]">
              <DollarSign className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-xl font-extrabold tabular-nums leading-none text-ink sm:text-2xl">{formatMoney(legacyTotals.freightValue, '$0.00')}</span>
              <span className="mt-1.5 block text-[9px] font-extrabold uppercase leading-tight tracking-[0.18em] text-body">Total Freight Value</span>
            </span>
          </AdminCard>
          <AdminCard className="flex items-center gap-4 p-4 sm:p-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ink/[0.05]">
              <FileSignature className="h-6 w-6 text-ink" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-2xl font-extrabold tabular-nums leading-none text-ink">{legacyTotals.signed}</span>
              <span className="mt-1.5 block text-[9px] font-extrabold uppercase leading-tight tracking-[0.18em] text-body">Signed (legacy)</span>
            </span>
          </AdminCard>
          <Link
            to="/admin/ratecon"
            className="flex items-center justify-center rounded-2xl border border-ink/[0.15] p-4 text-[11px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink hover:text-ink sm:p-5"
          >
            Open Legacy RateCon →
          </Link>
        </div>

        <AdminCard className="mt-3 overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-ink/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-body">{legacyFiltered.length} record{legacyFiltered.length === 1 ? '' : 's'}</span>
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <TextInput
                value={legacyQuery}
                onChange={(e) => setLegacyQuery(e.target.value)}
                placeholder="Search legacy records…"
                className="h-11 pl-11"
                aria-label="Search legacy Rate Confirmation records"
              />
            </div>
          </div>
          {legacyError && (
            <div role="alert" className="border-b border-danger-line bg-danger-soft px-5 py-3 text-[12px] font-medium text-danger-ink">{legacyError}</div>
          )}
          <div className="overflow-x-auto">
            <div className="min-w-[880px]">
              <div className={cn(LEGACY_ROW_GRID, 'border-b border-ink/[0.08] bg-ink/[0.02] px-5 py-3')}>
                {['PRO #', 'Carrier', 'Driver', 'Truck', 'Total Rate'].map((heading, index) => (
                  <span key={heading} className={cn('text-[9px] font-extrabold uppercase tracking-[0.2em] text-body', index === 4 && 'text-right')}>
                    {heading}
                  </span>
                ))}
              </div>
              {legacyLoading ? (
                <div className="space-y-3 px-5 py-6">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-ink/[0.05]" />
                  ))}
                </div>
              ) : legacyFiltered.length === 0 ? (
                <div className="px-6 py-10 text-center text-[12px] font-semibold text-body">
                  {legacyQuery ? 'No legacy records match your search.' : 'No legacy records.'}
                </div>
              ) : (
                legacyFiltered.map((row) => {
                  const pro = row.loads?.pro_number ?? row.loads?.tracking_id ?? '—'
                  const signed = Boolean(row.signature_carrier)
                  return (
                    <div
                      key={row.id}
                      className={cn(LEGACY_ROW_GRID, 'w-full border-b border-ink/[0.05] px-5 py-4 text-left transition last:border-0 hover:bg-ink/[0.03]')}
                      title={row.doc_id}
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-extrabold tracking-tight text-ink">{pro}</span>
                        {signed && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.15em] text-success-ink">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Signed
                          </span>
                        )}
                      </span>
                      <span className="text-[12px] font-extrabold leading-4 text-ink">
                        {embedOne(row.loads?.carriers ?? null)?.legal_name ?? '—'}
                      </span>
                      <span className="text-[12px] text-body">{embedOne(row.loads?.drivers ?? null)?.name ?? '—'}</span>
                      <span className="font-mono text-[11px] text-body">{embedOne(row.loads?.equipment ?? null)?.truck_number ?? '—'}</span>
                      <span className="text-right text-[13px] font-extrabold tabular-nums text-ink">{formatMoney(row.total_rate_cents)}</span>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </AdminCard>
      </details>

      <p className="mt-4 text-center">
        <Pill tone="gray">History is an audit trail</Pill>
      </p>
    </div>
  )
}
