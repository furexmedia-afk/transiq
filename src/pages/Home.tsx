import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { asset } from '@/components/site/ui'
import { Seo } from '@/lib/seo'
import { Marquee } from '@/tq/TqLayout'
import { useTqReveal, useSpringLine, prefersReducedMotion, useStepReveal } from '@/tq/motion'

/* ── data (business content) ──────────────────────────────────────────────── */

const SERVICES = [
  {
    icon: 'images/tq/svc-1.png',
    t1: 'Freight',
    t2: 'Transport',
    desc: 'Secure and efficient freight transportation for regional and nationwide deliveries.',
    features: ['GPS Tracking', 'Full Truckload', 'Route Optimization'],
    img: 'images/service-road.webp',
    cta: '/carrier-services#services-list',
  },
  {
    icon: 'images/tq/svc-2.svg',
    t1: 'Express',
    t2: 'Delivery',
    desc: 'Fast delivery solutions for urgent and time-sensitive shipments.',
    features: ['Same-Day Delivery', 'Real-Time Updates', 'Priority Shipping'],
    img: 'images/service-ocean.webp',
    cta: '/contact',
  },
  {
    icon: 'images/tq/svc-3.svg',
    t1: 'Fleet',
    t2: 'Management',
    desc: 'Smart fleet operations with advanced monitoring and route efficiency.',
    features: ['Vehicle Monitoring', 'Fuel Optimization', 'Driver Coordination'],
    img: 'images/service-air.webp',
    cta: '/carrier-services#onboard',
  },
  {
    icon: 'images/tq/svc-4.svg',
    t1: 'Warehouse',
    t2: 'Distribution',
    desc: 'Storage and distribution solutions built for smooth inventory movement.',
    features: ['Inventory Handling', 'Distribution Support', 'Secure Storage'],
    img: 'images/service-warehouse.webp',
    cta: '/carrier-services#factoring',
  },
]

const PROCESS = [
  { n: '01', t1: 'Request', t2: 'Quote', desc: 'Share your shipment details and transportation requirements with our team.' },
  { n: '02', t1: 'Schedule', t2: 'Process', desc: 'We arrange pickup and route planning based on your preferred timeline.' },
  { n: '03', t1: 'Track', t2: 'Shipment', desc: 'Monitor shipment progress with real-time transportation tracking.' },
  { n: '04', t1: 'Safe', t2: 'Delivery', desc: 'Share your shipment details and transportation requirements with our team.' },
]

const WHY = [
  { icon: 'images/tq/svc-2.svg', title: 'Fast Delivery', desc: 'Optimized transportation routes for faster and timely deliveries.' },
  { icon: 'images/tq/why-2.svg', title: 'Delivery Fleet', desc: 'Well-maintained vehicles designed for secure transportation.' },
  { icon: 'images/tq/why-3.svg', title: 'Secure Process', desc: 'Advanced safety standards to protect every shipment in transit.' },
  { icon: 'images/tq/why-4.svg', title: '24/7 Support', desc: 'Dedicated support team available whenever you need assistance.' },
]

const QUOTES = [
  {
    text: 'Their Dedicated Lanes program gave me consistent miles and the Rented Trailer Program let me expand without taking on massive equipment loans.',
    name: 'Darrell Simmons',
    role: 'Owner-Operator, Simmons Logistics',
    avatar: 'images/avatar-1.webp',
  },
  {
    text: 'I was struggling with port appointments and my TWIC card clearance. The team guided me step-by-step, and their permit assistance opened up high-paying alcohol freight for my reefer.',
    name: 'Rebecca Chen',
    role: 'Independent Carrier, Midwest Regional',
    avatar: 'images/avatar-4.webp',
  },
  {
    text: 'Their commercial insurance solutions saved my business thousands on annual premiums and their COI delivery is lightning-fast. Whenever a broker needs proof of coverage, it’s sent in minutes.',
    name: 'Marcus “Mack” Thornton',
    role: 'Fleet Manager, Thornton Transport',
    avatar: 'images/avatar-3.webp',
  },
]

const FLEET = [
  { img: 'images/why-ontime.webp', title: 'Heavy Truck', desc: 'Ideal for large-scale freight and long-distance transportation.' },
  { img: 'images/why-tall-truck.webp', title: 'Refrigerated Truck', desc: 'Temperature-controlled transport for sensitive goods.' },
  { img: 'images/why-pricing.webp', title: 'cargo van', desc: 'Perfect for medium-sized deliveries and city logistics.' },
  { img: 'images/tq/fleet-flatbed.jpg', title: 'Flatbed Truck', desc: 'Designed for oversized or heavy equipment transportation.' },
]

const POSTS = [
  { img: 'images/tq/blog-1.jpg', date: 'Sep 4, 2026', cat: 'Freight, Logistics', title: 'How to improve supply chain efficiency' },
  { img: 'images/tq/blog-2.jpg', date: 'Sep 7, 2026', cat: 'Tracking, Technology', title: 'Importance of real-time tracking in logistics' },
]

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const BARS = [26, 38, 50, 62, 74, 86, 96]

/* ── helpers ──────────────────────────────────────────────────────────────── */

function Kicker({ children, dark, center }: { children: string; dark?: boolean; center?: boolean }) {
  return <p className={`tq-kicker ${dark ? 'tq-kicker--dark' : ''} ${center ? 'text-center' : ''}`}>[ {children} ]</p>
}

/** Two-word display heading: word 1 upright, word 2 italic (reference style). */
function H2({ a, b, dark, center, id }: { a: string; b: string; dark?: boolean; center?: boolean; id?: string }) {
  return (
    <h2 id={id} className={`tq-display tq-h2 mt-5 ${dark ? 'text-white' : 'text-[var(--lg-ink)]'} ${center ? 'text-center' : ''}`} aria-label={`${a} ${b}`}>
      <span aria-hidden="true">
        {a} <span className="tq-ital">{b}</span>
      </span>
    </h2>
  )
}

function Stat({ v, l }: { v: string; l: string }) {
  return (
    <div>
      <p className="tq-display text-[clamp(2.2rem,3.4vw,3.25rem)] leading-none text-[var(--lg-ink)]">{v}</p>
      <p className="mt-2 text-[14px] text-[var(--lg-ink)]">{l}</p>
    </div>
  )
}

function ProcessStep({ p }: { p: (typeof PROCESS)[number] }) {
  const ref = useStepReveal<HTMLDivElement>()
  return (
    <div ref={ref} className="tq-step-reveal">
      <div className="tq-process__step">
        <p className="tq-process__num">{p.n}</p>
        <div>
          <h3 className="tq-service-title text-[clamp(2rem,3vw,2.75rem)] text-white" aria-label={`${p.t1} ${p.t2}`}>
            <span aria-hidden="true">
              {p.t1}
              <br />
              {p.t2}
            </span>
          </h3>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/65">{p.desc}</p>
        </div>
      </div>
    </div>
  )
}

/* ── page ─────────────────────────────────────────────────────────────────── */

export default function HomePage() {
  const navigate = useNavigate()
  const [trackId, setTrackId] = useState('')
  const [slide, setSlide] = useState(0)
  const statsRef = useTqReveal<HTMLDivElement>('ctaStats')
  const blogRefs = [useTqReveal<HTMLDivElement>('blogImg'), useTqReveal<HTMLDivElement>('blogImg')]
  const blogTextRefs = [useTqReveal<HTMLDivElement>('blogText'), useTqReveal<HTMLDivElement>('blogText')]
  const timelineRef = useRef<HTMLDivElement | null>(null)
  const springLine = useSpringLine(timelineRef)
  const sliderRef = useRef<HTMLDivElement | null>(null)

  /* Slider: ~6s hold (estimated). Disabled under reduced motion. Crossfade
     between equal-height slides (grid-stacked) so the page height never
     changes — the old auto-slider caused visible layout jumps ("shaking"). */
  useEffect(() => {
    if (prefersReducedMotion()) return
    const t = window.setInterval(() => setSlide((s) => (s + 1) % QUOTES.length), 6000)
    return () => window.clearInterval(t)
  }, [])
  useEffect(() => {
    const el = sliderRef.current
    if (!el) return
    let x0 = 0
    const start = (e: TouchEvent) => (x0 = e.touches[0].clientX)
    const end = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - x0
      if (Math.abs(dx) > 40) setSlide((s) => (s + (dx < 0 ? 1 : -1) + QUOTES.length) % QUOTES.length)
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchend', end, { passive: true })
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchend', end)
    }
  }, [])

  return (
    <>
      <Seo path="/" title="Freight Broker & Carrier Services" description="Dedicated lanes, dispatch, insurance and permits — freight support solutions." />

      {/* ── HERO ──────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-[120px]">
        <div className="mx-auto grid max-w-[1400px] gap-12 px-5 pb-24 md:px-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="flex flex-col">
            <div>
              <p className="max-w-[280px] text-[20px] font-bold leading-[1.35] text-[var(--lg-ink)]">
                Smart transportation for
              <br />
              modern business
              <br />
              operations
              </p>
              <Link to="/contact" className="tq-btn mt-6">
                <span className="tq-btn__dot" aria-hidden="true" />
                Book Shipment
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-start gap-x-20 gap-y-6">
              <Stat v="650+" l="Carriers Supported" />
              <Stat v="99%" l="On-Time Satisfaction" />
            </div>

            <h1 className="tq-display tq-h1 mt-auto pt-12 text-[var(--lg-ink)]" aria-label="Smart freight">
              <span aria-hidden="true">
                Smart
                <br />
                <span className="tq-ital">freight</span>
              </span>
            </h1>
          </div>

          <div className="relative">
            <div className="relative h-[640px] overflow-hidden rounded-[14px]">
              <img
                src={asset('images/hero.webp')}
                alt="Freight truck on the road"
                className="h-full w-full object-cover"
                fetchPriority="high"
              />
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3"
                style={{ background: 'linear-gradient(to top, rgba(21,23,26,0.72), rgba(21,23,26,0))' }}
                aria-hidden="true"
              />
            </div>

            <div className="tq-card absolute bottom-6 right-0 z-10 w-[min(330px,92%)] rounded-[16px] p-6 shadow-[0_30px_70px_-32px_rgba(33,33,33,0.55)]">
              <p className="text-[17px] font-semibold text-[var(--lg-ink)]">Track your shipment</p>
              <form
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = trackId.trim()
                  if (v) navigate(`/track/${encodeURIComponent(v)}`)
                }}
              >
                <label className="tq-kicker block" htmlFor="tq-track-id">
                  Tracking ID <span className="text-[var(--lg-red)]">*</span>
                </label>
                <input
                  id="tq-track-id"
                  required
                  value={trackId}
                  onChange={(e) => setTrackId(e.target.value)}
                  placeholder="e.g. UWE-8K3M92X"
                  className="mt-2 w-full rounded-[10px] border border-ink/10 bg-surface px-4 py-3 text-[15px] text-[var(--lg-ink)] focus:border-[var(--lg-red)] focus:outline-none"
                />
                <button type="submit" className="tq-btn mt-4 w-full justify-center">
                  <span className="tq-btn__dot" aria-hidden="true" />
                  Track Now
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* ── DELIVERY PERFORMANCE & TRUST (reference: compact 3-panel) ───── */}
      <section className="tq-section">
        <div
          className="mx-auto grid w-full max-w-[1560px] items-stretch gap-[5px] px-3 md:px-6"
          style={{ gridTemplateColumns: '148fr 285fr 148fr' }}
        >
          {/* LEFT — weekly delivery performance (~148) */}
          <div className="flex flex-col rounded-[4px] border border-ink/10 bg-white p-5">
            <h3 className="text-[21px] font-medium leading-[1.15] text-[var(--lg-ink)]">
              Weekly Delivery
              <br />
              Performance
            </h3>
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--lg-body)]">
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M2 10L6 6L8.5 8.5L12 4.5" stroke="#3ea34a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M8.5 4.5H12V8" stroke="#3ea34a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              +4.2% from last week
            </p>
            <div className="tq-chart tq-chart--grid mt-4">
              {DAYS.map((d, i) => (
                <div key={d} className="tq-chart__col">
                  <div className="tq-chart__bar" style={{ height: `${BARS[i]}%` }} />
                  <span className="tq-chart__day">{d}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-center text-[12px] text-[var(--lg-body)]">On-Time Rate: 98.7%</p>
          </div>

          {/* MIDDLE — trust + copy (~285) */}
          <div className="flex flex-col rounded-[4px] border border-ink/10 bg-white px-10 py-7">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2.5">
                <img src={asset('images/tq/avatar-a.png')} alt="" className="h-8 w-8 rounded-full border-2 border-white object-cover" />
                <img src={asset('images/tq/avatar-b.png')} alt="" className="h-8 w-8 rounded-full border-2 border-white object-cover" />
              </div>
              <div>
                <p className="text-[13px] text-[var(--lg-ink)]">Trusted by 1k+ clients (4.8/5)</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--lg-ink)]">
                  <span className="text-[var(--lg-red)]" aria-hidden="true">★</span>
                  RATED 4.9 OUT OF 5.0
                </p>
              </div>
            </div>
            {/* generous blank space, then the copy in the lower half */}
            <div className="mt-auto pt-10">
              <p className="text-[clamp(15px,1.85vw,28px)] leading-[1.32] text-[var(--lg-ink)]">
                We provide reliable and efficient transportation solutions designed to support modern business
                operations with speed, safety, and consistency.
              </p>
              <p className="mt-4 text-[clamp(12px,1vw,16px)] leading-[1.45] text-[var(--lg-body)]">
                From local deliveries to nationwide logistics, we ensure every shipment is handled with care and
                delivered on time.
              </p>
            </div>
          </div>

          {/* RIGHT — photo panel with partner logos (~148) */}
          <div className="relative overflow-hidden rounded-[4px]">
            <img src={asset('images/about.webp')} alt="Delivery professional with a package" className="h-full min-h-[360px] w-full object-cover" />
            <div className="absolute bottom-3 left-4 flex items-center gap-4">
              <img src={asset('images/tq/partner-1.svg')} alt="" className="h-4 w-auto" style={{ filter: 'brightness(0) invert(1)' }} />
              <img src={asset('images/tq/partner-2.svg')} alt="" className="h-4 w-auto" style={{ filter: 'brightness(0) invert(1)' }} />
            </div>
          </div>
        </div>
      </section>

      {/* ── TRANSPORTATION SERVICES (scroll-stacking rows) ───────────────── */}
      <section className="tq-section--tight">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker center>Our Services</Kicker>
          <H2 a="Transportation" b="Services" center />
        </div>
        <div className="tq-stack mt-14">
          {SERVICES.map((s, i) => (
            <article key={s.t2} className="tq-stack-row" style={{ zIndex: i + 1 }}>
              <div className="mx-auto grid max-w-[1400px] items-start gap-12 px-5 md:px-10 lg:grid-cols-2">
                <div>
                  <h3 className="tq-service-title text-[clamp(2.2rem,3.3vw,3rem)] text-[var(--lg-ink)]" aria-label={`${s.t1} ${s.t2}`}>
                    <span aria-hidden="true">
                      {s.t1}
                      <br />
                      {s.t2}
                    </span>
                  </h3>
                  <p className="mt-6 max-w-md text-[15px] leading-relaxed text-[var(--lg-body)]">{s.desc}</p>
                  <ul className="mt-6 space-y-2">
                    {s.features.map((f) => (
                      <li key={f} className="text-[15px] text-[var(--lg-ink)]">
                        – {f}
                      </li>
                    ))}
                  </ul>
                  <Link to={s.cta} className="tq-btn tq-btn--dark mt-8">
                    <span className="tq-btn__dot" aria-hidden="true" />
                    getThisService
                  </Link>
                </div>
                <div className="relative">
                  <img src={asset(s.img)} alt={`${s.t1} ${s.t2}`} className="tq-panel" loading="lazy" />
                  <span className="tq-icon-tile">
                    <img src={asset(s.icon)} alt="" className="h-7 w-auto" />
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ── SIMPLE PROCESS (charcoal, alternating steps) ─────────────────── */}
      <section className="tq-process">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker dark center>our process</Kicker>
          <H2 a="Simple" b="Process" dark center />
          {/* Reference structure: left column (01, 03) · 14% center (the
              scroll-linked line) · right column (02, 04, offset 322px).
              On phones the columns stack in DOM order: 01, 03, 02, 04 — the
              exact mobile sequence in the reference recording. */}
          <div ref={timelineRef} className="tq-process__wrap relative mt-20">
            <div className="tq-process__col">
              {[PROCESS[0], PROCESS[2]].map((p) => (
                <ProcessStep key={p.n} p={p} />
              ))}
            </div>
            <div className="tq-process__center" aria-hidden="true">
              <div className="tq-process__track">
                <div ref={springLine} className="tq-process__fill" style={{ height: 0 }} />
              </div>
            </div>
            <div className="tq-process__col tq-process__col--right">
              {[PROCESS[1], PROCESS[3]].map((p) => (
                <ProcessStep key={p.n} p={p} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── TRUSTED TRANSPORT (warm, centered) ───────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker center>Why Choose us</Kicker>
          <H2 a="Trusted" b="Transport" center />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WHY.map((w) => {
              const [w1, w2] = w.title.split(' ')
              return (
                <div key={w.title} className="tq-card flex min-h-[360px] flex-col rounded-[22px] p-8">
                  <img src={asset(w.icon)} alt="" className="h-8 w-auto flex-none self-start" />
                  <h3
                    className="tq-display mt-12 text-[clamp(1.55rem,2vw,1.95rem)] text-[var(--lg-ink)]"
                    aria-label={w.title}
                  >
                    <span aria-hidden="true">
                      {w1}
                      <br />
                      <span className="tq-ital">{w2}</span>
                    </span>
                  </h3>
                  <p className="mt-4 text-[15px] leading-relaxed text-[var(--lg-body)]">{w.desc}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ── MARQUEE ──────────────────────────────────────────────────────── */}
      <Marquee />

      {/* ── CLIENT STORIES ───────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Client Stories</Kicker>
          <div ref={sliderRef} className="mt-12 grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="tq-card relative overflow-hidden rounded-[20px] p-9">
              <img src={asset('images/tq/brandmark.svg')} alt="" className="h-10 w-auto" />
              {/* grid-stacked slides: container height is constant → no layout jump */}
              <div className="mt-7 grid">
                {QUOTES.map((q, i) => (
                  <p
                    key={q.name}
                    className="text-[19px] leading-relaxed text-[var(--lg-ink)] transition-opacity duration-500"
                    style={{ gridArea: '1 / 1', opacity: i === slide ? 1 : 0 }}
                    aria-hidden={i !== slide}
                  >
                    {q.text}
                  </p>
                ))}
              </div>
              <div className="mt-8 flex items-center gap-4">
                <img src={asset(QUOTES[slide].avatar)} alt="" className="h-14 w-14 rounded-full object-cover" />
                <div>
                  <p className="text-[15px] font-semibold text-[var(--lg-ink)]">{QUOTES[slide].name}</p>
                  <p className="text-[13px] text-[var(--lg-body)]">{QUOTES[slide].role}</p>
                </div>
              </div>
              <div className="mt-8 flex items-center gap-2">
                {QUOTES.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Slide ${i + 1}`}
                    onClick={() => setSlide(i)}
                    className={`h-2 rounded-full transition-all ${i === slide ? 'w-8 bg-[var(--lg-red)]' : 'w-2 bg-ink/15'}`}
                  />
                ))}
              </div>
            </div>
            <div className="space-y-6">
              {QUOTES.map((q) => (
                <div key={q.name} className="tq-card rounded-[16px] p-6">
                  <img src={asset('images/tq/quote.svg')} alt="" className="h-5 w-auto opacity-70" />
                  <p className="mt-4 text-[15px] leading-relaxed text-[var(--lg-ink)]">{q.text}</p>
                  <div className="mt-5 flex items-center gap-3">
                    <img src={asset(q.avatar)} alt="" className="h-10 w-10 rounded-full object-cover" />
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--lg-ink)]">{q.name}</p>
                      <p className="text-[12px] text-[var(--lg-body)]">{q.role}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── FLEET (dark) ─────────────────────────────────────────────────── */}
      <section className="relative z-10 bg-ink-soft py-[110px]">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker dark center>Our Fleet</Kicker>
          <H2 a="Modern" b="Fleet" dark center />
          <p className="mx-auto mt-5 max-w-2xl text-center text-[16px] leading-relaxed text-white/65">
            Our diverse and well-maintained fleet is designed to handle shipments of all sizes with maximum safety
          </p>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FLEET.map((f) => (
              <div key={f.title} className="overflow-hidden rounded-[14px] border border-white/10 bg-white/[0.04]">
                <img src={asset(f.img)} alt={f.title} className="h-[300px] w-full object-cover" loading="lazy" />
                <div className="p-6">
                  <h3 className="text-[18px] font-semibold capitalize text-white">{f.title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-white/60">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <div ref={statsRef} className="tq-reveal grid gap-8 border-y border-ink/10 py-10 sm:grid-cols-3">
            <Stat v="650+" l="Carriers Supported" />
            <Stat v="1,500+" l="Loads Managed Annually" />
            <Stat v="99%" l="On-Time Satisfaction" />
          </div>
          <div className="mt-12 grid items-center gap-10 lg:grid-cols-2">
            <h2 className="tq-display tq-h2 text-[var(--lg-ink)]" aria-label="Let’s get your shipment moving">
              <span aria-hidden="true">
                Let’s get your <span className="tq-ital">shipment</span> moving
              </span>
            </h2>
            <div>
              <p className="text-[16px] leading-relaxed text-[var(--lg-body)]">
                Talk to a dispatcher or request a quote — quote requests, carrier setup, claims and document upload,
                with fast replies.
              </p>
              <Link to="/contact" className="tq-btn mt-7">
                <span className="tq-btn__dot" aria-hidden="true" />
                Book Shipment
              </Link>
              <img src={asset('images/cta.webp')} alt="Freight at the terminal" className="mt-8 h-[280px] w-full rounded-[14px] object-cover" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      {/* ── BLOG ─────────────────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Latest Blog</Kicker>
          <H2 a="Transport" b="Insights" />
          <div className="mt-12 space-y-10">
            {POSTS.map((p, i) => (
              <div key={p.title} className="grid items-center gap-10 border-t border-ink/10 pt-10 lg:grid-cols-[0.9fr_1.1fr]">
                <div ref={blogRefs[i]} className="tq-reveal overflow-hidden rounded-[10px]">
                  <img src={asset(p.img)} alt={p.title} className="h-[320px] w-full object-cover" loading="lazy" />
                </div>
                <div ref={blogTextRefs[i]} className="tq-reveal">
                  <p className="tq-kicker">
                    {p.date} &nbsp;•&nbsp; {p.cat}
                  </p>
                  <h3 className="tq-service-title mt-4 text-[clamp(1.5rem,2.2vw,2rem)] text-[var(--lg-ink)]">{p.title}</h3>
                  <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--lg-body)]">
                    Practical perspectives on freight planning, shipment visibility and the changing world of logistics.
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
