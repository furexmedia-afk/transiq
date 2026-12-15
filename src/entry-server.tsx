/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Build-time renderer (SSR, prerender only — never shipped to the browser).
 *
 *  scripts/prerender.mjs builds this file with Vite, then calls render() once
 *  per public route. It renders the SAME tree as src/App.tsx (TqLayout + the
 *  same pages) so the static HTML hydrates without mismatches.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { renderToString } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { TqLayout } from '@/tq/TqLayout'
import Home from '@/pages/Home'
import About from '@/pages/About'
import CarrierServices from '@/pages/CarrierServices'
import PermitsCertificates from '@/pages/PermitsCertificates'
import Insurance from '@/pages/Insurance'
import Track from '@/pages/Track'
import Contact from '@/pages/Contact'
import PrivacyPolicy from '@/pages/PrivacyPolicy'
import Terms from '@/pages/Terms'
import { FleetTq, BlogTq, ServiceDetailTq, TeamDetailTq, LegalTq, NotFoundTq } from '@/tq/pages'
import { readSsrCapture, serializeHead, startSsrCapture } from '@/lib/seo'

/** Public routes that get a static HTML file. Order is the sitemap order. */
export const ROUTES: Array<{ path: string; out: string; preload?: string }> = [
  { path: '/', out: 'index.html', preload: '/images/hero.webp' },
  { path: '/about', out: 'about/index.html', preload: '/images/about-truck.webp' },
  { path: '/carrier-services', out: 'carrier-services/index.html', preload: '/images/service-lastmile.webp' },
  { path: '/permits-certificates', out: 'permits-certificates/index.html', preload: '/images/service-customs.webp' },
  { path: '/insurance', out: 'insurance/index.html', preload: '/images/insurance-hero.webp' },
  { path: '/track', out: 'track/index.html', preload: '/images/hero.webp' },
  { path: '/contact', out: 'contact/index.html', preload: '/images/service-lastmile.webp' },
  { path: '/fleet', out: 'fleet/index.html', preload: '/images/why-ontime.webp' },
  { path: '/blog', out: 'blog/index.html', preload: '/images/tq/blog-1.jpg' },
  { path: '/privacy-policy', out: 'privacy-policy/index.html' },
  { path: '/terms', out: 'terms/index.html' },
  { path: '/terms-conditions', out: 'terms-conditions/index.html' },
  { path: '/refund-policy', out: 'refund-policy/index.html' },
]

function TqRoutes() {
  return (
    <Routes>
      <Route element={<TqLayout />}>
        <Route index element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/carrier-services" element={<CarrierServices />} />
        <Route path="/permits-certificates" element={<PermitsCertificates />} />
        <Route path="/insurance" element={<Insurance />} />
        <Route path="/track" element={<Track />} />
        <Route path="/track/:trackingId" element={<Track />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/terms-conditions" element={<Terms />} />
        <Route path="/fleet" element={<FleetTq />} />
        <Route path="/blog" element={<BlogTq />} />
        <Route path="/service/:slug" element={<ServiceDetailTq />} />
        <Route path="/team/:slug" element={<TeamDetailTq />} />
        <Route path="/refund-policy" element={<LegalTq which="refund" title="Refund-Policy" />} />
        <Route path="*" element={<NotFoundTq />} />
      </Route>
    </Routes>
  )
}

export function render(url: string): { body: string; head: string } {
  startSsrCapture()
  const base = import.meta.env.BASE_URL.replace(/\/$/, '')
  const body = renderToString(
    <MemoryRouter basename={base} initialEntries={[base + url]}>
      <TqRoutes />
    </MemoryRouter>,
  )
  return { body, head: serializeHead(readSsrCapture()) }
}
