import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Copy, Inbox, Loader2, Mail, Phone, RefreshCw, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { AdminCard, PageTitle, Pill, SelectInput, TextInput } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { formatDateTimeCentral } from '@/lib/time'
import { QUOTE_OWNER_EMAIL } from '@/config/company'

/**
 * /admin/quotes — every website quote-form submission (Round 14b / A4).
 *
 * One row per request, newest first. Staff move a request through the three
 * statuses New → Contacted → Closed; the status is written straight back to
 * public.quote_requests (staff-only RLS). The two emails that went out for a
 * request are visible in /admin/jobs (type quote_email).
 */

type QuoteStatus = 'new' | 'contacted' | 'closed'

interface QuoteRow {
  id: string
  name: string
  email: string
  phone: string
  service: string
  message: string
  status: QuoteStatus
  source: string | null
  created_at: string
  updated_at: string
}

const STATUS_LABEL: Record<QuoteStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  closed: 'Closed',
}

const STATUS_TONE: Record<QuoteStatus, 'red' | 'amber' | 'green'> = {
  new: 'red',
  contacted: 'amber',
  closed: 'green',
}

const FILTERS: Array<{ id: 'all' | QuoteStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'closed', label: 'Closed' },
]

export default function QuoteRequests() {
  const [rows, setRows] = useState<QuoteRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | QuoteStatus>('all')
  const [query, setQuery] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setRows([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('quote_requests')
      .select('id, name, email, phone, service, message, status, source, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(300)
    if (fetchError) {
      setError(fetchError.message)
      setRows([])
    } else {
      setRows((data ?? []) as QuoteRow[])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const counts = useMemo(() => {
    const base: Record<'all' | QuoteStatus, number> = { all: rows.length, new: 0, contacted: 0, closed: 0 }
    for (const row of rows) base[row.status] += 1
    return base
  }, [rows])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows.filter((row) => {
      if (filter !== 'all' && row.status !== filter) return false
      if (!needle) return true
      return [row.name, row.email, row.phone, row.service, row.message]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [rows, filter, query])

  const setStatus = async (row: QuoteRow, status: QuoteStatus) => {
    if (!supabase || row.status === status) return
    setSavingId(row.id)
    setError(null)
    const { error: updateError } = await supabase.from('quote_requests').update({ status }).eq('id', row.id)
    setSavingId(null)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)))
    setSavedId(row.id)
    window.setTimeout(() => setSavedId((current) => (current === row.id ? null : current)), 2000)
  }

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      /* clipboard blocked — nothing to do */
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] px-1 pb-16">
      <PageTitle icon={<Inbox className="h-5 w-5" />} title="Quote Requests" />

      <p className="mb-4 max-w-3xl text-[13px] leading-6 text-body">
        Every “Request a free quote” submission from the website. Each one is emailed to{' '}
        <span className="font-semibold text-ink">{QUOTE_OWNER_EMAIL}</span> with Reply-To set to the customer, and the
        customer gets a confirmation. Delivery + retries live in{' '}
        <a href="/admin/jobs" className="font-semibold text-ink underline decoration-ink/30 underline-offset-2">
          Email Jobs
        </a>
        .
      </p>

      <AdminCard className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-ink/[0.07] p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition',
                  filter === f.id
                    ? 'border-ink bg-ink text-white'
                    : 'border-ink/10 bg-white text-body hover:border-ink/25 hover:text-ink',
                )}
              >
                {f.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 text-[10px] font-bold',
                    filter === f.id ? 'bg-white/15 text-white' : 'bg-ink/[0.06] text-body',
                  )}
                >
                  {counts[f.id]}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <TextInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, phone…"
                className="w-full pl-9 sm:w-64"
                aria-label="Search quote requests"
              />
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-ink/[0.08] bg-white px-3 text-[12px] font-semibold text-ink transition hover:bg-surface-pale"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 border-b border-danger-line bg-danger-soft px-4 py-3 text-[13px] font-semibold text-danger-ink">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
            {error}
          </p>
        )}

        {loading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-2 p-12 text-[13px] font-semibold text-body">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading quote requests…
          </div>
        ) : visible.length === 0 ? (
          <div className="p-12 text-center text-[13px] text-body">
            {rows.length === 0 ? 'No quote requests yet.' : 'Nothing matches this filter.'}
          </div>
        ) : (
          <ul className="divide-y divide-ink/[0.06]">
            {visible.map((row) => {
              const open = openId === row.id
              return (
                <li key={row.id} className="p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[14px] font-extrabold text-ink">{row.name}</p>
                        <Pill tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Pill>
                        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-body">{row.service}</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-body">
                        <a href={`mailto:${row.email}`} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline">
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {row.email}
                        </a>
                        <a href={`tel:${row.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline">
                          <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {row.phone}
                        </a>
                        <span>{formatDateTimeCentral(row.created_at)}</span>
                      </div>
                      <p className={cn('mt-2 whitespace-pre-wrap text-[13px] leading-6 text-ink/80', open ? '' : 'line-clamp-2')}>
                        {row.message}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setOpenId(open ? null : row.id)}
                          className="text-[12px] font-bold text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink"
                        >
                          {open ? 'Show less' : 'Read full request'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void copy(row.email)}
                          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-body hover:text-ink"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy email
                        </button>
                        {savedId === row.id && (
                          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-success-ink">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Saved
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <label htmlFor={`status-${row.id}`} className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-body">
                        Status
                      </label>
                      <div className="w-[150px]">
                        <SelectInput
                          id={`status-${row.id}`}
                          value={row.status}
                          disabled={savingId === row.id}
                          onChange={(e) => void setStatus(row, e.target.value as QuoteStatus)}
                        >
                          <option value="new">New</option>
                          <option value="contacted">Contacted</option>
                          <option value="closed">Closed</option>
                        </SelectInput>
                      </div>
                      {savingId === row.id && <Loader2 className="h-4 w-4 animate-spin text-body" aria-hidden="true" />}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </AdminCard>
    </div>
  )
}
