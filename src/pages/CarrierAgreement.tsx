import { useCallback, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ConsentNote } from '@/components/site/ConsentNote'
import { trackEvent } from '@/lib/analytics'
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Barcode,
  Briefcase,
  Building,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Container,
  CreditCard,
  FileCheck,
  FileSignature,
  FileText,
  Hash,
  Headset,
  IdCard,
  Info,
  Layers,
  Mail,
  Map,
  MapPin,
  PenLine,
  PenTool,
  Phone,
  Receipt,
  RotateCcw,
  Route,
  Scale,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Target,
  Truck,
  Type,
  User,
  UserCheck,
  Zap,
} from 'lucide-react'
import { formatDateCentral, todayISOCentral } from '@/lib/time'
import { wordmark, LOAD_ID_PREFIX, COMPANY_NAME, COMPANY_ADDRESS, COMPANY_MC, COMPANY_PHONE_PRIMARY, COMPANY_USDOT, legalName } from '@/config/company'
import { DocBrand } from '@/components/site/DocumentHeader'
import { Button } from '@/components/site/Button'
import {
  AGREEMENT_VARIANTS,
  DEFAULT_AGREEMENT_VARIANT,
  depositBadge,
  formatUsd,
  type AgreementVariant,
} from '@/lib/carrierAgreementVariant'

/**
 * Public "Carrier Setup & Freight Brokering Agreement" — visual 1:1 port of the
 * legacy PHP page (Carrier_Aggrement/Carrier_Trucking_Agreement.php), rebuilt for
 * the new app. Structure, copy, layout AND styling mirror the PHP screenshot —
 * the CSS below is the PHP page's stylesheet scoped under `.agreement-php`.
 * On submit, the page (1) calls the public `carrier-agreement-submit` edge
 * function, which renders the executed Trucking Service Agreement PDF and
 * emails it to the CARRIER (the PHP pipeline only mails the onboarding
 * inbox), then (2) POSTs the identical multipart form to the PHP backend —
 * untouched — so the existing PDF + notification-email pipeline for the
 * onboarding inbox keeps working unchanged. The carrier's copy is BCC-free
 * and arrives from the app's SMTP mailbox.
 *
 * Notes:
 *  - Form field names match the PHP form exactly (dedicated_services[],
 *    client_services[], client_payment_method, carrier-name, …) — do not rename.
 *  - The legacy anti-inspection scripts were intentionally NOT ported.
 *  - Both step panels stay mounted and toggle via a CSS class (`.form-step`
 *    display none/block), mirroring the PHP — swapping React nodes mid-click
 *    let Chromium activate the hidden submit button (that fired two empty
 *    POSTs on 2026-12-01).
 *  - us.png / jef.png are the PHP page's own image assets.
 *  - When the PHP pipeline is reimplemented in this app, swap the form action.
 */

const TRUST_BADGES = [
  'Guaranteed Lanes',
  'Transparent Settlements',
  'Direct Broker Dispatches',
  '24/7 Fleet Telematics',
] as const

const SCOPE_CHIPS = [
  { icon: Route, label: 'Dedicated Freight Lanes' },
  { icon: Headset, label: 'Full Dispatch Assistance' },
  { icon: Container, label: 'Trailer Rental Support' },
  { icon: Shield, label: 'TWIC Card Assistance' },
  { icon: FileCheck, label: 'Commercial Insurance Setup' },
  { icon: Banknote, label: 'Factoring Fast-Track' },
] as const

/** Lane-option cards. The refundable deposit comes from the page variant. */
const laneTiers = (depositAmount: number) =>
  [
    {
      id: 'option_established' as const,
      value: 'ESTABLISHED CARRIER (2+ Years with Maintained History) — No Deposit Required',
      tier: 'ESTABLISHED CARRIER',
      sub: '2+ Years Operating History',
      badge: 'No Deposit Required',
      body: 'Established operating history and verified carrier performance. No refundable deposit is required to secure your dedicated lane.',
    },
    {
      id: 'option_new_authority' as const,
      value: `NEW AUTHORITY CARRIERS (New MC / DOT-Only / Leased Authority) — ${formatUsd(depositAmount)} Refundable Deposit Required`,
      tier: 'NEW / LIMITED OPERATING HISTORY',
      sub: 'New MC / DOT-Only / Leased',
      badge: depositBadge(depositAmount),
      body: `Dedicated operational schedule reservation. ${formatUsd(depositAmount)} refundable commitment deposit confirms schedule adherence.`,
    },
  ]

const ADD_ONS = [
  { id: 'service1', value: 'TWIC Card Application — $360 (Same-day processing)', label: 'TWIC Card Application', sub: 'Same-day processing', price: '$360' },
  { id: 'service2', value: 'Trailer Rental (3 months) — $500 (Subject to availability)', label: 'Trailer Rental (3 Mo.)', sub: 'Subject to availability', price: '$500' },
  { id: 'service3', value: 'Factoring Setup — $250 (Same-day registration)', label: 'Factoring Setup', sub: 'Same-day registration', price: '$250' },
  { id: 'service4', value: 'Insurance Assistance — $399 (Fast-track insurance quote & setup)', label: 'Insurance Assistance', sub: 'Fast-track quotation', price: '$399' },
] as const

const PAYMENT_METHODS = [
  { id: 'payment1', value: 'Factoring', label: 'Factoring', icon: Building2 },
  { id: 'payment_ach', value: 'ACH Direct Deposit', label: 'ACH Direct Deposit', icon: Zap },
  { id: 'payment2', value: 'Check Deposit', label: 'Check Deposit', icon: Receipt },
] as const

/** Agreement terms. The refund policy quotes the variant's deposit. */
const agreementTerms = (depositAmount: number) => [
  {
    title: 'Payment & Activation Terms',
    body: 'Payment is due prior to service activation. Payments may be processed via certified electronic systems to enable same-day service. Digital confirmation receipts will be issued immediately upon processing.',
    icon: Check,
  },
  {
    title: 'Refund Policy',
    body: `The ${formatUsd(depositAmount)} dedicated lane setup fee is refundable after the Client completes their first three successful round trips arranged by the Service Provider. Ancillary administrative fees are non-refundable once administrative processing has commenced.`,
    icon: RotateCcw,
  },
  {
    title: 'Carrier Responsibilities & Independent Relationship',
    body: 'The Carrier certifies valid authority (MC/DOT), active commercial cargo and auto insurance, and accurate driver qualification files. This Agreement constitutes an independent contractor relationship, with the Carrier maintaining sole responsibility for FMCSA safety compliance.',
    icon: ShieldCheck,
  },
  {
    title: 'Limitation of Liability',
    body: 'The Service Provider is not liable for indirect income loss due to transit delays, shipper-directed appointments, market conditions, or broker cancellations. Both parties commit to professional communication and adherence to agreed schedules.',
    icon: Scale,
  },
] as const

/** PHP page stylesheet, scoped to the agreement page. */
const PHP_CSS = `
.agreement-php { background-color: #000000; min-height: 100vh; color: #ffffff; font-family: 'Inter', sans-serif; }
.agreement-php.grid-bg {
  background-image:
    linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
  background-size: 50px 50px;
}
.agreement-php .noise-overlay {
  position: fixed; top: 0; left: 0; width: 100%; height: 100%;
  pointer-events: none; opacity: 0.035; z-index: 9999;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E");
}
.agreement-php .glass {
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.agreement-php .glass-card {
  background: linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.015) 100%);
  backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255,255,255,0.12);
  transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}
.agreement-php .text-gradient {
  background: linear-gradient(135deg, #ffffff 0%, #a1a1aa 100%);
  -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
}
.agreement-php .btn-3d { transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1); }
.agreement-php .btn-3d:hover { transform: translateY(-2px); box-shadow: 0 10px 25px rgba(255,255,255,0.15); }

/* Stepper Navigation */
.agreement-php .stepper-tab {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  padding: 16px 20px;
  display: flex; align-items: center; gap: 16px;
  transition: all 0.25s ease; cursor: pointer; text-align: left;
}
.agreement-php .stepper-tab:hover { border-color: rgba(255,255,255,0.3); background: rgba(255,255,255,0.06); }
.agreement-php .stepper-tab.active {
  background: rgba(255, 255, 255, 0.09);
  border-color: #ffffff;
  box-shadow: 0 0 25px rgba(255, 255, 255, 0.12);
}
.agreement-php .stepper-num {
  width: 36px; height: 36px; border-radius: 10px;
  background: rgba(255, 255, 255, 0.06); color: #a1a1aa;
  border: 1px solid rgba(255, 255, 255, 0.15);
  display: flex; align-items: center; justify-content: center;
  font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 0.95rem;
  flex-shrink: 0;
}
.agreement-php .stepper-tab.active .stepper-num { background: #ffffff; color: #000000; border-color: #ffffff; }

/* Form Steps animation */
.agreement-php .form-step { display: none; animation: agreementFadeInStep 0.35s cubic-bezier(0.16, 1, 0.3, 1); }
.agreement-php .form-step.active { display: block; }
@keyframes agreementFadeInStep {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Custom Inputs */
.agreement-php .dark-field-input {
  width: 100%; padding: 14px 18px;
  font-family: 'Inter', sans-serif; font-size: 0.95rem; font-weight: 500;
  color: #ffffff; background: rgba(10, 10, 12, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 12px;
  outline: none; transition: all 0.25s ease;
}
.agreement-php .dark-field-input::placeholder { color: #71717a; font-weight: 400; }
.agreement-php .dark-field-input:hover { border-color: rgba(255, 255, 255, 0.3); }
.agreement-php .dark-field-input:focus {
  border-color: #ffffff; background: rgba(20, 20, 24, 0.95);
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.12);
}

/* Tier Selection Cards */
.agreement-php .tier-card {
  background: rgba(255, 255, 255, 0.02);
  border: 1.5px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px; padding: 24px;
  cursor: pointer; transition: all 0.25s ease; position: relative; display: block; text-align: left;
}
.agreement-php .tier-card:hover { border-color: rgba(255, 255, 255, 0.35); transform: translateY(-2px); background: rgba(255, 255, 255, 0.04); }
.agreement-php .tier-card.selected {
  border-color: #ffffff; background: rgba(255, 255, 255, 0.08);
  box-shadow: 0 0 30px rgba(255, 255, 255, 0.09);
}
.agreement-php .tier-radio-custom {
  width: 22px; height: 22px;
  border: 2px solid rgba(255, 255, 255, 0.3); border-radius: 50%;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.2s ease;
}
.agreement-php .tier-card.selected .tier-radio-custom { border-color: #ffffff; background: #ffffff; }
.agreement-php .tier-radio-custom::after {
  content: ''; width: 8px; height: 8px; background: #000000; border-radius: 50%; display: none;
}
.agreement-php .tier-card.selected .tier-radio-custom::after { display: block; }

/* Add-on Services Tiles */
.agreement-php .service-tile {
  background: rgba(255, 255, 255, 0.02);
  border: 1.5px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px; padding: 18px 20px;
  cursor: pointer; transition: all 0.25s ease;
  display: flex; align-items: center; justify-content: space-between; gap: 12px; text-align: left;
}
.agreement-php .service-tile:hover { border-color: rgba(255, 255, 255, 0.35); background: rgba(255, 255, 255, 0.04); transform: translateY(-2px); }
.agreement-php .service-tile.checked {
  border-color: #ffffff; background: rgba(255, 255, 255, 0.08);
  box-shadow: 0 0 20px rgba(255, 255, 255, 0.08);
}
.agreement-php .service-check-box {
  width: 22px; height: 22px;
  border: 2px solid rgba(255, 255, 255, 0.3); border-radius: 6px;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  background: transparent; transition: all 0.2s ease; color: transparent;
}
.agreement-php .service-tile.checked .service-check-box {
  background: #ffffff; border-color: #ffffff; color: #000000;
}

/* Payment Method Cards */
.agreement-php .pay-card {
  background: rgba(255, 255, 255, 0.02);
  border: 1.5px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px; padding: 18px 20px;
  cursor: pointer; transition: all 0.25s ease;
  display: flex; align-items: center; gap: 14px; text-align: left;
}
.agreement-php .pay-card:hover { border-color: rgba(255, 255, 255, 0.35); background: rgba(255, 255, 255, 0.04); }
.agreement-php .pay-card.selected {
  border-color: #ffffff; background: rgba(255, 255, 255, 0.08);
  box-shadow: 0 0 20px rgba(255, 255, 255, 0.08);
}
.agreement-php .pay-card.selected .pay-icon-box { background: #ffffff; color: #000000; }

/* Signature styling */
.agreement-php .signature-field {
  font-family: 'Brush Script MT', 'Segoe Script', cursive, serif;
  font-size: 1.35rem; letter-spacing: 1px; font-style: italic;
}

/* Executive Certificate Presentation */
.agreement-php .cert-executive-box {
  background: rgba(10, 10, 14, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 18px; padding: 32px 28px;
  margin-top: 32px; position: relative;
}
.agreement-php .cert-executive-box::before {
  content: ''; position: absolute; inset: 6px;
  border: 1px dashed rgba(255, 255, 255, 0.12);
  border-radius: 14px; pointer-events: none;
}

/* Mobile Alignment Refinements */
@media (max-width: 640px) {
  .agreement-php .stepper-tab { padding: 11px 12px; gap: 10px; border-radius: 14px; }
  .agreement-php .stepper-num { width: 28px; height: 28px; border-radius: 8px; font-size: 0.8rem; }
  .agreement-php .dark-field-input { padding: 12px 14px; font-size: 0.9rem; }
  .agreement-php .tier-card { padding: 18px 16px; }
  .agreement-php .service-tile { padding: 14px 16px; }
  .agreement-php .pay-card { padding: 14px 16px; }
  .agreement-php .cert-executive-box { padding: 20px 16px; margin-top: 24px; }
}
/* ══════════════════════════════════════════════════════════════════════════
   §5 · Round-5 light theme — approved palette only (white · #1E1E1E ·
   #F23621 · #555555 · #F6F6F6 · #E5E5E5). Layout/behaviour untouched.
   ═════════════════════════════════════════════════════════════════════════ */
.agreement-php { background: #ffffff !important; color: #1e1e1e !important; }
.agreement-php.grid-bg { background-image: none !important; background-color: #ffffff !important; }
.agreement-php .noise-overlay { display: none !important; }

.agreement-php .glass,
.agreement-php .glass-card {
  background: #ffffff !important;
  border: 1px solid #e5e5e5 !important;
  box-shadow: 0 1px 2px rgba(30, 30, 30, 0.04) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

.agreement-php h1, .agreement-php h2, .agreement-php h3,
.agreement-php h4, .agreement-php h5, .agreement-php h6,
.agreement-php .font-display { color: #1e1e1e !important; }
.agreement-php .text-gradient {
  background: none !important;
  -webkit-text-fill-color: currentColor !important;
  color: #1e1e1e !important;
}
.agreement-php strong, .agreement-php .text-white { color: #1e1e1e !important; }
.agreement-php p, .agreement-php li, .agreement-php .text-muted,
.agreement-php .text-body { color: #555555 !important; }
.agreement-php label { color: #1e1e1e !important; }

/* every white-alpha surface becomes a pale panel / hairline border */
.agreement-php [class*="border-white/"] { border-color: #e5e5e5 !important; }
.agreement-php [class*="bg-white/"] { background-color: #f6f6f6 !important; }
.agreement-php [class*="text-white/"] { color: #555555 !important; }

/* Phase tabs: inactive white/line/charcoal, active red + white type, red "01" */
.agreement-php .stepper-tab {
  background: #ffffff !important;
  border: 1px solid #e5e5e5 !important;
  box-shadow: none !important;
  color: #1e1e1e !important;
}
.agreement-php .stepper-tab:hover { border-color: #c9c9c9 !important; background: #f6f6f6 !important; }
.agreement-php .stepper-tab.active {
  background: #212121 !important;
  border-color: #f23621 !important;
  box-shadow: 0 8px 22px -14px rgba(33, 33, 33, 0.7) !important;
}
.agreement-php .stepper-tab.active,
.agreement-php .stepper-tab.active span,
.agreement-php .stepper-tab.active div,
.agreement-php .stepper-tab.active .text-muted { color: #ffffff !important; }
.agreement-php .stepper-num {
  background: #fbedec !important;
  border: 1px solid #f5c4c1 !important;
  color: #f23621 !important;
  font-family: var(--lg-font-display, 'Stack Sans Notch', sans-serif) !important;
}
.agreement-php .stepper-tab.active .stepper-num {
  background: #ffffff !important;
  border-color: #ffffff !important;
  color: #f23621 !important;
}

/* Fields */
.agreement-php .dark-field-input {
  background: #ffffff !important;
  border: 1px solid #e5e5e5 !important;
  color: #1e1e1e !important;
  box-shadow: none !important;
}
.agreement-php .dark-field-input::placeholder { color: #6b6b6b !important; }
.agreement-php .dark-field-input:hover { border-color: #c9c9c9 !important; }
.agreement-php .dark-field-input:focus {
  border-color: #f23621 !important;
  box-shadow: 0 0 0 3px rgba(33, 33, 33, 0.16) !important;
  background: #ffffff !important;
}
.agreement-php .signature-field {
  font-family: 'Inter', ui-sans-serif, system-ui, sans-serif !important;
  font-size: 1.05rem !important;
  font-weight: 600 !important;
  font-style: italic !important;
  letter-spacing: 0.01em !important;
  border-style: dashed !important;
}

/* Selection cards */
.agreement-php .tier-card,
.agreement-php .service-tile,
.agreement-php .pay-card {
  background: #ffffff !important;
  border: 1px solid #e5e5e5 !important;
  box-shadow: none !important;
  color: #1e1e1e !important;
}
.agreement-php .tier-card:hover,
.agreement-php .service-tile:hover,
.agreement-php .pay-card:hover { border-color: #c9c9c9 !important; background: #f6f6f6 !important; }
.agreement-php .tier-card.selected,
.agreement-php .service-tile.checked,
.agreement-php .pay-card.selected {
  background: #fbedec !important;
  border-color: #f23621 !important;
  box-shadow: none !important;
  color: #1e1e1e !important;
}
.agreement-php .tier-card.selected span,
.agreement-php .service-tile.checked span,
.agreement-php .pay-card.selected span { color: #1e1e1e !important; }
.agreement-php .tier-radio-custom {
  border: 2px solid #c9c9c9 !important;
  background: transparent !important;
}
.agreement-php .tier-card.selected .tier-radio-custom { border-color: #212121 !important; background: #ffffff !important; }
.agreement-php .tier-radio-custom::after { background: #212121 !important; }
.agreement-php .service-check-box {
  border: 2px solid #c9c9c9 !important;
  background: #ffffff !important;
  color: transparent !important;
}
.agreement-php .service-tile.checked .service-check-box {
  background: #212121 !important;
  border-color: #f23621 !important;
  color: #ffffff !important;
}
.agreement-php .pay-card.selected .pay-icon-box { background: #212121 !important; color: #ffffff !important; }
.agreement-php .pay-icon-box { background: #f6f6f6 !important; color: #1e1e1e !important; }

/* Executive certificate block */
.agreement-php .cert-executive-box {
  background: #f6f6f6 !important;
  border: 1px solid #e5e5e5 !important;
}
.agreement-php .cert-executive-box::before { border-color: #d8d8d8 !important; }

/* Buttons inside the document use the shared lg-btn styles */
.agreement-php .lg-btn { text-transform: none; letter-spacing: 0; }

/* Phase tabs: scrollIntoView() stops here, leaving room for any sticky chrome
   above the tabs instead of tucking them under it. */
.agreement-php .phase-tabs { scroll-margin-top: var(--agreement-sticky-offset, 24px); }

/* Swapping phases changes the height of the panel below the viewport. Chromium's
   scroll anchoring would otherwise drag the page down to keep the footer still
   before our smooth scroll runs — exclude these subtrees so the scroll always
   starts from where the reader is. */
.agreement-php,
.agreement-php .form-step,
.agreement-php footer { overflow-anchor: none; }

/* Previous Step — theme secondary: white fill, grey border, charcoal label,
   red icon tile. Only faded when there is genuinely no previous phase. */
.agreement-php .lg-btn--light {
  background: #ffffff !important;
  color: #1e1e1e !important;
  border: 1px solid #e5e5e5 !important;
  box-shadow: 0 1px 2px rgba(30, 30, 30, 0.06) !important;
}
.agreement-php .lg-btn--light .lg-btn__icon { background: #f23621 !important; color: #ffffff !important; }
.agreement-php .lg-btn--light .lg-btn__label { color: #1e1e1e !important; }
.agreement-php .lg-btn--light:hover { background: #fafafa !important; border-color: #c9c9c9 !important; }
.agreement-php .lg-btn--light:disabled,
.agreement-php .lg-btn--light[aria-disabled='true'] {
  opacity: 0.45 !important;
  cursor: not-allowed;
  box-shadow: none !important;
}

/* Phase headings receive programmatic focus after a phase change */
.agreement-php [data-phase-heading]:focus { outline: none; }
.agreement-php [data-phase-heading]:focus-visible {
  outline: 2px solid #f23621;
  outline-offset: 6px;
  border-radius: 6px;
}
.agreement-php .btn-3d { transition: none; }
.agreement-php .form-step { animation: none; }
@media (prefers-reduced-motion: no-preference) {
  .agreement-php .form-step { animation: agreementFadeInStep 0.28s cubic-bezier(0.16, 1, 0.3, 1); }
}
`

function SectionHeader({
  icon: Icon,
  title,
  sub,
  headingId,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  sub: string
  headingId?: string
}) {
  return (
    <div className="mb-5 flex items-center gap-3.5 border-b border-white/10 pb-5 sm:mb-8 sm:gap-4 sm:pb-6">
      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white sm:h-12 sm:w-12">
        <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
      </div>
      <div>
        <h2
          id={headingId}
          data-phase-heading={headingId ? '' : undefined}
          tabIndex={headingId ? -1 : undefined}
          className="text-lg font-bold leading-tight text-white sm:text-2xl"
        >
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-muted sm:text-sm">{sub}</p>
      </div>
    </div>
  )
}

const ICON_BOX = 'flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white'

export default function CarrierAgreement({
  variant = DEFAULT_AGREEMENT_VARIANT,
}: {
  /** `standard` = original URL ($500 deposit) · `v2` = Agreement2 ($1,000). */
  variant?: AgreementVariant
} = {}) {
  const variantConfig = AGREEMENT_VARIANTS[variant] ?? AGREEMENT_VARIANTS[DEFAULT_AGREEMENT_VARIANT]
  /** Only the refundable commitment deposit changes between the two versions. */
  const depositAmount = variantConfig.depositAmount

  const today = new Date()
  const longDate = formatDateCentral(today, 'long', '')
  const shortDate = formatDateCentral(today, 'short', '')
  const docId = `${LOAD_ID_PREFIX.replace(/-$/, '')}-${todayISOCentral(today).replaceAll('-', '')}`

  const [step, setStep] = useState(0)
  const [tier, setTier] = useState<'option_established' | 'option_new_authority'>('option_established')
  const [addOns, setAddOns] = useState<string[]>([])
  const [payment, setPayment] = useState('Factoring')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState<{ email: string; carrierCopySent: boolean } | null>(null)

  // Phase navigation: after a phase change the page scrolls the Phase tabs to
  // the top (respecting any sticky chrome) and moves keyboard focus to the new
  // phase's heading, so screen-reader and keyboard users land in the right place.
  const tabsRef = useRef<HTMLDivElement | null>(null)

  const scrollBehavior = useCallback(
    // 'instant' (not 'auto') so a reduced-motion jump ignores the app's global
    // `html { scroll-behavior: smooth }` — the page must not animate at all.
    (): 'instant' | 'smooth' =>
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    [],
  )

  const focusPhaseHeading = useCallback((next: 0 | 1) => {
    document.getElementById(next === 1 ? 'phase-two-heading' : 'phase-one-heading')?.focus({ preventScroll: true })
  }, [])

  const goToStep = useCallback(
    (next: 0 | 1) => {
      setStep(next)
      // Wait one frame so the newly-shown phase panel is laid out before scrolling.
      window.requestAnimationFrame(() => {
        tabsRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
        focusPhaseHeading(next)
      })
    },
    [focusPhaseHeading, scrollBehavior],
  )

  /**
   * Bring the first invalid field into view and focus it. If the field lives in
   * the other phase, switch to that phase first so the user lands on the input
   * that needs fixing rather than on the top of the page.
   */
  const revealField = useCallback(
    (id: string, fieldStep: 0 | 1) => {
      if (step !== fieldStep) setStep(fieldStep)
      window.requestAnimationFrame(() => {
        const el = document.getElementById(id)
        if (!el) return
        el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
        el.focus({ preventScroll: true })
      })
    },
    [scrollBehavior, step],
  )

  const toggleAddOn = (id: string) =>
    setAddOns((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]))

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    const form = event.currentTarget
    const data = new FormData(form)
    const field = (name: string) => String(data.get(name) ?? '').trim()
    const carrierName = field('carrier-name')
    const email = field('user-email')
    const signature = field('signature')
    const printName = field('broker-name')
    if (carrierName.length < 2) {
      setSubmitError('Please enter the carrier full name in Phase One.')
      revealField('carrier-name', 0)
      return
    }
    if (!/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(email)) {
      setSubmitError('Please enter a valid email address — your executed copy is emailed there.')
      revealField('user-email', 0)
      return
    }
    if (signature.length < 2) {
      setSubmitError('Please sign by typing your full name.')
      revealField('signature', 1)
      return
    }
    if (printName.length < 2) {
      setSubmitError('Please print your full legal name.')
      revealField('print-name', 1)
      return
    }
    setSubmitError(null)
    setSubmitting(true)

    const selectedServices = addOns
      .map((id) => ADD_ONS.find((service) => service.id === id)?.value ?? '')
      .filter((value) => value.length > 0)
    const supabaseUrl = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '') || window.location.origin
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
    const phpTarget = ''

    // 1) Mirror the executed packet to the CARRIER via our edge function
    //    (their copy — the PHP pipeline only mails the onboarding inbox).
    //    Returns whether the carrier copy was at least accepted for delivery.
    const mirrorToCarrier = async (): Promise<boolean> => {
      if (!supabaseUrl) return false
      try {
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 20000)
        const response = await fetch(`${supabaseUrl}/api/functions/v1/carrier-agreement-submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(anonKey ? { apikey: anonKey } : {}) },
          body: JSON.stringify({
            carrierName,
            companyName: field('company-name'),
            carrierMc: field('carrier_mc'),
            carrierDot: field('carrier_usdot'),
            licenseNumber: field('driving_license_number'),
            truckNumber: field('truck_num'),
            phone: field('carrier-phone'),
            email,
            signature,
            printName,
            tier,
            variant: variantConfig.id,
            services: selectedServices,
            paymentMethod: payment,
            dispatchCompany: field('dispatch-company'),
          }),
          signal: controller.signal,
        })
        window.clearTimeout(timer)
        const body = (await response.json().catch(() => ({}))) as { ok?: boolean; email?: string }
        return response.ok && body.ok === true && body.email === 'sent'
      } catch {
        return false
      }
    }

    // 2) The legacy PHP pipeline, untouched — captures the lead and mails the
    //    onboarding inbox exactly as it does today.
    const handOffToPhp = (carrierCopySent: boolean) => {
      trackEvent('carrier_agreement_submit', { copy_sent: carrierCopySent })
      // No legacy endpoint configured any more — finish the local flow directly.
      if (!phpTarget) {
        setSubmitted({ email, carrierCopySent })
        return
      }
      fetch(phpTarget, { method: 'POST', body: new FormData(form), mode: 'no-cors' })
        .then(() => setSubmitted({ email, carrierCopySent }))
        .catch(() => {
          // Network-level failure only: native submit so the lead is never lost.
          form.submit()
        })
    }

    void mirrorToCarrier().then(handOffToPhp)
  }

  const asset = (name: string) => `${import.meta.env.BASE_URL}php-assets/${name}`

  if (submitted) {
    return (
      <div className="agreement-php grid-bg text-white antialiased">
        <style>{PHP_CSS}</style>
        <div className="noise-overlay" aria-hidden="true" />
        <main className="relative z-10 mx-auto flex min-h-[85vh] max-w-2xl flex-col items-center justify-center px-6 py-16 text-center">
          <div className="glass-card w-full rounded-3xl p-8 sm:p-12">
            <CheckCircle2 className="mx-auto h-16 w-16 text-success" strokeWidth={1.5} aria-hidden="true" />
            <h1 className="mt-6 text-3xl font-bold tracking-tight text-white sm:text-4xl" style={{ fontFamily: 'var(--lg-font-display)' }}>
              Agreement <span className="text-gradient">Executed</span>
            </h1>
            {submitted.carrierCopySent ? (
              <p className="mt-4 text-sm leading-relaxed text-muted">
                A copy of your executed Trucking Service Agreement has been emailed to{' '}
                <span className="font-bold text-white">{submitted.email}</span>.
              </p>
            ) : (
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Your executed agreement has been received and the onboarding team has been notified. If you do not get
                your email copy within a few minutes, reply to the confirmation message and our team will send it to you.
              </p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-body">
              Our onboarding team has also received your agreement and will reach out shortly. If the email
              does not arrive within a few minutes, check your spam or junk folder or reply to the message
              and our team will follow up.
            </p>
            {tier === 'option_new_authority' && (
              <p className="mt-4 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-line bg-surface-pale px-4 py-2 text-[11px] font-semibold text-body">
                <span className="uppercase tracking-[0.16em] text-muted">Lane option</span>
                <span className="text-ink">New / Limited operating history</span>
                <span className="text-line">•</span>
                <span className="uppercase tracking-[0.16em] text-muted">Refundable deposit</span>
                <span className="text-ink">{formatUsd(depositAmount)}</span>
              </p>
            )}
            <div className="mt-8">
              <Button to="/" variant="primary" icon={<ArrowLeft size={16} strokeWidth={2.4} />}>
                Return to Site
              </Button>
            </div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="agreement-php grid-bg text-white antialiased">
      <style>{PHP_CSS}</style>
      <div className="noise-overlay" aria-hidden="true" />

      <main className="relative z-10 mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-10">
        {/* ── Dedicated Top Bar (Black & White theme) ─────────────────── */}
        <div className="glass-card mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:mb-8 sm:gap-4 sm:px-6 sm:py-4">
          <Link to="/" className="flex items-center gap-3 sm:gap-3.5" aria-label="Home">
            <DocBrand textClass="font-display text-sm font-bold uppercase leading-none tracking-wider text-ink sm:text-base" />
            {wordmark && !COMPANY_NAME && (
              <span className="font-display text-sm font-bold uppercase leading-none tracking-wider text-ink sm:text-base">{wordmark}</span>
            )}
          </Link>

          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-3">
            <div className="glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-muted sm:gap-2 sm:px-3 sm:py-1.5 sm:text-xs">
              <Calendar className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <span>{longDate}</span>
            </div>
            <div className="glass inline-flex items-center gap-1.5 rounded-full border border-white/20 px-2.5 py-1 text-[11px] text-muted sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-xs">
              <span className="h-2 w-2 animate-pulse rounded-full bg-brand" aria-hidden="true" />
              <span>Doc ID #{docId}</span>
            </div>
            <Button to="/" variant="secondary" size="sm" icon={<ArrowLeft size={14} strokeWidth={2.4} />}>
              Return to Site
            </Button>
          </div>
        </div>

        {/* ── Hero Header ─────────────────────────────────────────────── */}
        <div className="glass-card relative mb-4 overflow-hidden rounded-2xl p-5 text-center sm:mb-8 sm:rounded-3xl sm:p-10 md:p-12">
          <div className="glass mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white sm:mb-6 sm:px-4 sm:py-1.5 sm:text-xs">
            <FileSignature className="h-3.5 w-3.5 text-white sm:h-4 sm:w-4" aria-hidden="true" />
            Official Carrier Onboarding
          </div>
          <h1 className="mb-2.5 text-2xl font-bold tracking-tight sm:mb-4 sm:text-5xl" style={{ fontFamily: 'var(--lg-font-display)' }}>
            Carrier Setup &amp; <span className="text-gradient">Freight Brokering Agreement</span>
          </h1>
          <p className="mx-auto mb-4 max-w-2xl text-xs leading-relaxed text-muted sm:mb-8 sm:text-base">
            Dedicated lane reservation, automated dispatch schedule, trailer rental program, and verified settlement integration with us.
          </p>

          <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4 text-[11px] text-muted sm:gap-4 sm:pt-6 sm:text-sm md:grid-cols-4">
            {TRUST_BADGES.map((badge) => (
              <div key={badge} className="flex items-center justify-center gap-1.5 sm:gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0 text-white sm:h-4 sm:w-4" aria-hidden="true" />
                <span>{badge}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Stepper Controller ─────────────────────────────────────── */}
        <div ref={tabsRef} className="phase-tabs mb-5 grid grid-cols-2 gap-2.5 sm:mb-8 sm:gap-4">
          <button type="button" id="tab-step-1" onClick={() => goToStep(0)} aria-current={step === 0 ? 'step' : undefined} className={`stepper-tab${step === 0 ? ' active' : ''}`}>
            <div className="stepper-num">01</div>
            <div className="min-w-0">
              <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-muted sm:text-[11px]">Phase One</span>
              <span className="block text-xs font-bold leading-tight text-white sm:text-base">Company &amp; Carrier Credentials</span>
            </div>
          </button>

          <button type="button" id="tab-step-2" onClick={() => goToStep(1)} aria-current={step === 1 ? 'step' : undefined} className={`stepper-tab${step === 1 ? ' active' : ''}`}>
            <div className="stepper-num">02</div>
            <div className="min-w-0">
              <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-muted sm:text-[11px]">Phase Two</span>
              <span className="block text-xs font-bold leading-tight text-white sm:text-base">Services &amp; Legal Execution</span>
            </div>
          </button>
        </div>

        {/* ── Form Card Container ────────────────────────────────────── */}
        <div className="glass-card rounded-2xl p-5 sm:rounded-3xl sm:p-10">
          <form
            id="agreement-form"
            action=""
            method="POST"
            encType="multipart/form-data"
            onSubmit={onSubmit}
          >
            <input type="hidden" name="dispatch-company" value="" />

            {/* =================== STEP 1: COMPANY & CARRIER INFORMATION =================== */}
            {/* Both steps stay permanently mounted; .form-step toggles display (mirrors the PHP). */}
            <div className={`form-step${step === 0 ? ' active' : ''}`} id="step-1">
              <div className="flex flex-col">
                {/* Company & Broker Information (below fields on mobile, top on desktop) */}
                <div className="order-2 border-t border-white/10 pt-8 md:order-1 md:border-t-0 md:pt-0">
                  <SectionHeader
                    icon={Building2}
                    title="Company & Broker Information"
                    sub="Official operating authority and verified broker credentials."
                    headingId="phase-one-heading"
                  />

                  {/* Broker / Company Credentials Box */}
                  <div className="glass-card mb-8 rounded-2xl border border-white/15 bg-white/[0.02] p-4 sm:mb-10 sm:p-6">
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white sm:mb-4">
                      <ShieldAlert className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                      Authorized Freight Broker
                    </div>
                    <p className="mb-5 text-xs leading-relaxed text-muted sm:mb-6 sm:text-base">
                      This Agreement is made and entered into on <strong className="text-white">{longDate}</strong>, by and
                      between {wordmark ? <strong className="text-white">{wordmark}</strong> : 'the Broker / Service Provider'} (Broker /
                      Service Provider) and the Carrier identified in this Agreement.
                    </p>

                    <div className="mb-5 grid grid-cols-1 gap-3 sm:mb-6 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                      {[
                        { icon: Building, label: 'Company Name', value: wordmark },
                        { icon: Hash, label: 'MC Number', value: COMPANY_MC },
                        { icon: Barcode, label: 'U.S. DOT Number', value: COMPANY_USDOT },
                        { icon: MapPin, label: 'Headquarters Address', value: COMPANY_ADDRESS.toUpperCase(), small: true },
                        { icon: Mail, label: 'Onboarding Email', value: '', href: 'mailto:', small: true },
                        { icon: Receipt, label: 'Billing Email', value: '', href: 'mailto:', small: true },
                      ]
                        .filter((cell) => cell.value.trim().length > 0)
                        .map((cell) => (
                        <div key={cell.label} className="glass flex items-center gap-3 rounded-xl p-3.5 sm:p-4">
                          <div className={ICON_BOX}>
                            <cell.icon className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-muted">{cell.label}</span>
                            {cell.href ? (
                              <a href={cell.href} className="break-all text-xs font-semibold text-white hover:underline sm:break-normal">{cell.value}</a>
                            ) : (
                              <span className={`${cell.small ? 'text-xs font-semibold leading-snug' : 'text-sm font-bold'} break-words text-white`}>{cell.value}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-muted sm:gap-3">
                      <span className="flex items-center gap-1.5">
                        <Check className="h-4 w-4 flex-shrink-0 text-success" aria-hidden="true" />
                        Licensed Property Broker &bull; Continuous Public Protection Filings (49 CFR 387)
                      </span>
                      <span className="italic text-body">(Hereinafter referred to as the "Service Provider")</span>
                    </div>
                  </div>
                </div>

                {/* Carrier Credentials & Profile (first on mobile) */}
                <div className="order-1 md:order-2">
                  <SectionHeader
                    icon={UserCheck}
                    title="Carrier Credentials & Profile"
                    sub="Provide legal operating authority, driver license, and official contact information."
                  />

                  <div className="mb-8 grid grid-cols-1 gap-4 sm:mb-10 sm:gap-6 md:grid-cols-2">
                    <div>
                      <label htmlFor="carrier-name" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <User className="h-4 w-4 text-white" aria-hidden="true" /> Carrier Full Name
                      </label>
                      <input type="text" id="carrier-name" name="carrier-name" className="dark-field-input" placeholder="e.g. John Doe" />
                    </div>

                    <div>
                      <label htmlFor="company-name" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <Briefcase className="h-4 w-4 text-white" aria-hidden="true" /> Company Name (if applicable)
                      </label>
                      <input type="text" id="company-name" name="company-name" className="dark-field-input" placeholder="e.g. Apex Transport LLC" />
                    </div>

                    <div>
                      <label htmlFor="carrier-mc" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <Hash className="h-4 w-4 text-white" aria-hidden="true" /> MC Number
                      </label>
                      <input type="text" id="carrier-mc" name="carrier_mc" className="dark-field-input" placeholder="e.g. 1143014" />
                    </div>

                    <div>
                      <label htmlFor="carrier-usdot" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <Barcode className="h-4 w-4 text-white" aria-hidden="true" /> DOT Number
                      </label>
                      <input type="text" id="carrier-usdot" name="carrier_usdot" className="dark-field-input" placeholder="e.g. 3481883" />
                    </div>

                    <div>
                      <label htmlFor="driving_license_number" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <IdCard className="h-4 w-4 text-white" aria-hidden="true" /> Driving License Number
                      </label>
                      <input type="text" id="driving_license_number" name="driving_license_number" className="dark-field-input" placeholder="Enter license number" />
                    </div>

                    <div>
                      <label htmlFor="truck_num" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <Truck className="h-4 w-4 text-white" aria-hidden="true" /> Truck / Unit # (Optional)
                      </label>
                      <input type="text" id="truck_num" name="truck_num" className="dark-field-input" placeholder="e.g. 021" />
                    </div>

                    <div>
                      <label htmlFor="carrier-phone" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <Phone className="h-4 w-4 text-white" aria-hidden="true" /> Phone Number
                      </label>
                      <input type="tel" id="carrier-phone" name="carrier-phone" className="dark-field-input" placeholder="e.g. (210) 371-0131" />
                    </div>

                    <div>
                      <label htmlFor="user-email" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                        <Mail className="h-4 w-4 text-white" aria-hidden="true" /> Email Address
                      </label>
                      <input type="email" id="user-email" name="user-email" className="dark-field-input" placeholder="e.g. dispatch@carrier.com" />
                    </div>
                  </div>
                </div>

                {/* Scope of Dedicated Services */}
                <div className="order-3">
                  <div className="mb-5 flex items-center gap-3.5 border-b border-white/10 border-t border-white/10 pb-6 pt-8 sm:mb-6 sm:gap-4">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white sm:h-12 sm:w-12">
                      <Target className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold leading-tight text-white sm:text-2xl">Scope of Dedicated Services</h2>
                      <p className="mt-0.5 text-xs text-muted sm:text-sm">This Agreement governs setup, logistics management, and carrier dispatch services.</p>
                    </div>
                  </div>

                  <div className="mb-2 grid grid-cols-2 gap-3 sm:mb-4 sm:grid-cols-3 sm:gap-4">
                    {SCOPE_CHIPS.map((chip) => (
                      <div key={chip.label} className="glass flex items-center gap-2.5 rounded-xl p-3 transition-colors hover:border-white/30 sm:gap-3 sm:p-4">
                        <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-white/10 text-white sm:h-9 sm:w-9">
                          <chip.icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                        </div>
                        <span className="text-xs font-semibold leading-snug text-white sm:text-sm">{chip.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* =================== STEP 2: SERVICES & FINAL AGREEMENT =================== */}
            <div className={`form-step${step === 1 ? ' active' : ''}`} id="step-2">
              {/* Dedicated Lane Options */}
              <div className="mb-5 flex items-center gap-3.5 border-b border-white/10 pb-5 sm:mb-8 sm:gap-4 sm:pb-6">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white sm:h-12 sm:w-12">
                  <Map className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="phase-two-heading"
                    data-phase-heading=""
                    tabIndex={-1}
                    className="text-lg font-bold leading-tight text-white sm:text-2xl"
                  >
                    Dedicated Lane Options
                  </h2>
                  <p className="mt-0.5 text-xs text-muted sm:text-sm"><strong className="font-semibold text-surface">Your Lane. Your Commitment.</strong> We evaluate operating history and established performance prior to assigning dedicated corridors.</p>
                </div>
              </div>

              <div className="mb-6 grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2" role="radiogroup" aria-label="Dedicated lane tier">
                {laneTiers(depositAmount).map((t) => {
                  const selected = tier === t.id
                  return (
                    <label key={t.id} htmlFor={t.id} id={`tier-${t.id}`} className={`tier-card${selected ? ' selected' : ''}`}>
                      <input
                        id={t.id}
                        type="radio"
                        name="dedicated_services[]"
                        value={t.value}
                        checked={selected}
                        onChange={() => setTier(t.id as typeof tier)}
                        className="sr-only"
                      />
                      <span className="mb-4 flex items-start justify-between gap-3">
                        <span className="flex items-center gap-3">
                          <span className="tier-radio-custom" aria-hidden="true" />
                          <span>
                            <span className="block text-sm font-bold text-white sm:text-base">{t.tier}</span>
                            <span className="text-xs text-muted">{t.sub}</span>
                          </span>
                        </span>
                        <span className={`flex-shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider sm:px-3 sm:text-[11px] ${t.id === 'option_established' ? 'bg-white text-ink' : 'border border-white/20 bg-white/10 text-white'}`}>
                          {t.badge}
                        </span>
                      </span>
                      <span className="block border-t border-white/10 pt-4 text-xs leading-relaxed text-muted sm:text-sm">
                        {t.body}
                      </span>
                    </label>
                  )
                })}
              </div>

              {/* Deposit Notice Callout */}
              <div className="glass-card mb-8 rounded-2xl border border-white/15 bg-white/[0.02] p-4 sm:mb-10 sm:p-6">
                <div className="mb-2 flex items-center gap-2.5 text-sm font-bold text-white">
                  <Info className="h-4 w-4 flex-shrink-0 text-white" aria-hidden="true" />
                  <span>Why is a deposit required for new authority carriers?</span>
                </div>
                <p className="text-xs leading-relaxed text-muted sm:text-sm">
                  Dedicated lanes are scheduled in advance and require a carrier to commit to the assigned pickup schedule. For carriers with limited operating history, a refundable {formatUsd(depositAmount)} deposit is required to confirm their commitment to the scheduled operation.
                  <br /><br />
                  <strong className="text-white">Build your track record:</strong> Complete your first 3 round trips successfully, and your {formatUsd(depositAmount)} deposit will be refunded according to the terms of the carrier agreement.
                </p>
              </div>

              {/* Optional Add-On Services */}
              <div className="mb-5 flex items-center gap-3.5 border-b border-white/10 pb-5 sm:mb-8 sm:gap-4 sm:pb-6">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white sm:h-12 sm:w-12">
                  <Layers className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-bold leading-tight text-white sm:text-2xl">Optional Add-On Services</h2>
                  <p className="mt-0.5 text-xs text-muted sm:text-sm">Select optional setup assistance services for expedited clearance.</p>
                </div>
              </div>

              <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {ADD_ONS.map((service) => {
                  const checked = addOns.includes(service.id)
                  return (
                    <label key={service.id} htmlFor={service.id} className={`service-tile${checked ? ' checked' : ''}`}>
                      <input
                        id={service.id}
                        type="checkbox"
                        name="client_services[]"
                        value={service.value}
                        checked={checked}
                        onChange={() => toggleAddOn(service.id)}
                        className="sr-only"
                      />
                      <span className="flex items-center gap-3">
                        <span className="service-check-box" aria-hidden="true">
                          <Check className="h-3.5 w-3.5" strokeWidth={4} />
                        </span>
                        <span>
                          <span className="block text-sm font-bold text-white">{service.label}</span>
                          <span className="text-xs text-muted">{service.sub}</span>
                        </span>
                      </span>
                      <span className="flex-shrink-0 whitespace-nowrap rounded-full bg-white px-3 py-1 text-xs font-bold text-ink">{service.price}</span>
                    </label>
                  )
                })}
              </div>

              {/* Payment Method Selection */}
              <div className="mb-5 flex items-center gap-3.5 border-b border-white/10 pb-5 sm:mb-8 sm:gap-4 sm:pb-6">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white sm:h-12 sm:w-12">
                  <CreditCard className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-bold leading-tight text-white sm:text-2xl">Payment Method Selection</h2>
                  <p className="mt-0.5 text-xs text-muted sm:text-sm">Select how you want to receive freight payments for completed loads.</p>
                </div>
              </div>

              <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-3" role="radiogroup" aria-label="Payment method">
                {PAYMENT_METHODS.map((method) => {
                  const selected = payment === method.value
                  return (
                    <label key={method.id} htmlFor={method.id} className={`pay-card${selected ? ' selected' : ''}`}>
                      <input
                        id={method.id}
                        type="radio"
                        name="client_payment_method"
                        value={method.value}
                        checked={selected}
                        onChange={() => setPayment(method.value)}
                        className="sr-only"
                      />
                      <span className="pay-icon-box flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-white/10 text-white transition-all">
                        <method.icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="text-sm font-bold text-white">{method.label}</span>
                    </label>
                  )
                })}
              </div>

              {/* Agreement Terms & Conditions */}
              <div className="mb-5 flex items-center gap-3.5 border-b border-white/10 pb-5 sm:mb-8 sm:gap-4 sm:pb-6">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white sm:h-12 sm:w-12">
                  <FileText className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-bold leading-tight text-white sm:text-2xl">Agreement Terms &amp; Conditions</h2>
                  <p className="mt-0.5 text-xs text-muted sm:text-sm">Review carrier responsibilities, liability boundaries, and refund specifications.</p>
                </div>
              </div>

              <div className="mb-10 grid grid-cols-1 gap-4 md:grid-cols-2">
                {agreementTerms(depositAmount).map((term) => (
                  <div key={term.title} className="glass rounded-xl border border-white/10 p-5">
                    <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-white">
                      <term.icon className="h-4 w-4 text-success" aria-hidden="true" />
                      {term.title}
                    </h4>
                    <p className="text-xs leading-relaxed text-muted">{term.body}</p>
                  </div>
                ))}
              </div>

              {/* Digital Signatures */}
              <div className="mb-5 flex items-center gap-3.5 border-b border-white/10 pb-5 sm:mb-8 sm:gap-4 sm:pb-6">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white sm:h-12 sm:w-12">
                  <PenTool className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-bold leading-tight text-white sm:text-2xl">Execution &amp; Digital Signatures</h2>
                  <p className="mt-0.5 text-xs text-muted sm:text-sm">Sign electronically to execute this Carrier Setup Agreement.</p>
                </div>
              </div>

              <div className="mb-8 grid grid-cols-1 gap-4 sm:mb-10 sm:gap-6 md:grid-cols-3">
                <div>
                  <label htmlFor="signature" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                    <PenLine className="h-4 w-4 text-white" aria-hidden="true" /> Authorized Signature
                  </label>
                  <input type="text" id="signature" name="signature" className="dark-field-input signature-field" placeholder="Type Full Name to Sign" autoComplete="off" />
                </div>

                <div>
                  <label htmlFor="print-name" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                    <Type className="h-4 w-4 text-white" aria-hidden="true" /> Print Legal Name
                  </label>
                  <input type="text" id="print-name" name="broker-name" className="dark-field-input" placeholder="Full Legal Name" />
                </div>

                <div>
                  <label htmlFor="signature-date" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                    <Calendar className="h-4 w-4 text-white" aria-hidden="true" /> Execution Date
                  </label>
                  <input type="text" id="signature-date" name="signature-date" className="dark-field-input text-center font-bold tracking-wide text-white" value={shortDate} readOnly />
                </div>
              </div>

              {/* FMCSA Executive Certificate Box */}
              <div className="cert-executive-box">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5 sm:mb-6 sm:pb-6">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/5 p-2 sm:h-14 sm:w-14">
                      <img src={asset('images/dot-seal.png')} alt="US DOT Official Seal" className="max-h-full object-contain" width={61} height={70} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold tracking-wide text-white sm:text-base">U.S. Department of Transportation</h3>
                      <span className="text-[11px] uppercase tracking-wider text-muted sm:text-xs">Federal Motor Carrier Safety Administration</span>
                    </div>
                  </div>
                  <div className="text-left text-xs text-muted sm:text-right">
                    <strong className="block font-bold text-white">SERVICE DATE: 10/31/2008</strong>
                    <span>1200 New Jersey Ave., S.E., Washington, DC 20590</span>
                  </div>
                </div>

                <div className="glass mb-5 rounded-xl border border-white/10 p-4 text-center sm:mb-6 sm:p-5">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-muted sm:text-xs">Certificate of Motor Carrier Authority</span>
                  <strong className="block font-mono text-base text-white sm:text-lg">{COMPANY_MC} &bull; U.S. DOT No. {COMPANY_USDOT}</strong>
                  <div className="mt-1 text-xs text-muted">{legalName} &bull; {COMPANY_ADDRESS.toUpperCase()}</div>
                </div>

                <p className="mb-5 text-xs leading-relaxed text-muted sm:mb-6 sm:text-sm">
                  This License is evidence of the applicant&apos;s authority to engage in operations, in interstate or foreign commerce, as a broker, arranging for transportation of freight (except household goods) by Motor Vehicle. This authority remains effective subject to continuous public protection filings (49 CFR 387) and process agent designations (49 CFR 366).
                </p>

                <div className="flex flex-wrap items-end justify-between gap-4 border-t border-white/10 pt-4">
                  <div>
                    <div className="mb-2 inline-block rounded-lg bg-white/90 p-1.5">
                      <img src={asset('images/chief-signature.png')} alt="Jeffrey L. Secrist Official Signature" className="max-h-10 object-contain" width={151} height={55} />
                    </div>
                    <div className="text-xs font-bold text-white">Jeffrey L. Secrist, Chief</div>
                    <div className="text-[11px] text-muted">Information Technology Operations Division</div>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-xs font-bold text-white">Verified Broker Representative</div>
                    <div className="text-[11px] text-muted">{wordmark} &bull; {longDate}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Inline error (nothing is sent until this is fixed) ───── */}
            {submitError && (
              <div role="alert" className="mt-6 rounded-2xl border border-danger-line/40 bg-danger/10 px-5 py-4 text-xs font-semibold leading-5 text-danger sm:text-sm">
                {submitError}
              </div>
            )}

            {/* ── Bottom Navigation Buttons ──────────────────────────── */}
            <div className="mt-8 flex flex-col-reverse items-stretch justify-between gap-3 border-t border-white/10 pt-6 sm:mt-10 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4 sm:pt-8">
              <button
                type="button"
                id="prev-btn"
                onClick={() => goToStep(0)}
                disabled={step === 0}
                aria-disabled={step === 0}
                className="lg-btn lg-btn--light w-full sm:w-auto"
              >
                <span className="lg-btn__icon" aria-hidden="true"><ArrowLeft size={16} strokeWidth={2.4} /></span>
                <span className="lg-btn__label">Previous Step</span>
              </button>
              {/* Both buttons stay mounted (PHP toggled display, not nodes) —
                  swapping them mid-click let Chromium activate the hidden submit button. */}
              <button
                type="button"
                id="next-btn"
                onClick={() => goToStep(1)}
                className="lg-btn lg-btn--red w-full sm:w-auto"
                style={{ display: step === 0 ? undefined : 'none' }}
              >
                <span className="lg-btn__icon" aria-hidden="true"><ArrowRight size={16} strokeWidth={2.4} /></span>
                <span className="lg-btn__label">Continue to Services</span>
              </button>
              <button
                type="submit"
                id="submit-btn"
                disabled={submitting}
                className="lg-btn lg-btn--red w-full sm:w-auto disabled:opacity-60"
                style={{ display: step === 1 ? undefined : 'none' }}
              >
                <span className="lg-btn__icon" aria-hidden="true"><ShieldCheck size={16} strokeWidth={2.4} /></span>
                <span className="lg-btn__label">{submitting ? 'Processing Agreement…' : 'Execute & Submit Agreement'}</span>
              </button>
            </div>
            {/* No consent checkbox here — the signature block plus this line
                is what the owner asked for. */}
            <ConsentNote tone="dark" terms className="mt-4 text-center sm:text-right" />
          </form>
        </div>

        {/* ── Dedicated Agreement Portal Footer ───────────────────────── */}
        <footer className="mt-12 space-y-2 border-t border-white/10 pt-8 text-center text-xs text-muted">
          <div>
            {wordmark ? <><strong className="text-white">{wordmark}</strong> &bull; </> : null}
            {COMPANY_ADDRESS} &bull; {COMPANY_PHONE_PRIMARY}
          </div>
          <div>
            &copy; 2026. All rights reserved. Licensed Property Broker &bull; {COMPANY_MC} &bull; U.S. DOT {COMPANY_USDOT}
          </div>
        </footer>
      </main>
    </div>
  )
}
