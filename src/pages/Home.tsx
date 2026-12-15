import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { asset } from '@/components/site/ui'
import { Seo } from '@/lib/seo'
import { Cap } from '@/tq/TqLayout'
import { useTqReveal, useSpringLine } from '@/tq/motion'
import { useRef } from 'react'

/* ── data (demo content, verbatim from the reference) ─────────────────────── */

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

const FEATURED_QUOTES = [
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
]

const SIDE_QUOTES = [
  {
    text: 'Professional service, on-time deliveries, and great communication throughout the entire shipping process.',
    name: 'Sarah Williams',
    role: 'Operations Director',
    avatar: 'images/avatar-3.webp',
  },
  {
    text: 'Their transportation service is consistent and dependable. We can now manage our logistics with complete confidence.',
    name: 'Sarah Williams',
    role: 'Operations Director',
    avatar: 'images/avatar-4.webp',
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
  { img: 'images/tq/blog-3.jpg', date: 'Sep 4, 2026', cat: 'Freight, Logistics', title: 'Choosing the right freight transportation partner' },
]

/* ── helpers ──────────────────────────────────────────────────────────────── */

function Kicker({ children, dark }: { children: string; dark?: boolean }) {
  return <p className={`tq-kicker ${dark ? 'tq-kicker--dark' : ''}`}>[ {children} ]</p>
}

function Display2({ a, b }: { a: string; b: string }) {
  return (
    <h2 className="tq-display tq-h2">
      <Cap>{a}</Cap> <Cap>{b}</Cap>
    </h2>
  )
}

/* ── page ─────────────────────────────────────────────────────────────────── */

export default function HomePage() {
  const navigate = useNavigate()
  const [trackId, setTrackId] = useState('')
  const [slide, setSlide] = useState(0)
  const statsRef = useTqReveal<HTMLDivElement>('ctaStats')
  const blogImg1 = useTqReveal<HTMLDivElement>('blogImg')
  const blogImg2 = useTqReveal<HTMLDivElement>('blogImg')
  const blogImg3 = useTqReveal<HTMLDivElement>('blogImg')
  const blogText1 = useTqReveal<HTMLDivElement>('blogText')
  const blogText2 = useTqReveal<HTMLDivElement>('blogText')
  const blogText3 = useTqReveal<HTMLDivElement>('blogText')
  const timelineRef = useRef<HTMLDivElement | null>(null)
  const springLine = useSpringLine(timelineRef)

  return (
    <>
      <Seo path="/" title="Transiq – Modern Transportation & Logistics Solutions" description="Smart transportation for modern business operations." />

      {/* ── 2 · HERO ─────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-[110px]">
        <div className="mx-auto grid max-w-[1400px] gap-10 px-5 pb-24 md:px-10 lg:grid-cols-[1.12fr_0.88fr] lg:items-end">
          <div>
            <p className="text-[15px] font-medium text-[var(--lg-body)]">
              Smart transportation for modern business operations
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-5">
              <Link to="/contact" className="tq-btn">
                BookShipment <ArrowUpRight size={17} />
              </Link>
              <div>
                <p className="tq-display text-[1.75rem] leading-none">90.7%</p>
                <p className="mt-1 text-[13px] text-[var(--lg-body)]">On-Time Delivery</p>
              </div>
            </div>
            <h1 className="tq-display tq-h1 mt-8">
              <Cap>Smart</Cap>
              <br />
              <Cap>freight</Cap>
            </h1>
          </div>

          <div className="relative">
            <div className="relative overflow-hidden rounded-[28px]">
              <img
                src={asset('images/hero.webp')}
                alt="Orange freight truck"
                className="h-[560px] w-full object-cover"
                fetchPriority="high"
              />
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3"
                style={{ background: 'linear-gradient(to top, rgba(21,23,26,0.72), rgba(21,23,26,0))' }}
                aria-hidden="true"
              />
              <div className="tq-stat-pill absolute left-5 top-5 px-4 py-2 text-sm shadow-lg">90.7% On-Time Delivery</div>
            </div>

            {/* tracking card overlapping the image */}
            <div className="tq-card tq-card--soft relative z-10 -mt-14 ml-0 w-[min(340px,100%)] p-6 shadow-[0_30px_70px_-32px_rgba(33,33,33,0.5)] lg:-ml-12">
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
                  className="mt-2 w-full rounded-xl border border-ink/10 bg-surface px-4 py-3 text-[15px] text-[var(--lg-ink)] focus:border-[var(--lg-red)] focus:outline-none"
                />
                <button type="submit" className="tq-btn mt-4 w-full justify-center">
                  Track Now <ArrowUpRight size={17} />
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
            <img src={asset('images/about.webp')} alt="Freight operations" className="tq-img h-[560px] w-full object-cover" />
            <div className="tq-card absolute -left-4 bottom-6 w-[260px] p-5 shadow-[0_30px_70px_-32px_rgba(33,33,33,0.5)]">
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
          <Display2 a="transportation" b="services" />
          <div className="mt-14 space-y-0">
            {SERVICES.map((s, i) => (
              <div key={s.title} className="grid items-center gap-8 border-t border-ink/10 py-10 lg:grid-cols-[1.05fr_0.95fr]">
                <div className={i % 2 ? 'lg:order-2' : ''}>
                  <img src={asset(s.icon)} alt="" className="h-8 w-auto" />
                  <h3 className="tq-display tq-h3 mt-5">{s.title}</h3>
                  <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[var(--lg-body)]">{s.desc}</p>
                  <ul className="mt-5 space-y-1.5">
                    {s.features.map((f) => (
                      <li key={f} className="text-[15px] text-[var(--lg-ink)]">
                        – {f}
                      </li>
                    ))}
                  </ul>
                  <Link to={`/service/${s.title.toLowerCase().replace(/ /g, '-')}`} className="mt-6 inline-flex items-center gap-2 text-[15px] font-semibold text-[var(--lg-red)]">
                    getThisService <ArrowUpRight size={16} />
                  </Link>
                </div>
                <div className={i % 2 ? 'lg:order-1' : ''}>
                  <img src={asset(s.img)} alt={s.title} className="tq-img h-[380px] w-full object-cover" loading="lazy" />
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
          <Display2 a="Simple" b="Process" />
          <div ref={timelineRef} className="relative mt-14 pl-10 md:pl-16">
            <div className="absolute left-2 top-0 h-full w-[2px] bg-ink/10 md:left-6" aria-hidden="true">
              <div ref={springLine} className="w-full bg-[var(--lg-red)]" style={{ height: 0 }} />
            </div>
            {PROCESS.map((p) => (
              <div key={p.n} className="reveal relative mb-12">
                <span className="tq-display absolute -left-10 top-0 text-[15px] text-[var(--lg-red)] md:-left-16">{p.n}</span>
                <h3 className="tq-display tq-h3">
                  <Cap>{p.title.split(' ')[0]}</Cap> {p.title.split(' ').slice(1).join(' ')}
                </h3>
                <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-[var(--lg-body)]">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 6 · WHY CHOOSE US ────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Why Choose us</Kicker>
          <Display2 a="trusted" b="transport" />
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

      {/* ── 8 · TESTIMONIALS ─────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Client Stories</Kicker>
          <Display2 a="trusted" b="clients" />
          <div className="mt-12 grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="tq-card tq-card--soft relative overflow-hidden p-9">
              <img src={asset('images/tq/brandmark.svg')} alt="" className="h-10 w-auto" />
              <p className="mt-7 text-[21px] leading-relaxed text-[var(--lg-ink)]">{FEATURED_QUOTES[slide].text}</p>
              <div className="mt-9 flex items-center gap-4">
                <img src={asset(FEATURED_QUOTES[slide].avatar)} alt="" className="h-14 w-14 rounded-full object-cover" />
                <div>
                  <p className="text-[15px] font-semibold text-[var(--lg-ink)]">{FEATURED_QUOTES[slide].name}</p>
                  <p className="text-[13px] text-[var(--lg-body)]">{FEATURED_QUOTES[slide].role}</p>
                </div>
              </div>
              <div className="mt-8 flex items-center gap-2">
                {FEATURED_QUOTES.map((_, i) => (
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
              {SIDE_QUOTES.map((q) => (
                <div key={q.text} className="tq-card p-6">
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
          <h2 className="tq-display tq-h2 text-white">
            <Cap>Modern</Cap> <Cap>Fleet</Cap>
          </h2>
          <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-white/65">
            Our diverse and well-maintained fleet is designed to handle shipments of all sizes with maximum safety
          </p>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FLEET.map((f) => (
              <div key={f.title} className="overflow-hidden rounded-[22px] border border-white/10 bg-white/[0.04]">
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
            {[
              ['90.7%', 'On-Time Delivery'],
              ['90+', 'Active Shipments'],
              ['90%', 'Fleet Utilization'],
            ].map(([v, l]) => (
              <div key={l}>
                <p className="tq-display text-[clamp(2.6rem,5vw,4.4rem)] leading-none">{v}</p>
                <p className="mt-2 text-[15px] text-[var(--lg-body)]">{l}</p>
              </div>
            ))}
          </div>
          <div className="mt-12 grid items-center gap-10 lg:grid-cols-2">
            <h2 className="tq-display tq-h2">
              <Cap>Ready</Cap> to move <Cap>tour</Cap> shipments with confidence?
            </h2>
            <div>
              <p className="text-[16px] leading-relaxed text-[var(--lg-body)]">
                Partner with a transportation company focused on speed, safety, and reliable delivery performance.
              </p>
              <Link to="/contact" className="tq-btn mt-7">
                BookShipment <ArrowUpRight size={17} />
              </Link>
              <img src={asset('images/cta.webp')} alt="Freight at the terminal" className="tq-img mt-8 h-[280px] w-full object-cover" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      {/* ── 11 · BLOG ────────────────────────────────────────────────────── */}
      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>Latest Blog</Kicker>
          <Display2 a="transport" b="insights" />
          <div className="mt-12 space-y-8">
            {POSTS.map((p, i) => (
              <div key={p.title} className="grid items-center gap-8 border-t border-ink/10 pt-8 lg:grid-cols-[0.9fr_1.1fr]">
                <div ref={[blogImg1, blogImg2, blogImg3][i]} className="tq-reveal overflow-hidden rounded-[22px]">
                  <img src={asset(p.img)} alt={p.title} className="h-[300px] w-full object-cover" loading="lazy" />
                </div>
                <div ref={[blogText1, blogText2, blogText3][i]} className="tq-reveal">
                  <p className="tq-kicker">
                    {p.date} &nbsp;•&nbsp; {p.cat}
                  </p>
                  <h3 className="tq-display tq-h3 mt-4">{p.title}</h3>
                  <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--lg-body)]">
                    Practical perspectives on freight planning, shipment visibility and the changing world of logistics.
                  </p>
                  <Link to="/" className="mt-5 inline-flex items-center gap-2 text-[15px] font-semibold text-[var(--lg-red)]">
                    Learn More <ArrowUpRight size={16} />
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
