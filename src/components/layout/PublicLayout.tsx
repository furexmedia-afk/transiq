import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowUpRight, ChevronRight, Mail, MapPin, Menu, Phone, Send, X } from 'lucide-react'
import { usePublicFx } from '@/lib/usePublicFx'
import { cn } from '@/lib/utils'
import { Brand, Btn } from '@/components/site/ui'
import { CookieSettingsButton } from '@/components/site/CookieConsent'
import { ConsentNote } from '@/components/site/ConsentNote'
import { trackEvent } from '@/lib/analytics'
import {
  COMPANY_EMAIL,
  COMPANY_PHONE_PRIMARY,
  COMPANY_PHONES,
  COMPANY_WEBSITE,
  addressLine1,
  authorityLine,
  cityLine,
  copyright,
  hasName,
  telHref,
  wordmarkUpper,
} from '@/config/company'

/* Every published number comes from company.ts — no number is typed twice. */
const PHONES = COMPANY_PHONES.map((label) => ({ label, href: telHref(label) }))
const PRIMARY_PHONE = COMPANY_PHONE_PRIMARY

/**
 * Decorative footer wordmark. Two words only, so the mark fits the footer
 * width on every screen instead of running off both edges; the SVG scales with
 * the container and `textLength` pins the glyph run inside the viewBox.
 */
const FOOTER_WORDMARK = wordmarkUpper.split(/\s+/).filter(Boolean).slice(0, 2).join(' ')
const WORDMARK_VIEW_W = 1200
const WORDMARK_TEXT_W = 1080
const HQ_ADDRESS_LINE1 = addressLine1()
const HQ_ADDRESS_LINE2 = cityLine()

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/carrier-services', label: 'Carrier Services', end: false },
  { to: '/permitz', label: 'Permits', end: false, hidden: true },
  { to: '/permits-certificates', label: 'Permits & Certificates', end: false },
  { to: '/insurance', label: 'Insurance Solutions', end: false },
  { to: '/contact', label: 'Contact', end: false },
] as const

const NAV = NAV_ITEMS.filter((i) => !('hidden' in i && i.hidden))

const DRAWER_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/carrier-services', label: 'Carrier Services' },
  { to: '/insurance', label: 'Insurance Solutions' },
  { to: '/permits-certificates', label: 'Permits & Certificates' },
  { to: '/track', label: 'Track Order' },
  { to: '/contact', label: 'Contact Us' },
]

function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    document.body.classList.toggle('menu-open', open)
    return () => document.body.classList.remove('menu-open')
  }, [open])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      id="mobile-menu"
      role="dialog"
      aria-modal="true"
      aria-label="Site navigation"
      aria-hidden={!open}
      className={cn('lg-drawer lg:hidden', open && 'is-open')}
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <Brand />
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10"
          aria-label="Close Navigation"
        >
          <X className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-2" aria-label="Mobile">
        {DRAWER_LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.to === '/'}
            onClick={onClose}
            className={({ isActive }) => cn('lg-drawer__link', isActive && 'is-active')}
          >
            <span>{link.label}</span>
            <ChevronRight className="h-4 w-4 opacity-50" aria-hidden="true" />
          </NavLink>
        ))}
      </nav>

      <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs text-white/55">
        {PHONES.slice(0, 2).map((p) => (
          <div key={p.href} className="flex items-center gap-2">
            <Phone className="h-3.5 w-3.5 text-white" aria-hidden="true" />
            <a href={p.href} className="hover:text-white">
              {p.label}
            </a>
          </div>
        ))}
        {COMPANY_EMAIL && (
          <div className="flex items-center gap-2">
            <Mail className="h-3.5 w-3.5 text-white" aria-hidden="true" />
            <a href={`mailto:${COMPANY_EMAIL}`} className="hover:text-white">
              {COMPANY_EMAIL}
            </a>
          </div>
        )}
      </div>

      <div className="mt-4">
        <Btn to="/contact" variant="primary" block onClick={onClose}>
          Get A Quote
        </Btn>
      </div>
    </div>
  )
}

function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <div className={cn('lg-nav-wrap', scrolled && 'lg-nav-wrap--scrolled')}>
        <header className="lg-nav">
          {/* The visible wordmark IS the accessible name — an aria-label here would
                  disagree with it (WCAG 2.5.3). */}
          <Link to="/" className="lg-brand">
            <Brand />
          </Link>

          <nav className="lg-nav__links" aria-label="Primary">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cn('lg-nav__link', isActive && 'is-active')}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/track"
              className="hidden items-center gap-1.5 px-3 text-[0.8125rem] font-semibold text-[color:var(--lg-ink)]/75 transition-colors hover:text-[var(--lg-ink)] lg:flex"
            >
              Track Order
            </Link>
            <div className="lg-nav__cta--desktop">
              <Btn to="/contact" variant="primary" size="sm">
                Get A Quote
              </Btn>
            </div>
            <button
              id="mobile-menu-btn"
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--lg-ink)] transition-colors hover:bg-ink/5 lg:hidden"
              aria-label="Toggle Navigation"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Menu className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
        </header>
      </div>
      <MobileDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  )
}

function Newsletter() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [newsletterError, setNewsletterError] = useState('')
  return (
    <form
      className="relative mt-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!email.trim()) {
          setNewsletterError('Please enter your email address.')
          return
        }
        if (!/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(email.trim())) {
          setNewsletterError('Please enter a valid email address.')
          return
        }
        setNewsletterError('')
        trackEvent('newsletter_signup')
        setSent(true)
        setEmail('')
      }}
    >
      <input
        type="text"
        name="company_website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        defaultValue=""
        style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
      />
      <label htmlFor="footer-newsletter" className="sr-only">
        Email address
      </label>
      <input
        id="footer-newsletter"
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Enter email..."
        className="lg-input !border-white/15 !bg-white/5 !text-white placeholder:!text-white/40"
      />
      <div className="mt-3">
        <Btn type="submit" variant="primary" size="sm" icon={<Send size={13} strokeWidth={2.6} />}>
          {sent ? 'Subscribed' : 'Subscribe'}
        </Btn>
      </div>
      <p className="mt-3 text-[11px] text-white/45" aria-live="polite">
        {sent ? 'Thanks — you are on the list.' : 'Shipping insights and industry updates.'}
      </p>
      {newsletterError ? (
        <p role="alert" className="mt-2 text-[11px] font-semibold text-brand">{newsletterError}</p>
      ) : null}
      <ConsentNote tone="dark" className="mt-1 text-[10px]" />
    </form>
  )
}

/** GA4: phone_click / email_click, delegated so every tel:/mailto: link counts. */
function useContactClickTracking() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest?.('a')
      if (!anchor) return
      const href = anchor.getAttribute('href') ?? ''
      if (href.startsWith('tel:')) trackEvent('phone_click', { number: href.slice(4), page: window.location.pathname })
      else if (href.startsWith('mailto:')) trackEvent('email_click', { page: window.location.pathname })
    }
    document.addEventListener('click', onClick, { capture: true })
    return () => document.removeEventListener('click', onClick, { capture: true })
  }, [])
}

/**
 * Sticky mobile action bar — the phone number is always one tap away on small
 * screens, where the header CTA sits behind the menu.
 */
function MobileCallBar() {
  useEffect(() => {
    document.body.classList.add('has-mobile-call')
    return () => document.body.classList.remove('has-mobile-call')
  }, [])
  return (
    <div className="uwe-mobile-call lg:hidden" role="complementary" aria-label="Quick contact">
      <a href={telHref(PRIMARY_PHONE)} className="uwe-mobile-call__btn">
        <Phone className="h-4 w-4" aria-hidden="true" />
        <span>Call {PRIMARY_PHONE}</span>
      </a>
      <Link to="/contact" className="uwe-mobile-call__alt">Get A Quote</Link>
    </div>
  )
}

function SiteFooter() {
  const quickLinks = [
    { to: '/', label: 'Home' },
    { to: '/about', label: 'About Us' },
    { to: '/carrier-services', label: 'Carrier Services' },
    { to: '/permits-certificates', label: 'Permits & Certificates' },
    { to: '/contact', label: 'Contact' },
    { to: '/track', label: 'Track Order' },
  ]
  const legalLinks = [
    { to: '/privacy-policy', label: 'Privacy Policy' },
    { to: '/terms', label: 'Terms & Conditions' },
  ]
  const serviceLinks = [
    { to: '/carrier-services', label: 'Freight Dispatch & Dedicated Lanes' },
    { to: '/carrier-services#rented-trailer', label: 'Rented Trailer Program' },
    { to: '/insurance', label: 'Insurance Solutions' },
    { to: '/insurance', label: 'Cargo & Auto Liability Coverage' },
    { to: '/permits-certificates#twic', label: 'TWIC Card Assistance' },
    { to: '/permits-certificates#liquor', label: 'Liquor & Alcohol Permits' },
    { to: '/carrier-services#onboard', label: 'Carrier Onboarding & Factoring' },
  ]
  const city = cityLine()

  return (
    <footer className="lg-footer">
      <div className="lg-container">
        <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Brand />
            <p className="mt-5 max-w-xs text-[0.875rem] leading-relaxed text-white/55">
              Premium carrier support, freight dispatching, commercial insurance solutions and nationwide permit
              compliance for trucking businesses.
            </p>
            {city ? (
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-[11px] text-white/60">
                <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
                Headquartered in {city}
              </div>
            ) : null}
            <Newsletter />
          </div>

          <nav aria-label="Footer — quick links">
            <h2 className="lg-footer__title">Quick Links</h2>
            <ul className="lg-footer__list">
              {quickLinks.map((l) => (
                <li key={l.to + l.label}>
                  <Link to={l.to}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Footer — services">
            <h2 className="lg-footer__title">Services</h2>
            <ul className="lg-footer__list">
              {serviceLinks.map((l) => (
                <li key={l.label}>
                  <Link to={l.to}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="lg-footer__title">Contact Us</h2>
            <ul className="lg-footer__list">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 flex-none text-white/45" aria-hidden="true" />
                <span>
                  {HQ_ADDRESS_LINE1}
                  <br />
                  {HQ_ADDRESS_LINE2}
                </span>
              </li>
              {PHONES.map((p) => (
                <li key={p.href} className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 flex-none text-white/45" aria-hidden="true" />
                  <a href={p.href}>{p.label}</a>
                </li>
              ))}
              {COMPANY_EMAIL && (
                <li className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 flex-none text-white/45" aria-hidden="true" />
                  <a href={`mailto:${COMPANY_EMAIL}`}>{COMPANY_EMAIL}</a>
                </li>
              )}
              {authorityLine() && (
                <li className="text-[11px] uppercase tracking-[0.12em] text-white/45">{authorityLine()}</li>
              )}
              {COMPANY_WEBSITE && (
                <li className="flex items-center gap-2.5">
                  <ArrowUpRight className="h-4 w-4 flex-none text-white/45" aria-hidden="true" />
                  <a href={COMPANY_WEBSITE}>{String(COMPANY_WEBSITE).replace(/^https?:\/\//, '')}</a>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="lg-footer__rule">
          <p>{copyright()}</p>
          <div className="flex items-center gap-6">
            <Link to="/contact">Support</Link>
            <Link to="/track">Track Order</Link>
            {legalLinks.map((l) => (
              <Link key={l.to} to={l.to}>{l.label}</Link>
            ))}
            <CookieSettingsButton />
          </div>
        </div>
      </div>
      {hasName && (
        <svg
          className="lg-footer__wordmark-svg"
          viewBox={`0 0 ${WORDMARK_VIEW_W} 170`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
          focusable="false"
        >
          <text
            x={WORDMARK_VIEW_W / 2}
            y={124}
            textAnchor="middle"
            textLength={WORDMARK_TEXT_W}
            lengthAdjust="spacingAndGlyphs"
            className="lg-footer__wordmark-text"
          >
            {FOOTER_WORDMARK}
          </text>
        </svg>
      )}
    </footer>
  )
}

/** Pages that still use the previous markup get the light re-skin layer. */
const SKINNED = ['/about', '/carrier-services', '/permits-certificates', '/contact', '/insurance', '/track']

export function PublicLayout() {
  usePublicFx()
  useContactClickTracking()
  const { pathname } = useLocation()
  const skinned = SKINNED.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  return (
    <div className="min-h-screen bg-white text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-ink"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main-content" className={skinned ? 'skin-light' : undefined}>
        <Outlet />
      </main>
      <SiteFooter />
      <MobileCallBar />
    </div>
  )
}
