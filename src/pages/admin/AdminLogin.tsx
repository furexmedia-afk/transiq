import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  TriangleAlert,
} from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { enterPreviewAdmin } from '@/lib/supabase'
import { PREVIEW_ENABLED } from '@/lib/previewData'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { wordmarkUpper } from '@/config/company'
import { LogoMark } from '@/components/brand/Logo'

/**
 * Staff sign-in — rebuilt 1:1 to the reference design: light dotted grid
 * background, centered white card, shield mark, periwinkle filled inputs and
 * a solid black LOG IN button.
 */
export default function AdminLogin() {
  const { session, loading, signInWithPassword } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
  const destination = from ?? '/admin/dashboard'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Already signed in -> skip the form
  if (!loading && session) {
    return <Navigate to={destination} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    if (!email.trim() || !password) {
      setError('Enter your staff email and password.')
      return
    }

    setSubmitting(true)
    const { error: signInError } = await signInWithPassword(email.trim(), password)
    setSubmitting(false)

    if (signInError) {
      setError(signInError)
      return
    }
    // Auth state listener picks the session up; Navigate fires on re-render.
  }

  return (
    <div
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-5"
      style={{
        backgroundColor: '#fbfbf9',
        backgroundImage:
          'linear-gradient(to right, rgba(15,23,42,0.055) 1px, transparent 1px),' +
          'linear-gradient(to bottom, rgba(15,23,42,0.055) 1px, transparent 1px)',
        backgroundSize: '46px 46px',
      }}
    >
      {/* ---- Sign-in card ---- */}
      <main className="relative w-full max-w-[440px] rounded-[28px] border border-ink/[0.06] bg-white px-7 pb-9 pt-10 shadow-[0_36px_90px_-28px_rgba(15,23,42,0.35)] sm:px-10">
        {/* Brand mark */}
        <div className="mx-auto flex h-[74px] w-[74px] items-center justify-center">
          <LogoMark className="h-[74px] w-[74px]" />
        </div>

        <p className="mt-4 text-center text-[18px] font-extrabold leading-none tracking-[0.1em] text-ink">
          {wordmarkUpper}
        </p>
        <p className="mt-2 text-center text-[10px] font-semibold uppercase leading-none tracking-[0.42em] text-body">
          Secure Admin Portal
        </p>

        <h1 className="mt-6 text-center text-[30px] font-extrabold leading-tight tracking-tight text-ink">
          Admin Login
        </h1>
        <div
          aria-hidden="true"
          className="mx-auto mt-3 h-[3px] w-20 rounded-full bg-line"
        />

        {/* Unconfigured-backend notice (staff-facing) */}
        {!isSupabaseConfigured && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-warning-line/70 bg-warning-soft px-4 py-3 text-[11px] leading-4 text-warning-ink"
          >
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Backend not connected yet. Add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
              <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to{' '}
              <code className="rounded bg-warning-soft px-1">.env.local</code> (see{' '}
              <code className="rounded bg-warning-soft px-1">.env.example</code>), then restart. Sign-in stays locked until then.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          {/* Email */}
          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-[10px] font-extrabold uppercase tracking-[0.22em] text-body"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder=""
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setError(null)
                }}
                className="h-14 w-full rounded-xl border border-ink/[0.08] bg-surface pl-12 pr-4 text-[15px] font-medium text-ink outline-none transition placeholder:text-muted focus:border-ink/20 focus:bg-surface-pale focus:ring-2 focus:ring-ink/60"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-[10px] font-extrabold uppercase tracking-[0.22em] text-body"
            >
              Password
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="•••••••••••"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setError(null)
                }}
                className="h-14 w-full rounded-xl border border-ink/[0.08] bg-surface pl-12 pr-14 text-[15px] font-medium text-ink outline-none transition placeholder:text-body focus:border-ink/20 focus:bg-surface-pale focus:ring-2 focus:ring-ink/60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((show) => !show)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-2 text-body transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger-line/80 bg-danger-soft px-4 py-3 text-[12px] font-medium leading-5 text-danger-ink"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isSupabaseConfigured}
            className="flex h-16 w-full items-center justify-center gap-2 rounded-[10px] bg-brand text-[13px] font-extrabold uppercase tracking-[0.28em] text-white shadow-[0_20px_44px_-16px_rgba(180,18,17,0.9)] transition hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              'Log In'
            )}
          </button>
        </form>

        {/* Preview entry — lets the owner look inside before the API is live.
            Clearly labeled; the real sign-in above is unchanged. */}
        {PREVIEW_ENABLED && (
          <button
            type="button"
            onClick={() => {
              enterPreviewAdmin()
            }}
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border border-ink/15 bg-white text-[12px] font-bold uppercase tracking-[0.22em] text-ink transition hover:bg-ink/[0.04]"
          >
            Enter admin preview (sample data)
          </button>
        )}

        {/* Divider + trust row (exactly as the reference) */}
        <div className="mt-6 flex items-center gap-4" aria-hidden="true">
          <span className="h-px flex-1 bg-ink/10" />
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-muted">
            Or
          </span>
          <span className="h-px flex-1 bg-ink/10" />
        </div>
        <p className="mt-4 flex items-center justify-center gap-2 text-[12px] font-bold text-body">
          <Lock className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          256-bit SSL Encrypted
        </p>
      </main>

      {/* Minimal way back — not part of the reference design */}
      <Link
        to="/"
        className="relative mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to public site
      </Link>
    </div>
  )
}
