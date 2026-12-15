/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  SEO head manager.
 *
 *  One component owns every per-page head tag: <title>, description, canonical,
 *  Open Graph, Twitter card, robots and JSON-LD. It works like react-helmet-async
 *  (a mounted component writes to <head>) but with no extra dependency and no
 *  React 19 peer conflict — and, crucially, the same tag list is serialised into
 *  static HTML by scripts/prerender.mjs, so crawlers get real titles,
 *  descriptions and structured data without executing JavaScript.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { useEffect } from 'react'
import {
  COMPANY_ADDRESS,
  COMPANY_EMAIL,
  COMPANY_NAME,
  COMPANY_PHONE_E164,
  OPENING_HOURS,
  SITE_URL,
  legalName,
  SOCIAL_PROFILES,
} from '@/config/company'

export const DEFAULT_OG_IMAGE = '/og/og.jpg'

export interface BreadcrumbItem {
  name: string
  /** Site-relative path, e.g. "/carrier-services". */
  path: string
}

export interface SeoProps {
  /** Under 60 characters, keywords first. The brand suffix is added automatically. */
  title: string
  /** 140–160 characters. */
  description: string
  /** Site-relative path, e.g. "/insurance". Becomes the canonical URL. */
  path: string
  /** Absolute or site-relative social image. */
  image?: string
  /** Keep token/sign/admin/upload/success pages out of the index. */
  noindex?: boolean
  type?: 'website' | 'article'
  /** Structured data (schema.org) to embed for this page. */
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>
  /** Adds BreadcrumbList schema plus is used by inner pages. */
  breadcrumbs?: BreadcrumbItem[]
}

const absolute = (pathOrUrl: string): string => {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  const path = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`
  if (SITE_URL) return `${SITE_URL}${path}`
  // No configured origin (static preview): stay base-path-relative.
  const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')
  return `${base}${path}`
}

/** "Page | Company", trimmed to stay inside the 60-char SERP budget. */
export function withBrand(title: string): string {
  const brand = COMPANY_NAME
  if (!brand) return title
  if (title.toLowerCase().includes(brand.toLowerCase())) return title
  const combined = `${title} | ${brand}`
  return combined.length <= 60 ? combined : title
}

/* ── Head operations: one list, two consumers ────────────────────────────────
   The browser applies them to <head>; the build-time prerender serialises the
   same list into static HTML. */

export type HeadOp =
  | { kind: 'title'; content: string }
  | { kind: 'meta'; attr: 'name' | 'property'; key: string; content: string }
  | { kind: 'link'; rel: string; href: string }
  | { kind: 'jsonld'; json: Record<string, unknown> }

/** Set by src/entry-server.tsx while prerendering; null in the browser. */
let ssrOps: HeadOp[] | null = null

export const startSsrCapture = (): void => {
  ssrOps = []
}

export const readSsrCapture = (): HeadOp[] => ssrOps ?? []

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Serialise head operations to an HTML string (prerender only). */
export function serializeHead(ops: HeadOp[]): string {
  return ops
    .map((op) => {
      if (op.kind === 'title') return `<title>${esc(op.content)}</title>`
      if (op.kind === 'meta') return `<meta ${op.attr}="${esc(op.key)}" content="${esc(op.content)}" />`
      if (op.kind === 'link') return `<link rel="${esc(op.rel)}" href="${esc(op.href)}" />`
      return `<script type="application/ld+json">${JSON.stringify(op.json).replace(/</g, '\\u003c')}</script>`
    })
    .join('\n    ')
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
  el.dataset.seo = 'managed'
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"][data-seo]`)
  if (!el) {
    el = document.createElement('link')
    el.rel = rel
    document.head.appendChild(el)
  }
  el.href = href
  el.dataset.seo = 'managed'
}

function removeJsonLd() {
  document.head.querySelectorAll('script[data-seo-jsonld]').forEach((n) => n.remove())
}

/** Every head tag this page needs, in one list. */
export function buildHeadOps({
  title,
  description,
  path,
  image,
  noindex,
  type = 'website',
  jsonLd,
  breadcrumbs,
}: SeoProps): HeadOp[] {
  const fullTitle = withBrand(title)
  const canonical = absolute(path)
  const imageUrl = absolute(image ?? DEFAULT_OG_IMAGE)
  const ops: HeadOp[] = [
    { kind: 'title', content: fullTitle },
    { kind: 'link', rel: 'canonical', href: canonical },
    { kind: 'meta', attr: 'name', key: 'description', content: description },
    {
      kind: 'meta',
      attr: 'name',
      key: 'robots',
      content: noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large',
    },
    { kind: 'meta', attr: 'property', key: 'og:site_name', content: COMPANY_NAME },
    { kind: 'meta', attr: 'property', key: 'og:type', content: type },
    { kind: 'meta', attr: 'property', key: 'og:title', content: fullTitle },
    { kind: 'meta', attr: 'property', key: 'og:description', content: description },
    { kind: 'meta', attr: 'property', key: 'og:url', content: canonical },
    { kind: 'meta', attr: 'property', key: 'og:image', content: imageUrl },
    { kind: 'meta', attr: 'property', key: 'og:image:width', content: '1200' },
    { kind: 'meta', attr: 'property', key: 'og:image:height', content: '630' },
    { kind: 'meta', attr: 'property', key: 'og:image:alt', content: `${COMPANY_NAME} — freight broker and carrier services` },
    { kind: 'meta', attr: 'property', key: 'og:locale', content: 'en_US' },
    { kind: 'meta', attr: 'name', key: 'twitter:card', content: 'summary_large_image' },
    { kind: 'meta', attr: 'name', key: 'twitter:title', content: fullTitle },
    { kind: 'meta', attr: 'name', key: 'twitter:description', content: description },
    { kind: 'meta', attr: 'name', key: 'twitter:image', content: imageUrl },
  ]

  const crumbs = breadcrumbs?.length ? breadcrumbs : [{ name: 'Home', path: '/' }]
  if (path !== '/' && crumbs.length > 1) {
    ops.push({
      kind: 'jsonld',
      json: {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: absolute(c.path),
        })),
      },
    })
  }
  // Company identity on every public page. telephone is the primary published
  // number in E.164 form and comes from company.ts like every other number.
  ops.push({ kind: 'jsonld', json: organizationSchema() })
  ops.push({
    kind: 'jsonld',
    json: localBusinessSchema({
      address: COMPANY_ADDRESS,
      phone: COMPANY_PHONE_E164,
      email: COMPANY_EMAIL,
      hours: OPENING_HOURS,
    }),
  })
  if (jsonLd) {
    for (const block of Array.isArray(jsonLd) ? jsonLd : [jsonLd]) ops.push({ kind: 'jsonld', json: block })
  }
  return ops
}

function applyHeadOps(ops: HeadOp[]) {
  removeJsonLd()
  for (const op of ops) {
    if (op.kind === 'title') document.title = op.content
    else if (op.kind === 'meta') upsertMeta(op.attr, op.key, op.content)
    else if (op.kind === 'link') upsertLink(op.rel, op.href)
    else {
      const script = document.createElement('script')
      script.type = 'application/ld+json'
      script.dataset.seoJsonld = 'true'
      script.text = JSON.stringify(op.json)
      document.head.appendChild(script)
    }
  }
}

/**
 * Declares the head for the current page. Browser: writes the tags on mount and
 * cleans the JSON-LD up on unmount. Prerender: hands the same list to
 * src/entry-server.tsx, which serialises it into the static HTML.
 */
export function Seo(props: SeoProps) {
  const ops = buildHeadOps(props)
  const key = JSON.stringify(ops)

  if (typeof window === 'undefined') {
    if (ssrOps) ssrOps.push(...ops)
    return null
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    applyHeadOps(ops)
    return () => {
      removeJsonLd()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return null
}

/* ── Schema builders shared by the public pages ────────────────────────────── */

export function organizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: COMPANY_NAME,
    legalName: legalName,
    url: SITE_URL,
    logo: `${SITE_URL}/logo.png`,
    image: DEFAULT_OG_IMAGE,
    ...(SOCIAL_PROFILES.length ? { sameAs: SOCIAL_PROFILES } : {}),
  }
}

export function localBusinessSchema(args: {
  address: string
  phone: string
  email: string
  hours: ReadonlyArray<{ days: readonly string[]; opens: string; closes: string }>
}) {
  const [street, city, regionPostal] = args.address.split(',').map((p) => p.trim())
  const postal = regionPostal?.split(' ').pop()
  const region = regionPostal?.split(' ').slice(0, -1).join(' ')
  return {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'MovingCompany'],
    '@id': `${SITE_URL}/#localbusiness`,
    name: COMPANY_NAME,
    url: SITE_URL,
    image: DEFAULT_OG_IMAGE,
    logo: `${SITE_URL}/logo.png`,
    telephone: args.phone,
    email: args.email,
    priceRange: '$$',
    address: {
      '@type': 'PostalAddress',
      streetAddress: street,
      addressLocality: city,
      addressRegion: region,
      postalCode: postal,
      addressCountry: 'US',
    },
    openingHoursSpecification: args.hours.map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: [...h.days],
      opens: h.opens,
      closes: h.closes,
    })),
    areaServed: 'United States',
    ...(SOCIAL_PROFILES.length ? { sameAs: SOCIAL_PROFILES } : {}),
  }
}

export function faqSchema(items: ReadonlyArray<{ q: string; a: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  }
}
