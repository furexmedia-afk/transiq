import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  CheckCircle2,
  Loader2,
  PenLine,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { callPublicFunction } from '@/lib/functions'
import RateconDocument from '@/components/ratecon/RateconDocument'
import type { RateconSignInfo, RateconSignError } from '@/lib/rateconSign'
import { LogoFull } from '@/components/brand/Logo'
import { authorityLine, COMPANY_PHONE_PRIMARY, telHref } from '@/config/company'
import { Link } from 'react-router-dom'
import { formatDateCentral, formatTimeCentral } from '@/lib/time'

const CANVAS_WIDTH = 560
const CANVAS_HEIGHT = 170

type PageState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'error'; message: string }
  | { kind: 'already_signed'; signedAt: string | null }
  | { kind: 'ready'; info: RateconSignInfo }
  | { kind: 'signed'; signedAt: string; emailWarning: boolean }

const FUNCTION_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '') || window.location.origin

const dateLong = (iso: string | null): string => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return formatDateCentral(date, 'long', iso, false) + ' · ' + formatTimeCentral(date, '')
}

export default function RateConSign() {
  const { token } = useParams<{ token: string }>()
  const cleanToken = (token ?? '').trim().toLowerCase()

  const [state, setState] = useState<PageState>({ kind: 'loading' })
  const [hasInk, setHasInk] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setState({ kind: 'unavailable' })
      return
    }
    if (!/^[0-9a-f]{64}$/.test(cleanToken)) {
      setState({ kind: 'error', message: 'This signing link is not valid. Please use the link from your email.' })
      return
    }
    setState({ kind: 'loading' })
    const { ok, status, data } = await callPublicFunction<RateconSignInfo | RateconSignError>(
      'get-ratecon-by-token',
      { body: { token: cleanToken, action: 'info' } },
    )
    if (ok && 'snapshot' in data) {
      setState({ kind: 'ready', info: data })
      return
    }
    if (data.ok === false && (data.reason === 'already_signed' || (status === 409 && data.signed_at))) {
      setState({ kind: 'already_signed', signedAt: data.signed_at ?? null })
      return
    }
    if (status === 429) {
      setState({ kind: 'error', message: 'Too many attempts. Please wait a minute and try again.' })
      return
    }
    const message =
      'message' in data && data.message
        ? data.message
        : ('error' in data && data.error) || `This signing link could not be opened (HTTP ${status}).`
    setState({ kind: 'error', message })
  }, [cleanToken])

  useEffect(() => {
    void load()
  }, [load])

  // ── Signature canvas ─────────────────────────────────────────────────────
  const canvasContext = (): CanvasRenderingContext2D | null =>
    canvasRef.current?.getContext('2d') ?? null

  const canvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) * canvas.width) / rect.width,
      y: ((event.clientY - rect.top) * canvas.height) / rect.height,
    }
  }

  const startStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasContext()
    if (!ctx) return
    event.preventDefault()
    ;(event.target as HTMLCanvasElement).setPointerCapture(event.pointerId)
    const { x, y } = canvasPoint(event)
    ctx.strokeStyle = '#111827'
    ctx.lineWidth = 2.6
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    drawingRef.current = true
  }

  const extendStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    const ctx = canvasContext()
    if (!ctx) return
    event.preventDefault()
    const { x, y } = canvasPoint(event)
    ctx.lineTo(x, y)
    ctx.stroke()
    setHasInk(true)
  }

  const endStroke = () => {
    drawingRef.current = false
    canvasContext()?.closePath()
  }

  const clearSignature = () => {
    const canvas = canvasRef.current
    const ctx = canvasContext()
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHasInk(false)
  }

  const signatureDataUrl = (): string | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const url = canvas.toDataURL('image/png')
    const base64 = url.split(',')[1] ?? ''
    const bytes = Math.floor((base64.length * 3) / 4)
    const max = state.kind === 'ready' ? state.info.sign.signature_max_bytes : 400 * 1024
    if (bytes > max) return null
    return url
  }

  // ── Submit ───────────────────────────────────────────────────────────────
  // The signer's name is taken from the load itself (carrier contact first,
  // then the carrier's legal name) — the client never types it.
  const snapshot = state.kind === 'ready' ? (state.info.snapshot ?? {}) : {}
  const snapshotText = (key: string): string => String(snapshot[key] ?? '').trim()
  const nameTrimmed =
    snapshotText('carrier_contact') ||
    snapshotText('carrier_contact_name') ||
    snapshotText('carrier_name') ||
    snapshotText('carrier_legal_name') ||
    'Carrier'
  const canSubmit = hasInk && !submitting

  const submit = async () => {
    if (!canSubmit) return
    const png = signatureDataUrl()
    if (!png) {
      setSubmitError('The signature image is too large — please clear it and try again.')
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    const { ok, status, data } = await callPublicFunction<{
      ok?: boolean
      already_signed?: boolean
      signed_at?: string | null
      emails?: { carrier?: string; billing?: string }
      error?: string
      message?: string
    }>('sign-ratecon', {
      body: { token: cleanToken, name: nameTrimmed, signature_png: png, agreed: true },
    })
    setSubmitting(false)
    if (ok && data.ok) {
      const emailWarning =
        data.emails != null &&
        (data.emails.carrier === 'failed' ||
          data.emails.carrier === 'missing_secret' ||
          data.emails.carrier === 'no_recipient' ||
          data.emails.billing === 'failed' ||
          data.emails.billing === 'missing_secret')
      setState({
        kind: 'signed',
        signedAt: data.signed_at ?? new Date().toISOString(),
        emailWarning,
      })
      window.scrollTo(0, 0)
      return
    }
    if (status === 404 || status === 410 || status === 429) {
      setState({ kind: 'error', message: data.message ?? data.error ?? 'This signing link can no longer be used.' })
      return
    }
    setSubmitError(data.error ?? `Could not sign (HTTP ${status}). Please try again.`)
  }

  // ── Screens ──────────────────────────────────────────────────────────────
  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-surface-pale">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex w-full max-w-[900px] items-center justify-between gap-3 px-3 py-3 sm:px-4">
          <Link to="/" aria-label="Home">
            <LogoFull size="sm" />
          </Link>
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-body">
            {authorityLine()}
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[900px] px-3 py-6 sm:px-4 sm:py-10">{children}</main>
    </div>
  )

  if (state.kind === 'loading') {
    return shell(
      <div className="flex items-center justify-center gap-3 rounded-2xl border border-ink/10 bg-white p-12 text-sm font-semibold text-body shadow-sm">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading your Rate Confirmation…
      </div>,
    )
  }

  if (state.kind === 'unavailable') {
    return shell(
      <div role="alert" className="rounded-2xl border border-warning-line bg-warning-soft p-6 text-[13px] font-medium leading-6 text-warning-ink shadow-sm">
        Signing is not available right now — our backend is not reachable. Please try again in a few minutes or call
        the dispatch desk.
      </div>,
    )
  }

  if (state.kind === 'error') {
    return shell(
      <div className="rounded-2xl border border-danger-line bg-white p-8 text-center shadow-sm">
        <XCircle className="mx-auto h-12 w-12 text-danger-ink" strokeWidth={1.6} aria-hidden="true" />
        <h1 className="mt-4 text-lg font-extrabold text-ink">Unable to open this Rate Confirmation</h1>
        <p className="mt-2 text-[13px] leading-6 text-body">{state.message}</p>
        <p className="mt-4 text-[11px] font-medium text-body">
          Need help? Call the dispatch desk on{' '}
          <a className="font-bold underline" href={telHref(COMPANY_PHONE_PRIMARY)}>{COMPANY_PHONE_PRIMARY}</a>.
        </p>
      </div>,
    )
  }

  if (state.kind === 'already_signed') {
    return shell(
      <div className="rounded-2xl border border-success-line bg-white p-8 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success-ink" strokeWidth={1.6} aria-hidden="true" />
        <h1 className="mt-4 text-lg font-extrabold text-ink">This Rate Confirmation was already signed</h1>
        <p className="mt-2 text-[13px] leading-6 text-body">
          Our records show this document was signed{state.signedAt ? <> on <strong>{dateLong(state.signedAt)}</strong></> : ''} and received
          by our billing team. Nothing more is needed from you.
        </p>
        <p className="mt-4 text-[11px] font-medium text-body">
          Didn’t sign this? Call the dispatch desk right away.
        </p>
      </div>,
    )
  }

  if (state.kind === 'signed') {
    return shell(
      <div className="rounded-2xl border border-success-line bg-white p-10 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-16 w-16 text-success-ink" strokeWidth={1.4} aria-hidden="true" />
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">Signed</h1>
        <p className="mt-2 text-[14px] leading-6 text-ink">
          A copy has been emailed to you.
        </p>
        <p className="mt-1 text-[12px] font-medium text-body">
          Signed on {dateLong(state.signedAt)} · Our billing desk has been notified.
        </p>
        {state.emailWarning && (
          <p className="mx-auto mt-4 max-w-md rounded-xl border border-warning-line bg-warning-soft px-4 py-2 text-[11px] font-medium leading-5 text-warning-ink">
            The confirmation email could not be sent automatically — your signature is on file and our team will follow up.
          </p>
        )}
        <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
          You may close this page
        </p>
      </div>,
    )
  }

  // ── Ready ────────────────────────────────────────────────────────────────
  const { info } = state
  const downloadHref =
    FUNCTION_BASE && /^[0-9a-f]{64}$/.test(cleanToken)
      ? `${FUNCTION_BASE}/api/functions/v1/get-ratecon-by-token?token=${encodeURIComponent(cleanToken)}&action=download`
      : null

  return shell(
    <div className="rounded-2xl border border-ink/10 bg-white p-4 shadow-[0_20px_60px_-30px_rgba(15,23,42,0.45)] sm:p-7">
      {/* Heading */}
      <h1 className="text-center text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">
        ✍️ Sign Rate Confirmation
      </h1>
      <p className="mt-1 text-center text-[10px] font-bold uppercase tracking-[0.22em] text-body">
        PRO # {info.pro_number} · Revision {info.revision} · Doc ID {info.doc_id}
      </p>

      {/* Amber banner */}
      <div
        role="note"
        className="mt-4 border-l-4 border-warning bg-warning-soft px-4 py-3 text-[13px] font-medium leading-6 text-warning-ink"
      >
        Please review the document carefully. Draw your signature and submit to confirm acceptance.
      </div>

      {/* Download */}
      <div className="mt-4 flex justify-center">
        {downloadHref ? (
          <a
            href={downloadHref}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-success-ink px-6 text-[13px] font-extrabold text-white shadow-sm transition hover:bg-success-ink focus:outline-none focus:ring-2 focus:ring-success focus:ring-offset-2"
          >
            ⬇ Download PDF
          </a>
        ) : (
          <span className="inline-flex h-11 cursor-not-allowed items-center gap-2 rounded-xl bg-success-ink/50 px-6 text-[13px] font-extrabold text-white">
            ⬇ Download PDF
          </span>
        )}
      </div>

      {/* The document, as web pages */}
      <div className="mt-5 border-t border-ink/10 pt-5">
        <RateconDocument info={info} />
      </div>

      {/* Signature — one pad, one button, one line of legal text */}
      <div className="mt-7 border-t border-ink/10 pt-6">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="ratecon-signature" className="flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-[0.16em] text-ink">
            <PenLine className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            Sign here
          </label>
          <button
            type="button"
            onClick={clearSignature}
            className="text-[11px] font-semibold text-body underline underline-offset-2 transition hover:text-ink focus:outline-none focus:ring-2 focus:ring-ink/30"
          >
            Clear
          </button>
        </div>

        <canvas
          id="ratecon-signature"
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          role="img"
          aria-label="Signature pad — sign here with your finger or mouse"
          className="mt-2 aspect-[56/17] w-full touch-none rounded-xl border-2 border-dashed border-line-strong bg-white"
          onPointerDown={startStroke}
          onPointerMove={extendStroke}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
        />

        <p className="mt-4 text-center text-[10px] font-medium leading-5 text-body">
          By clicking Sign Rate Confirmation, you agree to this Rate Confirmation and to sign electronically under
          ESIGN/UETA.
        </p>

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSubmit}
          aria-disabled={!canSubmit}
          className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink px-6 text-[14px] font-extrabold text-white shadow-sm transition enabled:hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-ink focus:ring-offset-2"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <PenLine className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          )}
          {submitting ? 'Signing…' : 'Sign Rate Confirmation'}
        </button>

        {submitError && (
          <p role="alert" className="mx-auto mt-3 max-w-md rounded-xl border border-danger-line bg-danger-soft px-4 py-2 text-center text-[12px] font-semibold text-danger-ink">
            {submitError}
          </p>
        )}

        <p className="mt-4 flex items-center justify-center gap-2 text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Signed electronically
        </p>
      </div>
    </div>,
  )
}
