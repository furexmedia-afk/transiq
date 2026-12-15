import { asset } from '@/components/site/ui'
import { COMPANY_ADDRESS, COMPANY_PHONE_PRIMARY, COMPANY_PHONES, cityState, telHref } from '@/config/company'
import { Button } from '@/components/site/Button'
import { Link } from 'react-router-dom'
import {
  Anchor,
  Award,
  IdCard,
  Info,
  Package,
  Phone,
  ShieldCheck,
  Truck,
  Wine,
} from 'lucide-react'
import { Seo } from '@/lib/seo'

const sectionLabel =
  'inline-flex items-center gap-2 text-xs font-semibold tracking-widest uppercase text-muted mb-3'
const plus = <span className="text-white">+</span>

const HERO_CHIPS = [
  { icon: IdCard, label: 'TWIC Card Assistance' },
  { icon: Wine, label: 'Liquor Permit Application' },
  { icon: Package, label: 'Liquor Permit Loads' },
]

const FOCUS_ROWS = [
  {
    tag: 'TWIC',
    title: 'Maritime Port Access',
    body: 'Assistance navigating the TWIC Card process for eligible transportation professionals who need access to secure maritime and port facilities.',
  },
  {
    tag: 'Liquor',
    title: 'State Liquor Authorities',
    body: 'Support with liquor permit applications for carriers seeking to transport alcohol-related freight where applicable.',
  },
  {
    tag: 'Loads',
    title: 'High-Yield Freight Access',
    body: 'Access specialized liquor permit loads and explore freight opportunities that may require appropriate permits and certifications.',
  },
] as const

const SERVICE_CARDS = [
  { n: '01', id: 'twic', title: 'TWIC Card Assistance', body: 'Get assistance navigating the TWIC Card application process and understanding the requirements for transportation professionals who need access to secure maritime and port facilities.', delay: 0 },
  { n: '02', id: 'liquor', title: 'Liquor Permit Application', body: 'Receive support preparing and navigating liquor permit applications so eligible carriers can pursue transportation opportunities involving alcohol-related freight.', delay: 0.1 },
  { n: '03', id: undefined, title: 'Liquor Permit Loads', body: 'Explore specialized freight opportunities involving liquor permit requirements and connect your carrier operations with potential alcohol-related loads.', delay: 0.2 },
] as const

const TWIC_STEPS = [
  'Understand the TWIC application process and eligibility requirements.',
  'Prepare the information and documentation needed for your application.',
  'Get guidance on the next steps involved in completing the credential process.',
  'Move toward accessing eligible secure facilities and specialized transportation opportunities.',
] as const

const LIQUOR_APP_CARDS = [
  { n: '01', title: 'Application Guidance', body: 'Understand the application process and identify the information that may be required for your specific transportation activity.', delay: 0 },
  { n: '02', title: 'Document Preparation', body: 'Organize essential business, carrier, and insurance information before beginning the applicable permit process.', delay: 0.05 },
  { n: '03', title: 'Compliance Support', body: 'Receive practical assistance understanding applicable permit and regulatory requirements for your operation.', delay: 0.1 },
  { n: '04', title: 'Specialized Freight', body: 'Explore opportunities in specialized freight markets where appropriate permits may be required.', delay: 0.15 },
  { n: '05', title: 'Process Coordination', body: 'Get assistance coordinating the steps involved in your permit application process.', delay: 0.2 },
  { n: '06', title: 'Carrier Support', body: 'Professional support designed specifically around the needs of trucking companies and transportation professionals.', delay: 0.25 },
] as const

const LIQUOR_LOAD_STEPS = [
  'Explore specialized liquor freight opportunities.',
  'Identify loads that may require specific permits or certifications.',
  'Match available opportunities with your equipment and operating capabilities.',
  'Expand your potential customer base and explore new freight markets.',
] as const

const WHY_CARDS = [
  { n: '01', title: 'Expand Capabilities', body: "Pursue specialized transportation opportunities that align with your carrier's capabilities and requirements.", delay: 0 },
  { n: '02', title: 'Access New Markets', body: 'Proper credentials can help eligible carriers explore freight opportunities in specialized transportation markets.', delay: 0.05 },
  { n: '03', title: 'Improve Readiness', body: 'Stay organized and better prepared when customers or facilities require specific credentials or documentation.', delay: 0.1 },
  { n: '04', title: 'Professional Support', body: 'Get practical assistance navigating administrative processes that can otherwise become time-consuming.', delay: 0.15 },
] as const

const READINESS_CHECKLIST = [
  'Active MC and DOT information',
  'Current commercial insurance information',
  'Business registration details',
  'Carrier and vehicle information',
  'Government-issued identification where applicable',
  'Additional state or facility-specific documentation',
] as const

const PROCESS_STEPS = [
  { n: '1', title: 'Tell Us What You Need', body: 'Let us know whether you need TWIC Card Assistance, Liquor Permit Application support, or specialized Liquor Permit Loads.', delay: 0 },
  { n: '2', title: 'Review Requirements', body: 'We help identify the relevant information, documents, and requirements for your requested service.', delay: 0.05 },
  { n: '3', title: 'Complete the Process', body: 'Get practical assistance as you work through the applicable permit, certification, or freight opportunity process.', delay: 0.1 },
  { n: '4', title: 'Explore Opportunities', body: 'Once properly prepared, explore specialized freight and transportation opportunities relevant to your business.', delay: 0.15 },
  { n: '5', title: 'Keep Moving Forward', body: 'Continue building your carrier business with the right support and resources.', delay: 0.2 },
] as const

function PermitsCertificatesPage() {
  return (
    <>
      {/* 1. HERO SECTION */}
      <section className="lg-hero lg-on-ink relative flex items-center justify-center overflow-hidden pb-20 pt-[220px]">
        <div className="lg-hero__media">
          <img src={asset('/images/service-customs.webp')} alt=""  width={1400} height={933} srcSet={`${asset('/images/service-customs-960.webp')} 960w, ${asset('/images/service-customs.webp')} 1400w`} sizes="(max-width: 900px) 100vw, 50vw" />
          <span className="lg-hero-veil" aria-hidden="true" />
        </div>
        <div className="lg-hero__crumb">
          <div className="lg-container flex items-center gap-2 text-[13px] text-white/70">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <span aria-hidden="true">›</span>
            <span className="text-white">Permits & Certificates</span>
          </div>
        </div>
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-white/5 rounded-full blur-3xl float-element" />
          <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-white/3 rounded-full blur-3xl float-element-delayed" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 glass rounded-full text-xs md:text-sm tracking-wider uppercase mb-6 reveal">
            <span className="w-2 h-2 rounded-full" style={{background: 'var(--lg-red)'}} aria-hidden="true" />
            PERMITS &amp; CERTIFICATIONS
          </div>

          <h1 className="text-4xl md:text-6xl lg:text-7xl font-bold leading-tight tracking-tight mb-6 reveal" style={{ transitionDelay: '0.1s' }}>
            Permits &amp; Certifications: <span className="text-gradient">Stay Compliant, Expand Your Opportunities</span>
          </h1>

          <p className="text-lg md:text-xl text-muted max-w-3xl mx-auto leading-relaxed mb-10 reveal" style={{ transitionDelay: '0.2s' }}>
            Navigate essential transportation permits and certifications with professional support designed for carriers, owner-operators, and trucking businesses. From TWIC Card Assistance to Liquor Permit Applications and specialized liquor freight opportunities, we help simplify the process.
          </p>

          <div className="flex flex-wrap gap-4 justify-center reveal" style={{ transitionDelay: '0.3s' }}>
            <Button to="/contact" variant="primary">Get Started</Button>
            <Button href="#services-overview" variant="secondaryDark">Explore Services</Button>
          </div>

          {/* 3 Core Services Built to Support Your Business Bar */}
          <div className="glass-strong rounded-2xl p-6 max-w-4xl mx-auto mt-14 reveal" style={{ transitionDelay: '0.4s' }}>
            <div className="text-xs font-semibold tracking-widest uppercase text-muted mb-3 flex items-center justify-center gap-2">
              {plus} 3 Core Services Built to Support Your Business
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 md:gap-8 text-sm font-medium text-white mb-3">
              {HERO_CHIPS.map((chip, i) => (
                <span key={chip.label} className="contents">
                  <span className="flex items-center gap-2">
                    <chip.icon className="w-4 h-4 text-warning" aria-hidden="true" /> {chip.label}
                  </span>
                  {i < HERO_CHIPS.length - 1 && <span className="text-white/20" aria-hidden="true">&bull;</span>}
                </span>
              ))}
            </div>
            <div className="text-xs text-muted border-t border-white/10 pt-3">
              Professional guidance &bull; Simplified processes &bull; Expanded freight opportunities
            </div>
          </div>
        </div>
      </section>

      {/* 2. CARRIER SOLUTIONS: THE PERMITS & CERTIFICATIONS THAT HELP YOU GO FURTHER */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="reveal">
              <div className={sectionLabel}>{plus} Carrier Solutions</div>
              <h2 className="text-3xl md:text-5xl font-bold mb-6 leading-tight">
                The permits and certifications that help your carrier go further.
              </h2>
              <div className="space-y-4 text-muted text-base md:text-lg leading-relaxed mb-8">
                <p>
                  Transportation businesses often need specific permits, credentials, and certifications to access specialized facilities, freight opportunities, and regulated transportation markets.
                </p>
                <p>
                  Our team provides practical support to help carriers understand and navigate these requirements, making it easier to prepare applications, complete necessary processes, and pursue new business opportunities.
                </p>
              </div>

              <div className="space-y-4 mb-8">
                {FOCUS_ROWS.map((row) => (
                  <div key={row.tag} className="glass p-4 rounded-xl flex items-start gap-4">
                    <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0 mt-1">
                      <span className="font-bold text-white text-xs">{row.tag}</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-sm mb-1">{row.title}</h3>
                      <p className="text-muted text-xs leading-relaxed">{row.body}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-4">
                <Button to="/contact" variant="primary">Get Permit Assistance</Button>
              </div>
            </div>

            {/* Maritime Port Access Badge Card */}
            <div className="glass-strong rounded-3xl p-8 md:p-10 text-center reveal">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 glass rounded-full text-xs text-muted mb-6">
                <Anchor className="w-4 h-4 text-warning" aria-hidden="true" />
                Maritime Port Access &amp; Regulated Freight
              </div>

              <div className="w-20 h-20 rounded-2xl bg-white/10 flex items-center justify-center mx-auto mb-6">
                <Award className="w-10 h-10 text-white" aria-hidden="true" />
              </div>

              <h3 className="text-2xl font-bold mb-4">Federal &amp; State Compliance Hub</h3>
              <p className="text-muted text-sm leading-relaxed mb-6">
                Operating under regulatory clearance separates average haulers from premium contracted carriers. We eliminate delays and paperwork headaches so you can accept regulated shipments without hesitation.
              </p>

              <div className="grid grid-cols-2 gap-4 text-left">
                <div className="glass p-4 rounded-xl">
                  <div className="text-white font-bold text-sm mb-1">Port Drayage</div>
                  <div className="text-xs text-muted">Ocean container and intermodal ramp clearance</div>
                </div>
                <div className="glass p-4 rounded-xl">
                  <div className="text-white font-bold text-sm mb-1">Alcohol Hauling</div>
                  <div className="text-xs text-muted">Wine, spirits, and beer multi-state permits</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. OUR SERVICES: PERMITS & CERTIFICATIONS SUPPORT SOLUTIONS */}
      <section className="py-24 relative overflow-hidden" id="services-overview">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} Our Services</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Permits and certifications support solutions.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              Designed to help carriers meet requirements and pursue specialized freight opportunities.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {SERVICE_CARDS.map((card) => (
              <div key={card.n} id={card.id} className="glass-card rounded-2xl p-8 reveal" style={{ transitionDelay: `${card.delay}s` }}>
                <div className="text-4xl font-black text-white/20 mb-4 font-display">{card.n}</div>
                <h3 className="text-xl font-bold mb-3">{card.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. CREDENTIAL SUPPORT: TWIC CARD ASSISTANCE */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="reveal">
              <div className={sectionLabel}>{plus} Credential Support</div>
              <h2 className="text-3xl md:text-5xl font-bold mb-4 leading-tight">
                TWIC Card Assistance: Access secure transportation facilities.
              </h2>
              <h3 className="text-xl text-muted font-semibold mb-4">Simplify your TWIC Card journey.</h3>
              <p className="text-muted text-base md:text-lg leading-relaxed mb-8">
                The Transportation Worker Identification Credential, commonly known as TWIC, is required for eligible individuals who need unescorted access to secure areas of maritime facilities and vessels.
              </p>

              <div className="space-y-4 mb-8">
                {TWIC_STEPS.map((step, i) => (
                  <div key={i} className="glass p-4 rounded-xl flex items-start gap-4">
                    <span className="font-mono text-sm font-bold text-white/50">{String(i + 1).padStart(2, '0')}</span>
                    <p className="text-muted text-sm">{step}</p>
                  </div>
                ))}
              </div>

              <Button to="/contact" variant="primary">Get TWIC Assistance</Button>
            </div>

            <div className="glass-strong rounded-3xl p-8 md:p-10 reveal">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 glass rounded-full text-xs text-muted mb-6">
                <Info className="w-4 h-4 text-warning" aria-hidden="true" />
                {plus} Important Credential Notice
              </div>
              <h3 className="text-2xl font-bold mb-4">Federal Regulatory Compliance</h3>
              <p className="text-muted text-sm leading-relaxed mb-6">
                TWIC requirements may apply to certain workers who require access to secure maritime facilities. Eligibility and approval are determined by the applicable federal agency.
              </p>

              <div className="border-t border-white/10 pt-6">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 glass rounded-full text-xs text-muted mb-4">
                  <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
                  Secure Maritime Facilities &amp; Port Access
                </div>
                <p className="text-muted text-xs leading-relaxed">
                  Our team assists drivers with document preparation, TSA enrollment center appointment coordination, and status monitoring to avoid credential denials and unescorted access penalties.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. PERMIT APPLICATION: NAVIGATE LIQUOR PERMIT REQUIREMENTS */}
      <section className="py-24 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} Permit Application</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Navigate liquor permit requirements with greater confidence.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              Structured guidance for carriers entering regulated alcohol-related transportation markets.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {LIQUOR_APP_CARDS.map((card) => (
              <div key={card.n} className="glass-card rounded-2xl p-8 reveal" style={{ transitionDelay: `${card.delay}s` }}>
                <div className="text-3xl font-black text-white/20 mb-3 font-display">{card.n}</div>
                <h3 className="text-lg font-bold mb-2">{card.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. SPECIALIZED LOADS: LIQUOR PERMIT LOADS */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="reveal">
              <div className={sectionLabel}>{plus} Specialized Loads</div>
              <h2 className="text-3xl md:text-5xl font-bold mb-4 leading-tight">
                Liquor Permit Loads: Expand your freight opportunities.
              </h2>
              <h3 className="text-xl text-muted font-semibold mb-4">Find opportunities that match your carrier capabilities.</h3>
              <p className="text-muted text-base md:text-lg leading-relaxed mb-8">
                Specialized freight can create new opportunities for qualified carriers. Our liquor permit load service helps carriers explore available freight opportunities that may require the appropriate permits, credentials, or compliance requirements.
              </p>

              <div className="space-y-4 mb-8">
                {LIQUOR_LOAD_STEPS.map((step, i) => (
                  <div key={i} className="glass p-4 rounded-xl flex items-start gap-4">
                    <span className="font-mono text-sm font-bold text-white/50">{String(i + 1).padStart(2, '0')}</span>
                    <p className="text-muted text-sm">{step}</p>
                  </div>
                ))}
              </div>

              <Button to="/contact" variant="primary">View Liquor Permit Loads</Button>
            </div>

            <div className="glass-strong rounded-3xl p-8 md:p-10 text-center reveal">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 glass rounded-full text-xs text-muted mb-6">
                <Wine className="w-4 h-4 text-warning" aria-hidden="true" />
                Regulated Beverage Hauling
              </div>

              <div className="w-20 h-20 rounded-2xl bg-white/10 flex items-center justify-center mx-auto mb-6">
                <Truck className="w-10 h-10 text-white" aria-hidden="true" />
              </div>

              <h3 className="text-2xl font-bold mb-3">High-Yield Regional &amp; OTR Corridors</h3>
              <p className="text-muted text-sm leading-relaxed mb-6">
                Alcohol and regulated beverage loads consistently pay above standard dry freight spot rates. We help you qualify, obtain your state wholesale transit permits, and access vetted loads.
              </p>

              <div className="glass p-4 rounded-xl text-left">
                <div className="text-white font-bold text-sm mb-1">State Liquor Authorities (ABC / TTB)</div>
                <div className="text-xs text-muted">Strict adherence to reporting, manifesting, and direct carrier transit permits across destination states.</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. WHY IT MATTERS: CREDENTIALS OPEN DOORS */}
      <section className="py-24 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} Why It Matters</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">The right credentials open doors to new opportunities.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              The right credentials can open doors to new transportation opportunities and higher-value freight markets.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {WHY_CARDS.map((card) => (
              <div key={card.n} className="glass-card rounded-2xl p-6 reveal" style={{ transitionDelay: `${card.delay}s` }}>
                <div className="text-3xl font-black text-white/20 mb-3 font-display">{card.n}</div>
                <h3 className="text-lg font-bold mb-2">{card.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. DOCUMENT READINESS & REQUIREMENTS MAY VARY */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-start">
            {/* Document Readiness */}
            <div className="reveal">
              <div className={sectionLabel}>{plus} Document Readiness</div>
              <h2 className="text-3xl md:text-4xl font-bold mb-4">Start with the right information.</h2>
              <p className="text-muted text-base leading-relaxed mb-6">
                Requirements vary depending on the permit, certification, state, facility, and type of transportation activity. Having your carrier information organized can help simplify the process.
              </p>

              <ul className="space-y-3 mb-8">
                {READINESS_CHECKLIST.map((item) => (
                  <li key={item} className="flex items-center gap-3 text-white text-sm">
                    <span className="w-5 h-5 rounded-full bg-success/20 text-success flex items-center justify-center text-xs" aria-hidden="true">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <Button to="/contact" variant="primary">Check Your Requirements</Button>
            </div>

            {/* Requirements May Vary Panels */}
            <div className="space-y-6 reveal" style={{ transitionDelay: '0.1s' }}>
              <div className="glass-strong rounded-3xl p-8">
                <div className={sectionLabel}>{plus} Requirements May Vary</div>
                <p className="text-muted text-sm leading-relaxed mb-6">
                  Permit and certification requirements can vary based on the state, jurisdiction, facility, cargo, and type of transportation service. Our team can help you identify the appropriate next steps.
                </p>

                <div className="space-y-4">
                  <div className="glass p-5 rounded-2xl">
                    <h3 className="font-bold text-white text-base mb-1.5 flex items-center gap-2">
                      <Anchor className="w-4 h-4 text-warning" aria-hidden="true" /> Port &amp; Maritime Access
                    </h3>
                    <p className="text-muted text-xs leading-relaxed">
                      Unescorted access to maritime facilities and terminals requires active TWIC credentials approved by federal agencies.
                    </p>
                  </div>

                  <div className="glass p-5 rounded-2xl">
                    <h3 className="font-bold text-white text-base mb-1.5 flex items-center gap-2">
                      <Wine className="w-4 h-4 text-warning" aria-hidden="true" /> State Liquor Authorities
                    </h3>
                    <p className="text-muted text-xs leading-relaxed">
                      Each state maintains specific carrier permits and reporting requirements for transporting alcoholic beverages across jurisdictions.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 9. HOW IT WORKS: 5 CLEAR STEPS */}
      <section className="py-24 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} How It Works</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">A simple process to get the support you need.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              Five clear steps to prepare your credentials, permits, and specialized load access.
            </p>
          </div>

          <div className="grid md:grid-cols-5 gap-6">
            {PROCESS_STEPS.map((step) => (
              <div key={step.n} className="glass-card rounded-2xl p-6 text-center reveal" style={{ transitionDelay: `${step.delay}s` }}>
                <div className="w-12 h-12 rounded-full bg-white text-ink font-black text-lg flex items-center justify-center mx-auto mb-4 font-display">
                  {step.n}
                </div>
                <h3 className="font-bold mb-2 text-base">{step.title}</h3>
                <p className="text-muted text-xs leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 10. GET STARTED CTA */}
      <section className="py-24 relative" id="get-started">
        <div className="max-w-4xl mx-auto px-6">
          <div className="glass-strong rounded-3xl p-8 md:p-14 text-center reveal">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 glass rounded-full text-xs text-muted mb-4">
              {plus} Get Started
            </div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Ready to expand your carrier opportunities?</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto mb-10">
              Whether you need TWIC Card Assistance, support with a Liquor Permit Application, or want to explore Liquor Permit Loads, our team is here to help you take the next step.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button to="/contact" variant="primary">Contact Us Today</Button>
              <Button href={telHref(COMPANY_PHONE_PRIMARY)} variant="secondaryDark">Call {COMPANY_PHONE_PRIMARY}</Button>
            </div>
          </div>
        </div>
      </section>

      {/* Direct Contact Banner */}
      <section className="py-16 relative border-t border-white/10">
        <div className="max-w-7xl mx-auto px-6">
          <div className="glass-card rounded-2xl p-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <h3 className="text-2xl font-bold mb-2">Need urgent permit assistance or TWIC port access?</h3>
              <p className="text-muted text-sm">{COMPANY_ADDRESS} &bull; Contact our {cityState()} compliance desk directly.</p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <a href={telHref(COMPANY_PHONE_PRIMARY)} className="px-6 py-3 bg-white text-ink font-semibold rounded-full hover:bg-surface-pale transition-colors inline-flex items-center gap-2 text-sm">
                <Phone className="w-4 h-4" aria-hidden="true" /> {COMPANY_PHONE_PRIMARY}
              </a>
              <a href={telHref(COMPANY_PHONES[1])} className="px-6 py-3 glass rounded-full hover:bg-white/20 transition-colors inline-flex items-center gap-2 text-sm">
                <Phone className="w-4 h-4" aria-hidden="true" /> {COMPANY_PHONES[1]}
              </a>
              
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

/** Page head: title, canonical, OG/Twitter and structured data, all
 *  serialised into the prerendered HTML by src/entry-server.tsx. */
export default function PermitsCertificates() {
  return (
    <>
      <Seo
        title={"Permits & Certificates"}
        description={"TWIC card assistance, liquor and tobacco permits and operating authority help so carriers can take high-paying port, beverage and specialty loads."}
        path="/permits-certificates"
        breadcrumbs={[{ name: 'Home', path: '/' }, { name: 'Permits & Certificates', path: '/permits-certificates' }]}
      />
      <PermitsCertificatesPage />
    </>
  )
}
