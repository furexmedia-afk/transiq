import {Link } from 'react-router-dom'
import {ArrowRight,
  ArrowUpRight,
  Check,
  FileBadge,
  Mail,
  MapPin,
  Phone,
  Route,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import {HomeQuoteForm } from '@/components/site/QuoteForm'
import {Btn, Counter, Eyebrow, Faq, SectionHead, StatBoxes, asset, type FaqItem } from '@/components/site/ui'
import { Reveal } from '@/lib/motion'
import { COMPANY_ADDRESS, COMPANY_EMAIL, COMPANY_PHONE, cityState } from '@/config/company'
import { Seo } from '@/lib/seo'

/* ── Existing site content (unchanged copy, company name removed) ─────────── */

const PILLARS = [
  {to: '/carrier-services',
    icon: Route,
    title: 'Carrier Services',
    body: 'Reliable freight opportunities, dedicated lane contracts, rented trailer solutions, and seamless quick pay settlement for drivers and fleet owners.',
    bullets: [
      'Consistent Dedicated Lanes',
      "Rented Trailer Program (53' Units)",
      '24/7 Dedicated Dispatch Desk',
      'Factoring & Quick Pay Support',
    ],
    cta: 'View Carrier Services',
  },
  {to: '/insurance',
    icon: ShieldCheck,
    title: 'Insurance Solutions',
    body: 'Comprehensive protection for your trucks, drivers, and cargo with rapid Certificate of Insurance (COI) issuance from A+ rated underwriters.',
    bullets: [
      'Primary Auto Liability ($1M+)',
      'Motor Truck Cargo ($100k-$500k)',
      'Physical Damage & Bobtail / NTL',
      'Instant Certificate of Insurance',
    ],
    cta: 'View Insurance Solutions',
  },
  {to: '/permits-certificates',
    icon: FileBadge,
    title: 'Permits & Certificates',
    body: 'Stay 100% compliant across all 48 states. We handle specialized permits that unlock higher-paying port, liquor, and oversize freight opportunities.',
    bullets: [
      'TWIC Card Maritime Port Access',
      'Liquor & Alcohol Transport Permits',
      'IFTA Decals & IRP Registration',
      'USDOT & MCS-150 Updates',
    ],
    cta: 'View Permits & Certificates',
  },
] as const

/* First six services — the rest live behind "More Services" (Carrier Services). */
const SERVICES = [
  {to: '/carrier-services', title: 'Dedicated Lanes', body: 'Consistent freight opportunities that guarantee stable routes and reliable weekly revenue.', img: asset('/images/service-road.webp') },
  {to: '/carrier-services#rented-trailer', title: 'Rented Trailer Program', body: "Flexible 53' Dry Van and Reefer trailer rental options to expand without long-term loans.", img: asset('/images/service-warehouse.webp') },
  {to: '/permits-certificates#twic', title: 'TWIC Card Assistance', body: 'Step-by-step guidance to unlock lucrative maritime port, drayage, and terminal loads.', img: asset('/images/service-customs.webp') },
  {to: '/insurance', title: 'Insurance Solutions', body: 'Commercial auto liability ($1M+), cargo insurance, physical damage, and same-day COIs.', img: asset('/images/service-ocean.webp') },
  {to: '/carrier-services#factoring', title: 'Factoring & Quick Pay', body: 'Connecting carriers with low-rate factoring and same-day billing settlements.', img: asset('/images/service-air.webp') },
  {to: '/permits-certificates#liquor', title: 'Liquor Permit Loads', body: 'Gain access to premium, high-paying alcohol and beverage shipments across 48 states.', img: asset('/images/service-lastmile.webp') },
] as const

const TESTIMONIALS = [
  {quote:
      'Their Dedicated Lanes program gave me consistent miles and the Rented Trailer Program let me expand without taking on massive equipment loans.',
    name: 'Darrell Simmons',
    role: 'Owner-Operator, Simmons Logistics',
    img: asset('/images/avatar-1.webp'),
  },
  {quote:
      'I was struggling with port appointments and my TWIC card clearance. The team guided me step-by-step, and their permit assistance opened up high-paying alcohol freight for my reefer.',
    name: 'Rebecca Chen',
    role: 'Independent Carrier, Midwest Regional',
    img: asset('/images/avatar-4.webp'),
  },
  {quote:
      'Their commercial insurance solutions saved my business thousands on annual premiums and their COI delivery is lightning-fast. Whenever a broker needs proof of coverage, it\u2019s sent in minutes.',
    name: 'Marcus "Mack" Thornton',
    role: 'Fleet Manager, Thornton Transport',
    img: asset('/images/avatar-3.webp'),
  },
] as const

const PROCESS = [
  {n: '01',
    title: 'Request a quote',
    body: 'Tell us your lane, equipment and volume. A dispatcher replies with rates and options inside one business day.',
    img: asset('/images/process-book.webp'),
  },
  {n: '02',
    title: 'Dispatch & assignment',
    body: 'We assign a dedicated lane or a broker-vetted load, confirm the trailer and paperwork, and lock the appointment.',
    img: asset('/images/process-pickup.webp'),
  },
  {n: '03',
    title: 'Track in real time',
    body: 'Follow every milestone on the public tracking page — pickup, in transit and delivery, updated by our desk.',
    img: asset('/images/process-track.webp'),
  },
  {n: '04',
    title: 'Deliver & settle',
    body: 'POD captured, invoice issued, and payment released on your quick-pay or factoring schedule.',
    img: asset('/images/service-warehouse.webp'),
  },
] as const

const FAQ_ITEMS: FaqItem[] = [
  {q: 'How do I track my shipment?',
    a: 'Open the Track Order page and enter the tracking ID from your rate confirmation. You will see the load status, route, stops and appointment windows.',
  },
  {q: 'Which states do you cover?',
    a: 'We dispatch freight and handle permits across all 48 contiguous states, with port and terminal work concentrated around the Midwest corridor.',
  },
  {q: 'How fast can you issue a Certificate of Insurance?',
    a: 'Same day in most cases. Send the broker requirement and we return the COI with the exact limits and additional insured wording they ask for.',
  },
  {q: 'Can you help me get a TWIC card?',
    a: 'Yes. We walk you through enrolment, the background check and the appointment, then add your card details to your carrier file so port loads unlock.',
  },
  {q: 'What payment options are available?',
    a: 'Weekly settlement, quick pay and third-party factoring. Tell your dispatcher which you prefer and it is applied to every invoice.',
  },
  {q: 'What should I do if a shipment is delayed?',
    a: 'Call the dispatch desk. We re-book the appointment, notify the shipper and receiver, and publish a new tracking update so everyone sees the same status.',
  },
]

const NUMBERS = [
  {v: 650, l: 'Carriers Supported'},
  {v: 1500, l: 'Loads Managed Annually'},
  {v: 99, l: 'On-Time Satisfaction', suffix: '%'},
  {v: 48, l: 'States Covered'},
]

const CREDENTIALS = ['Owner-Operators', 'Small Fleets', 'Brokers', 'Shippers', 'Port Drayage']
const AVATARS = [asset('/images/avatar-1.webp'), asset('/images/avatar-4.webp'), asset('/images/avatar-3.webp')]

function HomePage() {
  const phone = COMPANY_PHONE
  const tel = `tel:${phone.replace(/[^\d]/g, '')}`

  return (
    <>
      {/* ── 2 · HERO (Transiq-style opening) ────────────────────────────── */}
      <section id="home" className="relative overflow-hidden bg-[var(--lg-surface)] pt-[150px]">
        <div className="lg-container grid gap-12 pb-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <div className="hero-line" style={{ animationDelay: '0s' }}>
              <Eyebrow tone="ink">{cityState() ? `${cityState()} hub` : 'Freight & carrier solutions'}</Eyebrow>
            </div>
            <h1 className="lg-h1 hero-line mt-6 text-[var(--lg-ink)]" style={{ animationDelay: '0.09s' }}>
              <span className="tq-cap">R</span>eliable freight &amp;<br />
              <span className="tq-cap">c</span>arrier support <span className="tq-cap">s</span>olutions
            </h1>
            <p
              className="hero-line mt-7 max-w-md text-[17px] leading-relaxed text-[var(--lg-body)]"
              style={{ animationDelay: '0.16s', '--hero-shift': '18px' } as React.CSSProperties}
            >
              Dispatch, trailers, insurance and permits under one roof — so your trucks stay loaded and compliant on
              every load.
            </p>
            <div className="hero-line mt-9 flex flex-wrap items-center gap-3" style={{ animationDelay: '0.24s' }}>
              <Btn to="/contact" variant="primary">Get a Free Quote</Btn>
              <Btn to="/carrier-services" variant="secondary">Explore Carrier Services</Btn>
            </div>
            <div
              className="hero-line mt-10 flex items-center gap-4"
              style={{ animationDelay: '0.32s', '--hero-shift': '18px' } as React.CSSProperties}
            >
              <div className="flex -space-x-3">
                {AVATARS.map((src, i) => (
                  <img key={i} src={src} alt="" className="h-11 w-11 rounded-full border-2 border-[var(--lg-surface)] object-cover" />
                ))}
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--lg-ink)]">Trusted by 650+ carriers &amp; fleet owners</p>
                <p className="tq-kicker mt-0.5">Rated 4.9 out of 5.0</p>
              </div>
            </div>
          </div>

          <div className="relative">
            <img
              src={asset('/images/hero.webp')}
              alt="Freight truck ready for dispatch"
              width={900}
              height={1200}
              fetchPriority="high"
              decoding="async"
              className="tq-img h-[520px] w-full object-cover"
            />
            <div className="tq-stat-pill absolute left-5 top-6 px-4 py-2 text-sm shadow-lg">
              99% On-Time Delivery
            </div>
            <Link
              to="/track"
              className="tq-float-card absolute bottom-6 left-5 flex items-center gap-2.5 px-4 py-3 text-sm font-semibold text-[var(--lg-ink)] transition-transform hover:-translate-y-0.5"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--lg-red)] text-white">
                <ArrowUpRight size={16} />
              </span>
              Track your shipment
            </Link>
            <div className="tq-float-card absolute right-5 top-24 w-[220px] px-5 py-4">
              <p className="text-xs font-semibold text-[var(--lg-ink)]">Weekly Delivery Performance</p>
              <p className="tq-kicker mt-1">+4.2% from last week</p>
              <div className="mt-3 flex h-14 items-end gap-1.5">
                {[38, 52, 44, 66, 58, 78, 70].map((h, i) => (
                  <div key={i} className="flex-1 rounded-t-[3px]" style={{ height: `${h}%`, background: i === 6 ? 'var(--lg-red)' : 'rgba(33,33,33,0.16)' }} />
                ))}
              </div>
              <p className="mt-3 text-xs text-[var(--lg-body)]">On-Time Rate: 98.7%</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── 3 · ABOUT ────────────────────────────────────────────────────── */}
      <section id="about" className="lg-section">
        <div className="lg-container grid items-center gap-14 lg:grid-cols-2">
          <Reveal variant="slideLeft">
            <div className="overflow-hidden rounded-[10px] bg-[var(--lg-pale)]">
              <img
                src={asset('/images/about.webp')}
                alt="Red semi truck travelling a freight corridor"
                className="aspect-[1/1.02] w-full object-cover"
                loading="lazy"
               width={1024} height={1024} />
            </div>
          </Reveal>

          <div>
            <Reveal variant="fadeUp">
              <Eyebrow>About Us</Eyebrow>
              <h2 className="lg-h2 mt-5">Every load begins with trust</h2>
              <div className="mt-6 space-y-4 text-[16px] leading-[1.72] text-[var(--lg-body)]">
                <p>
                  Headquartered at <strong className="font-semibold text-[var(--lg-ink)]">{COMPANY_ADDRESS}</strong>,{' '}
                  we are a trusted trucking and carrier support company dedicated to helping carriers and
                  logistics operators grow with confidence.
                </p>
                <p>
                  We provide reliable solutions including dedicated freight dispatch, road-ready rented trailers,
                  commercial trucking insurance assistance, and nationwide permit filings to simplify daily operations
                  and improve your bottom line.
                </p>
                <p>
                  Whether you're an independent owner-operator or managing an expanding fleet, our {cityState()} dispatch and
                  compliance team is dedicated to keeping your trucks moving and your payments on schedule.
                </p>
              </div>
            </Reveal>

            <Reveal variant="fadeUp" delay={0.1} className="mt-8">
              <StatBoxes
                items={[
                  {value: 650, suffix: '+', label: 'Carriers Supported'},
                  {value: 1500, suffix: '+', label: 'Loads Managed Annually'},
                ]}
              />
            </Reveal>

            <Reveal variant="fadeUp" delay={0.16} className="mt-8 flex flex-wrap gap-3">
              <Btn to="/about" variant="primary">About Us</Btn>
              <Btn to="/contact" variant="secondary">Talk to dispatch</Btn>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── 4 · CREDENTIAL MARQUEE (template's scrolling band) ───────────── */}
      <div className="tq-marquee" aria-label="Trusted by carriers, fleets and shippers">
        <div className="tq-marquee__track">
          {[0, 1].map((dup) => (
            <span key={dup} className="flex items-center gap-10 text-[15px] font-semibold uppercase tracking-[0.14em]">
              {CREDENTIALS.map((c) => (
                <span key={c} className="flex items-center gap-10">
                  {c}
                  <span aria-hidden="true">•</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* ── 5 · SERVICES ─────────────────────────────────────────────────── */}
      <section id="services" className="lg-section">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <div className="lg-head-row">
              <div>
                <Eyebrow>Services</Eyebrow>
                <h2 className="lg-h2 mt-5">Tailored services for<br />every truck and lane</h2>
              </div>
              <Btn to="/carrier-services" variant="primary">More Services</Btn>
            </div>
          </Reveal>

          <div className="lg-grid lg-grid--3 mt-12">
            {SERVICES.map((s, i) => (
              <Reveal key={s.title} variant="scaleIn" delay={(i % 3) * 0.08}>
                <Link to={s.to} className="lg-service-card group">
                  <div className="lg-service-card__top">
                    <div className="lg-service-card__thumb">
                      <img src={s.img} alt="" loading="lazy" />
                    </div>
                    <span className="lg-service-card__arrow" aria-hidden="true">
                      <ArrowUpRight size={18} strokeWidth={2.2} />
                    </span>
                  </div>
                  <div className="lg-service-card__body">
                    <h3 className="lg-h3">{s.title}</h3>
                    <p>{s.body}</p>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>

          {/* Three core divisions — old wording kept, reference card styling */}
          <div className="mt-20">
            <Reveal variant="fadeUp">
              <SectionHead
                eyebrow="Our Three Core Divisions"
                title="Complete carrier & logistics solutions"
                sub="Comprehensive trucking support services designed to help carriers grow faster, stay compliant, and secure consistent loads with confidence."
              />
            </Reveal>
            <div className="lg-grid lg-grid--3 mt-10">
              {PILLARS.map((c, i) => (
                <Reveal key={c.title} variant="scaleIn" delay={i * 0.08}>
                  <div className="lg-card lg-card--pale h-full p-7">
                    <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-[6px] bg-[var(--lg-red-soft)] text-[var(--lg-red)]">
                      <c.icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="lg-h4">{c.title}</h3>
                    <p className="mt-3 text-[15px] leading-relaxed text-[var(--lg-body)]">{c.body}</p>
                    <ul className="mt-5 space-y-2.5 text-[15px] text-body">
                      {c.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-4 w-4 flex-none text-[var(--lg-red)]" aria-hidden="true" />
                          {b}
                        </li>
                      ))}
                    </ul>
                    <Link to={c.to} className="lg-link mt-6">
                      {c.cta} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 6 · WHY CHOOSE US (bento) ────────────────────────────────────── */}
      <section className="lg-section lg-section--pale">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <div className="text-center">
              <Eyebrow>Why Choose Us</Eyebrow>
              <h2 className="lg-h2 mx-auto mt-5 max-w-3xl">Logistics you can trust,<br />service you can count on</h2>
            </div>
          </Reveal>

          <div className="lg-bento">
            {/* red: on-time delivery + trust stat */}
            <Reveal variant="scaleIn" className="lg-bento__tile">
              <div className="lg-card--red flex h-full flex-col justify-between rounded-[10px] p-5">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-[6px] bg-white/15">
                  <Truck className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="lg-h4 text-white">On-time delivery</h3>
                  <p className="mt-1.5 text-[13px] leading-snug text-white/80">We value your time and ensure timely shipments.</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-2">
                    {AVATARS.map((a) => (
                      <img key={a} src={a} alt="" loading="lazy" className="h-7 w-7 rounded-full border-2 border-[var(--lg-red)] object-cover" />
                    ))}
                  </div>
                  <div className="text-[12px] leading-tight text-white/85">
                    <strong className="block text-white">Trusted by 650+</strong>
                    Carriers &amp; fleet owners
                  </div>
                </div>
              </div>
            </Reveal>

            {/* wide white-truck photo */}
            <Reveal variant="scaleIn" delay={0.08} className="lg-bento__tile lg-bento__wide">
              <img src={asset('/images/why-ontime.webp')} alt="White semi truck running a long-haul corridor" loading="lazy"  width={735} height={490} />
              <span className="lg-bento__veil" aria-hidden="true" />
              <div className="absolute inset-x-0 bottom-0 p-6">
                <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-white/80">Nationwide coverage</p>
                <h3 className="lg-h4 mt-2 text-white">48 states, one dispatch desk</h3>
              </div>
            </Reveal>

            {/* tall truck card */}
            <Reveal variant="scaleIn" delay={0.16} className="lg-bento__tile lg-bento__tall">
              <img src={asset('/images/why-tall-truck.webp')} alt="Container truck on the road" loading="lazy"  width={736} height={1104} />
              <span className="lg-bento__veil" aria-hidden="true" />
              <div className="absolute inset-x-0 bottom-0 p-6">
                <h3 className="lg-h4 text-white">Dedicated lanes</h3>
                <p className="mt-2 text-[14px] text-white/80">Freight that keeps your trucks loaded week after week.</p>
              </div>
            </Reveal>

            {/* tall orange: tracking */}
            <Reveal variant="scaleIn" delay={0.24} className="lg-bento__tile">
              <Link to="/track" className="lg-card--orange flex h-full flex-col justify-between rounded-[10px] p-6 no-underline">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-[6px] bg-white/20">
                  <MapPin className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="lg-h4 text-white">Real-time tracking</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-white/85">Stay updated at every stage of your shipment.</p>
                  <span className="mt-4 inline-flex items-center gap-2 text-[13px] font-semibold text-white">
                    Track a shipment <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            </Reveal>

            {/* dark pricing photo card */}
            <Reveal variant="scaleIn" delay={0.32} className="lg-bento__tile lg-bento__wide">
              <img src={asset('/images/why-pricing.webp')} alt="Truck at a loading dock after dark" loading="lazy"  width={1400} height={871} />
              <span className="lg-bento__veil" aria-hidden="true" />
              <div className="absolute inset-x-0 bottom-0 p-6">
                <h3 className="lg-h4 text-white">Affordable, transparent pricing</h3>
                <p className="mt-2 text-[14px] text-white/80">
                  Upfront rates, transparent fees, no hidden charges.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── 7 · PROCESS ──────────────────────────────────────────────────── */}
      <section className="lg-section">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <Eyebrow>Our Process</Eyebrow>
            <h2 className="lg-h2 mt-5">Shipping made simple<br />in four easy steps</h2>
          </Reveal>
          <div className="lg-grid lg-grid--4 mt-12">
            {PROCESS.map((p, i) => (
              <Reveal key={p.n} variant="fadeUp" delay={i * 0.07}>
                <div className="lg-card lg-card--pale flex h-full flex-col overflow-hidden">
                  <div className="p-6">
                    <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-[4px] bg-[var(--lg-red)] px-2 text-[13px] font-semibold text-white">
                      {p.n}
                    </span>
                    <h3 className="lg-h4 mt-4">{p.title}</h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-[var(--lg-body)]">{p.body}</p>
                  </div>
                  <div className="mt-auto p-3 pt-0">
                    <div className="overflow-hidden rounded-[8px]">
                      <img src={p.img} alt="" loading="lazy" className="aspect-[16/10] w-full object-cover" />
                    </div>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── 8 · NUMBERS ──────────────────────────────────────────────────── */}
      <section className="lg-section lg-section--pale">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <div className="text-center">
              <Eyebrow>Our Numbers</Eyebrow>
              <h2 className="lg-h2 mx-auto mt-5 max-w-3xl">Moving, delivering, better together</h2>
            </div>
          </Reveal>

          <div className="lg-numbers__grid">
            {NUMBERS.map((s, i) => (
              <Reveal key={s.l} variant="scaleIn" delay={i * 0.08} className="text-center">
                <div className="lg-numbers__value">
                  <Counter value={s.v} />
                  <span className="plus">{s.suffix ?? '+'}</span>
                </div>
                <div className="lg-numbers__label">{s.l}</div>
              </Reveal>
            ))}
          </div>

          <Reveal variant="fadeUp" delay={0.1} className="mt-16">
            <div className="overflow-hidden rounded-[10px]">
              <img
                src={asset('/images/numbers.webp')}
                alt="White truck with a blue container on the highway"
                loading="lazy"
                className="aspect-[21/9] w-full object-cover"
               width={1400} height={816} srcSet={`${asset('/images/numbers-960.webp')} 960w, ${asset('/images/numbers.webp')} 1400w`} sizes="(max-width: 900px) 100vw, 50vw" />
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── 9 · TESTIMONIALS ─────────────────────────────────────────────── */}
      <section className="lg-section">
        <div className="lg-container">
          <Reveal variant="fadeUp">
            <div className="text-center">
              <Eyebrow>Testimonials</Eyebrow>
              <h2 className="lg-h2 mt-5">What drivers &amp; fleet owners say</h2>
            </div>
          </Reveal>

          <div className="lg-quotes">
            {TESTIMONIALS.map((t, i) => (
              <Reveal key={t.name} variant="fadeUp" delay={i * 0.08}>
                <figure className="lg-quote m-0">
                  <blockquote className="lg-quote__text">&ldquo; {t.quote} &rdquo;</blockquote>
                  <figcaption className="lg-quote__who">
                    <img src={t.img} alt={t.name} loading="lazy" />
                    <div>
                      <div className="text-[15px] font-semibold text-[var(--lg-ink)]">{t.name}</div>
                      <div className="text-[12px] text-[var(--lg-body)]">{t.role}</div>
                    </div>
                  </figcaption>
                </figure>
              </Reveal>
            ))}
            <Reveal variant="fadeUp" delay={0.24} className="lg-quote__photo">
              <img src={asset('/images/warehouse-kegs.webp')} alt="Freight being prepared for dispatch" loading="lazy" className="aspect-[4/3] w-full object-cover"  width={900} height={600} />
            </Reveal>
            <Reveal variant="fadeUp" delay={0.32} className="lg-quote__photo lg:col-span-2">
              <img src={asset('/images/port-containers.webp')} alt="Shipping containers at a terminal" loading="lazy" className="aspect-[4/3] w-full object-cover"  width={900} height={675} />
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── 10 · CONTACT ─────────────────────────────────────────────────── */}
      <section id="contact" className="lg-section lg-section--pale">
        <div className="lg-container grid gap-12 lg:grid-cols-[0.85fr_1.15fr]">
          <Reveal variant="slideLeft">
            <Eyebrow>Contact Us</Eyebrow>
            <h2 className="lg-h2 mt-5">Let&rsquo;s get your shipment moving</h2>
            <p className="lg-lead mt-5">
              Need a quote or have a question about your shipment? Our logistics team replies within 24 hours.
            </p>

            <div className="mt-8 space-y-3">
              <a href={tel} className="lg-card flex items-center gap-4 bg-white p-4 no-underline">
                <span className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-[6px] bg-[var(--lg-red)] text-white">
                  <Phone className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-[12px] uppercase tracking-[0.14em] text-[var(--lg-body)]">Call us anytime</span>
                  <span className="block text-[16px] font-semibold text-[var(--lg-ink)]">{phone}</span>
                </span>
              </a>

              {COMPANY_EMAIL && (
                <a href={`mailto:${COMPANY_EMAIL}`} className="lg-card flex items-center gap-4 bg-white p-4 no-underline">
                  <span className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-[6px] bg-[var(--lg-red)] text-white">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-[12px] uppercase tracking-[0.14em] text-[var(--lg-body)]">Email us</span>
                    <span className="block text-[16px] font-semibold text-[var(--lg-ink)]">{COMPANY_EMAIL}</span>
                  </span>
                </a>
              )}

              <div className="lg-card flex items-center gap-4 bg-white p-4">
                <span className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-[6px] bg-[var(--lg-red)] text-white">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-[12px] uppercase tracking-[0.14em] text-[var(--lg-body)]">Visit our office</span>
                  <span className="block text-[16px] font-semibold text-[var(--lg-ink)]">{COMPANY_ADDRESS}</span>
                </span>
              </div>
            </div>

            <div className="mt-6">
              <Btn to="/track" variant="secondaryDark" icon={<ArrowUpRight size={16} strokeWidth={2.4} />}>Track a shipment</Btn>
            </div>
          </Reveal>

          <Reveal variant="slideRight">
            <div className="lg-card lg-card--red overflow-hidden !border-transparent !bg-[var(--lg-red)] p-7 sm:p-9">
              <h3 className="lg-h3 text-white">Request a free quote</h3>
              <p className="mt-3 text-[15px] text-white/80">
                Fill in the details below and we&rsquo;ll get back to you within 24 hours.
              </p>
              <div className="lg-quote-form mt-6">
                <HomeQuoteForm />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── 11 · FAQ ─────────────────────────────────────────────────────── */}
      <section className="lg-section">
        <div className="lg-container max-w-[860px]">
          <Reveal variant="fadeUp">
            <div className="text-center">
              <Eyebrow>FAQs</Eyebrow>
              <h2 className="lg-h2 mt-5">Got questions? we&rsquo;ve got answers</h2>
            </div>
          </Reveal>
          <Reveal variant="fadeUp" className="mt-10">
            <Faq items={FAQ_ITEMS} />
          </Reveal>
        </div>
      </section>

      {/* ── 12 · CLOSING CTA ────────────────────────────────────────────── */}
      <section className="pb-[60px] pt-0 lg:pb-[120px]">
        <div className="lg-container">
          <Reveal variant="scaleIn">
            <div className="lg-cta lg-on-ink">
              <img src={asset('/images/cta.webp')} alt="" loading="lazy" decoding="async" width={1600} height={1067} srcSet={`${asset('/images/cta-960.webp')} 960w, ${asset('/images/cta.webp')} 1600w`} sizes="(max-width: 900px) 100vw, 50vw" />
              <span className="lg-cta__veil" aria-hidden="true" />
              <div className="lg-cta__inner">
                <Eyebrow tone="ink">Get Started</Eyebrow>
                <h2 className="lg-h2 mt-5 text-white">Let&rsquo;s move your business together</h2>
                <p className="mt-4 text-[16px] leading-relaxed text-white/80">
                  Dispatch, trailers, insurance and permits — one team, one phone call.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Btn to="/contact" variant="primary">Get A Free Quote</Btn>
                  <Btn href={tel} variant="secondaryDark">Call {phone}</Btn>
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
export default function Home() {
  return (
    <>
      <Seo
        title={"Freight Broker & Carrier Services in Las Vegas, NV"}
        description={"Freight brokerage and carrier services from Las Vegas, NV: dedicated lanes, dispatch support, 53' trailer rentals, commercial insurance and permits."}
        path="/"
      />
      <HomePage />
    </>
  )
}
