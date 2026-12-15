import { Button } from '@/components/site/Button'
import { useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react'
import { ConsentNote } from '@/components/site/ConsentNote'
import { EMAIL_RE, HONEYPOT_FIELD, isPhone, looksLikeBot, phoneDigits, submitContactMessage, submitQuoteRequest } from '@/lib/forms'
import { trackEvent } from '@/lib/analytics'
import { COMPANY_PHONE_PRIMARY, FORM_PHONE_PLACEHOLDER } from '@/config/company'

const inputClasses =
  'w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:border-white/40 focus:outline-none focus:bg-white/10 transition-all placeholder-body text-white'
const selectClasses =
  'w-full px-4 py-3 bg-ink border border-white/10 rounded-xl focus:border-white/40 focus:outline-none text-white'
const labelClasses = 'text-sm font-medium text-muted'

/** Invisible to people, filled by naive bots. Off-canvas rather than
 *  display:none (some bots skip hidden fields), never focusable or announced. */
function Honeypot() {
  return (
    <input
      type="text"
      name={HONEYPOT_FIELD}
      tabIndex={-1}
      autoComplete="off"
      aria-hidden="true"
      defaultValue=""
      style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
    />
  )
}

/** Inline validation / send error. `onRed` flips it to a white card with red
 *  ink so it stays readable on the red quote card (never red-on-red). */
function FormError({ message, onRed = false }: { message: string | null; onRed?: boolean }) {
  if (!message) return null
  return (
    <p
      role="alert"
      className={
        onRed
          ? 'lg-quote-error flex items-start gap-2 rounded-xl border border-white/70 bg-white px-4 py-3 text-[13px] font-semibold leading-5 shadow-sm'
          : 'flex items-start gap-2 rounded-xl border border-brand/50 bg-brand/10 px-4 py-3 text-[13px] font-semibold leading-5 text-brand'
      }
    >
      <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
      {message}
    </p>
  )
}

const DEFAULT_SUBJECTS = [
  { value: 'Carrier Services', label: 'Carrier Services & Dedicated Lanes' },
  { value: 'Insurance Solutions', label: 'Commercial Truck Insurance' },
  { value: 'Permits & Certificates', label: 'Permits, TWIC & Liquor Authorizations' },
  { value: 'Rented Trailer Program', label: 'Rented Trailer Program' },
  { value: 'Other Support', label: 'General Inquiries' },
] as const

/** Home page — "Request a Free Consultation / Quote" form. */
export function HomeQuoteForm() {
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (sending || sent) return
    const form = event.currentTarget
    setError(null)

    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const email = String(data.get('email') ?? '').trim()
    const phone = String(data.get('phone') ?? '').trim()
    const subject = String(data.get('subject') ?? 'Carrier Services')
    const message = String(data.get('message') ?? '').trim()

    if (name.length < 2) return setError('Please enter your full name.')
    if (!EMAIL_RE.test(email)) return setError('Please enter a valid email address, e.g. john@company.com.')
    if (!isPhone(phone)) return setError('Please enter a phone number with area code — 10 digits.')
    if (message.length < 10) return setError('Please tell us a little more about your trucking needs (10+ characters).')
    if (looksLikeBot(form)) {
      setSent(true) // pretend success, send nothing
      return
    }

    setSending(true)
    const result = await submitQuoteRequest({ name, email, phone: phoneDigits(phone), service: subject, message }, '')
    setSending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    trackEvent('quote_submit', { form: 'home_quote', subject })
    setSent(true)
    form.reset()
  }

  return (
    <form id="quote-form" className="relative space-y-6" onSubmit={handleSubmit} noValidate>
      <Honeypot />
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label htmlFor="qf-name" className={labelClasses}>Full Name *</label>
          <input id="qf-name" name="name" type="text" required className={inputClasses} placeholder="John Doe" autoComplete="name" />
        </div>
        <div className="space-y-2">
          <label htmlFor="qf-email" className={labelClasses}>Email Address *</label>
          <input id="qf-email" name="email" type="email" required className={inputClasses} placeholder="john@example.com" autoComplete="email" />
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label htmlFor="qf-phone" className={labelClasses}>Phone Number *</label>
          <input id="qf-phone" name="phone" type="tel" required className={inputClasses} placeholder={FORM_PHONE_PLACEHOLDER} autoComplete="tel" />
        </div>
        <div className="space-y-2">
          <label htmlFor="qf-subject" className={labelClasses}>Service of Interest</label>
          <select id="qf-subject" name="subject" className={selectClasses} defaultValue="Carrier Services">
            {DEFAULT_SUBJECTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-2">
        <label htmlFor="qf-message" className={labelClasses}>Tell Us About Your Trucking Needs</label>
        <textarea id="qf-message" name="message" rows={4} required className={`${inputClasses} resize-none`} placeholder="Provide your USDOT / MC number (if applicable) and equipment type..." />
      </div>

      <FormError message={error} onRed />

      {sent ? (
        <div
          role="status"
          aria-live="polite"
          className="lg-quote-success flex items-start gap-3 rounded-xl bg-white px-5 py-4 text-left shadow-sm"
        >
          <CheckCircle2 className="lg-quote-success__icon mt-0.5 h-5 w-5 flex-none" aria-hidden="true" />
          <div>
            <p className="lg-quote-success__title text-sm font-bold">
              Thanks! We&rsquo;ll get back to you within 24 hours.
            </p>
            <p className="lg-quote-success__note mt-1 text-[13px] leading-5">
              A confirmation is on its way to your inbox. Need us sooner? Call {COMPANY_PHONE_PRIMARY}.
            </p>
          </div>
        </div>
      ) : (
        <Button
          type="submit"
          variant="inverse"
          block
          disabled={sending}
          aria-busy={sending || undefined}
          className="w-full justify-center"
          icon={
            sending ? (
              <Loader2 size={16} strokeWidth={2.4} className="animate-spin" aria-hidden="true" />
            ) : (
              <Send size={16} strokeWidth={2.4} aria-hidden="true" />
            )
          }
        >
          {sending ? 'Sending…' : 'Submit Request'}
        </Button>
      )}
      <ConsentNote className="-mt-2 text-center" />
    </form>
  )
}

const contactInput =
  'input-tilt w-full bg-ink/40 border border-white/20 rounded-xl px-5 py-3.5 text-white placeholder-body focus:outline-none focus:border-white/60 transition-all text-sm'
const contactLabel =
  'block text-xs font-semibold uppercase tracking-wider text-muted mb-2'

const CONTACT_SUBJECTS = [
  { value: 'Carrier Onboarding', label: 'Carrier Onboarding & Dispatch' },
  { value: 'Insurance Solutions', label: 'Trucking Insurance Solutions' },
  { value: 'Permits & Certificates', label: 'Permits & TWIC Certificates' },
  { value: 'Rented Trailer Program', label: 'Rented Trailer Program' },
  { value: 'Billing & Accounting', label: 'Billing & Payment Inquiries' },
  { value: 'Other', label: 'Other / General Question' },
] as const

/** Contact page — "Send Us a Message" form. */
export function ContactMessageForm() {
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (sending || sent) return
    const form = event.currentTarget
    setError(null)

    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const email = String(data.get('email') ?? '').trim()
    const phone = String(data.get('phone') ?? '').trim()
    const subject = String(data.get('subject') ?? 'Other Support')
    const message = String(data.get('message') ?? '').trim()

    if (name.length < 2) return setError('Please enter your full name.')
    if (!EMAIL_RE.test(email)) return setError('Please enter a valid email address, e.g. john@company.com.')
    if (!isPhone(phone)) return setError('Please enter a phone number with area code — 10 digits.')
    if (message.length < 10) return setError('Please add a little more detail to your message (10+ characters).')
    if (looksLikeBot(form)) {
      setSent(true)
      return
    }

    setSending(true)
    const result = await submitContactMessage({ name, email, phone: phoneDigits(phone), subject, message }, '')
    setSending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    trackEvent('quote_submit', { form: 'contact', subject })
    setSent(true)
    form.reset()
  }

  return (
    <form id="contactForm" className="relative space-y-5" onSubmit={handleSubmit} noValidate>
      <Honeypot />
      <div>
        <label htmlFor="cm-name" className={contactLabel}>Full Name *</label>
        <input id="cm-name" name="name" type="text" required placeholder="John Doe" className={contactInput} autoComplete="name" />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="cm-email" className={contactLabel}>Email Address *</label>
          <input id="cm-email" name="email" type="email" required placeholder="john@example.com" className={contactInput} autoComplete="email" />
        </div>
        <div>
          <label htmlFor="cm-phone" className={contactLabel}>Phone Number *</label>
          <input id="cm-phone" name="phone" type="tel" required placeholder={FORM_PHONE_PLACEHOLDER} className={contactInput} autoComplete="tel" />
        </div>
      </div>

      <div>
        <label htmlFor="cm-subject" className={contactLabel}>Inquiry Type</label>
        <select id="cm-subject" name="subject" className="input-tilt w-full bg-ink border border-white/20 rounded-xl px-5 py-3.5 text-white focus:outline-none focus:border-white/60 transition-all text-sm" defaultValue="Other Support">
          {CONTACT_SUBJECTS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="cm-message" className={contactLabel}>Your Message *</label>
        <textarea id="cm-message" name="message" rows={4} required placeholder="Tell us how we can help you today..." className={`${contactInput} resize-none`} />
      </div>

      <FormError message={error} />

      <Button type="submit" variant="primary" block disabled={sending || sent} icon={<Send size={16} strokeWidth={2.4} aria-hidden="true" />}>
        {sending ? 'Sending…' : 'Submit Message'}
      </Button>

      <ConsentNote className="-mt-1 text-center" />

      <div role="status" aria-live="polite" className={`p-4 rounded-xl glass border-success/30 text-success text-sm text-center ${sent ? '' : 'hidden'}`}>
        <CheckCircle2 className="inline w-4 h-4 mr-1.5 -mt-0.5" aria-hidden="true" />
        Thank you! Your message has been sent. We will respond shortly.
      </div>
    </form>
  )
}
