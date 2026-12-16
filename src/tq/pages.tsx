import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { asset } from '@/components/site/ui'
import { Seo } from '@/lib/seo'
import { Cap } from '@/tq/TqLayout'
import { LEGAL, type LegalBlock } from '@/tq/data/legal'
import { submitContactMessage } from '@/lib/forms'

/* ── shared bits ──────────────────────────────────────────────────────────── */

function Kicker({ children, dark }: { children: string; dark?: boolean }) {
  return <p className={`tq-kicker ${dark ? 'tq-kicker--dark' : ''}`}>[ {children} ]</p>
}

function D2({ a, b, dark }: { a: string; b: string; dark?: boolean }) {
  return (
    <h2 className={`tq-display tq-h2 ${dark ? 'text-white' : 'text-[var(--lg-ink)]'}`}>
      <Cap>{a}</Cap> <Cap>{b}</Cap>
    </h2>
  )
}

function PageOpen({ crumb, title, children }: { crumb: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden pt-[130px]">
      <div className="mx-auto max-w-[1400px] px-5 pb-16 md:px-10">
        <p className="tq-kicker">
          <Link to="/" className="hover:text-[var(--lg-ink)]">
            Home
          </Link>{' '}
          / <span className="text-[var(--lg-ink)]">{crumb}</span>
        </p>
        <h1 className="tq-display tq-h1 mt-6 text-[var(--lg-ink)]">
          {title.split(' ').map((w, i) => (
            <span key={i}>
              {i > 0 && ' '}
              <Cap>{w}</Cap>
            </span>
          ))}
        </h1>
        {children}
      </div>
    </section>
  )
}

const WHY = [
  { icon: 'images/tq/svc-2.svg', title: 'Fast Delivery', desc: 'Optimized transportation routes for faster and timely deliveries.' },
  { icon: 'images/tq/why-2.svg', title: 'Delivery Fleet', desc: 'Well-maintained vehicles designed for secure transportation.' },
  { icon: 'images/tq/why-3.svg', title: 'Secure Orocess', desc: 'Advanced safety standards to protect every shipment in transit.' },
  { icon: 'images/tq/why-4.svg', title: '24/7 Support', desc: 'Dedicated support team available whenever you need assistance.' },
]

/* ── About ────────────────────────────────────────────────────────────────── */

const TEAM = [
  { img: 'images/tq/team-1.jpg', name: 'Sarah Mitchell', role: 'Fleet Supervisor', slug: 'sarah-mitchell' },
  { img: 'images/tq/team-2.jpg', name: 'Albert Flores', role: 'Logistics Coordinator', slug: 'albert-floresmorales' },
  { img: 'images/tq/team-3.jpg', name: 'Jane Smith', role: 'Dispatch Manager', slug: 'jane-smith' },
  { img: 'images/tq/team-4.jpg', name: 'emily carter', role: 'Customer Support Lead', slug: 'emily-carter' },
]

export function AboutTq() {
  return (
    <>
      <Seo path="/about" title="About Transiq – Transportation & Logistics Experts" description="We help businesses move goods with confidence." />
      <PageOpen crumb="About" title="About Company">
        <div className="relative mt-10">
          <img src={asset('images/about-truck.webp')} alt="Freight on the road" className="tq-img h-[360px] w-full object-cover md:h-[440px]" />
          <div className="tq-stat-pill absolute left-6 top-6 px-4 py-2 text-sm shadow-lg">90.7% On-Time Delivery</div>
        </div>
      </PageOpen>

      <section className="tq-section--tight">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <p className="max-w-4xl text-[19px] leading-relaxed text-[var(--lg-ink)]">
            We help businesses move goods with confidence through reliable transportation services, modern fleet
            operations, and customer-focused logistics support. Our goal is to simplify transportation while ensuring
            every shipment arrives safely and on time.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-x-12 gap-y-6 opacity-80">
            {['partner-1', 'partner-2', 'partner-3'].map((p) => (
              <img key={p} src={asset(`images/tq/${p}.svg`)} alt="" className="h-8 w-auto" />
            ))}
          </div>
          <div className="mt-12 grid grid-cols-2 gap-8 border-t border-ink/10 pt-10 lg:grid-cols-4">
            {[
              ['10K+', 'Successful Deliveries'],
              ['140+', 'Fleet Vehicles'],
              ['90%', 'On-Time Delivery Rate'],
              ['10+', 'Years Of Experience'],
            ].map(([v, l]) => (
              <div key={l}>
                <p className="tq-display text-[clamp(2.2rem,4vw,3.6rem)] leading-none text-[var(--lg-ink)]">{v}</p>
                <p className="mt-2 text-[14px] text-[var(--lg-body)]">{l}</p>
              </div>
            ))}
          </div>
          <div className="mt-12 grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            <img src={asset('images/service-customs.webp')} alt="Logistics team" className="tq-img h-[420px] w-full object-cover" />
            <img src={asset('images/service-lastmile.webp')} alt="Freight handling" className="tq-img h-[420px] w-full object-cover" />
          </div>
        </div>
      </section>

      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>reliable transportation</Kicker>
          <D2 a="Our" b="Mission" />
          <p className="mt-7 max-w-3xl text-[17px] leading-relaxed text-[var(--lg-body)]">
            Our mission is to provide dependable and efficient transportation solutions that help businesses operate
            smoothly. We focus on safety, innovation, and customer satisfaction in every shipment everything we handle
            professionally.
          </p>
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

      <section className="tq-section">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <Kicker>our process</Kicker>
          <D2 a="Transportation" b="Experts" />
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {TEAM.map((m) => (
              <Link key={m.slug} to={`/team/${m.slug}`} className="group">
                <img src={asset(m.img)} alt={m.name} className="tq-img h-[380px] w-full object-cover" loading="lazy" />
                <p className="mt-4 text-[17px] font-semibold capitalize text-[var(--lg-ink)] group-hover:text-[var(--lg-red)]">{m.name}</p>
                <p className="text-[14px] text-[var(--lg-body)]">{m.role}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

/* ── Fleet ────────────────────────────────────────────────────────────────── */

const FLEET = [
  { img: 'images/why-ontime.webp', title: 'Heavy Truck', desc: 'Ideal for large-scale freight and long-distance transportation.' },
  { img: 'images/tq/fleet-flatbed.jpg', title: 'flatbed trucks', desc: 'Ideal for oversized cargo and heavy equipment transportation.' },
  { img: 'images/why-tall-truck.webp', title: 'Refrigerated Truck', desc: 'Reliable long-haul transportation for large-scale freight operations.' },
  { img: 'images/why-pricing.webp', title: 'cargo van', desc: 'Temperature-controlled transportation for sensitive cargo shipments.' },
]

export function FleetTq() {
  return (
    <>
      <Seo path="/fleet" title="Transiq Projects & Case Studies" description="Modern vehicles for every shipment type." />
      <PageOpen crumb="Fleet" title="Modern vehicles">
        <p className="mt-8 max-w-3xl text-[18px] leading-relaxed text-[var(--lg-body)]">
          Our transportation fleet is equipped to handle different shipment types with maximum safety, operational
          efficiency, &amp; delivery precision. From local deliveries to long-haul transportation, we maintain vehicles
          that meet standards.
        </p>
      </PageOpen>
      <section className="tq-section--tight">
        <div className="mx-auto max-w-[1400px] px-5 md:px-10">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FLEET.map((f) => (
              <div key={f.title} className="tq-card overflow-hidden">
                <img src={asset(f.img)} alt={f.title} className="h-[320px] w-full object-cover" loading="lazy" />
                <div className="p-6">
                  <h3 className="text-[18px] font-semibold capitalize text-[var(--lg-ink)]">{f.title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-[var(--lg-body)]">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

/* ── Blog ─────────────────────────────────────────────────────────────────── */

const POSTS = [
  { img: 'images/tq/blog-1.jpg', date: 'Sep 4, 2026', cat: 'Freight, Logistics', title: 'How to improve supply chain efficiency' },
  { img: 'images/tq/blog-2.jpg', date: 'Sep 7, 2026', cat: 'Tracking, Technology', title: 'Importance of real-time tracking in logistics' },
  { img: 'images/tq/blog-3.jpg', date: 'Sep 4, 2026', cat: 'Freight, Logistics', title: 'Choosing the right freight transportation partner' },
  { img: 'images/tq/blog-4.jpg', date: 'Sep 4, 2026', cat: 'Freight, Logistics', title: 'The future of fleet management technology' },
  { img: 'images/tq/blog-5.jpg', date: 'Sep 4, 2026', cat: 'Freight, Logistics', title: 'Last-mile delivery strategies that improve customer experience' },
]

export function BlogTq() {
  return (
    <>
      <Seo path="/blog" title="Transiq Blog – Transportation & Logistics Insight" description="Recent insights on freight and logistics." />
      <PageOpen crumb="Blog" title="recent Insights" />
      <section className="tq-section--tight">
        <div className="mx-auto max-w-[1400px] space-y-8 px-5 md:px-10">
          {POSTS.map((p) => (
            <div key={p.title} className="grid items-center gap-8 border-t border-ink/10 pt-8 lg:grid-cols-[0.9fr_1.1fr]">
              <div className="overflow-hidden rounded-[22px]">
                <img src={asset(p.img)} alt={p.title} className="h-[300px] w-full object-cover" loading="lazy" />
              </div>
              <div>
                <p className="tq-kicker">
                  {p.date} &nbsp;•&nbsp; {p.cat}
                </p>
                <h3 className="tq-display tq-h3 mt-4 text-[var(--lg-ink)]">{p.title}</h3>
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
      </section>
    </>
  )
}

/* ── Service detail ───────────────────────────────────────────────────────── */

const SERVICES: Record<string, { title: string; desc: string; features: string[]; img: string; close: string }> = {
  'freight-transport': {
    title: 'Freight Transport',
    desc: 'Our freight transport service is designed to handle large and small shipments with precision and care. We ensure every delivery is planned around your cargo, schedule and budget.',
    features: ['Lower transportation costs', 'Advanced route optimization', 'Professional handling team', '24/7 customer support'],
    img: 'images/service-road.webp',
    close: 'We ensure smooth logistics operations from pickup to final delivery using a modern fleet and real-time tracking.',
  },
  'express-delivery': {
    title: 'Express Delivery',
    desc: 'Fast delivery solutions for urgent and time-sensitive shipments, coordinated door to door with real-time updates.',
    features: ['Same-day delivery', 'Real-time updates', 'Priority shipping', '24/7 customer support'],
    img: 'images/service-ocean.webp',
    close: 'We ensure smooth logistics operations from pickup to final delivery using a modern fleet and real-time tracking.',
  },
  'fleet-management': {
    title: 'Fleet Management',
    desc: 'Smart fleet operations with advanced monitoring and route efficiency, built around your delivery commitments.',
    features: ['Vehicle monitoring', 'Fuel optimization', 'Driver coordination', '24/7 customer support'],
    img: 'images/service-air.webp',
    close: 'We ensure smooth logistics operations from pickup to final delivery using a modern fleet and real-time tracking.',
  },
  'warehouse-distribution': {
    title: 'Warehouse Distribution',
    desc: 'Storage and distribution solutions built for smooth inventory movement across regional and nationwide networks.',
    features: ['Inventory handling', 'Distribution support', 'Secure storage', '24/7 customer support'],
    img: 'images/service-warehouse.webp',
    close: 'We ensure smooth logistics operations from pickup to final delivery using a modern fleet and real-time tracking.',
  },
}

export function ServiceDetailTq() {
  const { slug } = useParams()
  const svc = SERVICES[slug ?? ''] ?? SERVICES['freight-transport']
  return (
    <>
      <Seo path={`/service/${slug ?? ''}`} title={`${svc.title} – Transiq`} description={svc.desc} />
      <PageOpen crumb={svc.title} title={svc.title}>
        <img src={asset(svc.img)} alt={svc.title} className="tq-img mt-10 h-[380px] w-full object-cover md:h-[460px]" />
      </PageOpen>
      <section className="tq-section--tight">
        <div className="mx-auto grid max-w-[1400px] gap-10 px-5 md:px-10 lg:grid-cols-2">
          <div>
            <p className="text-[18px] leading-relaxed text-[var(--lg-ink)]">{svc.desc}</p>
            <Link to="/contact" className="tq-btn mt-8">
              BookShipment <ArrowUpRight size={17} />
            </Link>
          </div>
          <div>
            <h3 className="tq-kicker">fLEET uSED section</h3>
            <ul className="mt-5 space-y-3">
              {svc.features.map((f) => (
                <li key={f} className="border-b border-ink/10 pb-3 text-[16px] text-[var(--lg-ink)]">
                  – {f}
                </li>
              ))}
            </ul>
            <p className="mt-7 text-[15px] leading-relaxed text-[var(--lg-body)]">{svc.close}</p>
          </div>
        </div>
      </section>
    </>
  )
}

/* ── Team detail ──────────────────────────────────────────────────────────── */

const MEMBERS: Record<string, { name: string; role: string; phone: string; img: string; skills: string[]; resp: string[] }> = {
  'sarah-mitchell': {
    name: 'Sarah Mitchell',
    role: 'Fleet Supervisor',
    phone: '+9(374) 123 4567',
    img: 'images/tq/team-1.jpg',
    skills: ['AI & machine learning project oversight', 'Risk management & problem solving', 'Strategic roadmapping & client communication'],
    resp: [
      'Oversees AI project lifecycles from planning to execution',
      'Aligns client objectives with technical delivery',
      'Manages cross-functional teams of AI engineers, designers, and researchers',
      'Ensures projects meet deadlines, budgets, and quality benchmarks',
      'Acts as the communication bridge between clients and technical teams',
    ],
  },
  'albert-floresmorales': {
    name: 'Albert Flores',
    role: 'Logistics Coordinator',
    phone: '+9(374) 123 4567',
    img: 'images/tq/team-2.jpg',
    skills: ['Route planning & scheduling', 'Carrier coordination', 'Delivery performance tracking'],
    resp: ['Coordinates pickups and deliveries', 'Plans efficient routes', 'Keeps clients updated on progress'],
  },
  'jane-smith': {
    name: 'Jane Smith',
    role: 'Dispatch Manager',
    phone: '+9(374) 123 4567',
    img: 'images/tq/team-3.jpg',
    skills: ['Dispatch operations', 'Driver coordination', 'Appointment management'],
    resp: ['Assigns loads to drivers', 'Manages delivery appointments', 'Resolves transit issues'],
  },
  'emily-carter': {
    name: 'emily carter',
    role: 'Customer Support Lead',
    phone: '+9(374) 123 4567',
    img: 'images/tq/team-4.jpg',
    skills: ['Customer communication', 'Issue resolution', 'Service quality'],
    resp: ['Answers customer questions', 'Follows up on open issues', 'Collects service feedback'],
  },
}

export function TeamDetailTq() {
  const { slug } = useParams()
  const m = MEMBERS[slug ?? ''] ?? MEMBERS['sarah-mitchell']
  return (
    <>
      <Seo path={`/team/${slug ?? ''}`} title={`${m.name} – Transiq`} description={m.role} />
      <PageOpen crumb={m.name} title={m.name}>
        <p className="tq-kicker mt-4">{m.role}</p>
      </PageOpen>
      <section className="tq-section--tight">
        <div className="mx-auto grid max-w-[1400px] gap-10 px-5 md:px-10 lg:grid-cols-[0.9fr_1.1fr]">
          <img src={asset(m.img)} alt={m.name} className="tq-img h-[520px] w-full object-cover" />
          <div>
            <p className="tq-kicker">{m.phone}</p>
            <ul className="mt-6 space-y-2">
              {m.skills.map((s) => (
                <li key={s} className="text-[16px] text-[var(--lg-ink)]">
                  – {s}
                </li>
              ))}
            </ul>
            <h3 className="mt-9 text-[15px] font-semibold text-[var(--lg-ink)]">Key Responsibilities</h3>
            <ul className="mt-4 space-y-2">
              {m.resp.map((r) => (
                <li key={r} className="text-[15px] leading-relaxed text-[var(--lg-body)]">
                  – {r}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  )
}

/* ── Contact ──────────────────────────────────────────────────────────────── */

export function ContactTq() {
  const [sent, setSent] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  return (
    <>
      <Seo path="/contact" title="Contact Transiq – Get in Touch" description="Get in touch with our team." />
      <PageOpen crumb="Contact" title="Contact With us" />
      <section className="tq-section--tight">
        <div className="mx-auto grid max-w-[1400px] gap-12 px-5 md:px-10 lg:grid-cols-2">
          <div>
            <h2 className="tq-kicker">contact Information</h2>
            <div className="mt-7 space-y-8">
              <div>
                <p className="text-[19px] font-semibold text-[var(--lg-ink)]">info@contact.com</p>
                <p className="mt-1 text-[14px] text-[var(--lg-body)]">Feel free to email us with any questions</p>
              </div>
              <div>
                <p className="text-[19px] font-semibold text-[var(--lg-ink)]">+1 (555) 123-4567</p>
                <p className="mt-1 text-[14px] text-[var(--lg-body)]">Speak with our team during business hours.</p>
              </div>
              <div>
                <p className="text-[19px] font-semibold text-[var(--lg-ink)]">Transiq</p>
                <p className="mt-1 text-[14px] text-[var(--lg-body)]">Vista Homes, 123 Gulshan Avenue, texus, USA</p>
              </div>
            </div>
          </div>
          <form
            className="tq-card p-8"
            onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              const fd = new FormData(form)
              setSent('busy')
              const res = await submitContactMessage(
                {
                  name: String(fd.get('name') ?? ''),
                  email: String(fd.get('email') ?? ''),
                  phone: String(fd.get('phone') ?? ''),
                  subject: 'Contact form',
                  message: String(fd.get('message') ?? ''),
                },
                '',
              )
              setSent(res.ok ? 'done' : 'error')
              if (res.ok) form.reset()
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <input name="name" required placeholder="Full Name" className="rounded-xl border border-ink/10 bg-surface px-4 py-3 text-[15px] focus:border-[var(--lg-red)] focus:outline-none" />
              <input name="email" required type="email" placeholder="Email" className="rounded-xl border border-ink/10 bg-surface px-4 py-3 text-[15px] focus:border-[var(--lg-red)] focus:outline-none" />
            </div>
            <input name="phone" placeholder="Phone (optional)" className="mt-4 w-full rounded-xl border border-ink/10 bg-surface px-4 py-3 text-[15px] focus:border-[var(--lg-red)] focus:outline-none" />
            <textarea name="message" required rows={5} placeholder="How can we help?" className="mt-4 w-full rounded-xl border border-ink/10 bg-surface px-4 py-3 text-[15px] focus:border-[var(--lg-red)] focus:outline-none" />
            <button type="submit" disabled={sent === 'busy'} className="tq-btn mt-5 w-full justify-center disabled:opacity-60">
              {sent === 'busy' ? 'Sending…' : 'Submit'} <ArrowUpRight size={17} />
            </button>
            <p className="mt-3 text-[13px] text-[var(--lg-body)]" aria-live="polite">
              {sent === 'done' && 'Thank you — your message has been received.'}
              {sent === 'error' && 'The form service is unavailable right now. Please email info@contact.com.'}
            </p>
          </form>
        </div>
      </section>
    </>
  )
}

/* ── Legal (Privacy / Refund / Terms — reference copy) ────────────────────── */

export function LegalTq({ which, title }: { which: string; title: string }) {
  const blocks: LegalBlock[] = LEGAL[which] ?? []
  return (
    <>
      <Seo path={`/${which}`} title={`${title} – Transiq`} description={title} />
      <PageOpen crumb={title} title={title} />
      <section className="tq-section--tight">
        <div className="mx-auto max-w-[900px] px-5 md:px-10">
          {blocks.map((b, i) =>
            b.tag[0] === 'h' ? (
              <h2 key={i} className="tq-display tq-h3 mt-9 text-[var(--lg-ink)]">
                {b.text}
              </h2>
            ) : b.tag === 'li' ? (
              <li key={i} className="mt-2 list-inside list-disc text-[15px] leading-relaxed text-[var(--lg-body)]">
                {b.text}
              </li>
            ) : (
              <p key={i} className="mt-4 text-[15px] leading-relaxed text-[var(--lg-body)]">
                {b.text}
              </p>
            ),
          )}
        </div>
      </section>
    </>
  )
}

/* ── 404 ──────────────────────────────────────────────────────────────────── */

export function NotFoundTq() {
  return (
    <>
      <Seo path="/404" title="Page Not Found" description="The page you are looking for could not be found." />
      <section className="relative overflow-hidden pt-[130px]">
        <div className="mx-auto max-w-[1400px] px-5 pb-24 md:px-10">
          <p className="tq-kicker">[ 404 ]</p>
          <h1 className="tq-display tq-h1 mt-6 text-[var(--lg-ink)]">
            <Cap>Page</Cap> <Cap>not</Cap> <Cap>found</Cap>
          </h1>
          <p className="mt-7 max-w-xl text-[17px] leading-relaxed text-[var(--lg-body)]">
            The page you are looking for could not be found. Return to the homepage or contact us.
          </p>
          <Link to="/" className="tq-btn mt-8">
            Back to Home <ArrowUpRight size={17} />
          </Link>
        </div>
      </section>
    </>
  )
}
