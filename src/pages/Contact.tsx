import {
  Clock,
  Info,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { ContactMessageForm } from '@/components/site/QuoteForm'
import { Button } from '@/components/site/Button'
import {
  COMPANY_ADDRESS,
  COMPANY_EMAIL,
  COMPANY_PHONES,
  addressLine1,
  cityLine,
  cityState,
  mapsEmbedUrl,
  mapsSearchUrl,
  telHref,
} from '@/config/company'
import { Link } from 'react-router-dom'
import { asset } from '@/components/site/ui'
import { Seo } from '@/lib/seo'

const WHY_CARDS = [
  {
    icon: Clock,
    title: 'Rapid Response',
    body: 'Our dispatch desk and carrier support team reply in real time, keeping your wheels rolling and profits high.',
    delay: 0,
  },
  {
    icon: Users,
    title: 'Dedicated Dispatchers',
    body: 'Direct one-on-one communication with your dedicated account manager who understands your preferred routes.',
    delay: 0.1,
  },
  {
    icon: ShieldCheck,
    title: 'Complete Compliance',
    body: 'From insurance policies to state permits and alcohol hauling licenses, we ensure you operate 100% compliant.',
    delay: 0.2,
  },
] as const

function ContactPage() {
  return (
    <>
      {/* Hero Section */}
      <section className="lg-hero lg-on-ink relative flex items-center justify-center overflow-hidden pb-20 pt-[220px]">
        <div className="lg-hero__media">
          <img src={asset('/images/service-lastmile.webp')} alt=""  width={1200} height={800} />
          <span className="lg-hero-veil" aria-hidden="true" />
        </div>
        <div className="lg-hero__crumb">
          <div className="lg-container flex items-center gap-2 text-[13px] text-white/70">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <span aria-hidden="true">›</span>
            <span className="text-white">Contact</span>
          </div>
        </div>
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div className="absolute top-1/4 right-1/4 w-96 h-96 bg-white/5 rounded-full blur-3xl float-element" />
          <div className="absolute bottom-1/4 left-1/4 w-64 h-64 bg-white/3 rounded-full blur-3xl float-element-delayed" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 glass rounded-full text-sm mb-6 reveal">
            <span className="w-2 h-2 rounded-full" style={{background: 'var(--lg-red)'}} aria-hidden="true" />
            24/7 Freight &amp; Carrier Support
          </div>

          <h1 className="text-4xl md:text-6xl lg:text-7xl font-bold leading-tight tracking-tight mb-6 reveal">
            Get In Touch <span className="text-gradient">With Our Team</span>
          </h1>

          <p className="text-lg md:text-xl text-muted max-w-3xl mx-auto leading-relaxed reveal">
            Have questions regarding freight rates, carrier onboarding, commercial insurance solutions, or permit applications? Our {cityState()}-based dispatch and support team is here to assist you 24/7.
          </p>
        </div>
      </section>

      {/* Contact Info + Form Section */}
      <section id="contact-form-section" className="py-16 relative">
        <div className="max-w-6xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-8 items-start">
            {/* Left: Contact Information & Headquarter Card */}
            <div className="space-y-6">
              <div className="glass-card rounded-3xl p-8 reveal">
                <div className="flex items-center gap-3 mb-8">
                  <div className="w-10 h-10 rounded-xl glass flex items-center justify-center">
                    <Info className="w-5 h-5 text-white" aria-hidden="true" />
                  </div>
                  <h2 className="text-2xl font-bold">Contact Information</h2>
                </div>

                <div className="space-y-6">
                  {/* Address */}
                  <div className="flex items-start gap-4 group">
                    <div className="w-12 h-12 rounded-xl glass flex items-center justify-center group-hover:bg-white/20 transition-all flex-shrink-0">
                      <MapPin className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-bold text-white text-base">Corporate Headquarters</p>
                      <p className="text-muted text-sm mt-1 leading-relaxed">
                        {addressLine1()}<br />
                        {cityLine()}
                      </p>
                    </div>
                  </div>

                  {/* Emails — only when at least one desk address is configured */}
                  {COMPANY_EMAIL && (
                  <div className="flex items-start gap-4 group">
                    <div className="w-12 h-12 rounded-xl glass flex items-center justify-center group-hover:bg-white/20 transition-all flex-shrink-0">
                      <Mail className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-bold text-white text-base">Email Desks</p>
                      <div className="space-y-1 mt-1 text-sm">
                        <div>
                          <span className="text-body text-xs uppercase tracking-wider block">Carrier Onboarding &amp; Support:</span>
                          <a href={`mailto:${COMPANY_EMAIL}`} className="inline-flex min-h-11 items-center break-all text-muted transition-colors hover:text-white">{COMPANY_EMAIL}</a>
                        </div>
                      </div>
                    </div>
                  </div>
                  )}

                  {/* Phone Numbers */}
                  <div className="flex items-start gap-4 group">
                    <div className="w-12 h-12 rounded-xl glass flex items-center justify-center group-hover:bg-white/20 transition-all flex-shrink-0">
                      <Phone className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-bold text-white text-base">Direct Phone Lines</p>
                      <div className="flex flex-col gap-1 mt-1 text-sm">
                        {COMPANY_PHONES.map((number, index) => (
                          <a
                            key={number}
                            href={telHref(number)}
                            className="text-muted hover:text-white transition-colors font-semibold flex min-h-11 items-center gap-2"
                          >
                            <span>{number}</span>
                            {index === 0 && <span className="text-xs text-body font-normal">(Primary Desk)</span>}
                            {index === 1 && <span className="text-xs text-body font-normal">(Secondary / Dispatch)</span>}
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Hours of Operation */}
                  <div className="flex items-start gap-4 group border-t border-white/10 pt-6">
                    <div className="w-12 h-12 rounded-xl glass flex items-center justify-center group-hover:bg-white/20 transition-all flex-shrink-0">
                      <Clock className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-bold text-white text-base">Operations Schedule</p>
                      <p className="text-muted text-sm mt-1">
                        Dispatch &amp; Driver Support: 24/7/365<br />
                        Administration &amp; Onboarding: Mon - Fri, 8:00 AM - 6:00 PM CST
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Map — always built from COMPANY_ADDRESS in company.ts */}
              <div className="overflow-hidden rounded-3xl border border-line bg-surface p-2 reveal" style={{ transitionDelay: '0.15s' }}>
                <iframe
                  title={COMPANY_ADDRESS}
                  src={mapsEmbedUrl()}
                  width="100%"
                  height="240"
                  className="block w-full rounded-[1.1rem]"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
                <div className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-[13px] font-semibold text-ink">{COMPANY_ADDRESS}</span>
                  <Button href={mapsSearchUrl()} newTab variant="secondary" size="sm">
                    Open in Maps
                  </Button>
                </div>
              </div>
            </div>

            {/* Right: Contact Form */}
            <div className="glass-card rounded-3xl p-8 md:p-10 reveal" style={{ transitionDelay: '0.2s' }}>
              <h2 className="text-2xl font-bold mb-2 flex items-center gap-2">
                <MessageSquare className="w-6 h-6 text-white" aria-hidden="true" /> Send Us a Message
              </h2>
              <p className="text-muted text-sm mb-8">
                Leave your message below and a representative will get back to you promptly.
              </p>
              <ContactMessageForm />
            </div>
          </div>
        </div>
      </section>

      {/* Why Choose Us */}
      <section className="py-24 relative overflow-hidden bg-white/[0.02]">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <div className="reveal mb-12">
            <span className="text-sm font-medium tracking-widest uppercase text-muted block mb-2">Why Partner With Us</span>
            <h2 className="text-3xl md:text-5xl font-bold">Dedicated To Driver &amp; Carrier Success</h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {WHY_CARDS.map((card) => (
              <div key={card.title} className="glass-card rounded-2xl p-8 text-center group reveal" style={{ transitionDelay: `${card.delay}s` }}>
                <div className="w-16 h-16 rounded-full glass flex items-center justify-center mx-auto mb-4 pulse-glow">
                  <card.icon className="w-8 h-8 text-white" aria-hidden="true" />
                </div>
                <h3 className="text-xl font-bold mb-2">{card.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

/** Page head: title, canonical, OG/Twitter and structured data, all
 *  serialised into the prerendered HTML by src/entry-server.tsx. */
export default function Contact() {
  return (
    <>
      <Seo
        title={"Contact Us"}
        description={`Talk to a dispatcher. Quote requests, carrier setup, claims and document upload — fast replies.`}
        path="/contact"
        breadcrumbs={[{ name: 'Home', path: '/' }, { name: 'Contact', path: '/contact' }]}
      />
      <ContactPage />
    </>
  )
}
