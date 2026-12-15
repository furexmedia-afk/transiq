/**
 * Legacy URL shim — old live-site .php paths → new clean paths.
 *
 * The pre-rebuild site was a flat PHP site; these paths still collect
 * external links, bookmarks and search results. Lovable hosting cannot emit
 * HTTP 301 redirects (it only 302s between connected project domains), so
 * this SPA shim performs a client-side replace for the exact legacy map
 * documented in README "Route map — old live site → this app".
 *
 * IMPORTANT: this is NOT a substitute for real 301s (crawlers see a 200 +
 * JS navigation). For true redirects, put a redirect-capable layer in front
 * of the app (Cloudflare Bulk Redirects, or keep the legacy Apache answering
 * only the old paths with Redirect 301) — see README "Deployment".
 *
 * Unmapped *.php paths intentionally 404 (they never existed; soft-301ing
 * everything to / would poison the 404 signal).
 */

/** Exact-match legacy paths → new path. Hash is preserved by the caller. */
export const LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
  '/index.php': '/',
  '/index.html': '/',
  '/about.php': '/about',
  '/carrier-services.php': '/carrier-services',
  '/permits-certificates.php': '/permits-certificates',
  '/contact.php': '/contact',
  '/trackorder.php': '/track',
  '/insurance-solutions.php': '/insurance',
  '/insurance-solutions-2.php': '/insurance',
  '/insurance_agreement.php': '/insurance',
  '/insurance-.php': '/insurance',
}

export interface LegacyTarget {
  path: string
  /** Human-readable destination for the interstitial screen. */
}

/**
 * Resolve a legacy URL to its replacement, or null when the path is not part
 * of the legacy map. `search` is carried over only for the tracking lookup
 * (`/track?tracking_id=…` is consumed by the Track page); other query strings
 * are dropped. `hash` is always preserved.
 */
export function resolveLegacyRedirect(
  pathname: string,
  search: string,
  hash: string,
): string | null {
  const key = pathname.toLowerCase()
  const base = LEGACY_REDIRECTS[key]
  if (!base) return null
  // index.php anchors (#home, #trust, #about, #services, #contact) → '/' + hash.
  const carrySearch = base === '/track' ? search : ''
  return `${base}${carrySearch}${hash}`
}
