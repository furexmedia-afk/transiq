/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  COMPANY CONFIG — single source of truth for brand identity.
 *
 *  Everything the product prints (navbar, footer, page titles, agreements,
 *  RateCons, emails, PDF letterheads, tracking IDs) reads from this file.
 *  Change a value here and the whole app follows on the next build.
 *
 *  Consumers must still degrade gracefully (hide the element, drop the
 *  sentence) if a value is emptied — never print "undefined", "null" or a
 *  stray dash.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** Trading name, e.g. "Acme Logistics". Empty → no name is shown anywhere. */
export const COMPANY_NAME: string = ''

/** Legal entity for contracts/PDFs, e.g. "Acme Logistics LLC". Falls back to COMPANY_NAME. */
export const COMPANY_LEGAL_NAME: string = ''

/** Compact identity used for marks, doc IDs and short labels. */
export const COMPANY_SHORT: string = ''

/** Primary contact email, e.g. "dispatch@acme.com". */
export const COMPANY_EMAIL: string = ''

/**
 * The four published numbers, in display order. The first is the primary
 * number: every single-number placement (header, hero call card, insurance
 * call buttons, sticky mobile bar, email signatures, PDFs) uses it, while
 * multi-number placements (footer Contact Us, Contact page) list all four.
 */
export const COMPANY_PHONES: readonly string[] = []

/** Primary phone. */
export const COMPANY_PHONE_PRIMARY: string = COMPANY_PHONES[0] ?? ''

/** Primary phone, e.g. "+1 (312) 555-0142". Alias of COMPANY_PHONE_PRIMARY. */
export const COMPANY_PHONE: string = COMPANY_PHONE_PRIMARY

/**
 * Neutral EXAMPLE phone used only as an input placeholder in public forms.
 * Never one of our own numbers — a placeholder is a hint, not a contact.
 */
export const FORM_PHONE_PLACEHOLDER: string = '(555) 123-4567'

/**
 * Owner inbox for insurance applications + COI requests (round 15).
 * Both the client copy and the owner copy go to onboarding@; the owner copy
 * LEAVES from notifications@ so it is not a self-send (which Spam-filters).
 */
export const INSURANCE_OWNER_EMAIL = ''

/** The sender used for every OWNER copy (client copies keep their flow box). */
export const OWNER_COPY_SENDER_EMAIL = ''

/** Owner inbox that receives quote-form requests (also a Company Setting). */
export const QUOTE_OWNER_EMAIL = ''

/** "+1-555-123-4567" — E.164 form for schema.org / JSON-LD. */
export const COMPANY_PHONE_E164: string = ''

/** tel: href for any published number: "tel:+15551234567". */
export function telHref(phone: string): string {
  const digits = String(phone).replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('1')) return `tel:+${digits}`
  if (digits.length === 10) return `tel:+1${digits}`
  return `tel:${digits}`
}

/** Single-line address, e.g. "123 Main St., Anytown, ST 12345". */
export const COMPANY_ADDRESS: string = ''

/** Public website, e.g. "https://acme.com". */
export const COMPANY_WEBSITE: string = ''

/** FMCSA operating authority numbers. */
export const COMPANY_MC: string = ''
export const COMPANY_USDOT: string = ''

/**
 * Logo lockup for the whole product. The value identifies the brand mark that
 * <LogoMark/> / <LogoFull/> draw (see src/components/brand/Logo.tsx) — the
 * components render the square-and-outline mark with the short initials plus
 * the wordmark. Empty → neutral placeholder mark.
 */
export const COMPANY_LOGO: string = ''

/* ── Launch / SEO / analytics (Round 11) ───────────────────────────────────── */

/** Canonical origin — every canonical URL, sitemap entry and OG URL uses this. */
export const SITE_URL: string = ''

/**
 * GA4 Measurement ID, e.g. "G-XXXXXXXXXX". Leave empty and nothing loads: the
 * cookie banner stays, but no analytics script is ever injected. Paste the ID
 * here, rebuild, deploy — no other file has to change.
 */
export const GA4_MEASUREMENT_ID: string = ''

/**
 * Google Search Console verification token (the value of the
 * <meta name="google-site-verification"> tag). Empty = tag omitted.
 */
export const GOOGLE_SITE_VERIFICATION: string = ''

/** Profile URLs for schema.org sameAs. Empty array = property omitted. */
export const SOCIAL_PROFILES: readonly string[] = []

/** Governing law for the Terms page and dispute wording. */
export const GOVERNING_STATE: string = ''

/** Office hours — drives LocalBusiness openingHoursSpecification. */
export const OPENING_HOURS: readonly { days: readonly string[]; opens: string; closes: string }[] = []

/* ── Derived helpers (do not edit) ─────────────────────────────────────────── */

const clean = (v: string) => v.trim()

/** Trading name, or '' when unset. */
export const name: string = clean(COMPANY_NAME)

/** Legal name for documents, falling back to the trading name. */
export const legalName: string = clean(COMPANY_LEGAL_NAME) || clean(COMPANY_NAME)

export const hasName = name.length > 0
export const hasLegalName = legalName.length > 0

/** Use where a noun is needed and the name may be blank: companyOr('our company'). */
export function companyOr(fallback: string): string {
  return name || fallback
}

/** Logo text shown when COMPANY_LOGO is empty — neutral, never a real brand. */
export const LOGO_PLACEHOLDER: string = ''

/** Wordmark text: real name when configured, neutral placeholder otherwise. */
export const wordmark: string = name || LOGO_PLACEHOLDER

/** Uppercase wordmark used by the navbar, footer watermark and chrome. */
export const wordmarkUpper: string = (name || legalName).toUpperCase()

/** Initials for compact marks ('' when there is no name). */
export const initials: string = (clean(COMPANY_SHORT) || name)
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((w) => w[0]?.toUpperCase() ?? '')
  .join('')

/** <title> text for the public site. */
export const SITE_TITLE: string = name ? `${name} — Freight & Carrier Solutions` : 'Freight & Carrier Solutions'

/** Copyright line, e.g. "© 2026 Acme Logistics. All rights reserved." */
export function copyright(year = new Date().getFullYear()): string {
  return name ? `© ${year} ${name}. All rights reserved.` : `© ${year}. All rights reserved.`
}

/** ["123 Main St.", "Anytown", "ST 12345"] — [] when unset. */
export function addressParts(): string[] {
  return clean(COMPANY_ADDRESS)
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
}

/** "Anytown, ST 12345" style line when an address is set. */
export function cityLine(): string {
  const parts = addressParts()
  if (!parts.length) return ''
  return parts.length >= 2 ? parts.slice(-2).join(', ') : parts[0]
}

/** "Las Vegas, NV" style city + state, no ZIP (headline/label use). */
export function cityState(): string {
  const parts = addressParts()
  if (parts.length < 2) return parts[0] ?? ''
  return parts
    .slice(-2)
    .join(', ')
    .replace(/\s+\d{5}(-\d{4})?$/, '')
}

/** First line of the street address, e.g. "123 Main St.". */
export function addressLine1(): string {
  return addressParts()[0] ?? ''
}

/** "MC-123456 · USDOT 1234567" — authority line for chrome and footers. */
export function authorityLine(): string {
  return [clean(COMPANY_MC), clean(COMPANY_USDOT) && `USDOT ${clean(COMPANY_USDOT)}`]
    .filter(Boolean)
    .join(' · ')
}

/** "MC-123456 • U.S. DOT No. 1234567" — long form used by legal documents. */
export function authorityLineLong(): string {
  return [clean(COMPANY_MC), clean(COMPANY_USDOT) && `U.S. DOT No. ${clean(COMPANY_USDOT)}`]
    .filter(Boolean)
    .join(' • ')
}

/**
 * Google Maps embed URL built from COMPANY_ADDRESS, so the map can never drift
 * from the config. No coordinates, no place IDs, no stored embed links.
 */
export function mapsEmbedUrl(zoom = 15): string {
  return `https://maps.google.com/maps?q=${encodeURIComponent(COMPANY_ADDRESS)}&z=${zoom}&output=embed`
}

/** "Open in Maps" link built from COMPANY_ADDRESS (opens in a new tab). */
export function mapsSearchUrl(): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(COMPANY_ADDRESS)}`
}

/** Prefix for NEW load / tracking IDs. Existing IDs keep their value (see alias map). */
export const LOAD_ID_PREFIX: string = ''

/** Display form of a tracking ID for inputs/placeholders: "8K3M92X". */
export const LOAD_ID_EXAMPLE: string = `8K3M92X`

/* ─────────────────────────────────────────────────────────────────────────────
 *  COMPANY DETAILS — provided, ready to enable.
 *
 *  The site currently renders WITHOUT details (all values above are empty and
 *  every consumer degrades gracefully). To show the details below, paste the
 *  values into the matching exports above and rebuild:
 *
 *    COMPANY_NAME          = ''
 *    COMPANY_LEGAL_NAME    = ''
 *    COMPANY_SHORT         = ''
 *    COMPANY_ADDRESS       = '64 Tamarron Cliffs St., Las Vegas, NV 89148'
 *    COMPANY_PHONES        = ['(702) 495-6260', '(702) 508-6178', '(702) 495-6204', '(702) 508-9784']
 *    COMPANY_EMAIL         = 'billing@unitedworldexpressinc.com'
 *    COMPANY_WEBSITE       = 'https://unitedworldexpressinc.com'
 *    COMPANY_MC            = 'MC-627440'
 *    COMPANY_USDOT         = '2240914'
 *    INSURANCE_OWNER_EMAIL = 'onboarding@unitedworldexpressinc.com'
 *    QUOTE_OWNER_EMAIL     = 'onboarding@unitedworldexpressinc.com'
 *    OWNER_COPY_SENDER_EMAIL = '' (pick the notifications inbox)
 * ──────────────────────────────────────────────────────────────────────────── */
