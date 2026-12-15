/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Consent-gated analytics.
 *
 *  Nothing (no script, no cookie, no network call) happens until the visitor
 *  accepts analytics in the cookie banner. The choice is stored in localStorage
 *  under CONSENT_KEY and can be changed at any time from the footer ("Cookie
 *  settings") or the banner's Settings panel.
 *
 *  GA4 is only injected when GA4_MEASUREMENT_ID is set in src/config/company.ts.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { GA4_MEASUREMENT_ID } from '@/config/company'

export const CONSENT_KEY = 'uwe.cookie.consent.v1'
export const CONSENT_EVENT = 'uwe:consent-change'

export interface ConsentState {
  /** Analytics (GA4) — everything else on the site is strictly necessary. */
  analytics: boolean
  /** ISO timestamp of the decision, for the record. */
  decidedAt: string
  /** 'accept' | 'reject' | 'custom' */
  mode: 'accept' | 'reject' | 'custom'
}

export function readConsent(): ConsentState | null {
  try {
    const raw = localStorage.getItem(CONSENT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as ConsentState
    if (typeof parsed?.analytics !== 'boolean') return null
    return parsed
  } catch {
    return null
  }
}

export function writeConsent(mode: ConsentState['mode'], analytics: boolean): ConsentState {
  const state: ConsentState = { analytics, mode, decidedAt: new Date().toISOString() }
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(state))
  } catch {
    /* storage blocked — session-only consent */
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: state }))
  if (analytics) loadAnalytics()
  else unloadAnalytics()
  return state
}

/* ── GA4 ───────────────────────────────────────────────────────────────────── */

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

const SCRIPT_ID = 'ga4-loader'

export function loadAnalytics(): void {
  if (!GA4_MEASUREMENT_ID) return
  if (document.getElementById(SCRIPT_ID)) return
  const script = document.createElement('script')
  script.id = SCRIPT_ID
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}`
  document.head.appendChild(script)
  window.dataLayer = window.dataLayer ?? []
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args)
  }
  window.gtag('js', new Date())
  window.gtag('consent', 'default', { analytics_storage: 'granted' })
  window.gtag('config', GA4_MEASUREMENT_ID, { anonymize_ip: true })
}

/** Removes the tag and stops any further events (consent withdrawn). */
export function unloadAnalytics(): void {
  document.getElementById(SCRIPT_ID)?.remove()
  delete window.gtag
}

/** Called once at boot: re-applies a previous "accept" without showing the banner. */
export function applyStoredConsent(): void {
  const state = readConsent()
  if (state?.analytics) loadAnalytics()
}

/* ── Conversion events ─────────────────────────────────────────────────────── */

export type ConversionEvent =
  | 'quote_submit'
  | 'insurance_application_submit'
  | 'carrier_agreement_submit'
  | 'phone_click'
  | 'email_click'
  | 'track_order_search'
  | 'contact_submit'
  | 'newsletter_signup'

/** Fire a GA4 event — silently dropped unless analytics was accepted. */
export function trackEvent(event: ConversionEvent, params: Record<string, unknown> = {}): void {
  if (!readConsent()?.analytics || !window.gtag) return
  window.gtag('event', event, params)
}
