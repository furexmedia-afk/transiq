import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Download, FileSignature, FileText, Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatDateISO } from '@/lib/adminFormat'
import { AdminCard } from '@/components/admin/ui'
import { embedOne } from '@/lib/embeds'
import { toast } from 'sonner'
import { RateconStatusBadge } from '@/components/admin/RateconStatusBadge'

interface RevisionRow {
  id: string
  revision: number
  status: string
  pro_number: string | null
  pdf_path: string | null
  signed_pdf_path: string | null
  issued_at: string | null
  signed_at: string | null
  signer_name: string | null
  carrier_id: string | null
  token_expires_at: string | null
  carriers: { legal_name: string } | { legal_name: string }[] | null
}

/**
 * Rate Confirmation revisions for one load — shown on the load detail page.
 * Revisions issued to a carrier that is no longer the load's carrier are
 * flagged: the new carrier must never see or sign them (the public signing
 * endpoints enforce the same check server-side).
 */
export function LoadRatecons({ loadId, currentCarrierId }: { loadId: string; currentCarrierId: string | null }) {
  const [rows, setRows] = useState<RevisionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('ratecons')
      .select('id, revision, status, pro_number, pdf_path, signed_pdf_path, issued_at, signed_at, signer_name, carrier_id, token_expires_at, carriers(legal_name)')
      .eq('load_id', loadId)
      .order('revision', { ascending: false })
      .limit(25)
    if (fetchError) {
      setError(
        /ratecons|sign_token_revision/i.test(fetchError.message)
          ? 'The ratecons tables are not set up yet — an owner must apply the pending migrations first.'
          : fetchError.message,
      )
      setRows([])
    } else {
      // Drafts that were never issued are hidden — History is the audit surface for issued docs.
      setRows(((data ?? []) as unknown as RevisionRow[]).filter((row) => row.status !== 'draft'))
    }
    setLoading(false)
  }, [loadId])

  useEffect(() => {
    void load()
  }, [load])

  const viewPdf = useCallback(async (path: string | null, label: string) => {
    if (!supabase) return
    if (!path) {
      toast.error(`No ${label} PDF is stored for this RateCon yet.`)
      return
    }
    const { data, error: signError } = await supabase.storage.from('documents').createSignedUrl(path, 120)
    if (signError || !data?.signedUrl) {
      toast.error(`Could not open the ${label} PDF: ${signError?.message ?? 'unknown error'}`)
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }, [])

  return (
    <AdminCard className="mt-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-white">
            <FileSignature className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-ink">Rate Confirmation Revisions</h2>
            <p className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-muted">
              Every issued revision for this load
            </p>
          </div>
        </div>
        <Link
          to="/admin/ratecons"
          className="inline-flex h-9 items-center gap-1 rounded-lg border border-ink/[0.12] px-3 text-[9px] font-extrabold uppercase tracking-[0.18em] text-body transition hover:border-ink hover:text-ink"
        >
          Open History <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {error && (
        <div role="alert" className="border-b border-warning-line bg-warning-soft px-5 py-3 text-[11px] font-semibold text-warning-ink">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 px-5 py-8 text-[11px] font-semibold text-body">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading revisions…
        </div>
      ) : rows.length === 0 ? (
        <p className="px-6 py-8 text-center text-[12px] font-semibold text-body">
          {error ? 'Revisions will appear here once Rate Cons are issued.' : 'No Rate Confirmations have been issued for this load yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-ink/[0.05]">
          {rows.map((row) => {
            const carrierName = embedOne(row.carriers)?.legal_name ?? '—'
            const previousCarrier = Boolean(row.carrier_id && currentCarrierId && row.carrier_id !== currentCarrierId)
            return (
              <li key={row.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="w-10 shrink-0 rounded-md bg-ink/[0.05] px-1.5 py-1 text-center text-[10px] font-extrabold tabular-nums text-body">
                  R{row.revision}
                </span>
                <RateconStatusBadge status={row.status} tokenExpiresAt={row.token_expires_at} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-extrabold text-ink" title={carrierName}>
                    {carrierName}
                  </span>
                  <span className="text-[10px] font-medium text-body">
                    {row.pro_number ? `PRO #${row.pro_number} · ` : ''}
                    issued {formatDateISO(row.issued_at)}
                    {row.signed_at ? ` · signed ${formatDateISO(row.signed_at)}` : ''}
                    {row.signer_name ? ` by ${row.signer_name}` : ''}
                  </span>
                  {previousCarrier && (
                    <span className="mt-1 block text-[9px] font-extrabold uppercase tracking-[0.14em] text-warning-ink">
                      Issued to the previous carrier — not signable by the current carrier
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void viewPdf(row.pdf_path, 'issued')}
                    disabled={!row.pdf_path}
                    title="View / print the issued PDF"
                    aria-label="View issued PDF"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/[0.12] text-body transition hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {row.status === 'signed' && (
                    <button
                      type="button"
                      onClick={() => void viewPdf(row.signed_pdf_path, 'signed')}
                      disabled={!row.signed_pdf_path}
                      title="View / print the signed PDF"
                      aria-label="View signed PDF"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/[0.12] text-body transition hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </AdminCard>
  )
}
