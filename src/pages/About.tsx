import { asset } from '@/components/site/ui'
import { COMPANY_ADDRESS, cityState } from '@/config/company'
import { Button } from '@/components/site/Button'
import { Link } from 'react-router-dom'
import {
  ChevronRight,
  FileBadge,
  ShieldCheck,
  Target,
  Truck,
} from 'lucide-react'
import { Seo } from '@/lib/seo'

const PILLARS = [
  {
    to: '/carrier-services',
    icon: Truck,
    title: 'Carrier Services & Dispatch',
    body: 'We connect owner-operators and fleet owners with consistent, high-paying dedicated freight lanes, trailer rental programs, and round-the-clock dispatch management.',
    delay: 0,
  },
  {
    to: '/insurance',
    icon: ShieldCheck,
    title: 'Insurance Solutions',
    body: 'Protect your capital with comprehensive primary auto liability ($1M+), motor truck cargo ($100k-$500k), physical damage, and instantaneous COI generation.',
    delay: 0.1,
  },
  {
    to: '/permits-certificates',
    icon: FileBadge,
    title: 'Permits & Certificates',
    body: 'Navigate federal and state regulations seamlessly. We assist with maritime port TWIC cards, liquor transport permits, IFTA tax decals, and DOT filings.',
    delay: 0.2,
  },
] as const

const STAT_CARDS = [
  { target: '1500', suffix: '', label: 'Loads Managed Annually' },
  { target: '650', suffix: '', label: 'Active Partner Carriers' },
  { target: '99', suffix: '%', label: 'On-Time Dispatch Rate' },
  { target: '48', suffix: '', label: 'States Covered Nationwide' },
] as const

function AboutPage() {
  return (
    <>
      {/* Hero Section */}
      <section className="lg-hero lg-on-ink relative flex items-center justify-center overflow-hidden pb-20 pt-[220px]">
        <div className="lg-hero__media">
          <img src={asset('/images/numbers.webp')} alt=""  width={1400} height={816} srcSet={`${asset('/images/numbers-960.webp')} 960w, ${asset('/images/numbers.webp')} 1400w`} sizes="(max-width: 900px) 100vw, 50vw" />
          <span className="lg-hero-veil" aria-hidden="true" />
        </div>
        <div className="lg-hero__crumb">
          <div className="lg-container flex items-center gap-2 text-[13px] text-white/70">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <span aria-hidden="true">›</span>
            <span className="text-white">About</span>
          </div>
        </div>
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-white/5 rounded-full blur-3xl float-element" />
          <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-white/3 rounded-full blur-3xl float-element-delayed" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-12 items-center w-full">
          <div className="space-y-8 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-4 py-2 glass rounded-full text-sm reveal">
              <span className="w-2 h-2 rounded-full" style={{background: 'var(--lg-red)'}} aria-hidden="true" />
              Headquartered in {cityState()} &bull; Nationwide Reach
            </div>

            <h1 className="text-4xl md:text-6xl lg:text-7xl font-bold leading-tight tracking-tight reveal" style={{ transitionDelay: '0.1s' }}>
              About <span className="text-gradient">our company</span>
            </h1>

            <p className="text-lg text-muted max-w-xl mx-auto lg:mx-0 leading-relaxed reveal" style={{ transitionDelay: '0.2s' }}>
              A premier transportation support company delivering dedicated freight management, commercial insurance solutions, and permit compliance for carriers across the United States.
            </p>

            <div className="flex flex-wrap gap-4 justify-center lg:justify-start reveal" style={{ transitionDelay: '0.3s' }}>
              <Button to="/carrier-services" variant="primary">Explore Carrier Services</Button>
              <Button to="/contact" variant="secondaryDark">Contact {cityState()} Office</Button>
            </div>

            <div className="flex flex-wrap gap-3 pt-4 justify-center lg:justify-start reveal" style={{ transitionDelay: '0.4s' }}>
              <span className="px-4 py-2 glass rounded-full text-xs float-element">Dedicated Dispatch</span>
              <span className="px-4 py-2 glass rounded-full text-xs float-element-delayed">Rented Trailer Program</span>
              <span className="px-4 py-2 glass rounded-full text-xs float-element">Truck Insurance Solutions</span>
              <span className="px-4 py-2 glass rounded-full text-xs float-element-delayed">Permits &amp; TWIC Support</span>
            </div>
          </div>

          {/* 3D Globe Visual */}
          <div className="relative hidden lg:flex items-center justify-center h-[500px]" aria-hidden="true">
            <div className="globe-wireframe" />
            <div className="absolute top-10 right-10 w-20 h-20 border border-white/20 rounded-lg float-element" />
            <div className="absolute bottom-20 left-10 w-16 h-16 border border-white/30 rounded-full float-element-delayed" />
          </div>
        </div>
      </section>

      {/* CORE PILLARS OVERVIEW */}
      <section className="py-24 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <span className="text-sm font-medium tracking-widest uppercase text-muted mb-4 block">Our Operations</span>
            <h2 className="text-4xl md:text-5xl font-bold">Our Three Core Divisions</h2>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {PILLARS.map((pillar) => (
              <div key={pillar.title} className="glass-card rounded-2xl p-8 tilt-card reveal" style={{ transitionDelay: `${pillar.delay}s` }}>
                <div className="w-16 h-16 rounded-xl bg-white/10 flex items-center justify-center mb-6 glow-animation">
                  <pillar.icon className="w-8 h-8 text-white" aria-hidden="true" />
                </div>
                <h3 className="text-xl font-bold mb-3">{pillar.title}</h3>
                <p className="text-muted text-sm leading-relaxed mb-6">{pillar.body}</p>
                <Link to={pillar.to} className="text-white text-sm font-semibold hover:underline inline-flex min-h-11 items-center gap-1.5">
                  Learn More <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMPANY STORY & VALUES SECTION */}
      <section className="py-24 relative bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="space-y-6 reveal">
              <span className="text-sm font-medium tracking-widest uppercase text-muted mb-2 block">Our Story &amp; Commitment</span>
              <h2 className="text-4xl md:text-5xl font-bold mb-6 leading-tight">Built By Freight Professionals For Truckers</h2>
              <div className="space-y-5 text-muted text-base md:text-lg leading-relaxed">
                <p>
                  Headquartered at <span className="text-white font-medium">{COMPANY_ADDRESS}</span>, <strong className="text-white">our team</strong> was established with a singular focus: to modernize and streamline the business side of trucking for hardworking drivers and fleets.
                </p>
                <p>
                  We understand the intricate challenges carriers face every day on the interstate — from securing profitable freight and dodging deadhead miles to meeting complex state permit requirements and obtaining affordable insurance.
                </p>
                <p>
                  By centralizing carrier dispatching, equipment rentals, regulatory permits, and commercial insurance under one roof, we eliminate paperwork bottlenecks and allow truckers to focus on doing what they do best: driving profitably and safely.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-4">
                <div className="glass p-4 rounded-xl">
                  <div className="text-white font-bold text-xl mb-1">{cityState()}</div>
                  <div className="text-xs text-muted">Headquarters with nationwide freight corridor coverage</div>
                </div>
                <div className="glass p-4 rounded-xl">
                  <div className="text-white font-bold text-xl mb-1">24/7 Support</div>
                  <div className="text-xs text-muted">Always accessible via phone, email, and live tracking</div>
                </div>
              </div>
            </div>

            {/* Strategic Stats Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 reveal">
              {STAT_CARDS.map((stat) => (
                <div key={stat.label} className="glass-strong rounded-2xl p-8 text-center glow-animation">
                  <div className="text-5xl font-bold mb-2">
                    {stat.suffix ? (
                      <><span className="counter-value" data-target={stat.target}>{stat.target.toLocaleString()}</span>{stat.suffix}</>
                    ) : (
                      <span className="counter-value" data-target={stat.target}>{stat.target.toLocaleString()}</span>
                    )}
                  </div>
                  <div className="text-muted uppercase tracking-wider text-xs">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* MISSION & VISION SECTION */}
      <section className="py-24 relative overflow-hidden">
        <div className="max-w-4xl mx-auto px-6 relative z-10 text-center reveal">
          <div className="inline-flex items-center gap-2 px-4 py-2 glass rounded-full text-sm mb-6">
            <Target className="w-4 h-4 text-white" aria-hidden="true" />
            Our Guiding Purpose
          </div>
          <h2 className="text-4xl md:text-5xl font-bold mb-6">Our Mission</h2>
          <p className="text-xl md:text-2xl text-muted leading-relaxed max-w-3xl mx-auto mb-10">
            "To deliver honest, efficient, and technology-driven carrier support that empowers independent drivers and growing fleets to scale sustainably, remain 100% compliant, and earn the maximum rate per mile."
          </p>

          <div className="grid md:grid-cols-3 gap-6 text-left max-w-3xl mx-auto">
            <div className="glass p-5 rounded-xl">
              <div className="text-white font-bold mb-1">Integrity First</div>
              <div className="text-xs text-muted">Upfront pay rates, transparent fees, and no hidden charges ever.</div>
            </div>
            <div className="glass p-5 rounded-xl">
              <div className="text-white font-bold mb-1">Carrier Partnership</div>
              <div className="text-xs text-muted">We treat every carrier as an equal business partner, not just a number.</div>
            </div>
            <div className="glass p-5 rounded-xl">
              <div className="text-white font-bold mb-1">Safety &amp; Compliance</div>
              <div className="text-xs text-muted">Strict adherence to FMCSA, DOT, and state transportation regulations.</div>
            </div>
          </div>
        </div>
      </section>

      {/* CALL TO ACTION SECTION */}
      <section className="py-24 relative border-t border-white/10">
        <div className="max-w-4xl mx-auto px-6">
          <div className="glass-strong rounded-3xl p-8 md:p-16 text-center reveal glow-animation">
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Ready To Elevate Your Trucking Operations?</h2>
            <p className="text-muted text-lg mb-8 max-w-2xl mx-auto">
              Connect with our Las Vegas onboarding team today and discover how our team can help your business thrive.
            </p>

            <div className="flex flex-wrap gap-4 justify-center">
              <Button to="/carrier-services#onboard" variant="primary">Onboard as Carrier</Button>
              <Button to="/contact" variant="secondaryDark">Contact Us</Button>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

/** Page head: title, canonical, OG/Twitter and structured data, all
 *  serialised into the prerendered HTML by src/entry-server.tsx. */
export default function About() {
  return (
    <>
      <Seo
        title={"About Us"}
        description={"Freight broker and carrier support team — dedicated lanes, dispatch, insurance and permits — moving freight across all 48 states."}
        path="/about"
        breadcrumbs={[{ name: 'Home', path: '/' }, { name: 'About', path: '/about' }]}
      />
      <AboutPage />
    </>
  )
}
