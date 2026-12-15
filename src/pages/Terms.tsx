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
  GOVERNING_STATE,
  legalName,
} from '@/config/company'

const UPDATED = 'December 7, 2026'
const EMAIL = COMPANY_EMAIL || 'the contact address listed on this site'
const PHONE = COMPANY_PHONE

const SECTIONS: LegalSection[] = [
  {
    id: 'acceptance',
    heading: '1. Acceptance of these terms',
    body: (
      <>
        <p>
          These Terms &amp; Conditions govern your use of this website and the services offered through it by{' '}
          {COMPANY_LEGAL_NAME} (“{legalName}”, “we”, “us”). By browsing the site, submitting a form, signing a rate
          confirmation or executing a carrier agreement you agree to these terms and to our{' '}
          <Link to="/privacy-policy" className="consent-link">Privacy Policy</Link>. If you do not agree, do not use the
          site.
        </p>
        <p>If you are accepting on behalf of a company, you confirm you are authorised to bind that company.</p>
      </>
    ),
  },
  {
    id: 'use',
    heading: '2. Use of the website',
    body: (
      <>
        <p>
          You may use the site for lawful business purposes only. You agree not to submit false information (including
          false MC/DOT numbers, insurance details or signatures), attempt to access staff areas or another party&apos;s
          data, scrape the site, interfere with its security features, or use it in breach of any law or regulation,
          including FMCSA rules.
        </p>
        <p>Public forms are rate limited and screened for automated abuse; submissions that fail those checks are refused.</p>
      </>
    ),
  },
  {
    id: 'quotes',
    heading: '3. Quotes, rates and availability are not binding',
    body: (
      <>
        <p>
          Any rate, quote, lane availability, deposit amount, fee or timeline shown on this website, in an email, or in a
          rate confirmation that has not been countersigned is an <strong>indication only</strong>. It is not an offer and
          does not create a binding contract.
        </p>
        <p>
          A binding commitment arises only when we confirm it <strong>in writing</strong> — a countersigned rate
          confirmation for a specific load, an executed service agreement, or written confirmation from an authorised
          representative. Rates remain subject to change with market conditions, fuel, accessorials, cargo characteristics
          and carrier performance until then.
        </p>
      </>
    ),
  },
  {
    id: 'relationship',
    heading: '4. Broker, carrier and agency relationship',
    body: (
      <>
        <p>
          {legalName} arranges transportation and provides administrative support services. Where we act as a property
          broker, we are not a motor carrier and do not take possession of freight; the carrier performing the
          transportation is an independent contractor solely responsible for the safe operation of its equipment, its
          drivers, its hours of service, its insurance and its regulatory compliance (including operating authority and
          drug and alcohol testing).
        </p>
        <p>
          Carrier setup, dispatch, insurance assistance, permit filings and document preparation are separate services.
          Providing an insurance application or rate check does not make us an insurer, agent or underwriter; coverage
          exists only when issued by an authorised insurer. Permit and authority assistance is administrative — approvals
          remain at the discretion of the issuing authority.
        </p>
        <p>
          Nothing on this site creates a partnership, joint venture, franchise or employment relationship, and no party may
          bind another except as expressly agreed in a signed contract.
        </p>
      </>
    ),
  },
  {
    id: 'esign',
    heading: '5. Electronic signatures and records',
    body: (
      <>
        <p>
          By typing your name, drawing a signature or pressing a submit button on a rate confirmation, carrier agreement or
          insurance application, you consent to do business electronically under the U.S. E-SIGN Act and applicable state
          law. You agree that your electronic signature is the legal equivalent of a handwritten signature and that the
          executed PDF we generate, together with the timestamp, IP address and browser information recorded with it, is a
          valid record of the transaction.
        </p>
        <p>
          You may request a paper copy of any document you signed by emailing{' '}
          <a href={`mailto:${EMAIL}`} className="consent-link">{EMAIL}</a>. Keep the emailed PDF for your records. If any
          information in a signed document is wrong, contact us — do not submit a second, conflicting version.
        </p>
      </>
    ),
  },
  {
    id: 'uploads',
    heading: '6. Documents you upload',
    body: (
      <p>
        You confirm you have the right to share every document you upload (including bills of lading, proof of delivery and
        insurance certificates) and that it is accurate and unaltered. We use it only to deliver the service, verify
        delivery or claims, and keep accounting records.
      </p>
    ),
  },
  {
    id: 'ip',
    heading: '7. Intellectual property',
    body: (
      <p>
        The site, its design, text, marks and generated documents (other than your own carrier data) belong to {legalName}.
        You may not copy, republish or create derivative works from them without written permission. You keep ownership of
        the information and files you submit and grant us a licence to use them to perform the service.
      </p>
    ),
  },
  {
    id: 'liability',
    heading: '8. Limitation of liability',
    body: (
      <>
        <p>
          To the maximum extent permitted by law, the site and all content are provided “as is” and “as available”, without
          warranties of any kind, express or implied, including merchantability, fitness for a particular purpose,
          non-infringement or uninterrupted availability.
        </p>
        <p>
          We are not liable for indirect, incidental, special, consequential, exemplary or punitive damages, or for lost
          profits, lost revenue, lost loads, business interruption or loss of data, arising from your use of the site or
          reliance on any quote, rate, timeline or document that has not been confirmed in writing.
        </p>
        <p>
          Our total aggregate liability for any claim relating to the website or a service is limited to the amount of the
          fee you actually paid us for that service (or, for a free enquiry, USD 100). Nothing here excludes liability that
          cannot lawfully be excluded, including for fraud or death or personal injury caused by negligence.
        </p>
        <p>
          Freight loss, damage, delay or theft claims are governed by the applicable bill of lading, the carrier&apos;s
          insurance, and federal law (49 U.S.C. § 14706); they are not website claims.
        </p>
      </>
    ),
  },
  {
    id: 'indemnity',
    heading: '9. Indemnity',
    body: (
      <p>
        You agree to indemnify {legalName} against claims, losses, fines and reasonable legal costs arising from your
        breach of these terms, inaccurate information or documents you supplied, your violation of law or regulation, or
        your infringement of a third party&apos;s rights.
      </p>
    ),
  },
  {
    id: 'thirdparty',
    heading: '10. Third-party links and services',
    body: (
      <p>
        The site links to third-party services (maps, insurers, authorities, payment providers). We do not control them and
        are not responsible for their content, availability or practices; their terms apply.
      </p>
    ),
  },
  {
    id: 'law',
    heading: '11. Governing law and disputes',
    body: (
      <>
        <p>
          These terms are governed by the laws of the State of {GOVERNING_STATE}, United States, without regard to its
          conflict-of-law rules. You and {legalName} agree to the exclusive jurisdiction of the state and federal courts
          located in {GOVERNING_STATE} for any dispute not resolved informally, and each party waives any objection to
          venue there.
        </p>
        <p>
          Before filing, email <a href={`mailto:${EMAIL}`} className="consent-link">{EMAIL}</a> with a description of the
          issue and we will try to resolve it within 30 days. Signed rate confirmations and service agreements keep their
          own dispute terms if they differ from these.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    heading: '12. Changes and contact',
    body: (
      <>
        <p>
          We may update these terms at any time by posting a new version here with a new effective date; continued use of
          the site after that means you accept the updated terms. Material changes to a signed agreement require a written
          amendment.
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
        </p>
      </>
    ),
  },
]

export default function Terms() {
  return (
    <>
      <Seo
        title="Terms & Conditions"
        description="The terms governing use of our website, when quotes and rate confirmations become binding, carrier relationships, e-signatures and Nevada law."
        path="/terms"
        breadcrumbs={[
          { name: 'Home', path: '/' },
          { name: 'Terms & Conditions', path: '/terms' },
        ]}
      />
      <LegalLayout
        eyebrow="Legal"
        title="Terms & Conditions"
        intro="Website use, how quotes and rate confirmations become binding, the broker and carrier relationship, electronic signatures and liability."
        updated={UPDATED}
        sections={SECTIONS}
      />
    </>
  )
}
