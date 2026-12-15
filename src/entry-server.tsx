/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Build-time renderer (SSR, prerender only — never shipped to the browser).
 *
 *  scripts/prerender.mjs builds this file with Vite, then calls render() once
 *  per public route. The result is: real markup for the route (H1, copy, links)
 *  plus the exact head tag list the page declares through <Seo>.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { renderToString } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import Home from '@/pages/Home'
import About from '@/pages/About'
import CarrierServices from '@/pages/CarrierServices'
import PermitsCertificates from '@/pages/PermitsCertificates'
import Insurance from '@/pages/Insurance'
import Track from '@/pages/Track'
import Contact from '@/pages/Contact'
import PrivacyPolicy from '@/pages/PrivacyPolicy'
import Terms from '@/pages/Terms'
import NotFound from '@/pages/NotFound'
import { readSsrCapture, serializeHead, startSsrCapture } from '@/lib/seo'

/** Public routes that get a static HTML file. Order is the sitemap order. */
export const ROUTES: Array<{ path: string; out: string; preload?: string }> = [
  { path: '/', out: 'index.html', preload: '/images/hero.webp' },
  { path: '/about', out: 'about/index.html', preload: '/images/about-truck.webp' },
  { path: '/carrier-services', out: 'carrier-services/index.html', preload: '/images/service-lastmile.webp' },
  { path: '/permits-certificates', out: 'permits-certificates/index.html' },
  { path: '/insurance', out: 'insurance/index.html', preload: '/images/insurance-hero.webp' },
  { path: '/track', out: 'track/index.html', preload: '/images/hero.webp' },
  { path: '/contact', out: 'contact/index.html', preload: '/images/service-lastmile.webp' },
  { path: '/privacy-policy', out: 'privacy-policy/index.html' },
  { path: '/terms', out: 'terms/index.html' },
]

export function render(url: string): { body: string; head: string } {
  startSsrCapture()
  /** renderToString (not StaticMarkup): it emits the `<!-- -->` separators
   *  between adjacent text nodes, without which React sees one merged text
   *  node in the HTML and reports a hydration mismatch on every rerender. */
  const body = renderToString(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/carrier-services" element={<CarrierServices />} />
          <Route path="/permits-certificates" element={<PermitsCertificates />} />
          <Route path="/insurance" element={<Insurance />} />
          <Route path="/track" element={<Track />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  return { body, head: serializeHead(readSsrCapture()) }
}
