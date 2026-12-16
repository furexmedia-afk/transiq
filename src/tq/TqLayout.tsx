import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { asset } from '@/components/site/ui'
import { useMarquee } from '@/tq/motion'

/** Italic initial + upright remainder (visual only). Headings that use it
 *  must carry aria-label with the full phrase for assistive technology. */
export function Cap({ children }: { children: string }) {
  return (
    <span aria-hidden="true">
      <span className="tq-cap">{children.slice(0, 1)}</span>
      {children.slice(1)}
    </span>
  )
}

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/carrier-services', label: 'Carrier Services' },
  { to: '/permits-certificates', label: 'Permits & Certificates' },
  { to: '/insurance', label: 'Insurance Solutions' },
  { to: '/track', label: 'Track' },
  { to: '/contact', label: 'Contact' },
]

const MENU = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About' },
  { to: '/carrier-services', label: 'Carrier Services' },
  { to: '/permits-certificates', label: 'Permits & Certificates' },
  { to: '/insurance', label: 'Insurance Solutions' },
  { to: '/track', label: 'Track' },
  { to: '/carrier-agreement', label: 'Carrier Agreement' },
  { to: '/insurance-agreement', label: 'Insurance Agreement' },
  { to: '/fleet', label: 'Fleet' },
  { to: '/blog', label: 'Blog' },
  { to: '/contact', label: 'Contact' },
]
const QUICK_LINKS = [
  { to: '/about', label: 'About' },
  { to: '/fleet', label: 'Fleet' },
  { to: '/blog', label: 'Blog' },
  { to: '/contact', label: 'Contact' },
  { to: '/privacy-policy', label: 'Privacy policy' },
  { to: '/refund-policy', label: 'Refund-Policy' },
  { to: '/terms-conditions', label: 'Terms' },
]

function Header() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-50">
        <div className="mx-auto flex h-[76px] max-w-[1400px] items-center justify-between px-5 md:px-10">
          <Link to="/" aria-label="Home">
            <img src={asset('images/tq/logo.svg')} alt="Transiq" className="h-[29px] w-auto" />
          </Link>
          <nav className="hidden items-center gap-14 lg:flex" aria-label="Primary">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `text-[13px] font-semibold uppercase italic tracking-[0.14em] transition-colors ${isActive ? 'text-[var(--lg-red)]' : 'text-[var(--lg-ink)] hover:text-[var(--lg-red)]'}`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-2 rounded-full border border-ink/10 bg-white/60 px-4 py-2 text-sm font-medium text-[var(--lg-ink)] backdrop-blur transition-colors hover:bg-white"
            aria-label="Open menu"
          >
            <img src={asset('images/tq/menu-icon.svg')} alt="" className="h-[19px] w-[19px]" />
            Menu
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-[60] bg-[var(--lg-ink-deep)] text-white" role="dialog" aria-label="Menu">
          <div className="mx-auto flex h-[76px] max-w-[1400px] items-center justify-between px-5 md:px-10">
            <img src={asset('images/tq/logo.svg')} alt="Transiq" className="h-[29px] w-auto brightness-0 invert" />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full border border-white/20 px-4 py-2 text-sm font-medium"
              aria-label="Close menu"
            >
              Close
            </button>
          </div>
          <nav className="mx-auto mt-10 flex max-w-[1400px] flex-col gap-2 px-5 md:px-10" aria-label="Menu">
            {MENU.map((n, i) => (
              <Link
                key={n.to}
                to={n.to}
                className="tq-display border-b border-white/10 py-4 text-[clamp(2.2rem,6vw,4.2rem)] hover:text-[var(--lg-lime)]"
                style={{ transitionDelay: `${i * 40}ms` }}
              >
                <Cap>{n.label}</Cap>
              </Link>
            ))}
          </nav>
        </div>
      )}
    </>
  )
}

export function Marquee() {
  const ref = useMarquee<HTMLDivElement>()
  const words = ['Ship', 'Track', 'Deliver', 'Move', 'Scale']
  return (
    <div className="tq-marquee" aria-hidden="true">
      <div ref={ref} className="tq-marquee__track">
        {[0, 1].map((dup) => (
          <div key={dup} className="tq-marquee__item">
            {words.map((w) => (
              <span key={w} className="flex items-center gap-[42px]">
                {w} <b>•</b>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function NewsletterForm() {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setState('done')
      }}
      className="mt-6"
    >
      <div className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] p-1.5">
        <input
          type="email"
          required
          placeholder="Email"
          aria-label="Email"
          className="w-full bg-transparent px-4 py-2 text-sm text-white placeholder:text-white/45 focus:outline-none"
        />
        <button type="submit" className="rounded-full bg-[var(--lg-red)] px-5 py-2 text-sm font-semibold text-white">
          Subscribe
        </button>
      </div>
      <p className="mt-2 text-[11px] text-white/45" aria-live="polite">
        {state === 'done' ? 'Thank you — you are on the list.' : 'Enable JavaScript to submit this form.'}
      </p>
    </form>
  )
}

function Footer() {
  return (
    <footer className="relative z-10 bg-[var(--lg-ink-deep)] pt-20 text-white">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10">
        <div className="grid gap-12 border-b border-white/10 pb-14 lg:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            <h3 className="tq-display text-[clamp(2.2rem,4vw,3.2rem)] text-white">
              <Cap>Join</Cap> <Cap>Newsletter</Cap>
            </h3>
            <NewsletterForm />
          </div>
          <div>
            <p className="tq-kicker tq-kicker--dark">Quick Links</p>
            <ul className="mt-5 space-y-3">
              {QUICK_LINKS.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="text-[15px] text-white/70 transition-colors hover:text-white">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="tq-kicker tq-kicker--dark">Get in touch</p>
            <ul className="mt-5 space-y-3">
              <li>
                <a href="tel:+442079460958" className="text-[15px] text-white/70 transition-colors hover:text-white">
                  +44 20 7946 0958
                </a>
              </li>
              <li>
                <a href="mailto:contact@support.com" className="text-[15px] text-white/70 transition-colors hover:text-white">
                  contact@support.com
                </a>
              </li>
            </ul>
            <div className="mt-8 flex items-center gap-3">
              {['soc-fb', 'soc-ig', 'soc-pin', 'soc-x'].map((s) => (
                <span key={s} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15">
                  <img src={asset(`images/tq/${s}.svg`)} alt="" className="h-[17px] w-[17px] invert" />
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 py-8 text-sm text-white/55 md:flex-row md:items-center">
          <p>© 2026 All rights reserved.</p>
          <p>45/5 drain city, Boston, NY</p>
        </div>

        <img src={asset('images/tq/footer-wordmark.png')} alt="" className="w-full opacity-90" />
      </div>
    </footer>
  )
}

export function TqLayout() {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <div className="relative bg-[var(--lg-surface)]">
      <div className="tq-guides" aria-hidden="true">
        <div className="tq-guides__inner">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
      <Header />
      <main className="relative z-10">
        <Outlet />
      </main>
      <Marquee />
      <Footer />
    </div>
  )
}
