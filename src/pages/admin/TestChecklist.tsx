import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Home,
  Loader2,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { AdminCard, PageTitle, TextArea } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { formatDateTimeCentral } from '@/lib/time'

type CheckStatus = 'pending' | 'pass' | 'fail'

interface ChecklistRow {
  step_key: string
  status: CheckStatus
  notes: string
  checked_by: string | null
  checked_at: string | null
}

/**
 * The 9 pre-switch staging steps (owner runbook — mirrors README "Staging
 * sign-off checklist"). The wording intentionally matches the walkthrough so
 * results map 1:1 onto the go/no-go decision.
 */
const STEPS: ReadonlyArray<{ key: string; n: number; title: string; detail: string }> = [
  {
    key: 'step_1',
    n: 1,
    title: 'Create a carrier',
    detail:
      'Carriers → Add Carrier. Save a test carrier with full profile (MC/DOT, insurance expiry, contact email = YOUR OWN test address). It appears in the board; insurance highlighting works.',
  },
  {
    key: 'step_2',
    n: 2,
    title: 'Issue + sign the master agreement',
    detail:
      'From the carrier, issue the master agreement. Open its signing link, sign it. Confirm the signed PDF carries the signature AND the certificate page (signer name, timestamp, Doc ID).',
  },
  {
    key: 'step_3',
    n: 3,
    title: 'Create a load with outbound + return legs',
    detail:
      'Loads → Add New Load. Build the outbound leg (pickup → delivery) and a return leg. Stops land on the load in order with appointment windows.',
  },
  {
    key: 'step_4',
    n: 4,
    title: 'Issue + sign the RateCon',
    detail:
      'From the load, issue the RateCon. Open its signing link and sign as the carrier. Confirm the signed PDF shows the signature on pages 2 and 5, the same Doc ID as the issued document, and that signing twice is blocked (already_signed response, no second signature).',
  },
  {
    key: 'step_5',
    n: 5,
    title: 'Tracking updates — only public ones show',
    detail:
      'Add picked up → in transit → delivered updates. Confirm the public /track timeline shows ONLY the events flagged public and hides internal ones.',
  },
  {
    key: 'step_6',
    n: 6,
    title: 'BOL then POD — review flow + versioning',
    detail:
      'Upload a BOL, then a POD. Review status transitions pending → reviewed/rejected work. Replacing a file bumps the version and KEEPS the old version downloadable.',
  },
  {
    key: 'step_7',
    n: 7,
    title: 'Edit the RateCon — NEW revision, old superseded',
    detail:
      'Edit the signed RateCon. Confirm a NEW revision is created, the old revision becomes superseded, the old sign link reports "superseded", and the new revision requires a FRESH signature.',
  },
  {
    key: 'step_8',
    n: 8,
    title: 'Public tracking leaks nothing',
    detail:
      'Log out. Open /track with the tracking ID. Confirm NO rates, slot fees, contract details, carrier contact info, or file links appear — only the whitelisted public fields.',
  },
  {
    key: 'step_9',
    n: 9,
    title: 'Private file URLs deny anonymous access',
    detail:
      'While logged out, try opening direct file URLs for the BOL, the POD, the unsigned RateCon PDF and the signed PDFs. Every one must be denied (storage RLS / signed-URL only for staff).',
  },
]

export default function TestChecklist() {
  const { roles, user } = useAuth()
  const isOwner = roles.includes('owner')

  const [rows, setRows] = useState<Record<string, ChecklistRow>>({})
  const [actors, setActors] = useState<Record<string, string>>({})
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('test_checklist_results')
      .select('step_key, status, notes, checked_by, checked_at')
    if (fetchError) {
      setError(
        /test_checklist_results/i.test(fetchError.message)
          ? 'The checklist table is not readable — the 20261201070000_test_checklist migration has not been applied yet.'
          : fetchError.message,
      )
      setLoading(false)
      return
    }
    const map: Record<string, ChecklistRow> = {}
    for (const row of (data ?? []) as ChecklistRow[]) map[row.step_key] = row
    setRows(map)
    setNotesDraft(Object.fromEntries(STEPS.map((s) => [s.key, map[s.key]?.notes ?? ''])))
    const ids = [...new Set((data ?? []).map((r: ChecklistRow) => r.checked_by).filter((v: string | null | undefined): v is string => Boolean(v)))]
    if (ids.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, email, full_name').in('id', ids)
      const names: Record<string, string> = {}
      for (const profile of profiles ?? []) {
        names[String(profile.id)] = String(profile.full_name ?? '') || String(profile.email ?? 'Staff') || 'Staff'
      }
      setActors(names)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const upsertStep = useCallback(
    async (key: string, status: CheckStatus, notes: string) => {
      if (!supabase || !user) return
      setSaving(key)
      const row: ChecklistRow = {
        step_key: key,
        status,
        notes,
        checked_by: user.id,
        checked_at: new Date().toISOString(),
      }
      const { error: upsertError } = await supabase
        .from('test_checklist_results')
        .upsert(row, { onConflict: 'step_key' })
      if (upsertError) {
        toast.error(`Could not save ${key.replace('_', ' ')} — ${upsertError.message}`)
      } else {
        setRows((prev) => ({ ...prev, [key]: row }))
        setActors((prev) => ({ ...prev, [user.id]: String(user.email ?? 'You') }))
        toast.success(status === 'pending' ? 'Step reset to pending' : `Step marked ${status.toUpperCase()}`)
      }
      setSaving(null)
    },
    [user],
  )

  const toggleStatus = (key: string, next: CheckStatus) => {
    const current = rows[key]?.status ?? 'pending'
    const value: CheckStatus = current === next ? 'pending' : next
    void upsertStep(key, value, notesDraft[key] ?? '')
  }

  const saveNotes = (key: string) => {
    void upsertStep(key, rows[key]?.status ?? 'pending', notesDraft[key] ?? '')
  }

  const resetAll = async () => {
    if (!window.confirm('Reset ALL 9 checklist steps to pending and clear every note? This is recorded in the audit trail.')) return
    for (const step of STEPS) {
      // Sequential upserts keep toasts readable; the table is owner-only.
      await upsertStep(step.key, 'pending', '') // eslint-disable-line no-await-in-loop
    }
    setNotesDraft(Object.fromEntries(STEPS.map((s) => [s.key, ''])))
  }

  const counts = useMemo(() => {
    const list = STEPS.map((s) => rows[s.key]?.status ?? 'pending')
    return {
      pass: list.filter((s) => s === 'pass').length,
      fail: list.filter((s) => s === 'fail').length,
      pending: list.filter((s) => s === 'pending').length,
    }
  }, [rows])

  const overall: { tone: 'green' | 'red' | 'amber'; label: string } =
    counts.fail > 0
      ? { tone: 'red', label: `SIGN-OFF BLOCKED — ${counts.fail} failing step${counts.fail === 1 ? '' : 's'}` }
      : counts.pass === STEPS.length
        ? { tone: 'green', label: 'STAGING SIGN-OFF COMPLETE — all 9 steps pass' }
        : { tone: 'amber', label: `IN PROGRESS — ${counts.pass} of ${STEPS.length} steps passed` }

  if (!isOwner) {
    return (
      <div className="mx-auto max-w-md">
        <AdminCard className="flex flex-col items-center gap-4 p-8 text-center">
          <AlertCircle className="h-8 w-8 text-muted" strokeWidth={1.8} aria-hidden="true" />
          <p className="text-[14px] font-extrabold uppercase tracking-[0.18em] text-ink">Owners only</p>
          <p className="text-[12px] font-medium leading-6 text-body">
            The staging checklist records the pre-switch sign-off. Only the owner account can view or record results.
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
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <PageTitle icon={<ClipboardCheck className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Staging Test Checklist" />

      {/* Overall status */}
      <AdminCard
        className={cn(
          'border-l-8 p-5 sm:p-6',
          overall.tone === 'green' && 'border-l-success-ink',
          overall.tone === 'red' && 'border-l-danger-ink',
          overall.tone === 'amber' && 'border-l-warning',
        )}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p
              className={cn(
                'text-[12px] font-extrabold uppercase tracking-[0.18em]',
                overall.tone === 'green' && 'text-success-ink',
                overall.tone === 'red' && 'text-danger-ink',
                overall.tone === 'amber' && 'text-warning-ink',
              )}
            >
              {overall.label}
            </p>
            <p className="mt-1 text-[11px] font-medium text-body">
              {counts.pass} pass · {counts.fail} fail · {counts.pending} not checked — results persist in
              <code className="mx-1 rounded bg-surface-pale px-1 font-mono text-[10px]">test_checklist_results</code>
              (owner-only, audited).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void resetAll()}
            disabled={saving !== null}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border border-ink/[0.08] bg-white px-4 text-[9px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/20 hover:text-ink disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={2} aria-hidden="true" /> Reset all
          </button>
        </div>
        {/* Progress bar */}
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface-pale" role="progressbar" aria-valuenow={counts.pass} aria-valuemin={0} aria-valuemax={STEPS.length} aria-label="Steps passed">
          <div
            className={cn('h-full rounded-full transition-all duration-500', overall.tone === 'red' ? 'bg-danger' : overall.tone === 'green' ? 'bg-success' : 'bg-warning')}
            style={{ width: `${(counts.pass / STEPS.length) * 100}%` }}
          />
        </div>
        <p className="mt-3 text-[10px] font-medium leading-5 text-body">
          Run on a <span className="font-bold text-ink">staging</span> project with test data and your own
          mailbox only. <span className="font-bold text-ink">Carrier sends are live</span> — every real send also
          BCCs the company billing inbox, so always double-check the recipient before confirming. Use “Send test to
          myself” or your own address as the carrier email. Do not move the live domain until every step passes.
        </p>
      </AdminCard>

      {/* Extra non-checkable verifications */}
      <AdminCard className="flex items-start gap-3 border-line bg-surface-pale/60 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ink" strokeWidth={1.8} aria-hidden="true" />
        <p className="text-[11px] font-medium leading-5 text-ink">
          While you are in there, also confirm at <Link to="/admin/jobs" className="font-bold underline underline-offset-2">/admin/jobs</Link>:
          every email row carries the right status, a failed row retries via <span className="font-bold">Retry</span> without
          sending a duplicate (the idempotency key is reused, the attempt counter bumps), and a failed email never
          undoes a signature (signature claim happens before any send).
        </p>
      </AdminCard>

      {!isSupabaseConfigured && (
        <AdminCard className="border-warning-line bg-warning-soft p-4 text-[11px] font-medium text-warning-ink">
          Supabase is not configured in this build — results cannot be saved. Set the project env vars first.
        </AdminCard>
      )}
      {error && (
        <AdminCard className="border-danger-line bg-danger-soft p-4 text-[11px] font-medium text-danger-ink">{error}</AdminCard>
      )}
      {loading && (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted" aria-hidden="true" />
        </div>
      )}

      {/* Steps */}
      {!loading &&
        STEPS.map((step) => {
          const row = rows[step.key]
          const status: CheckStatus = row?.status ?? 'pending'
          const checker = row?.checked_by ? actors[row.checked_by] ?? 'Staff' : null
          return (
            <AdminCard key={step.key} className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                {/* Step number + body */}
                <div className="flex min-w-0 flex-1 items-start gap-4">
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-[13px] font-extrabold',
                      status === 'pass' && 'border-success-line bg-success-soft text-success-ink',
                      status === 'fail' && 'border-danger-line bg-danger-soft text-danger-ink',
                      status === 'pending' && 'border-ink/[0.08] bg-surface-pale text-body',
                    )}
                    aria-hidden="true"
                  >
                    {step.n}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-extrabold text-ink">{step.title}</p>
                    <p className="mt-1 text-[11px] font-medium leading-5 text-body">{step.detail}</p>
                    {checker && (
                      <p className="mt-2 text-[9px] font-bold uppercase tracking-[0.18em] text-muted">
                        Checked by {checker}
                        {row?.checked_at ? ` · ${formatDateTimeCentral(row.checked_at)}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                {/* Controls */}
                <div className="flex shrink-0 flex-col gap-2 lg:w-56">
                  <div className="flex items-center gap-2" role="group" aria-label={`Step ${step.n} result`}>
                    {(['pass', 'fail'] as const).map((option) => {
                      const active = status === option
                      const OptIcon = option === 'pass' ? CheckCircle2 : XCircle
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => toggleStatus(step.key, option)}
                          disabled={saving === step.key}
                          aria-pressed={active}
                          className={cn(
                            'inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border text-[10px] font-extrabold uppercase tracking-[0.18em] transition',
                            active
                              ? option === 'pass'
                                ? 'border-success bg-success-ink text-white'
                                : 'border-danger bg-danger-ink text-white'
                              : 'border-ink/[0.1] bg-white text-body hover:border-ink/25 hover:text-ink',
                          )}
                        >
                          <OptIcon className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                          {option}
                        </button>
                      )
                    })}
                  </div>
                  <TextArea
                    rows={2}
                    value={notesDraft[step.key] ?? ''}
                    onChange={(e) => setNotesDraft((prev) => ({ ...prev, [step.key]: e.target.value }))}
                    onBlur={() => saveNotes(step.key)}
                    placeholder="Notes — what you saw, links, screenshot ids…"
                    aria-label={`Step ${step.n} notes`}
                    className="min-h-[44px] text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => saveNotes(step.key)}
                    disabled={saving === step.key}
                    className="text-left text-[9px] font-bold uppercase tracking-[0.18em] text-muted transition hover:text-ink"
                  >
                    {saving === step.key ? 'Saving…' : 'Save note'}
                  </button>
                </div>
              </div>
            </AdminCard>
          )
        })}
    </div>
  )
}
