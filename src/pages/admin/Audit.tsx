import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Home,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { AdminCard, PageTitle } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { formatDateTimeCentral } from '@/lib/time'

interface AuditRow {
  id: number
  actor_id: string | null
  entity_type: string
  entity_id: string
  action: string
  details: Record<string, unknown>
  created_at: string
}

const ACTION_CHIP: Record<string, string> = {
  insert: 'bg-success-soft text-success-ink border-success-line',
  update: 'bg-surface-pale text-ink border-line',
  delete: 'bg-danger-soft text-danger-ink border-danger-line',
}
const actionChip = (action: string): string => ACTION_CHIP[action] ?? 'bg-surface-pale text-body border-line'

export default function Audit() {
  const { roles } = useAuth()
  const isOwner = roles.includes('owner')

  const [rows, setRows] = useState<AuditRow[]>([])
  const [actors, setActors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [limit, setLimit] = useState(100)
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [actionFilter, setActionFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setRows([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('audit_events')
      .select('id, actor_id, entity_type, entity_id, action, details, created_at')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (fetchError) {
      setError(
        /audit_events/i.test(fetchError.message)
          ? 'The audit trail is not readable — either the audit migration has not been applied, or your account is not an owner.'
          : fetchError.message,
      )
      setLoading(false)
      return
    }
    const list = (data ?? []) as AuditRow[]
    setRows(list)
    const actorIds = [...new Set(list.map((row) => row.actor_id).filter((v): v is string => Boolean(v)))]
    if (actorIds.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, email, full_name').in('id', actorIds)
      const map: Record<string, string> = {}
      for (const profile of profiles ?? []) {
        map[String(profile.id)] = String(profile.full_name ?? '') || String(profile.email ?? 'Staff') || 'Staff'
      }
      setActors(map)
    }
    setLoading(false)
  }, [limit])

  useEffect(() => {
    void load()
  }, [load])

  const entityTypes = useMemo(() => [...new Set(rows.map((row) => row.entity_type))].sort(), [rows])
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((row) => {
      if (typeFilter !== 'all' && row.entity_type !== typeFilter) return false
      if (actionFilter !== 'all' && row.action !== actionFilter) return false
      if (!q) return true
      return (
        row.entity_id.toLowerCase().includes(q) ||
        row.entity_type.toLowerCase().includes(q) ||
        JSON.stringify(row.details).toLowerCase().includes(q)
      )
    })
  }, [rows, typeFilter, actionFilter, query])

  if (!isOwner) {
    return (
      <div className="mx-auto max-w-md">
        <AdminCard className="flex flex-col items-center gap-4 p-8 text-center">
          <AlertCircle className="h-8 w-8 text-muted" strokeWidth={1.8} aria-hidden="true" />
          <p className="text-[14px] font-extrabold uppercase tracking-[0.18em] text-ink">Owners only</p>
          <p className="text-[12px] font-medium leading-6 text-body">
            The audit trail contains contract and rate history for every table. It is restricted to the owner account.
          </p>
          <Link
            to="/admin/dashboard"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft"
          >
            <Home className="h-4 w-4" aria-hidden="true" /> Back to dashboard
          </Link>
        </AdminCard>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<ShieldCheck className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Audit Trail" />
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/30 hover:text-ink"
        >
          <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" /> Refresh
        </button>
      </div>

      {!isSupabaseConfigured && (
        <div role="alert" className="mb-4 rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
          Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to{' '}
          <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
        </div>
      )}

      <div className="mb-4 rounded-2xl border border-ink/[0.08] bg-ink/[0.03] px-5 py-3 text-[11px] font-medium leading-5 text-body">
        Append-only history written by database triggers. Entries store the full before/after row and can include
        contract terms and carrier rates — treat this page as confidential.
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-2xl border border-danger-line/80 bg-danger-soft px-5 py-4 text-[12px] font-semibold text-danger-ink">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search entity id or contents…"
            aria-label="Search audit entries"
            className="h-11 w-full rounded-2xl border border-ink/[0.08] bg-white pl-11 pr-4 text-[13px] font-medium text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ink/60"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-body">
          Table
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-11 rounded-2xl border border-ink/[0.12] bg-white px-3 text-[11px] font-semibold normal-case tracking-normal text-ink outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
          >
            <option value="all">All tables</option>
            {entityTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-body">
          Action
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-11 rounded-2xl border border-ink/[0.12] bg-white px-3 text-[11px] font-semibold normal-case tracking-normal text-ink outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
          >
            <option value="all">All actions</option>
            <option value="insert">insert</option>
            <option value="update">update</option>
            <option value="delete">delete</option>
          </select>
        </label>
      </div>

      <AdminCard className="overflow-hidden">
        {loading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-3 px-6 py-14 text-sm font-semibold text-body">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading…
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <Inbox className="h-8 w-8 text-muted" strokeWidth={1.6} aria-hidden="true" />
            <p className="text-[13px] font-semibold text-body">No audit entries match this filter.</p>
          </div>
        ) : (
          <ul className="divide-y divide-ink/[0.06]">
            {visible.map((row) => {
              const open = openId === row.id
              const actorName = row.actor_id ? actors[row.actor_id] ?? `Staff ${row.actor_id.slice(0, 8)}…` : 'System / service role'
              return (
                <li key={row.id} className="px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : row.id)}
                    aria-expanded={open}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
                  >
                    {open ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    )}
                    <span className="text-[10px] font-medium tabular-nums text-muted">
                      {formatDateTimeCentral(row.created_at)}
                    </span>
                    <span className={cn('rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.18em]', actionChip(row.action))}>
                      {row.action}
                    </span>
                    <span className="text-[11px] font-extrabold text-ink">{row.entity_type}</span>
                    <code className="max-w-[180px] truncate rounded-md bg-ink/[0.05] px-2 py-0.5 text-[10px] font-semibold text-body" title={row.entity_id}>
                      {row.entity_id}
                    </code>
                    <span className="text-[10px] font-medium text-body">{actorName}</span>
                  </button>
                  {open && (
                    <pre className="mt-2 max-h-80 overflow-auto rounded-xl border border-ink/[0.08] bg-ink/[0.04] p-4 font-mono text-[10px] leading-4 text-ink">
                      {JSON.stringify(row.details, null, 2)}
                    </pre>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </AdminCard>

      {rows.length >= limit && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setLimit((n) => n + 100)}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink/[0.12] px-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/30 hover:text-ink"
          >
            Load 100 more
          </button>
        </div>
      )}

      <p className="mt-3 text-[10px] font-medium leading-5 text-muted">
        Entries cannot be edited or deleted from the app — the trail is written only by database triggers. Access is
        restricted to the owner role at the database (row level security), not just this screen.
      </p>
    </div>
  )
}
