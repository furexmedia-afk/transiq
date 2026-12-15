import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  CheckCircle2,
  Eraser,
  Loader2,
  PenLine,
  ShieldCheck,
} from 'lucide-react'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { callPublicFunction } from '@/lib/functions'
import { formatDateLong } from '@/lib/adminFormat'
import { LogoFull } from '@/components/brand/Logo'

interface AgreementPayload {
  html: string
  carrier_name: string
  effective_date: string | null
  template_name: string
  template_version: number
  revision: number
  expires_at: string | null
}

type PageState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; agreement: AgreementPayload }
  | { kind: 'signed'; signedAt: string | null; signedName: string | null }

const CANVAS_WIDTH = 520
const CANVAS_HEIGHT = 160
const MAX_PNG_BYTES = 400 * 1024

export default function SignAgreement() {
  const { token } = useParams<{ token: string }>()
  const [state, setState] = useState<PageState>({ kind: 'loading' })
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [agreed, setAgreed] = useState(false)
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
    const cleanToken = (token ?? '').trim().toLowerCase()
    if (!/^[a-f0-9]{64}$/.test(cleanToken)) {
      setState({ kind: 'error', message: 'This signing link is not valid.' })
      return
    }
    setState({ kind: 'loading' })
    const { ok, status, data } = await callPublicFunction<{
      agreement?: AgreementPayload
      already_signed?: boolean
      signed_at?: string | null
      signed_name?: string | null
    }>('agreement-sign', { query: { token: cleanToken } })
    if (ok && data.already_signed) {
      setState({ kind: 'signed', signedAt: data.signed_at ?? null, signedName: data.signed_name ?? null })
      return
    }
    if (ok && data.agreement) {
      setState({ kind: 'ready', agreement: data.agreement })
      return
    }
    setState({ kind: 'error', message: data.error ?? `This signing link could not be opened (HTTP ${status}).` })
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  // ── Signature canvas ──────────────────────────────────────────────────────
  const canvasContext = (): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current
    return canvas ? canvas.getContext('2d') : null
  }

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
    ctx.lineWidth = 2.4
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
    if (bytes > MAX_PNG_BYTES) return null
    return url
  }

  // ── Submit ────────────────────────────────────────────────────────────────
  const submit = async () => {
    const cleanToken = (token ?? '').trim().toLowerCase()
    const cleanName = name.trim()
    const cleanTitle = title.trim()
    if (cleanName.length < 2) {
      setSubmitError('Please type your full name.')
      return
    }
    if (cleanTitle.length < 2) {
      setSubmitError('Please type your title (e.g. Owner, President, Dispatch Manager).')
      return
    }
    if (!hasInk) {
      setSubmitError('Please draw your signature in the box.')
      return
    }
    if (!agreed) {
      setSubmitError('Please tick “I agree” to confirm you accept the agreement.')
      return
    }
    const png = signatureDataUrl()
    if (!png) {
      setSubmitError('The signature image is too large — please clear it and try again.')
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    const { ok, status, data } = await callPublicFunction<{ already_signed?: boolean; signed_at?: string | null }>(
      'agreement-sign',
      { body: { token: cleanToken, name: cleanName, title: cleanTitle, signature_png: png, agreed: true } },
    )
    setSubmitting(false)
    if (ok) {
      setState({ kind: 'signed', signedAt: data.signed_at ?? new Date().toISOString(), signedName: cleanName })
      return
    }
    if (status === 410 || status === 404 || status === 429) {
      setState({ kind: 'error', message: data.error ?? 'This signing link can no longer be used.' })
      return
    }
    setSubmitError(data.error ?? `Could not sign (HTTP ${status}). Please try again.`)
  }

  // ── Screens ───────────────────────────────────────────────────────────────
  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-surface bg-[linear-gradient(to_right,rgba(15,23,42,0.055)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.055)_1px,transparent_1px)] bg-[size:46px_46px]">
      <header className="border-b border-ink/[0.08] bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <LogoFull size="sm" />
          <span className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.25em] text-body">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Signed electronically
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  )

  if (state.kind === 'loading') {
    return shell(
      <div className="flex items-center justify-center gap-3 rounded-2xl border border-ink/[0.08] bg-white p-12 text-sm font-semibold text-body shadow-sm">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading your agreement…
      </div>,
    )
  }

  if (state.kind === 'unavailable') {
    return shell(
      <div role="alert" className="rounded-2xl border border-warning-line/70 bg-warning-soft p-6 text-[13px] font-medium text-warning-ink">
        Signing is not available right now — the backend is not reachable. Please contact our onboarding team{' '}
        us again shortly.
      </div>,
    )
  }

  if (state.kind === 'error') {
    return shell(
      <div role="alert" className="mx-auto max-w-lg rounded-2xl border border-danger-line/80 bg-danger-soft p-6 text-center">
        <p className="text-base font-extrabold text-danger-ink">Unable to open this agreement</p>
        <p className="mt-2 text-[13px] leading-6 text-danger-ink">{state.message}</p>
        <p className="mt-4 text-[11px] font-medium text-body">
          Need help? Contact our onboarding team
        </p>
      </div>,
    )
  }

  if (state.kind === 'signed') {
    return shell(
      <div className="mx-auto max-w-lg rounded-2xl border border-success-line/80 bg-white p-8 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-14 w-14 text-success-ink" strokeWidth={1.6} aria-hidden="true" />
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-ink">Agreement signed</h1>
        <p className="mt-2 text-[13px] leading-6 text-body">
          {state.signedName ? <><strong>{state.signedName}</strong>, t</> : 'T'}hank you — your signature has been recorded and a tamper-evident certificate has been issued.
          {state.signedAt && <> Signed on {formatDateLong(state.signedAt)}.</>}
        </p>
        <p className="mt-4 text-[11px] font-medium leading-5 text-body">
          Our team has been notified and will countersign. A copy of the fully executed agreement will be provided on request. You may close this page.
        </p>
      </div>,
    )
  }

  const { agreement } = state
  return shell(
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      {/* Document */}
      <section className="overflow-hidden rounded-2xl border border-ink/[0.1] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/[0.06] px-5 py-3">
          <div>
            <h1 className="text-[13px] font-extrabold text-ink">{agreement.template_name}</h1>
            <p className="text-[10px] font-medium text-body">
              Revision {agreement.revision} · template v{agreement.template_version}
              {agreement.effective_date && <> · effective {formatDateLong(agreement.effective_date)}</>}
            </p>
          </div>
          {agreement.expires_at && (
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-muted">Link expires {formatDateLong(agreement.expires_at)}</p>
          )}
        </div>
        <iframe title="Master agreement" sandbox="" srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Georgia,'Times New Roman',serif;margin:0;padding:24px 28px;font-size:12.5px;line-height:1.55;color:#111}h1{font-size:16px;font-family:Arial,Helvetica,sans-serif}h2{font-size:11px;font-family:Arial,Helvetica,sans-serif;text-transform:uppercase;letter-spacing:.06em;border-bottom:1px solid #d8d8d8;padding-bottom:3px}ul{margin-left:18px;padding-left:0}</style></head><body>${agreement.html}</body></html>`} className="h-[70vh] w-full border-0 bg-surface" />
      </section>

      {/* Signature panel */}
      <aside className="flex h-fit flex-col gap-5 rounded-2xl border border-ink/[0.1] bg-white p-6 shadow-sm lg:sticky lg:top-6">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <PenLine className="h-4 w-4" aria-hidden="true" /> Sign as {agreement.carrier_name}
          </h2>
          <p className="mt-1 text-[10px] leading-4 text-body">
            Type your name, draw your signature and confirm your agreement. This is a legally binding electronic signature under ESIGN/UETA.
          </p>
        </div>

        <label className="block">
          <span className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">Full name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            placeholder="Jane Carrier"
            className="mt-1.5 h-11 w-full rounded-xl border border-ink/[0.15] px-3 text-[13px] font-medium outline-none transition focus:border-ink/50 focus:ring-2 focus:ring-ink/10"
          />
        </label>

        <label className="block">
          <span className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">Title / capacity</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoComplete="organization-title"
            placeholder="Owner"
            className="mt-1.5 h-11 w-full rounded-xl border border-ink/[0.15] px-3 text-[13px] font-medium outline-none transition focus:border-ink/50 focus:ring-2 focus:ring-ink/10"
          />
        </label>

        <div>
          <div className="flex items-center justify-between gap-2">
            <span id="signature-label" className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-body">Signature</span>
            <button type="button" onClick={clearSignature} className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-[0.18em] text-muted transition hover:text-ink">
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" /> Clear
            </button>
          </div>
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            role="img"
            aria-labelledby="signature-label"
            onPointerDown={startStroke}
            onPointerMove={extendStroke}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            onPointerLeave={endStroke}
            className="mt-1.5 h-36 w-full touch-none rounded-xl border border-dashed border-ink/[0.25] bg-surface"
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-ink/[0.12] bg-ink/[0.02] p-3 transition hover:border-ink/30">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-black" />
          <span className="text-[11px] font-medium leading-5 text-ink">
            I agree to the terms of this Carrier Master Agreement. I intend this electronic signature to be binding.
          </span>
        </label>

        {submitError && (
          <p role="alert" className="rounded-xl border border-danger-line/70 bg-danger-soft px-3 py-2 text-[11px] font-semibold text-danger-ink">
            {submitError}
          </p>
        )}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={submitting}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-ink px-6 text-[11px] font-extrabold uppercase tracking-[0.22em] text-white transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <PenLine className="h-5 w-5" aria-hidden="true" />}
          {submitting ? 'Signing…' : 'Sign agreement'}
        </button>
        <p className="text-center text-[8px] font-medium uppercase leading-4 tracking-[0.2em] text-muted">
          Protected by a tamper-evident audit certificate
        </p>
      </aside>
    </div>,
  )
}
