import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { asset } from '@/components/site/ui'
import { Seo } from '@/lib/seo'
import { Cap, Marquee } from '@/tq/TqLayout'
import { useTqReveal, useSpringLine } from '@/tq/motion'

/* ── data (reference demo content) ────────────────────────────────────────── */

const SERVICES = [
  {
    icon: 'images/tq/svc-1.svg',
    title: 'Freight Transport',
    desc: 'Secure and efficient freight transportation for regional and nationwide deliveries.',
    features: ['GPS Tracking', 'Full Truckload', 'Route Optimization'],
    img: 'images/service-road.webp',
  },
  {
    icon: 'images/tq/svc-2.svg',
    title: 'Express Delivery',
    desc: 'Fast delivery solutions for urgent and time-sensitive shipments.',
    features: ['Same-Day Delivery', 'Real-Time Updates', 'Priority Shipping'],
    img: 'images/service-ocean.webp',
  },
  {
    icon: 'images/tq/svc-3.svg',
    title: 'Fleet Management',
    desc: 'Smart fleet operations with advanced monitoring and route efficiency.',
    features: ['Vehicle Monitoring', 'Fuel Optimization', 'Driver Coordination'],
    img: 'images/service-air.webp',
  },
  {
    icon: 'images/tq/svc-4.svg',
    title: 'Warehouse Distribution',
    desc: 'Storage and distribution solutions built for smooth inventory movement.',
    features: ['Inventory Handling', 'Distribution Support', 'Secure Storage'],
    img: 'images/service-warehouse.webp',
  },
]

const PROCESS = [
  { n: '01', title: 'Request quote', desc: 'Share your shipment details and transportation requirements with our team.' },
  { n: '02', title: 'Schedule Process', desc: 'We arrange pickup and route planning based on your preferred timeline.' },
  { n: '03', title: 'Track shipment', desc: 'Monitor shipment progress with real-time transportation tracking.' },
  { n: '04', title: 'Safe delivery', desc: 'Share your shipment details and transportation requirements with our team.' },
]

const WHY = [
  { icon: 'images/tq/svc-2.svg', title: 'Fast Delivery', desc: 'Optimized transportation routes for faster and timely deliveries.' },
  { icon: 'images/tq/why-2.svg', title: 'Delivery Fleet', desc: 'Well-maintained vehicles designed for secure transportation.' },
  { icon: 'images/tq/why-3.svg', title: 'Secure Orocess', desc: 'Advanced safety standards to protect every shipment in transit.' },
  { icon: 'images/tq/why-4.svg', title: '24/7 Support', desc: 'Dedicated support team available whenever you need assistance.' },
]

const QUOTES = [
  {
    text: 'We’ve seen a huge improvement in delivery speed and reliability since working with this transportation team. Their tracking system is excellent.',
    name: 'Dr. Annika Lindberg',
    role: 'Chief of Cardiology',
    avatar: 'images/tq/avatar-a.png',
  },
  {
    text: 'Professional service, on-time deliveries, and great communication throughout the entire shipping process.',
    name: 'Sarah Williams',
    role: 'Operations Director',
    avatar: 'images/tq/avatar-b.png',
  },
  {
    text: 'Their transportation service is consistent and dependable. We can now manage our logistics with complete confidence.',
    name: 'Sarah Williams',
    role: 'Operations Director',
    avatar: 'images/avatar-3.webp',
  },
  {
    text: 'The real-time tracking and support team make a big difference in our daily operations.',
    name: 'Sarah Williams',
    role: 'Operations Director',
    avatar: 'images/avatar-1.webp',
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

/* ── helpers ──────────────────────────────────────────────────────────────── */

function Kicker({ children, dark }: { children: string; dark?: boolean }) {
  return <p className={`tq-kicker ${dark ? 'tq-kicker--dark' : ''}`}>[ {children} ]</p>
}

function Stat({ v, l }: { v: string; l: string }) {
  return (
    <div>
      <p className="tq-display text-[clamp(2.2rem,3.4vw,3.25rem)] leading-none">{v}</p>
      <p className="mt-2 text-[14px] text-[var(--lg-body)]">{l}</p>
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

  /* Testimonial autoplay: estimated ~6s hold (reference timing unverifiable).
     Crossfade between slides; pauses on hover; touch swipe supported. */
  useEffect(() => {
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
      <Seo path="/" title="Transiq – Modern Transportation & Logistics Solutions" description="Smart transportation for modern business operations." />

      {/* ── 2 · HERO ─────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-[120px]">
        <div className="mx-auto grid max-w-[1400px] gap-12 px-5 pb-24 md:px-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="flex flex-col">
            <div>
              <p className="max-w-sm text-[15px] font-medium leading-relaxed text-[var(--lg-body)]">
                Smart transportation for modern business operations
              </p>
              <Link to="/contact" className="tq-btn mt-6">
                <span className="tq-btn__dot" aria-hidden="true" />
                BookShipment
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-start gap-x-20 gap-y-6">
              <Stat v="90.7%" l="On-Time Delivery" />
              <Stat v="90.7%" l="On-Time Delivery" />
            </div>

            <h1 className="tq-display tq-h1 mt-auto pt-12" aria-label="Smart freight">
              <Cap>Smart</Cap>
              <br />
              <Cap>freight</Cap>
            </h1>
          </div>

          <div className="relative">
            <div className="relative h-[640px] overflow-hidden rounded-[14px]">
              <img
                src={asset('images/hero.webp')}
                alt="Orange freight truck"
                className="h-full w-full object-cover"
                fetchPriority="high"
              />
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3"
                style={{ background: 'linear-gradient(to top, rgba(21,23,26,0.72), rgba(21,23,26,0))' }}
                aria-hidden="true"
              />
            </div>

            {/* tracking card against the lower-right of the image */}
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
                  placeholder="e.g. 8K3M92X"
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

      {/* ── 3 · ABOUT / TRUST ────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto grid max-w-[1400px] gap-12 px-5 md:px-10 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="max-w-xl text-[19px] leading-relaxed text-[var(--lg-ink)]">
              We provide reliable and efficient transportation solutions designed to support modern business operations
              with speed, safety, and consistency.
            </p>
            <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-[var(--lg-body)]">
              From local deliveries to nationwide logistics, we ensure every shipment is handled with care and delivered
              on time.
            </p>
            <div className="mt-10 flex items-center gap-6">
              {['partner-1', 'partner-2', 'partner-3'].map((p) => (
                <img key={p} src={asset(`images/tq/${p}.svg`)} alt="" className="h-8 w-auto opacity-80" />
              ))}
            </div>
            <div className="mt-10 flex items-center gap-4">
              <div className="flex -space-x-3">
                <img src={asset('images/tq/avatar-a.png')} alt="" className="h-12 w-12 rounded-full border-2 border-white object-cover" />
                <img src={asset('images/tq/avatar-b.png')} alt="" className="h-12 w-12 rounded-full border-2 border-white object-cover" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--lg-ink)]">Trusted by 1k+ clients (4.8/5)</p>
                <p className="tq-kicker mt-1">Rated 4.9 out of 5.0</p>
              </div>
            </div>
          </div>

          <div className="relative">
            <img src={asset('images/about.webp')} alt="Freight operations" className="h-[560px] w-full rounded-[14px] object-cover" />
            <div className="tq-card absolute -left-4 bottom-6 w-[260px] rounded-[16px] p-5 shadow-[0_30px_70px_-32px_rgba(33,33,33,0.5)]">
              <p className="text-[13px] font-semibold text-[var(--lg-ink)]">Weekly Delivery Performance</p>
              <p className="tq-kicker mt-1">+4.2% from last week</p>
              <img src={asset('images/tq/chart.svg')} alt="Delivery chart" className="mt-3 h-[104px] w-full object-contain" />
              <p className="mt-2 text-[12px] text-[var(--lg-body)]">On-Time Rate: 98.7%</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── 4 · SERVICES ─────────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Our Services</Kicker>
          <h2 className="tq-display tq-h2 mt-5" aria-label="Transportation services">
            <Cap>transportation</Cap>
            <br />
            <Cap>services</Cap>
          </h2>
          <div className="mt-16 space-y-20">
            {SERVICES.map((s, i) => (
              <div key={s.title} className="grid items-center gap-12 lg:grid-cols-2">
                <div className={i % 2 ? 'lg:order-2' : ''}>
                  <h3 className="tq-service-title tq-h3" aria-label={s.title}>
                    <Cap>{s.title.split(' ')[0]}</Cap> {s.title.split(' ').slice(1).join(' ')}
                  </h3>
                  <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[var(--lg-body)]">{s.desc}</p>
                  <ul className="mt-6 space-y-2">
                    {s.features.map((f) => (
                      <li key={f} className="text-[15px] text-[var(--lg-ink)]">
                        – {f}
                      </li>
                    ))}
                  </ul>
                  <Link
                    to={`/service/${s.title.toLowerCase().replace(/ /g, '-')}`}
                    className="tq-btn tq-btn--dark mt-8"
                  >
                    <span className="tq-btn__dot" aria-hidden="true" />
                    getThisService
                  </Link>
                </div>
                <div className={`relative ${i % 2 ? 'lg:order-1' : ''}`}>
                  <img src={asset(s.img)} alt={s.title} className="h-[560px] w-full rounded-[10px] object-cover" loading="lazy" />
                  <span className="tq-icon-tile">
                    <img src={asset(s.icon)} alt="" className="h-7 w-auto" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 5 · PROCESS ──────────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>our process</Kicker>
          <h2 className="tq-display tq-h2 mt-5" aria-label="Simple Process">
            <Cap>Simple</Cap> <Cap>Process</Cap>
          </h2>
          <div ref={timelineRef} className="relative mt-16 pl-12 md:pl-20">
            <div className="absolute left-2 top-0 h-full w-[2px] bg-ink/10 md:left-7" aria-hidden="true">
              <div ref={springLine} className="w-full bg-[var(--lg-red)]" style={{ height: 0 }} />
            </div>
            {PROCESS.map((p) => (
              <div key={p.n} className="relative mb-14">
                <span className="absolute -left-12 top-1 text-[15px] font-semibold text-[var(--lg-red)] md:-left-20">{p.n}</span>
                <h3 className="tq-service-title text-[clamp(1.6rem,2.6vw,2.4rem)]" aria-label={p.title}>
                  <Cap>{p.title.split(' ')[0]}</Cap> {p.title.split(' ').slice(1).join(' ')}
                </h3>
                <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--lg-body)]">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 6 · WHY CHOOSE US ────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Why Choose us</Kicker>
          <h2 className="tq-display tq-h2 mt-5" aria-label="Trusted transport">
            <Cap>trusted</Cap> <Cap>transport</Cap>
          </h2>
          <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {WHY.map((w) => (
              <div key={w.title} className="border-t border-ink/10 pt-6">
                <img src={asset(w.icon)} alt="" className="h-7 w-auto" />
                <h3 className="mt-5 text-[19px] font-semibold text-[var(--lg-ink)]">{w.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[var(--lg-body)]">{w.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 7 · MARQUEE (between Why Choose Us and Client Stories) ───────── */}
      <Marquee />

      {/* ── 8 · TESTIMONIALS ─────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Client Stories</Kicker>
          <div ref={sliderRef} className="mt-12 grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="tq-card relative overflow-hidden rounded-[20px] p-9">
              <img src={asset('images/tq/brandmark.svg')} alt="" className="h-10 w-auto" />
              <div className="relative mt-7 min-h-[190px]">
                {QUOTES.map((q, i) => (
                  <p
                    key={q.text}
                    className="text-[21px] leading-relaxed text-[var(--lg-ink)] transition-opacity duration-500"
                    style={{ opacity: i === slide ? 1 : 0, position: i === slide ? 'relative' : 'absolute', inset: 0 }}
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
              {QUOTES.slice(1, 4).map((q) => (
                <div key={q.text} className="tq-card rounded-[16px] p-6">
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

      {/* ── 9 · FLEET (dark) ─────────────────────────────────────────────── */}
      <section className="relative z-10 bg-ink-soft py-[110px]">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker dark>Our Fleet</Kicker>
          <h2 className="tq-display tq-h2 mt-5 text-white" aria-label="Modern Fleet">
            <Cap>Modern</Cap> <Cap>Fleet</Cap>
          </h2>
          <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-white/65">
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

      {/* ── 10 · CTA ─────────────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <div ref={statsRef} className="tq-reveal grid gap-8 border-y border-ink/10 py-10 sm:grid-cols-3">
            <Stat v="90.7%" l="On-Time Delivery" />
            <Stat v="90+" l="Active Shipments" />
            <Stat v="90%" l="Fleet Utilization" />
          </div>
          <div className="mt-12 grid items-center gap-10 lg:grid-cols-2">
            <h2 className="tq-display tq-h2" aria-label="Ready to move tour shipments with confidence?">
              <Cap>Ready</Cap> to move <Cap>tour</Cap> shipments with confidence?
            </h2>
            <div>
              <p className="text-[16px] leading-relaxed text-[var(--lg-body)]">
                Partner with a transportation company focused on speed, safety, and reliable delivery performance.
              </p>
              <Link to="/contact" className="tq-btn mt-7">
                <span className="tq-btn__dot" aria-hidden="true" />
                BookShipment
              </Link>
              <img src={asset('images/cta.webp')} alt="Freight at the terminal" className="mt-8 h-[280px] w-full rounded-[14px] object-cover" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      {/* ── 11 · BLOG (two verified entries) ─────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Latest Blog</Kicker>
          <h2 className="tq-display tq-h2 mt-5" aria-label="Transport insights">
            <Cap>transport</Cap> <Cap>insights</Cap>
          </h2>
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
                  <h3 className="tq-service-title mt-4 text-[clamp(1.5rem,2.2vw,2rem)]">{p.title}</h3>
                  <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--lg-body)]">
                    Practical perspectives on freight planning, shipment visibility and the changing world of logistics.
                  </p>
                  <Link to="/" className="tq-btn tq-btn--ghost mt-6">
                    <span className="tq-btn__dot" aria-hidden="true" />
                    Learn More
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
