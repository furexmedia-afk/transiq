import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Home,
  Inbox,
  Loader2,
  MailQuestion,
  RefreshCw,
  RotateCcw,
  ScrollText,
  XCircle,
} from 'lucide-react'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { callStaffFunction } from '@/lib/functions'
import { CARRIER_SEND_ENABLED } from '@/lib/carrierSend'
import { AdminCard, PageTitle } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { formatDateTimeCentral } from '@/lib/time'

type JobStatus = 'pending' | 'succeeded' | 'failed' | 'missing_secret'
type JobType = 'agreement_email' | 'ratecon_email' | 'signed_copy_email' | 'delivery_email'

interface JobLogRow {
  id: number
  type: JobType | string
  related_id: string | null
  related_type: string | null
  recipient: string | null
  status: JobStatus
  attempts: number
  error: string | null
  idempotency_key: string | null
  meta: Record<string, unknown>
  created_at: string
  updated_at: string
}

const TYPE_LABEL: Record<string, string> = {
  agreement_email: 'Agreement link',
  ratecon_email: 'RateCon email',
  signed_copy_email: 'Signed copy',
  delivery_email: 'Delivery notice',
}
const typeLabel = (type: string): string => TYPE_LABEL[type] ?? type

const STATUS_META: Record<JobStatus, { label: string; chip: string; Icon: typeof CheckCircle2 }> = {
  succeeded: { label: 'Sent', chip: 'bg-success-soft text-success-ink border-success-line', Icon: CheckCircle2 },
  pending: { label: 'Pending', chip: 'bg-surface-pale text-ink border-line', Icon: Clock3 },
  failed: { label: 'Failed', chip: 'bg-danger-soft text-danger-ink border-danger-line', Icon: XCircle },
  missing_secret: { label: 'SMTP not configured', chip: 'bg-warning-soft text-warning-ink border-warning-line', Icon: MailQuestion },
}

const metaString = (row: JobLogRow, key: string): string => {
  const value = row.meta?.[key]
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}
const metaNumber = (row: JobLogRow, key: string): number | null => {
  const value = row.meta?.[key]
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

type StatusFilter = 'attention' | 'all' | 'succeeded' | 'failed' | 'missing_secret'
type TypeFilter = 'all' | JobType

export default function Jobs() {
  const { roles } = useAuth()
  const canManage = roles.includes('owner') || roles.includes('dispatch')

  const [rows, setRows] = useState<JobLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('attention')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [retryingId, setRetryingId] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setRows([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('job_log')
      .select('id, type, related_id, related_type, recipient, status, attempts, error, idempotency_key, meta, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(200)
    if (fetchError) {
      setError(
        fetchError.message.includes('job_log')
          ? 'The job_log table is not set up yet — an owner must apply the latest migration (20261201040000_ratecon_email.sql) first.'
          : fetchError.message,
      )
      setLoading(false)
      return
    }
    setRows((data ?? []) as JobLogRow[])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const counts = useMemo(() => {
    const c = { attention: 0, failed: 0, missing_secret: 0, pending: 0, succeeded: 0 }
    for (const row of rows) {
      if (row.status === 'failed') c.failed += 1
      else if (row.status === 'missing_secret') c.missing_secret += 1
      else if (row.status === 'pending') c.pending += 1
      else if (row.status === 'succeeded') c.succeeded += 1
    }
    c.attention = c.failed + c.missing_secret
    return c
  }, [rows])

  const visible = useMemo(
    () =>
      rows.filter((row) => {
        if (typeFilter !== 'all' && row.type !== typeFilter) return false
        if (statusFilter === 'attention') return row.status === 'failed' || row.status === 'missing_secret'
        if (statusFilter === 'all') return true
        return row.status === statusFilter
      }),
    [rows, typeFilter, statusFilter],
  )

  const smtpMissing = rows.some((row) => row.status === 'missing_secret')

  const retry = useCallback(
    async (row: JobLogRow) => {
      setRetryingId(row.id)
      const result = await callStaffFunction<{ outcome?: string; message?: string; error?: string }>(
        'retry-email-job',
        { job_id: row.id },
      )
      setRetryingId(null)
      const label = result.data.outcome ?? (result.ok ? 'sent' : 'failed')
      if (result.ok && label === 'already_sent') {
        toast.info('This job already succeeded — the email was NOT re-sent.')
      } else if (result.ok) {
        toast.success(result.data.message ?? 'Email sent.')
      } else {
        toast.error(result.data.message ?? result.data.error ?? `Retry failed (HTTP ${result.status}).`)
      }
      void load()
    },
    [load],
  )

  if (!canManage) {
    return (
      <div className="mx-auto max-w-md">
        <AdminCard className="flex flex-col items-center gap-4 p-8 text-center">
          <AlertCircle className="h-8 w-8 text-muted" strokeWidth={1.8} aria-hidden="true" />
          <p className="text-[14px] font-extrabold uppercase tracking-[0.18em] text-ink">Staff only</p>
          <p className="text-[12px] font-medium leading-6 text-body">
            Email job logs — including send failures and missing configuration — are visible to owners and dispatch only.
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
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<ScrollText className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Email Jobs" />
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

      {!CARRIER_SEND_ENABLED && (
        <div className="mb-4 rounded-2xl border border-warning-line bg-warning-soft px-5 py-3 text-[11px] font-semibold text-warning-ink">
          Carrier sends are <span className="font-extrabold uppercase">disabled</span> until explicitly approved. Emails to
          carriers will not be sent — “Send test to myself” on the send surfaces keeps working.
        </div>
      )}

      {smtpMissing && (
        <div role="alert" className="mb-4 rounded-2xl border border-danger-line bg-danger-soft px-5 py-4 text-[12px] font-medium leading-6 text-danger-ink">
          <p className="flex items-center gap-2 font-extrabold uppercase tracking-[0.14em]">
            <MailQuestion className="h-4 w-4" aria-hidden="true" /> SMTP is not configured on the server
          </p>
          <p className="mt-1.5">
            One or more jobs could not send because the SMTP secrets are missing. An owner must set{' '}
            <code className="rounded bg-danger-soft px-1">SMTP_HOST</code>, <code className="rounded bg-danger-soft px-1">SMTP_PORT</code> (465),{' '}
            <code className="rounded bg-danger-soft px-1">SMTP_USER</code> and <code className="rounded bg-danger-soft px-1">SMTP_PASS</code> in
            Supabase → Edge Functions → Secrets. After that, hit <strong>Retry</strong> on the amber rows here.
          </p>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {([
          { id: 'attention', label: `Needs attention (${counts.attention})` },
          { id: 'failed', label: `Failed (${counts.failed})` },
          { id: 'missing_secret', label: `SMTP missing (${counts.missing_secret})` },
          { id: 'succeeded', label: `Sent (${counts.succeeded})` },
          { id: 'all', label: `All (${rows.length})` },
        ] as Array<{ id: StatusFilter; label: string }>).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            aria-pressed={statusFilter === tab.id}
            className={cn(
              'inline-flex h-9 items-center rounded-full border px-4 text-[10px] font-extrabold uppercase tracking-[0.18em] transition',
              statusFilter === tab.id
                ? 'border-ink bg-ink text-white'
                : 'border-ink/[0.12] text-body hover:border-ink/30 hover:text-ink',
            )}
          >
            {tab.label}
          </button>
        ))}
        <label className="ml-auto inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-body">
          Type
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            className="h-9 rounded-xl border border-ink/[0.12] bg-white px-3 text-[11px] font-semibold normal-case tracking-normal text-ink outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
          >
            <option value="all">All types</option>
            <option value="agreement_email">Agreement link</option>
            <option value="ratecon_email">RateCon email</option>
            <option value="signed_copy_email">Signed copy</option>
            <option value="delivery_email">Delivery notice</option>
          </select>
        </label>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-2xl border border-danger-line/80 bg-danger-soft px-5 py-4 text-[12px] font-semibold text-danger-ink">
          {error}
        </div>
      )}

      <AdminCard className="overflow-hidden">
        {loading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-3 px-6 py-14 text-sm font-semibold text-body">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading…
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <Inbox className="h-8 w-8 text-muted" strokeWidth={1.6} aria-hidden="true" />
            <p className="text-[13px] font-semibold text-body">
              {statusFilter === 'attention' ? 'Nothing needs attention — all email jobs are clean.' : 'No jobs match this filter.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-ink/[0.06]">
            {visible.map((row) => {
              const meta = STATUS_META[row.status] ?? STATUS_META.failed
              const retryable = (row.status === 'failed' || row.status === 'missing_secret') && Boolean(row.related_id)
              const pro = metaString(row, 'pro_number')
              const tracking = metaString(row, 'tracking_id')
              const revision = metaNumber(row, 'revision')
              return (
                <li key={row.id} className="flex flex-wrap items-start gap-3 px-5 py-4 sm:flex-nowrap">
                  <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', meta.chip)}>
                    <meta.Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-[12px] font-extrabold text-ink">{typeLabel(row.type)}</span>
                      <span className={cn('rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.18em]', meta.chip)}>
                        {meta.label}
                      </span>
                      {pro && <span className="rounded-md bg-ink/[0.05] px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-body">PRO {pro}</span>}
                      {tracking && <span className="rounded-md bg-ink/[0.05] px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-body">#{tracking}</span>}
                      {revision != null && <span className="text-[10px] font-semibold uppercase tracking-widest text-muted">rev {revision}</span>}
                      <span className="text-[10px] font-medium text-muted">{formatDateTimeCentral(row.created_at)}</span>
                      {row.attempts > 0 && (
                        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                          {row.attempts} attempt{row.attempts === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    {row.recipient && (
                      <p className="mt-1 text-[11px] font-medium text-body">
                        to <span className="font-semibold text-ink">{row.recipient}</span>
                        {metaString(row, 'filename') && <> · attachment <span className="font-semibold text-ink">{metaString(row, 'filename')}</span></>}
                        {metaString(row, 'role') && <> · {metaString(row, 'role')}</>}
                        {metaString(row, 'test') === 'true' && <> · <span className="font-bold text-ink">test send</span></>}
                        {metaString(row, 'resend') === 'true' && <> · <span className="font-bold text-ink">manual resend</span></>}
                      </p>
                    )}
                    {row.error && row.status !== 'succeeded' && (
                      <p className="mt-1.5 break-words rounded-lg border border-danger-line bg-danger-soft/60 px-3 py-2 font-mono text-[10px] leading-4 text-danger-ink" title={row.error}>
                        {row.error.length > 300 ? `${row.error.slice(0, 300)}…` : row.error}
                      </p>
                    )}
                  </div>
                  {retryable && (
                    <button
                      type="button"
                      disabled={retryingId === row.id}
                      onClick={() => void retry(row)}
                      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-ink/[0.15] bg-white px-3 text-[9px] font-extrabold uppercase tracking-[0.2em] text-ink transition hover:border-ink hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {retryingId === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                      Retry
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </AdminCard>

      <p className="mt-3 text-[10px] font-medium leading-5 text-muted">
        Retry re-sends the SAME email — same revision, same stored PDF or signing link, same recipient, same idempotency
        key (attempts +1). It never issues a new document or revision. A job that already succeeded is never re-sent.
        Manual “Resend” clicks on send surfaces are logged as their own rows; they do not consume the original send’s key.
      </p>
    </div>
  )
}
