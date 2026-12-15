import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {BadgeCheck, ClipboardCheck, FileCheck2, Gauge, MapPin, Phone, Route, Truck} from 'lucide-react'
import {Btn, Eyebrow, Faq, asset, type FaqItem } from '@/components/site/ui'
import { Button } from '@/components/site/Button'
import {Reveal } from '@/lib/motion'
import {COMPANY_ADDRESS, COMPANY_EMAIL, COMPANY_PHONE } from '@/config/company'
import { Seo } from '@/lib/seo'
import { ConsentNote } from '@/components/site/ConsentNote'

const phone = COMPANY_PHONE
const tel = `tel:${phone.replace(/[^\d]/g, '')}`
const ADDRESS = COMPANY_ADDRESS

const HERO_STATS = [
  {value: '20+', label: 'Markets'},
  {value: 'Partner', label: 'Underwriters'},
  {value: '$100k – $250k', label: 'Broker-Matched Cargo'},
  {value: '24-Hour', label: 'COI Verification'},
]

const SEGMENTS = [
  {
    title: 'Cargo Vans & Box Trucks (Broker Ready)',
    body: 'Over 95% of top freight brokers require $100k Cargo & $1M Liability. We help carriers meet and verify these standard limits smoothly.',
  },
  {
    title: 'Semi-Trucks & Heavy Power Units',
    body: '$1,000,000 Auto Liability, Physical Damage, Trailer Interchange ($25k–$50k) & rapid shipper packet endorsements.',
  },
]

const ADVISORY = [
  {
    title: 'Multi-Carrier Competition',
    body: 'Instead of relying on a single insurance provider, we connect your USDOT profile with leading wholesale transportation underwriters.',
  },
  {
    title: 'Monthly & Yearly Comparison',
    body: 'We analyze your monthly premium and total yearly cost to help locate real savings without coverage gaps or hidden exclusions.',
  },
  {
    title: 'Broker Load Eligibility',
    body: 'Ensure your fleet meets national broker thresholds ($100k–$250k Cargo & $1M Liability) so you can haul high-value freight immediately.',
  },
]

const THRESHOLDS = [
  {limit: '$1,000,000', title: 'Auto Liability', body: 'Mandatory primary liability coverage required for all commercial power units operating interstate under our dispatch.', tag: 'Available for Semis, Box Trucks, Vans & Hotshots'},
  {limit: '$100,000 – $250,000', title: 'Motor Truck Cargo', body: 'Comprehensive cargo protection covering dry van, reefer temperature variation, and secured flatbed shipments against transit loss or damage.', tag: 'Standard $100k+ Broker-Approved Limits'},
  {limit: 'Stated Value', title: 'Physical Damage (Comp & Collision)', body: 'Collision and comprehensive coverage protecting tractor and trailer assets against road hazards, rollover, weather events, and vandalism.', tag: 'Stated Value & Deductible Options'},
  {limit: '$25,000 – $50,000', title: 'Trailer Interchange', body: 'Required when operating rented trailers or third-party shipper pool equipment to cover interchange liability.', tag: 'Intermodal & Rental Ready'},
  {limit: '$1,000,000', title: 'Commercial General Liability', body: 'Protects against operational liabilities occurring around loading docks, parking areas, or business premises.', tag: 'Essential for Broker Contracts'},
  {limit: 'Flexible Limits', title: 'Non-Trucking Liability (Bobtail)', body: 'Provides liability protection when operating a power unit off-duty or without a loaded trailer attached.', tag: 'For Owner-Operators & Leased Drivers'},
]

const ASSIST = [
  {title: 'Rapid Certificate Turnaround', body: 'Certificates of Insurance issued and routed to your broker the same business day, with limits and additional insured wording exactly as requested.', icon: FileCheck2},
  {title: 'Objective Coverage Evaluation', body: 'We review your operation, lanes and commodity mix so the coverage you buy matches the freight you actually haul — no gaps, no padding.', icon: Gauge},
]

const COMPARE = [
  {title: 'Review Coverage', body: 'Start from the coverage each broker, shipper and lender actually asks for.'},
  {title: 'Compare Pricing', body: 'Line up monthly premium against total annual cost across multiple underwriters.'},
  {title: 'Evaluate Limits', body: 'Check auto liability, cargo and trailer interchange against the loads you want.'},
  {title: 'Verify Shipper Rules', body: 'Match additional insured wording and waiver requirements before you sign.'},
  {title: 'Make an Informed Choice', body: 'Choose the policy with the evidence in front of you, then we file the paperwork.'},
]

const VERIFY = [
  {title: 'Certificate Submission', body: 'You send the certificate; we confirm every limit, endorsement and named insured against the requirement.'},
  {title: 'Automated Broker Verification', body: 'Broker portals are checked so your compliance status stays active without chasing emails.'},
  {title: 'Shipper Packet Endorsement', body: 'We prepare the additional insured and waiver wording shippers ask for and return the packet ready to file.'},
  {title: 'Continuous Renewal Tracking', body: 'Expiry dates are tracked in advance so a renewal never blocks a load at the gate.'},
]

const FAQ_ITEMS: FaqItem[] = [
  {q: 'How fast can my Certificate of Insurance (COI) be verified or issued?',
    a: 'Same business day in most cases. Send the broker requirement and we return the certificate with the exact limits and additional insured wording they ask for.'},
  {q: 'Do you assist new authority startup carriers with insurance options?',
    a: 'Yes. New authority carriers are a large part of what we do — we walk through the filings, the limits brokers expect and the monthly financing options available.'},
  {q: 'What minimum coverage limits are required?',
    a: 'Most national brokers require $100,000 cargo and $1,000,000 auto liability. Higher cargo limits up to $250,000 are common for high-value freight.'},
  {q: 'How do telematics and dashcams help lower insurance rates?',
    a: 'Underwriters price on risk. Documented safe miles, camera programs and clean inspections give them evidence to quote lower than a comparable fleet without it.'},
  {q: 'Can you help with trailer interchange or physical damage coverage?',
    a: 'Yes — physical damage at stated value and trailer interchange from $25,000 to $50,000 for rented or pool equipment are both part of the review.'},
]

const PARTNERS = ['Progressive Commercial', 'Canal Insurance', 'Great West Casualty', 'Berkshire Hathaway', 'Northland', 'Lancer', 'Travelers', 'Sentry', 'Nationwide']

function InsurancePage() {
  const navigate = useNavigate()
  const [zip, setZip] = useState('')
  const [zipError, setZipError] = useState('')

  /** 5-digit US ZIP validation — the only thing the hero form checks. */
  const cleanZip = zip.replace(/\D/g, '').slice(0, 5)

  const openApplication = (requireZip: boolean) => {
    if (cleanZip.length === 5) {
      setZipError('')
      navigate(`/insurance-agreement?zip=${cleanZip}`)
      return
    }
    if (requireZip) {
      setZipError('Enter a 5-digit US business ZIP code to continue.')
      return
    }
    setZipError('')
    navigate('/insurance-agreement')
  }

  return (
    <>
      {/* 1 · Banner — left: headline + ZIP form · right: broker-approved limits */}
      <section className="lg-hero lg-on-ink lg-banner ins-banner relative overflow-hidden">
        <div className="lg-banner__media">
          <img
            src={asset('/images/insurance-hero.webp')}
            alt=""
            width={1600}
            height={1067}
            fetchPriority="high"
            decoding="async"
            srcSet={`${asset('/images/insurance-hero-960.webp')} 960w, ${asset('/images/insurance-hero.webp')} 1600w`}
            sizes="100vw"
            className="ins-banner__shot"
          />
          <span className="lg-banner__veil" aria-hidden="true" />
        </div>

        <div className="lg-container">
          <nav aria-label="Breadcrumb" className="lg-banner__crumb flex items-center gap-2 text-[13px]">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <span aria-hidden="true">›</span>
            <span className="is-current">Insurance Solutions</span>
          </nav>

          <div className="ins-banner__grid">
            {/* left column */}
            <div>
              <span className="lg-banner__eyebrow">Insurance Solutions</span>

              <h1 className="lg-h1 mt-5 text-white">
                Commercial cargo &amp; liability insurance tailored to your fleet.
              </h1>

              <p className="lg-lead mt-6">
                Secure broker-ready <strong>$100k&ndash;$250k Cargo</strong> and <strong>$1M Liability</strong> limits at
                competitive rates. Rigorous insurance compliance protects shippers and gives carriers access to
                high-value contracted freight.
              </p>

              <form
                className="ins-banner__zip mt-8"
                onSubmit={(e) => {
                  e.preventDefault()
                  openApplication(true)
                }}
                noValidate
              >
                <label className="ins-banner__zip-label" htmlFor="hero-zip">
                  Start your insurance review &amp; rate check
                </label>
                <div className="ins-banner__zip-row">
                  <div className={`ins-banner__zip-field${zipError ? ' is-invalid' : ''}`}>
                    <MapPin size={17} strokeWidth={2.2} aria-hidden="true" />
                    <input
                      id="hero-zip"
                      name="zip"
                      type="text"
                      inputMode="numeric"
                      autoComplete="postal-code"
                      maxLength={5}
                      placeholder="Business ZIP code"
                      aria-label="Business ZIP code"
                      aria-invalid={zipError ? true : undefined}
                      aria-describedby={zipError ? 'hero-zip-error' : undefined}
                      value={zip}
                      onChange={(e) => {
                        setZip(e.target.value.replace(/\D/g, '').slice(0, 5))
                        if (zipError) setZipError('')
                      }}
                    />
                  </div>
                  <Button type="submit" variant="primary">Request Insurance Review</Button>
                </div>
                {zipError && (
                  <p className="ins-banner__error" id="hero-zip-error" role="alert">
                    {zipError}
                  </p>
                )}
                <p className="ins-banner__fine">
                  Fast COI verification &bull; Fits Non-CDL &amp; CDL operators &bull; Flexible monthly options
                </p>
                <ConsentNote tone="dark" className="mt-2" />
              </form>
            </div>

            {/* right column — dark limits card */}
            <aside className="ins-limits" aria-label="Broker-approved limits">
              <span className="ins-limits__pill">Broker-Approved Limits</span>
              <h2 className="lg-h3">Designed for Freight Success</h2>
              {SEGMENTS.map((s) => (
                <div key={s.title} className="ins-limits__card">
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              ))}
              <div className="ins-limits__cta">
                <Button variant="primary" block onClick={() => openApplication(false)}>
                  Request Insurance &amp; COI Review
                </Button>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* 1b · Under-banner stats */}
      <section className="border-b border-line bg-surface-pale py-7">
        <div className="lg-container grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
          {HERO_STATS.map((s) => (
            <div key={s.label}>
              <div className="font-display text-[22px] font-semibold leading-none text-ink">{s.value}</div>
              <div className="mt-1.5 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-body">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 2 · Broker-approved limits */}
      <section className="lg-section">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <Eyebrow>Broker-approved limits</Eyebrow>
            <h2 className="lg-h2 mt-5">Designed for freight success:</h2>
          </Reveal>

          <div className="lg-grid lg-grid--2 mt-10">
            {SEGMENTS.map((s, i) => (
              <Reveal key={s.title} variant="scaleIn" delay={i * 0.08}>
                <div className="lg-card h-full p-7">
                  <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-[6px] bg-[var(--lg-red-soft)] text-[var(--lg-red)]">
                    <Truck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="lg-h4">{s.title}</h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[var(--lg-body)]">{s.body}</p>
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal variant="fadeUp" className="mt-8">
            <Btn to="/insurance-agreement" variant="primary">Request Insurance &amp; COI Review</Btn>
          </Reveal>

          <Reveal variant="fadeUp" className="mt-12 rounded-[10px] border border-[var(--lg-border)] p-6">
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[var(--lg-body)]">
              One partner for your insurance needs
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] font-medium text-[var(--lg-ink)]">
              {['Application Assistance', 'Quote Comparison', 'Fleet Insurance', 'COI Endorsements'].map((t, i) => (
                <span key={t} className="flex items-center gap-6">
                  {i > 0 && <span className="text-[var(--lg-red)]" aria-hidden="true">•</span>}
                  {t}
                </span>
              ))}
            </div>
            <p className="mt-3 text-[14px] text-[var(--lg-body)]">
              Professional guidance • Coverage-focused support • Solutions for carriers of all sizes
            </p>
          </Reveal>
        </div>
      </section>

      {/* 3 · Underwriting partners */}
      <section className="lg-section--tight lg-section border-y border-[var(--lg-border)]">
        <div className="lg-container">
          <p className="text-center text-[12px] font-semibold uppercase tracking-[0.14em] text-[var(--lg-body)]">
            A-rated commercial transportation underwriting partners
          </p>
          <div className="ins-partners mt-6">
            {PARTNERS.map((p) => <span key={p}>{p}</span>)}
          </div>
        </div>
      </section>

      {/* 4 · Advisory & partner network */}
      <section className="lg-section lg-section--pale">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <Eyebrow>Wholesale network leverage</Eyebrow>
            <h2 className="lg-h2 mt-5 max-w-3xl">Insurance advisory &amp; partner network</h2>
            <p className="lg-lead mt-5 max-w-2xl">
              Struggling with high down-payments or renewal spikes? Through our network of licensed transportation
              insurance brokers, we help carriers access competitive fleet-rated policies with flexible monthly financing.
            </p>
          </Reveal>
          <div className="lg-grid lg-grid--3 mt-10">
            {ADVISORY.map((a, i) => (
              <Reveal key={a.title} variant="scaleIn" delay={i * 0.08}>
                <div className="lg-card h-full p-7">
                  <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-[6px] bg-[var(--lg-red-soft)] text-[var(--lg-red)]">
                    <Route className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="lg-h4">{a.title}</h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[var(--lg-body)]">{a.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 5 · Threshold requirements */}
      <section className="lg-section">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <Eyebrow>Carrier standards &amp; coverage options</Eyebrow>
            <h2 className="lg-h2 mt-5">Insurance threshold requirements</h2>
            <p className="lg-lead mt-5 max-w-3xl">
              All active carriers in our dispatch network maintain current certificates meeting or exceeding these standards.
            </p>
          </Reveal>

          <div className="lg-grid lg-grid--3 mt-10">
            {THRESHOLDS.map((c, i) => (
              <Reveal key={c.title} variant="scaleIn" delay={(i % 3) * 0.08}>
                <div className="lg-card h-full p-7">
                  <div className="ins-limit">{c.limit}</div>
                  <h3 className="lg-h4 mt-3">{c.title}</h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[var(--lg-body)]">{c.body}</p>
                  <p className="mt-4 border-t border-[var(--lg-border)] pt-3 text-[13px] font-medium text-[var(--lg-ink)]">
                    {c.tag}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 6 · Application assistance */}
      <section className="lg-section lg-section--pale">
        <div className="lg-container grid items-center gap-12 lg:grid-cols-2">
          <Reveal variant="slideLeft">
            <div className="overflow-hidden rounded-[10px]">
              <img src={asset('/images/service-air.webp')} alt="Freight being loaded for transport" className="aspect-[4/3] w-full object-cover" loading="lazy"  width={691} height={684} />
            </div>
          </Reveal>
          <Reveal variant="fadeUp">
            <Eyebrow>Accurate • Compliant • Timely</Eyebrow>
            <h2 className="lg-h2 mt-5">Insurance application assistance — we help simplify the process.</h2>
            <p className="lg-lead mt-5">
              Completing an insurance application or shipper COI packet requires accurate business and operational
              details. Our team helps carriers prepare the information once, correctly, so underwriting does not stall.
            </p>
            <div className="mt-8 space-y-4">
              {ASSIST.map((a) => (
                <div key={a.title} className="flex gap-4 rounded-[10px] bg-white p-5">
                  <div className="inline-flex h-10 w-10 flex-none items-center justify-center rounded-[6px] bg-[var(--lg-red-soft)] text-[var(--lg-red)]">
                    <a.icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="lg-h4">{a.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-[var(--lg-body)]">{a.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-8">
              <Btn to="/insurance-agreement" variant="primary">Start Your Application</Btn>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 7 · Compare */}
      <section className="lg-section">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="lg-h2 mt-5 max-w-2xl">Compare insurance options with greater clarity.</h2>
          </Reveal>
          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-5">
            {COMPARE.map((c, i) => (
              <Reveal key={c.title} variant="fadeUp" delay={i * 0.06}>
                <div className="ins-step">
                  <span className="ins-step__n">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <h3 className="text-[16px] font-semibold text-[var(--lg-ink)]">{c.title}</h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-[var(--lg-body)]">{c.body}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 8 · Verify & endorse */}
      <section className="lg-section lg-section--pale">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <Eyebrow>Compliance desk</Eyebrow>
            <h2 className="lg-h2 mt-5">How we verify &amp; endorse policies</h2>
          </Reveal>
          <div className="lg-grid lg-grid--2 mt-10">
            {VERIFY.map((v, i) => (
              <Reveal key={v.title} variant="scaleIn" delay={i * 0.06}>
                <div className="lg-card flex h-full gap-4 p-7">
                  <BadgeCheck className="h-6 w-6 flex-none text-[var(--lg-red)]" aria-hidden="true" />
                  <div>
                    <h3 className="lg-h4">{v.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-[var(--lg-body)]">{v.body}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 9 · FAQ */}
      <section className="lg-section">
        <div className="lg-container max-w-[860px]">
          <Reveal variant="fadeUp">
            <div className="text-center">
              <Eyebrow>FAQs</Eyebrow>
              <h2 className="lg-h2 mt-5">Frequently asked questions</h2>
            </div>
          </Reveal>
          <Reveal variant="fadeUp" className="mt-10">
            <Faq items={FAQ_ITEMS} />
          </Reveal>
        </div>
      </section>

      {/* 10 · CTA */}
      <section className="pb-[60px] lg:pb-[120px]">
        <div className="lg-container">
          <Reveal variant="scaleIn">
            <div className="lg-cta lg-on-ink">
              <img src={asset('/images/cta.webp')} alt=""  width={1600} height={1067} srcSet={`${asset('/images/cta-960.webp')} 960w, ${asset('/images/cta.webp')} 1600w`} sizes="(max-width: 900px) 100vw, 50vw" />
              <span className="lg-cta__veil" aria-hidden="true" />
              <div className="lg-cta__inner">
                <Eyebrow tone="ink">Policy endorsements</Eyebrow>
                <h2 className="lg-h2 mt-5 text-white">Have questions on policy endorsements?</h2>
                <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-white/80">
                  Need an urgent Certificate of Insurance (COI)? Send the requirement to the compliance desk and we
                  will return the certificate with the limits and wording your broker asks for.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Btn to="/contact" variant="primary">Contact Compliance Desk</Btn>
                  <Btn href={tel} variant="secondaryDark" icon={<Phone size={15} strokeWidth={2.4} />}>Call {phone}</Btn>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-2 text-[13px] text-white/75">
                  <span className="inline-flex items-center gap-2"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{phone}</span>
                  <span className="inline-flex items-center gap-2"><ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />{ADDRESS}</span>
                  {COMPANY_EMAIL && (
                    <a href={`mailto:${COMPANY_EMAIL}`} className="inline-flex items-center gap-2 text-white/75 hover:text-white">{COMPANY_EMAIL}</a>
                  )}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

    </>
  )
}

/** Page head: title, canonical, OG/Twitter and structured data, all
 *  serialised into the prerendered HTML by src/entry-server.tsx. */
export default function Insurance() {
  return (
    <>
      <Seo
        title={"Commercial Trucking Insurance"}
        description={"Commercial auto liability from $1M, cargo and physical damage coverage, and same-day certificates of insurance for owner-operators and fleets."}
        path="/insurance"
        breadcrumbs={[{ name: 'Home', path: '/' }, { name: 'Insurance', path: '/insurance' }]}
      />
      <InsurancePage />
    </>
  )
}
