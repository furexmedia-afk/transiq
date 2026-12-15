import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CONSENT_EVENT, readConsent, writeConsent } from '@/lib/analytics'

/** Fired by the footer "Cookie settings" button to re-open the panel. */
export const OPEN_CONSENT_EVENT = 'uwe:open-cookie-settings'

/**
 * Consent banner in the site theme: Accept / Reject / Settings, remembered in
 * localStorage. Nothing analytics-related loads before an explicit accept.
 */
export function CookieConsent() {
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(false)
  const [mounted, setMounted] = useState(false)

  // Round 14: the bar is a bottom overlay that only appears once the page has
  // actually painted (load + idle). It is fixed, so it never pushes content
  // around, and waiting means it never competes with the hero for the first
  // paint (on client-only routes it used to be the LCP element).
  useEffect(() => {
    const idle = (cb: () => void) => {
      const ric = (window as unknown as { requestIdleCallback?: (c: () => void, o?: { timeout: number }) => number })
        .requestIdleCallback
      if (typeof ric === 'function') ric(cb, { timeout: 1500 })
      else window.setTimeout(cb, 700)
    }
    const start = () => idle(() => setMounted(true))
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })
    return () => window.removeEventListener('load', start)
  }, [])

  useEffect(() => {
    // Show on first visit, or when the footer asks for it.
    if (mounted && !readConsent()) setOpen(true)
    const reopen = () => {
      setSettings(true)
      setOpen(true)
    }
    window.addEventListener(OPEN_CONSENT_EVENT, reopen)
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen)
  }, [mounted])

  // While the bar is up on a phone the sticky call bar is hidden, so only one
  // bottom element is ever covering content.
  useEffect(() => {
    document.body.classList.toggle('has-cookie-banner', open && mounted)
    return () => document.body.classList.remove('has-cookie-banner')
  }, [open, mounted])

  useEffect(() => {
    const sync = () => setOpen(false)
    window.addEventListener(CONSENT_EVENT, sync)
    return () => window.removeEventListener(CONSENT_EVENT, sync)
  }, [])

  if (!open || !mounted) return null

  const decide = (analytics: boolean, mode: 'accept' | 'reject' | 'custom') => {
    writeConsent(mode, analytics)
    setOpen(false)
    setSettings(false)
  }

  return (
    <div className="cookie-banner" role="dialog" aria-modal="false" aria-labelledby="cookie-title" aria-describedby="cookie-body">
      <div className="cookie-banner__inner">
        <div className="cookie-banner__copy">
          <h2 id="cookie-title" className="cookie-banner__title">Cookies and analytics</h2>
          <p id="cookie-body" className="cookie-banner__text">
            We use strictly necessary cookies to run this site (forms, security, remembering this choice). With your
            permission we also use Google Analytics to understand which pages help carriers and shippers. Read our{' '}
            <Link to="/privacy-policy" className="consent-link">Privacy Policy</Link>.
          </p>
          {settings ? (
            <ul className="cookie-banner__settings">
              <li>
                <span><strong>Strictly necessary</strong> — always on</span>
                <span className="cookie-banner__pill">Required</span>
              </li>
              <li>
                <span><strong>Analytics (GA4)</strong> — anonymous page and event statistics</span>
                <span className="cookie-banner__pill">Opt-in</span>
              </li>
            </ul>
          ) : null}
        </div>
        <div className="cookie-banner__actions">
          <button type="button" className="lg-btn lg-btn--red lg-btn--sm" onClick={() => decide(true, 'accept')}>
            <span className="lg-btn__label">Accept all</span>
          </button>
          <button type="button" className="lg-btn lg-btn--light lg-btn--sm" onClick={() => decide(false, 'reject')}>
            <span className="lg-btn__label">Reject non-essential</span>
          </button>
          {settings ? null : (
            <button type="button" className="cookie-banner__settings-btn" onClick={() => setSettings(true)}>
              Settings
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Footer control: re-opens the banner so a visitor can change their mind. */
export function CookieSettingsButton() {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}>
      Cookie settings
    </button>
  )
}
