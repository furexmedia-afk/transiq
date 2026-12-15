import { Link } from 'react-router-dom'
import { LegalLayout, type LegalSection } from '@/components/site/LegalLayout'
import { Seo } from '@/lib/seo'
import {
  COMPANY_ADDRESS,
  COMPANY_EMAIL,
  COMPANY_LEGAL_NAME,
  COMPANY_MC,
  COMPANY_PHONE,
  COMPANY_USDOT,
  SITE_URL,
  legalName,
} from '@/config/company'

const UPDATED = 'December 7, 2026'
const EMAIL = COMPANY_EMAIL || 'the contact address listed on this site'
const PHONE = COMPANY_PHONE

const SECTIONS: LegalSection[] = [
  {
    id: 'scope',
    heading: '1. Who we are and what this policy covers',
    body: (
      <>
        <p>
          {COMPANY_LEGAL_NAME} (“{legalName}”, “we”, “us”) operates this website and provides freight brokerage, carrier
          onboarding, dispatch support, insurance assistance and permit services. This policy explains what personal
          information we collect through this website, why we collect it, how it is stored, who processes it
          on our behalf, and the choices you have.
        </p>
        <p>
          It applies to every form on this site: contact enquiries, quote requests, the commercial insurance application,
          the carrier setup agreement (including the V2 agreement), delivery-paperwork uploads, the newsletter field and
          the public tracking lookup.
        </p>
      </>
    ),
  },
  {
    id: 'collect',
    heading: '2. Information we collect',
    body: (
      <>
        <ul>
          <li>
            <strong>Identity and contact data</strong> — name, company legal name, email, phone, job title, business
            address and ZIP code.
          </li>
          <li>
            <strong>Carrier and compliance data</strong> — USDOT and MC numbers, operating authority status, insurance
            carrier, policy limits, certificate of insurance, driver licence details, truck/trailer numbers and
            eligibility documents you choose to send.
          </li>
          <li>
            <strong>Freight and shipment data</strong> — pickup and delivery addresses, bills of lading, proof of
            delivery, photos, rate confirmations, appointment windows and tracking status.
          </li>
          <li>
            <strong>Signature and audit data</strong> — the name you type or draw, plus the timestamp, IP address and
            browser string recorded with an electronically signed document.
          </li>
          <li>
            <strong>Marketing preferences</strong> — whether you asked for the newsletter, and your cookie/analytics
            choice.
          </li>
          <li>
            <strong>Technical data</strong> — IP address, device type, browser, referring page and pages visited. We do
            not use it to identify you personally; it is used for security, fraud prevention and aggregate statistics.
          </li>
        </ul>
        <p>A tracking lookup requires only the tracking ID from your confirmation. No account or login is needed.</p>
      </>
    ),
  },
  {
    id: 'why',
    heading: '3. Why we use it',
    body: (
      <>
        <ul>
          <li>To quote, book and dispatch freight, and to keep shippers and receivers updated.</li>
          <li>To onboard carriers, verify authority and insurance, and issue rate confirmations and agreements.</li>
          <li>To prepare insurance applications, permits and certificates of insurance you request.</li>
          <li>To invoice, settle, and keep the accounting and audit records the law requires.</li>
          <li>To answer enquiries, prevent fraud and abuse, and keep the site and our mailboxes secure.</li>
          <li>To send the newsletter, only if you asked for it — every message has an unsubscribe link.</li>
        </ul>
        <p>
          We rely on performing our contract with you, our legitimate business interests (running and securing the
          service), your consent (analytics, newsletter) and legal obligations (tax, record keeping, FMCSA rules).
        </p>
      </>
    ),
  },
  {
    id: 'storage',
    heading: '4. Where it is stored',
    body: (
      <>
        <p>
          Form submissions, agreements, rate confirmations and uploaded documents are stored in our Supabase project
          (PostgreSQL database with row-level security, and a private document bucket). Access is limited to authenticated
          staff accounts — public visitors can only insert their own submission and read tracking information for a
          tracking ID they already hold.
        </p>
        <p>Executed documents are also emailed to the address you provide and to our own mailboxes as an audit copy.</p>
      </>
    ),
  },
  {
    id: 'processors',
    heading: '5. Who processes it for us',
    body: (
      <>
        <ul>
          <li><strong>Supabase</strong> — database, file storage and edge functions (United States).</li>
          <li><strong>Hostinger</strong> — web hosting and our business email (billing@ / onboarding@).</li>
          <li><strong>Insurance carriers and general agents</strong> — only when you ask us to place or quote coverage.</li>
          <li><strong>Google Analytics 4</strong> — only after you accept analytics in the cookie banner.</li>
          <li><strong>Map provider</strong> — the tracking map loads map tiles from OpenStreetMap when you open it.</li>
        </ul>
        <p>
          We do not sell personal information. Service providers act on our instructions and under their own data
          protection terms.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    heading: '6. Cookies, local storage and analytics',
    body: (
      <>
        <p>
          Strictly necessary storage: a local-storage key that remembers your cookie choice, and short-lived security
          tokens used while a form is open. These cannot be switched off and are not used for advertising.
        </p>
        <p>
          Analytics: Google Analytics 4 is loaded <strong>only</strong> after you press “Accept all”. It sets first-party
          cookies and records page views plus named conversion events (quote submitted, insurance application submitted,
          carrier agreement submitted, phone click, email click, tracking search) with IP anonymisation. You can change
          your choice at any time with the “Cookie settings” link in the footer; rejecting or withdrawing it removes the
          script immediately.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    heading: '7. How long we keep it',
    body: (
      <>
        <ul>
          <li>Contact and quote enquiries — 24 months from the last contact.</li>
          <li>Executed agreements and rate confirmations — 7 years (contract and tax records).</li>
          <li>Load, delivery and POD records — 5 years after settlement or claim resolution.</li>
          <li>Tracking lookups — the identifier and status only, for as long as the load is active.</li>
          <li>Newsletter subscription — until you unsubscribe.</li>
          <li>Server and security logs — 12 months.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'rights',
    heading: '8. Your rights (including California)',
    body: (
      <>
        <p>
          Depending on where you live you may have the right to know what we hold, to receive a copy, to correct or
          delete it, to opt out of “sale” or “sharing” (we do neither), and to not be discriminated against for exercising
          those rights. California residents have these rights under the CCPA/CPRA; Nevada residents may also request that
          we do not sell their covered information (we do not sell it).
        </p>
        <p>
          Email <a href={`mailto:${EMAIL}`} className="consent-link">{EMAIL}</a> with “Privacy request” in the subject and
          we will verify your identity and respond within 45 days. You can also call{' '}
          <a href={`tel:${PHONE.replace(/[^\d+]/g, '')}`} className="consent-link">{PHONE}</a>.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    heading: '9. Security',
    body: (
      <>
        <p>
          Traffic is served over HTTPS. Database access is protected by row-level security and role checks; documents sit
          in a private bucket reachable only through short-lived, per-load links. Staff accounts require a password and are
          limited to named individuals. No system is perfect — if we ever suffer a breach affecting your personal
          information we will notify you and the relevant authorities as required.
        </p>
      </>
    ),
  },
  {
    id: 'children',
    heading: '10. Children',
    body: <p>Our services are for businesses. We do not knowingly collect information from anyone under 18.</p>,
  },
  {
    id: 'changes',
    heading: '11. Changes and contact',
    body: (
      <>
        <p>
          We will post any change on this page with a new effective date. Material changes affecting how we use data
          already collected will be notified by email where we hold an address for you.
        </p>
        <p>
          {COMPANY_LEGAL_NAME}
          <br />
          {COMPANY_ADDRESS}
          <br />
          {COMPANY_MC} · U.S. DOT No. {COMPANY_USDOT}
          <br />
          Email: <a href={`mailto:${EMAIL}`} className="consent-link">{EMAIL}</a> · Phone:{' '}
          <a href={`tel:${PHONE.replace(/[^\d+]/g, '')}`} className="consent-link">{PHONE}</a>
          <br />
          Website: {SITE_URL.replace(/^https?:\/\//, '')}
        </p>
        <p>
          Read our <Link to="/terms" className="consent-link">Terms &amp; Conditions</Link>.
        </p>
      </>
    ),
  },
]

export default function PrivacyPolicy() {
  return (
    <>
      <Seo
        title="Privacy Policy"
        description="How we collect, store and protect what you submit through our quote, insurance, carrier, upload and tracking forms, plus your CCPA rights."
        path="/privacy-policy"
        breadcrumbs={[
          { name: 'Home', path: '/' },
          { name: 'Privacy Policy', path: '/privacy-policy' },
        ]}
      />
      <LegalLayout
        eyebrow="Legal"
        title="Privacy Policy"
        intro="What we collect, how it is stored, which processors handle it, how long we keep it, and the choices and rights you have."
        updated={UPDATED}
        sections={SECTIONS}
      />
    </>
  )
}
