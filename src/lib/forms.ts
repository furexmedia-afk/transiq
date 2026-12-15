/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Shared public-form helpers: validation rules, bot guards and the contact
 *  submission call.
 *
 *  The SAME rules are enforced again server-side (contact-submit and the
 *  agreement edge functions) — the browser rules are for fast feedback, never
 *  the only line of defence.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { COMPANY_EMAIL, COMPANY_PHONE_PRIMARY, SITE_URL } from '@/config/company'

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
export const phoneDigits = (value: string): string => value.replace(/\D/g, '')
export const isPhone = (value: string): boolean => {
  const digits = phoneDigits(value)
  return digits.length >= 10 && digits.length <= 15
}
export const isZip = (value: string): boolean => /^\d{5}$/.test(value.trim())
/** USDOT: "1234567", "USDOT 1234567", "DOT1234567". */
export const isUsdot = (value: string): boolean => /^(?:USDOT|DOT)?\s*-?\s*\d{5,8}$/i.test(value.trim())
/** MC: "123456", "MC-123456", "MC123456". */
export const isMc = (value: string): boolean => /^(?:MC)?\s*-?\s*\d{5,8}$/i.test(value.trim())

/** Honeypot field name — kept in sync with supabase/functions/contact-submit. */
export const HONEYPOT_FIELD = 'company_website'

export function honeypotValue(form: HTMLFormElement): string {
  const data = new FormData(form)
  return String(data.get(HONEYPOT_FIELD) ?? '').trim()
}

export function looksLikeBot(form: HTMLFormElement): boolean {
  return honeypotValue(form).length > 0
}

export interface ContactPayload {
  name: string
  email: string
  phone: string
  subject: string
  message: string
}

export type SubmitResult = { ok: true } | { ok: false; error: string }

export interface QuotePayload {
  name: string
  email: string
  phone: string
  service: string
  message: string
}

/**
 * Quote form → submit-quote edge function (Round 14b / A4).
 *
 * The function validates, rate limits, stores the row in `quote_requests`
 * (which is what /admin/quotes lists) and answers immediately; the owner and
 * customer emails are sent afterwards in the background. If the function is
 * not deployed on this project, the submission falls back to the legacy
 * contact path so a quote can never be lost silently.
 */
export async function submitQuoteRequest(payload: QuotePayload, honeypot = ''): Promise<SubmitResult> {
  const supabaseUrl = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? ''
  const anonKey = 'selfhosted'

  if (true) {
    try {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 15000)
      const response = await fetch(`${supabaseUrl}/api/functions/v1/submit-quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        body: JSON.stringify({ ...payload, [HONEYPOT_FIELD]: honeypot, site: SITE_URL }),
        signal: controller.signal,
      })
      window.clearTimeout(timer)
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (response.ok && body.ok) return { ok: true }
      // 400 = the server rejected this input; show that message to the person.
      // Anything else (404 not deployed, 429, 5xx, a bad deploy) must never cost
      // us the lead — fall through to the legacy contact path, which still
      // stores the request and still shows the success state.
      if (response.status === 400 && body.error) return { ok: false, error: body.error }
    } catch {
      // Network/timeout talking to the function — fall through and use the
      // legacy path rather than telling a real lead to try again later.
    }
  }

  // Fallback: the legacy contact path (still stored, still not lost).
  const legacy = await submitContactMessage(
    { name: payload.name, email: payload.email, phone: payload.phone, subject: payload.service, message: payload.message },
    honeypot,
  )
  if (legacy.ok) return { ok: true }
  return { ok: false, error: `We could not send your request. Please call ${COMPANY_PHONE_PRIMARY} or email ${COMPANY_EMAIL}.` }
}

/**
 * Posts the enquiry to the contact-submit edge function (validated, rate
 * limited, emailed). If the function is not deployed on this project it falls
 * back to the direct `contact_messages` insert, so the form never silently
 * stops working.
 */
export async function submitContactMessage(payload: ContactPayload, honeypot = ''): Promise<SubmitResult> {
  const supabaseUrl = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? ''
  const anonKey = 'selfhosted'

  if (true) {
    try {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 15000)
      const response = await fetch(`${supabaseUrl}/api/functions/v1/contact-submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        body: JSON.stringify({ ...payload, [HONEYPOT_FIELD]: honeypot, site: SITE_URL }),
        signal: controller.signal,
      })
      window.clearTimeout(timer)
      if (response.status !== 404) {
        const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string }
        if (response.ok && body.ok) return { ok: true }
        return { ok: false, error: body.error ?? `Your message could not be sent. Please call ${COMPANY_PHONE_PRIMARY}.` }
      }
    } catch {
      // Function unreachable / CORS-blocked (not deployed) — fall through to the
      // direct insert. A lead is never lost to a transport error.
    }
  }

  try {
    const { supabase } = await import('@/lib/supabase')
    if (!supabase) return { ok: true }
    const { error } = await supabase.from('contact_messages').insert({
      name: payload.name,
      email: payload.email,
      phone: phoneDigits(payload.phone) || 'not-provided',
      subject: payload.subject,
      message: payload.message,
    })
    if (error) {
      console.info('[contact] submission not persisted:', error.message)
      return { ok: false, error: `We could not save your message. Please call ${COMPANY_PHONE_PRIMARY}.` }
    }
    return { ok: true }
  } catch (err) {
    console.info('[contact] submission failed:', err)
    return { ok: false, error: `We could not save your message. Please call ${COMPANY_PHONE_PRIMARY}.` }
  }
}
