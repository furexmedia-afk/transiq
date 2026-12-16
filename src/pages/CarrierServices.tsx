import { asset } from '@/components/site/ui'
import { COMPANY_ADDRESS, COMPANY_PHONE_PRIMARY, COMPANY_PHONES, cityState, telHref } from '@/config/company'
import { Button } from '@/components/site/Button'
import { Link } from 'react-router-dom'
import {
  Award,
  Briefcase,
  Check,
  ChevronDown,
  CircleCheck,
  DollarSign,
  FileText,
  FolderCheck,
  Phone,
  Shield,
  Truck,
  Users,
} from 'lucide-react'
import { Seo } from '@/lib/seo'

const HERO_CHIPS = ['MC Authority Setup', 'USDOT Registration', 'BOC-3 Coordination', 'UCR Registration', 'Compliance Support']

const FOUNDATION_CHECKLIST = [
  'Business registration support',
  'Operating authority assistance',
  'Federal and state registration support',
  'Compliance-focused assistance',
  'Financial and factoring registration support',
]

const ADMIN_ROWS = [
  {
    icon: FileText,
    title: 'Fast Document Processing',
    body: 'Expedited filing for USDOT, MC numbers, and BOC-3 legal process agents.',
  },
  {
    icon: DollarSign,
    title: 'Streamlined Cash Flow',
    body: 'Direct integration with top freight factoring providers for 24-hour settlements.',
  },
  {
    icon: Truck,
    title: `Dedicated ${cityState()} Carrier Desk`,
    body: 'Direct contact with experienced operational coordinators whenever you need help.',
  },
] as const

const SERVICE_CARDS = [
  { n: '01', title: 'Factoring Registration', body: 'Get connected with factoring solutions that can help improve cash flow and provide faster access to funds from eligible freight invoices.', delay: 0 },
  { n: '02', title: 'MC Authority Setup', body: 'Assistance with the MC authority setup process so your trucking business can take the necessary steps toward operating as an authorized motor carrier.', delay: 0.05 },
  { n: '03', title: 'USDOT Registration', body: 'Support with USDOT registration requirements and the information needed to establish your carrier profile with the appropriate authorities.', delay: 0.1 },
  { n: '04', title: 'BOC-3 Coordination', body: 'Coordinate the BOC-3 filing process with a process agent to help satisfy the applicable federal filing requirement for your operating authority.', delay: 0.15 },
  { n: '05', title: 'UCR Registration', body: 'Assistance with UCR registration so carriers can complete the required registration process based on their applicable operating status.', delay: 0.2 },
  { n: '06', title: 'Compliance Assistance', body: 'Get practical support navigating important carrier compliance requirements and staying organized with essential documentation and registration obligations.', delay: 0.25 },
] as const

const AUDIENCE_CARDS = [
  { n: '01', title: 'New Owner Operators', body: 'Get help navigating the initial registration and setup requirements involved in launching your trucking business.', delay: 0 },
  { n: '02', title: 'Growing Carriers', body: 'Strengthen your operations with administrative, registration, and financial support as your carrier business expands.', delay: 0.05 },
  { n: '03', title: 'Established Fleets', body: 'Simplify ongoing administrative responsibilities and receive support with essential carrier registrations and compliance needs.', delay: 0.1 },
  { n: '04', title: 'New Authorities', body: 'Get organized with key authority-related services and registration support as you prepare to begin operating.', delay: 0.15 },
] as const

const WHY_CARDS = [
  { icon: CircleCheck, title: 'Simplified Process', body: 'We help simplify complex administrative processes so you can focus more time on your trucks, drivers, and customers.', delay: 0 },
  { icon: Users, title: 'Carrier-Focused Support', body: 'Our services are structured around the real administrative needs of owner-operators, new authorities, and established carriers.', delay: 0.05 },
  { icon: FolderCheck, title: 'Organized Documentation', body: 'Keep your important registration and compliance processes organized with dedicated support throughout the process.', delay: 0.1 },
  { icon: Briefcase, title: 'Business Ready', body: 'Build a stronger operational foundation with the essential services needed to move your trucking business forward.', delay: 0.15 },
] as const

const PROCESS_STEPS = [
  { n: '1', title: 'Tell Us What You Need', body: 'Share your business details and let us know which carrier services you require.', delay: 0 },
  { n: '2', title: 'Review Requirements', body: 'Our team reviews your requested services and identifies the necessary steps.', delay: 0.05 },
  { n: '3', title: 'Complete Your Service', body: 'We assist with the applicable registrations, coordination, and documentation.', delay: 0.1 },
  { n: '4', title: 'Move With Confidence', body: 'Get your carrier administration organized and focus on growing your operation.', delay: 0.15 },
  { n: '5', title: 'Ongoing Support', body: 'Continue working with a team that understands the administrative needs of carriers.', delay: 0.2 },
] as const

const sectionLabel =
  'inline-flex items-center gap-2 text-xs font-semibold tracking-widest uppercase text-muted mb-3'
const plus = <span className="text-white">+</span>

function CarrierServicesPage() {
  return (
    <>
      {/* 1. BANNER — charcoal 70%→30% veil, white copy, red-dot eyebrow */}
      <section className="lg-hero lg-on-ink lg-banner relative overflow-hidden">
        <div className="lg-banner__media">
          <img src={asset('/images/service-road.webp')} alt=""  width={736} height={552} />
          <span className="lg-banner__veil" aria-hidden="true" />
        </div>

        <div className="relative z-10 lg-container">
          <nav aria-label="Breadcrumb" className="lg-banner__crumb flex items-center gap-2 text-[13px]">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <span aria-hidden="true">›</span>
            <span className="is-current">Carrier Services</span>
          </nav>

          <div className="lg-banner__inner max-w-3xl">
            <span className="lg-banner__eyebrow">Carrier Services</span>

            <h1 className="lg-h1 mt-5 text-white">
              Carrier Services: The Support You Need to Start, Manage, and Grow
            </h1>

            <p className="lg-lead mt-6">
              From registration and authority setup to factoring and compliance support, our team helps carriers
              handle the essential administrative requirements of running a successful trucking operation.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Button href="#onboard" variant="primary">Get Started</Button>
              <Button href="#services-list" variant="secondaryDark" icon={<ChevronDown size={16} strokeWidth={2.4} />}>
                Explore Services
              </Button>
            </div>
          </div>
        </div>

        <div className="relative z-10 lg-container pb-14">
          <div className="lg-banner__card">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-white/80">
              One partner for essential carrier services
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-[14px] font-medium text-white">
              {HERO_CHIPS.map((chip) => (
                <span key={chip} className="inline-flex items-center gap-2">
                  <Check className="h-4 w-4 text-success" aria-hidden="true" /> {chip}
                </span>
              ))}
            </div>
            <div className="mt-4 border-t border-white/15 pt-4 text-[13px] text-white/70">
              Simple process &bull; Professional support &bull; Carrier-focused solutions
            </div>
          </div>
        </div>
      </section>

      {/* 2. CARRIER SUPPORT: BUILD ON A STRONG FOUNDATION */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="reveal">
              <div className={sectionLabel}>{plus} Carrier Support</div>
              <h2 className="text-3xl md:text-5xl font-bold mb-6 leading-tight">
                Build your trucking business on a strong foundation.
              </h2>
              <div className="space-y-4 text-muted text-base md:text-lg leading-relaxed mb-8">
                <p>
                  Starting and operating a trucking company involves more than putting a truck on the road. Carriers must manage registrations, operating authority, federal requirements, financial processes, and ongoing compliance obligations.
                </p>
                <p>
                  Our carrier services are designed to simplify these essential processes, helping owner-operators and trucking companies move forward with greater confidence and less administrative stress.
                </p>
              </div>

              <ul className="space-y-3.5 mb-8">
                {FOUNDATION_CHECKLIST.map((item) => (
                  <li key={item} className="flex items-center gap-3 text-white text-base">
                    <span className="w-5 h-5 rounded-full bg-success/20 text-success flex items-center justify-center text-xs" aria-hidden="true">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="flex items-center gap-4">
                <Button to="/contact" variant="primary">Talk to Our Team</Button>
              </div>
            </div>

            {/* Commercial Operations Card */}
            <div className="glass-strong rounded-3xl p-8 md:p-10 reveal">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 glass rounded-full text-xs text-muted mb-6">
                <Shield className="w-4 h-4 text-success" aria-hidden="true" />
                Commercial Carrier Operations
              </div>

              <h3 className="text-2xl font-bold mb-4">Dedicated Carrier Administration</h3>
              <p className="text-muted text-sm leading-relaxed mb-6">
                We take care of the paperwork, authority filings, and financial setups so your fleet stays road-ready, compliant, and focused on driving revenue.
              </p>

              <div className="space-y-4">
                {ADMIN_ROWS.map((row) => (
                  <div key={row.title} className="glass p-4 rounded-xl flex items-start gap-4">
                    <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0 mt-1">
                      <row.icon className="w-5 h-5 text-white" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-sm mb-1">{row.title}</h3>
                      <p className="text-muted text-xs">{row.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. OUR SERVICES: ESSENTIAL CARRIER SERVICES EVERYTHING YOU NEED */}
      <section className="py-24 relative overflow-hidden" id="services-list">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} Our Services</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Essential carrier services everything you need.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              Everything you need to establish and support your trucking operation.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {SERVICE_CARDS.map((card) => (
              <div key={card.n} className="glass-card rounded-2xl p-8 reveal" style={{ transitionDelay: `${card.delay}s` }}>
                <div className="text-4xl font-black text-white/20 mb-4 font-display">{card.n}</div>
                <h3 className="text-xl font-bold mb-3">{card.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. WHO WE HELP: CARRIER SOLUTIONS BUILT FOR EVERY STAGE */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} Who We Help</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Carrier solutions built for every stage.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              Carrier solutions built for businesses at every stage of the journey.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {AUDIENCE_CARDS.map((card) => (
              <div key={card.n} className="glass-card rounded-2xl p-6 reveal" style={{ transitionDelay: `${card.delay}s` }}>
                <div className="text-3xl font-black text-white/20 mb-3 font-display">{card.n}</div>
                <h3 className="text-lg font-bold mb-2">{card.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. WHY CHOOSE US: LESS PAPERWORK. MORE FOCUS ON YOUR TRUCKING BUSINESS */}
      <section className="py-24 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} Why Choose Us</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Less paperwork. More focus on your trucking business.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              We help simplify complex administrative processes so you can focus more time on your trucks, drivers, and customers.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
            {WHY_CARDS.map((card) => (
              <div key={card.title} className="glass-card rounded-2xl p-6 reveal" style={{ transitionDelay: `${card.delay}s` }}>
                <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center mb-4">
                  <card.icon className="w-6 h-6 text-white" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-bold mb-2">{card.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>

          <div className="text-center reveal">
            <div className="inline-flex items-center gap-2 px-4 py-2 glass rounded-full text-xs text-muted">
              <Award className="w-4 h-4 text-success" aria-hidden="true" />
              Carrier Compliance &amp; Administrative Review
            </div>
          </div>
        </div>
      </section>

      {/* 6. STRAIGHTFORWARD PROCESS: 5 SIMPLE STEPS */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]" id="factoring">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16 reveal">
            <div className={sectionLabel}>{plus} Straightforward Process</div>
            <h2 className="text-3xl md:text-5xl font-bold mb-4">A straightforward process designed around your carrier needs.</h2>
            <p className="text-muted text-base md:text-lg max-w-2xl mx-auto">
              Five simple steps to get your authority, compliance, and administration moving in the right direction.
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

      {/* 7. CARRIER SUPPORT YOU CAN COUNT ON & GET STARTED SECTION */}
      <section className="py-24 relative" id="onboard">
        <div className="max-w-4xl mx-auto px-6">
          <div className="glass-strong rounded-3xl p-8 md:p-14 text-center reveal">
            <div className={sectionLabel}>{plus} Carrier Support You Can Count On</div>
            <p className="text-muted text-sm max-w-xl mx-auto mb-6">
              From your first registration to ongoing compliance needs, our goal is to make essential carrier services easier to manage.
            </p>

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 glass rounded-full text-xs text-muted mb-4">
              {plus} Get Started
            </div>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">Ready to simplify your carrier operations?</h2>
            <p className="text-muted text-sm max-w-xl mx-auto mb-10 leading-relaxed">
              Whether you're launching a new trucking company, applying for operating authority, completing required registrations, or looking for compliance support, our team is here to help you take the next step.
            </p>

            <div className="flex flex-wrap gap-4 justify-center">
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
              <h3 className="text-2xl font-bold mb-2">Speak directly with our {cityState()} carrier team</h3>
              <p className="text-muted text-sm">{COMPANY_ADDRESS} &bull; Available 24/7 for driver and fleet support.</p>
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
export default function CarrierServices() {
  return (
    <>
      <Seo
        title={"Carrier Services & Dedicated Lanes"}
        description={"Dedicated lanes, 53' dry van and reefer trailer rentals, factoring and quick pay, dispatch support and rented trailer programs for owner-operators."}
        path="/carrier-services"
        breadcrumbs={[{ name: 'Home', path: '/' }, { name: 'Carrier Services', path: '/carrier-services' }]}
      />
      <CarrierServicesPage />
    </>
  )
}
