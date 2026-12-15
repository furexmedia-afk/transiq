import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  Link2,
  Loader2,
  Paperclip,
  Ban,
  UploadCloud,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import { formatDateLong } from '@/lib/adminFormat'
import { AdminCard, Pill } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import type { ReviewStatus } from '@/lib/database.types'

const MAX_BYTES = 15 * 1024 * 1024 // 15 MB
const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png'])

type DocType = 'bol' | 'pod'

interface LoadDocumentRow {
  id: string
  doc_type: DocType
  version: number
  storage_path: string
  uploaded_by: string | null
  review_status: ReviewStatus
  created_at: string
}

interface CarrierTokenRow {
  id: string
  token: string
  expires_at: string
  created_at: string
}

const randomToken = (): string => {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const safeName = (name: string): string => {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, '_')
  return clean.length > 80 ? clean.slice(-80) : clean || 'file'
}

/** Display name for a stored object: strips the timestamp/index prefix we add. */
const displayName = (path: string): string => {
  const base = path.split('/').pop() ?? path
  return base.replace(/^(carrier-)?\d{13}(-\d+)?-/, '') || base
}

const REVIEW_STYLE: Record<ReviewStatus, string> = {
  pending: 'border-warning-line bg-warning-soft text-warning-ink',
  reviewed: 'border-success-line bg-success-soft text-success-ink',
  rejected: 'border-danger-line bg-danger-soft text-danger-ink',
}

const ReviewBadge = ({ status }: { status: ReviewStatus }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.16em]',
      REVIEW_STYLE[status],
    )}
  >
    {status === 'pending' ? 'Pending review' : status}
  </span>
)

const ACTION =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/[0.12] text-body transition hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-35'

/**
 * Document management for one load: BOL and POD files with version history,
 * review workflow and a carrier-facing upload link.
 *
 *   • Staff (owner/dispatch) upload; every replace bumps `version` (unique per
 *     load + doc_type) — older versions are kept and stay downloadable.
 *   • review_status starts 'pending'; owner/dispatch mark reviewed/rejected.
 *   • Uploaded by a carrier via the /carrier/upload/:token link? uploaded_by
 *     is NULL → labelled "Carrier upload", shows up for dispatch as pending.
 *   • Downloads use 120-second signed URLs; both staff auth (this page) and
 *     the storage RLS policy (staff-only read on the private bucket) gate them.
 */
export function LoadDocuments({ loadId, carrierId, canWrite }: { loadId: string; carrierId: string | null; canWrite: boolean }) {
  const { user } = useAuth()
  const [docs, setDocs] = useState<LoadDocumentRow[]>([])
  const [uploaders, setUploaders] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [uploading, setUploading] = useState<DocType | null>(null)
  const [tokens, setTokens] = useState<CarrierTokenRow[]>([])
  const [tokensError, setTokensError] = useState<string | null>(null)
  const [minting, setMinting] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const bolInput = useRef<HTMLInputElement>(null)
  const podInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    const { data, error } = await supabase
      .from('documents')
      .select('id, doc_type, version, storage_path, uploaded_by, review_status, created_at')
      .eq('load_id', loadId)
      .in('doc_type', ['bol', 'pod'])
      .order('version', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) {
      const missing = /documents|permission/i.test(error.message)
      setLoadError(
        missing
          ? 'The documents table could not be read — an owner must apply the core migrations first.'
          : error.message,
      )
      setDocs([])
      setLoading(false)
      return
    }
    const rows = (data ?? []) as unknown as LoadDocumentRow[]
    setDocs(rows)
    const uploaderIds = [...new Set(rows.map((row) => row.uploaded_by).filter((id): id is string => Boolean(id)))]
    if (uploaderIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', uploaderIds)
      const map = new Map<string, string>()
      for (const profile of profiles ?? []) {
        const p = profile as { id: string; full_name: string | null; email: string | null }
        map.set(p.id, (p.full_name?.trim() || p.email || 'Staff') as string)
      }
      setUploaders(map)
    } else {
      setUploaders(new Map())
    }
    setLoading(false)
  }, [loadId])

  const loadTokens = useCallback(async () => {
    if (!supabase) return
    setTokensError(null)
    const { data, error } = await supabase
      .from('carrier_upload_tokens')
      .select('id, token, expires_at, created_at')
      .eq('load_id', loadId)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
    if (error) {
      setTokens([])
      setTokensError(
        /carrier_upload_tokens/i.test(error.message)
          ? 'The upload-link table is not set up yet — an owner must apply migration 20261201050000_carrier_upload_tokens.sql first.'
          : error.message,
      )
      return
    }
    setTokens((data ?? []) as CarrierTokenRow[])
  }, [loadId])

  useEffect(() => {
    void load()
    void loadTokens()
  }, [load, loadTokens])

  const uploaderLabel = useCallback(
    (doc: LoadDocumentRow): string => {
      if (!doc.uploaded_by) return 'Carrier upload'
      return uploaders.get(doc.uploaded_by) ?? 'Staff'
    },
    [uploaders],
  )

  const handleSelect = useCallback(
    async (docType: DocType, file: File | null) => {
      if (!file || !supabase || !user) return
      if (!ALLOWED_TYPES.has(file.type)) {
        toast.error('Only PDF, JPG or PNG files are allowed.')
        return
      }
      if (file.size > MAX_BYTES) {
        toast.error('File is larger than 15 MB.')
        return
      }
      setUploading(docType)
      try {
        const path = `${docType}/${loadId}/${Date.now()}-${safeName(file.name)}`
        const { error: uploadError } = await supabase.storage.from('documents').upload(path, file, {
          upsert: false,
          contentType: file.type || 'application/octet-stream',
        })
        if (uploadError) {
          toast.error(`Upload failed: ${uploadError.message}`)
          return
        }
        const { data: existing } = await supabase
          .from('documents')
          .select('version')
          .eq('load_id', loadId)
          .eq('doc_type', docType)
          .order('version', { ascending: false })
          .limit(1)
        const nextVersion = (((existing as { version: number }[] | null)?.[0]?.version) ?? 0) + 1
        const { error: docError } = await supabase.from('documents').insert({
          load_id: loadId,
          carrier_id: carrierId,
          doc_type: docType,
          version: nextVersion,
          storage_path: path,
          uploaded_by: user.id,
          review_status: 'pending',
        })
        if (docError) {
          toast.error(`File stored but could not be registered: ${docError.message}`)
          return
        }
        toast.success(`${docType === 'bol' ? 'BOL' : 'POD'} v${nextVersion} uploaded — pending review.`)
        await load()
      } finally {
        setUploading(null)
      }
    },
    [carrierId, load, loadId, user],
  )

  const viewDoc = useCallback(async (doc: LoadDocumentRow) => {
    if (!supabase) return
    setBusyId(doc.id)
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(doc.storage_path, 120)
    setBusyId(null)
    if (error || !data?.signedUrl) {
      toast.error(`Could not open the file: ${error?.message ?? 'unknown error'}`)
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }, [])

  const markStatus = useCallback(
    async (doc: LoadDocumentRow, status: ReviewStatus) => {
      if (!supabase || !canWrite) return
      setBusyId(doc.id)
      const { error } = await supabase.from('documents').update({ review_status: status }).eq('id', doc.id)
      setBusyId(null)
      if (error) {
        toast.error(`Could not update review status: ${error.message}`)
        return
      }
      toast.success(status === 'reviewed' ? 'Marked reviewed.' : status === 'rejected' ? 'Marked rejected.' : 'Marked pending.')
      await load()
    },
    [canWrite, load],
  )

  const mintToken = useCallback(async () => {
    if (!supabase || !user || !carrierId) return
    setMinting(true)
    const { data, error } = await supabase
      .from('carrier_upload_tokens')
      .insert({
        token: randomToken(),
        load_id: loadId,
        carrier_id: carrierId,
        expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        created_by: user.id,
      })
      .select('id, token, expires_at, created_at')
      .single()
    setMinting(false)
    if (error) {
      toast.error(`Could not create the link: ${error.message}`)
      return
    }
    toast.success('Carrier upload link created — valid for 7 days.')
    await loadTokens()
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/carrier/upload/${(data as CarrierTokenRow).token}`)
      toast.success('Link copied to clipboard.')
    } catch {
      /* clipboard unavailable — the link is shown in the list */
    }
  }, [carrierId, loadId, loadTokens, user])

  const revokeToken = useCallback(
    async (tokenId: string) => {
      if (!supabase || !canWrite) return
      const { error } = await supabase
        .from('carrier_upload_tokens')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', tokenId)
      if (error) {
        toast.error(`Could not revoke: ${error.message}`)
        return
      }
      toast.success('Upload link revoked.')
      await loadTokens()
    },
    [canWrite, loadTokens],
  )

  const copyLink = useCallback(async (token: string, id: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/carrier/upload/${token}`)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId(null), 2000)
    } catch {
      toast.error('Clipboard is not available — select and copy the link manually.')
    }
  }, [])

  const grouped = useMemo(
    () => ({
      bol: docs.filter((doc) => doc.doc_type === 'bol').sort((a, b) => b.version - a.version),
      pod: docs.filter((doc) => doc.doc_type === 'pod').sort((a, b) => b.version - a.version),
    }),
    [docs],
  )
  const pendingCount = docs.filter((doc) => doc.review_status === 'pending').length

  const renderSection = (docType: DocType, title: string, rows: LoadDocumentRow[]) => (
    <div key={docType} className="border-t border-ink/[0.06] px-5 py-4 first:border-t-0">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-body">{title}</p>
        {canWrite && (
          <>
            <button
              type="button"
              disabled={uploading === docType}
              onClick={() => (docType === 'bol' ? bolInput : podInput).current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/[0.14] px-3 text-[9px] font-extrabold uppercase tracking-[0.18em] text-ink transition hover:border-ink hover:bg-ink hover:text-white disabled:opacity-50"
            >
              {uploading === docType ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />}
              Upload
            </button>
            <input
              ref={docType === 'bol' ? bolInput : podInput}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              aria-label={`Upload ${title}`}
              disabled={uploading === docType}
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null
                event.target.value = ''
                void handleSelect(docType, file)
              }}
            />
          </>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-center text-[11px] font-medium text-muted">No {title} on file yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink/[0.05]">
          {rows.map((doc, index) => {
            const busy = busyId === doc.id
            return (
              <li key={doc.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="w-9 shrink-0 font-mono text-[10px] font-extrabold text-body">v{doc.version}</span>
                {index === 0 && <Pill tone="green">Current</Pill>}
                <ReviewBadge status={doc.review_status} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-bold text-ink" title={displayName(doc.storage_path)}>
                    {displayName(doc.storage_path)}
                  </span>
                  <span className="text-[9px] font-medium text-muted">
                    {formatDateLong(doc.created_at)} · {uploaderLabel(doc)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    className={ACTION}
                    title="View / download (120-second link)"
                    aria-label="View document"
                    disabled={busy}
                    onClick={() => void viewDoc(doc)}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                  </button>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        className={cn(ACTION, 'hover:border-success hover:text-success-ink')}
                        title="Mark reviewed"
                        aria-label="Mark reviewed"
                        disabled={busy || doc.review_status === 'reviewed'}
                        onClick={() => void markStatus(doc, 'reviewed')}
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={cn(ACTION, 'hover:border-danger-line hover:text-danger-ink')}
                        title="Mark rejected"
                        aria-label="Mark rejected"
                        disabled={busy || doc.review_status === 'rejected'}
                        onClick={() => void markStatus(doc, 'rejected')}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  return (
    <AdminCard className="mt-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-white">
            <Paperclip className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-ink">Documents</h2>
            <p className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-muted">
              BOL &amp; POD · versions kept · carrier uploads pending review
            </p>
          </div>
        </div>
        {pendingCount > 0 && (
          <span className="rounded-full border border-warning-line bg-warning-soft px-3 py-1 text-[9px] font-extrabold uppercase tracking-[0.18em] text-warning-ink">
            {pendingCount} pending review
          </span>
        )}
      </div>

      {!isSupabaseConfigured && (
        <div className="border-b border-warning-line bg-warning-soft px-5 py-3 text-[11px] font-semibold text-warning-ink">
          Backend not connected — documents are unavailable.
        </div>
      )}
      {loadError && (
        <div role="alert" className="border-b border-warning-line bg-warning-soft px-5 py-3 text-[11px] font-semibold text-warning-ink">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 px-5 py-8 text-[11px] font-semibold text-body">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading documents…
        </div>
      ) : (
        <>
          {renderSection('bol', 'Bill of Lading', grouped.bol)}
          {renderSection('pod', 'Proof of Delivery', grouped.pod)}
        </>
      )}

      {/* ── Carrier upload link ─────────────────────────────────────────── */}
      <div className="border-t border-ink/[0.06] bg-ink/[0.015] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-ink" aria-hidden="true" />
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-body">Carrier upload link</p>
              <p className="max-w-md text-[10px] font-medium leading-4 text-body">
                Secure, expiring link tied to this load and carrier — the carrier opens it (no login) and uploads signed delivery paperwork. Uploads land as <span className="font-bold text-warning-ink">pending review</span>.
              </p>
            </div>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={() => void mintToken()}
              disabled={minting || !carrierId}
              title={carrierId ? 'Create a 7-day upload link' : 'Assign a carrier to this load first'}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink px-3 text-[9px] font-extrabold uppercase tracking-[0.18em] text-white transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40"
            >
              {minting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
              {tokens.length === 0 ? 'Generate link' : 'New link'}
            </button>
          )}
        </div>

        {!carrierId && (
          <p className="mt-2 text-[10px] font-semibold text-warning-ink">Assign a carrier to this load first — every upload link is bound to a specific carrier.</p>
        )}
        {tokensError && (
          <p className="mt-2 text-[10px] font-semibold text-warning-ink">{tokensError}</p>
        )}
        {tokens.length > 0 && (
          <ul className="mt-2 space-y-2">
            {tokens.map((token) => {
              const link = `${window.location.origin}/carrier/upload/${token.token}`
              return (
                <li key={token.id} className="flex flex-col gap-2 rounded-xl border border-ink/[0.08] bg-white px-3 py-2 sm:flex-row sm:items-center">
                  <code className="min-w-0 flex-1 truncate text-[10px] text-body" title={link}>{link}</code>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-[9px] font-bold uppercase tracking-wide text-muted">
                      expires {formatDateLong(token.expires_at)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyLink(token.token, token.id)}
                      className={ACTION}
                      title="Copy link"
                      aria-label="Copy carrier upload link"
                    >
                      {copiedId === token.id ? <Check className="h-4 w-4 text-success-ink" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => void revokeToken(token.id)}
                        className={cn(ACTION, 'hover:border-danger-line hover:text-danger-ink')}
                        title="Revoke link"
                        aria-label="Revoke carrier upload link"
                      >
                        <Ban className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </AdminCard>
  )
}
