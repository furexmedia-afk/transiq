import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { callPublicFunction } from '@/lib/functions'
import { cn } from '@/lib/utils'
import { formatDateTimeCentral } from '@/lib/time'
import { LogoFull } from '@/components/brand/Logo'

interface UploadInfo {
  load_tracking_id: string | null
  pro_number: string | null
  carrier_name: string
  accept: string
  max_bytes: number
  max_files: number
  expires_at: string | null
}

type PageState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; info: UploadInfo }
  | { kind: 'done'; uploaded: number }

const ACCEPTED = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png'])
const MAX_BYTES = 15 * 1024 * 1024 // must mirror edge function

const formatBytes = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`)

/**
 * PUBLIC carrier upload page — /carrier/upload/:token
 *
 * The 256-bit token in the URL (minted by dispatch from the load page) is the
 * credential: bound to exactly one load and one carrier, expiring, revocable.
 * No account or login. Files are POSTed to the `carrier-upload` edge function
 * which validates type/size/count, stores them in the private `documents`
 * bucket and registers them as POD with review_status='pending'.
 */
export default function CarrierUpload() {
  const { token } = useParams<{ token: string }>()
  const [state, setState] = useState<PageState>({ kind: 'loading' })
  const [files, setFiles] = useState<File[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const cleanToken = (token ?? '').trim().toLowerCase()
  const tokenValid = /^[a-f0-9]{64}$/.test(cleanToken)

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setState({ kind: 'unavailable' })
      return
    }
    if (!tokenValid) {
      setState({ kind: 'error', message: 'This upload link is not valid — please check the link sent by your dispatcher.' })
      return
    }
    setState({ kind: 'loading' })
    const { ok, status, data } = await callPublicFunction<UploadInfo & { error?: string; message?: string }>(
      'carrier-upload',
      { body: { token: cleanToken, action: 'info' } },
    )
    if (ok) {
      setState({
        kind: 'ready',
        info: {
          load_tracking_id: data.load_tracking_id ?? null,
          pro_number: data.pro_number ?? null,
          carrier_name: data.carrier_name ?? 'Carrier',
          accept: data.accept ?? ACCEPTED,
          max_bytes: data.max_bytes ?? MAX_BYTES,
          max_files: data.max_files ?? 5,
          expires_at: data.expires_at ?? null,
        },
      })
      return
    }
    setState({
      kind: 'error',
      message: data.message ?? data.error ?? `This upload link could not be opened (HTTP ${status}). Please contact your dispatcher.`,
    })
  }, [cleanToken, tokenValid])

  useEffect(() => {
    void load()
  }, [load])

  const addFiles = useCallback((incoming: FileList | File[] | null) => {
    if (!incoming) return
    const next: File[] = []
    for (const file of Array.from(incoming)) {
      if (!ALLOWED_TYPES.has(file.type)) {
        setSubmitError(`“${file.name}” must be a PDF, JPG or PNG — it was skipped.`)
        continue
      }
      if (file.size > MAX_BYTES) {
        setSubmitError(`“${file.name}” is larger than 15 MB — it was skipped.`)
        continue
      }
      if (file.size === 0) {
        setSubmitError(`“${file.name}” is empty — it was skipped.`)
        continue
      }
      next.push(file)
    }
    if (next.length > 0) {
      setSubmitError(null)
      setFiles((prev) => [...prev, ...next].slice(0, 5))
    }
  }, [])

  const removeFile = useCallback((index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const submit = useCallback(async () => {
    if (files.length === 0 || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    const form = new FormData()
    form.append('token', cleanToken)
    for (const file of files) form.append('files', file)
    const { ok, status, data } = await callPublicFunction<{ uploaded?: number; message?: string; error?: string }>(
      'carrier-upload',
      { body: form },
    )
    setSubmitting(false)
    if (ok) {
      setState({ kind: 'done', uploaded: typeof data.uploaded === 'number' ? data.uploaded : files.length })
      return
    }
    if (status === 410 || status === 404 || status === 429) {
      setState({ kind: 'error', message: data.message ?? data.error ?? 'This upload link can no longer be used. Please contact your dispatcher.' })
      return
    }
    setSubmitError(data.message ?? data.error ?? `Upload failed (HTTP ${status}). Please try again.`)
  }, [cleanToken, files, submitting])

  // ── Shell (same family as the other public pages) ────────────────────────
  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-surface bg-[linear-gradient(to_right,rgba(15,23,42,0.055)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.055)_1px,transparent_1px)] bg-[size:46px_46px]">
      <header className="border-b border-ink/[0.08] bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
          <LogoFull size="sm" />
          <span className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.25em] text-body">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Secure carrier upload
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  )

  if (state.kind === 'loading') {
    return shell(
      <div className="flex items-center justify-center gap-3 rounded-2xl border border-ink/[0.08] bg-white p-12 text-sm font-semibold text-body shadow-sm">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Opening your upload link…
      </div>,
    )
  }

  if (state.kind === 'unavailable') {
    return shell(
      <div role="alert" className="rounded-2xl border border-warning-line/70 bg-warning-soft p-6 text-[13px] font-medium text-warning-ink">
        Uploads are not available right now — our backend is not reachable. Please try again shortly or contact your
        dispatcher.
      </div>,
    )
  }

  if (state.kind === 'error') {
    return shell(
      <div role="alert" className="mx-auto max-w-lg rounded-2xl border border-danger-line/80 bg-danger-soft p-6 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-danger-ink" strokeWidth={1.8} aria-hidden="true" />
        <p className="mt-3 text-base font-extrabold text-danger-ink">Unable to open this upload link</p>
        <p className="mt-2 text-[13px] leading-6 text-danger-ink">{state.message}</p>
        <p className="mt-4 text-[11px] font-medium text-body">
          Need help? Contact your dispatcher.
        </p>
      </div>,
    )
  }

  if (state.kind === 'done') {
    return shell(
      <div className="mx-auto max-w-md rounded-2xl border border-success-line/80 bg-success-soft p-6 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success-ink" strokeWidth={1.6} aria-hidden="true" />
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-success-ink">Paperwork received</h1>
        <p className="mt-2 text-[13px] leading-6 text-success-ink">
          {state.uploaded === 1 ? 'Your signed document was uploaded' : `${state.uploaded} files were uploaded`} and sent to our dispatch desk for review. You will not need to do anything else — thank you!
        </p>
        <p className="mt-4 text-[11px] font-semibold text-body">You can close this page now.</p>
      </div>,
    )
  }

  const { info } = state
  const filesReady = files.length > 0

  return shell(
    <>
      <p className="text-[10px] font-extrabold uppercase tracking-[0.28em] text-warning-ink">Carrier Services</p>
      <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Upload signed delivery paperwork</h1>
      <p className="mt-2 max-w-2xl text-[13px] leading-6 text-body">
        Hi <span className="font-bold text-ink">{info.carrier_name}</span> — please upload the signed proof of delivery for{' '}
        {info.pro_number ? <>PRO <span className="font-bold text-ink">{info.pro_number}</span> · </> : null}
        load <span className="font-mono font-bold text-ink">{info.load_tracking_id ?? '—'}</span>. Accepted: <span className="font-semibold text-ink">PDF, JPG or PNG</span> · max 15 MB per file · up to {info.max_files} files.
      </p>

      {info.expires_at && (
        <p className="mt-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-muted">
          This link expires {formatDateTimeCentral(info.expires_at)}
        </p>
      )}

      {/* Drop zone */}
      <div
        role="presentation"
        onDragOver={(event) => {
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragOver(false)
          addFiles(event.dataTransfer.files)
        }}
        className={cn(
          'mt-6 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-10 text-center transition',
          dragOver ? 'border-ink bg-ink/[0.05]' : 'border-ink/[0.18] bg-white hover:border-ink/35',
        )}
        onClick={() => inputRef.current?.click()}
      >
        <UploadCloud className="h-8 w-8 text-muted" strokeWidth={1.6} aria-hidden="true" />
        <p className="text-[13px] font-bold text-ink">Drag &amp; drop your files here, or click to browse</p>
        <p className="text-[11px] font-medium text-muted">PDF, JPG or PNG · max 15 MB each</p>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED}
          multiple
          className="sr-only"
          aria-label="Choose files to upload"
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </div>

      {/* File list */}
      {files.length > 0 && (
        <ul className="mt-4 divide-y divide-ink/[0.06] rounded-2xl border border-ink/[0.08] bg-white">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center gap-3 px-4 py-3">
              <FileText className="h-5 w-5 shrink-0 text-body" strokeWidth={1.8} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink" title={file.name}>{file.name}</span>
                <span className="text-[10px] font-medium text-muted">{formatBytes(file.size)}</span>
              </span>
              <button
                type="button"
                onClick={() => removeFile(index)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink/[0.1] text-body transition hover:border-danger-line hover:text-danger-ink"
                aria-label={`Remove ${file.name}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {submitError && (
        <p role="alert" className="mt-3 rounded-xl border border-danger-line/70 bg-danger-soft px-4 py-2.5 text-[12px] font-semibold text-danger-ink">
          {submitError}
        </p>
      )}

      <button
        type="button"
        onClick={() => void submit()}
        disabled={!filesReady || submitting}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-[12px] font-extrabold uppercase tracking-[0.3em] text-white transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-5 w-5" aria-hidden="true" />}
        {submitting ? 'Uploading…' : `Submit ${files.length > 0 ? `${files.length} ` : ''}file${files.length === 1 ? '' : 's'}`}
      </button>
      <p className="mt-3 text-center text-[10px] font-medium text-muted">
        Uploaded documents are sent to our dispatch desk and reviewed before being shared. By submitting you confirm these are the signed documents for the load above.
      </p>
    </>,
  )
}
