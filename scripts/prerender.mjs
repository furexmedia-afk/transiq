/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Prerender — runs after `vite build`.
 *
 *  1. builds src/entry-server.tsx to .ssr/ with Vite (server target)
 *  2. renders every public route to static markup + its head tags
 *  3. writes dist/<route>/index.html from dist/index.html (same hashed asset
 *     links), replacing the head body-block and the #root contents
 *  4. writes dist/404.html (themed, no index.html copy) and dist/sitemap.xml
 *
 *  Result: crawlers and social scrapers see title, description, canonical,
 *  Open Graph, JSON-LD and the H1 copy without executing JavaScript.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

// The Supabase client is created at module scope by src/lib/supabase.ts and
// insists on a WebSocket constructor; Node 20 has none. Prerendering never
// opens a socket, so a stub is enough.
if (!globalThis.WebSocket) {
  globalThis.WebSocket = class WebSocketStub {
    constructor() {}
    close() {}
    addEventListener() {}
    removeEventListener() {}
    send() {}
  }
}

const root = process.cwd()
const dist = join(root, 'dist')
const ssrDir = join(root, '.ssr')
const SITE = 'https://unitedworldexpressinc.com'

const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } })

console.log('› building SSR bundle')
rmSync(ssrDir, { recursive: true, force: true })
run('npx', ['vite', 'build', '--ssr', 'src/entry-server.tsx', '--outDir', '.ssr', '--emptyOutDir', '--logLevel', 'warn'])

const server = await import(pathToFileURL(join(ssrDir, 'entry-server.js')).href)
const { render, ROUTES } = server

const template = readFileSync(join(dist, 'index.html'), 'utf8')

/**
 * Defer the app bundle to `load`. The markup is already on screen (prerendered),
 * so nothing is lost visually, and the main thread stays free while the hero
 * image and fonts land — which is what FCP/LCP actually measure on a phone.
 */
function deferBoot(html) {
  const tag = /<script type="module" crossorigin src="([^"]+)"><\/script>/
  return html.replace(
    tag,
    (_m, src) =>
      `<script>(function(){function b(){var s=document.createElement('script');s.type='module';s.src='${src}';document.body.appendChild(s);}` +
      `if(document.readyState==='complete'){b()}else{window.addEventListener('load',b,{once:true})}})();</script>`,
  )
}

/** Inline the above-the-fold CSS slice, then link the full sheet. */
function inlineCritical(html, CRITICAL_BUDGET = 16000) {
  // Inline only the above-the-fold slice (resets, theme tokens, hero + nav) and
  // link the full sheet: a 137 KB inline <style> made every page a 210 KB
  // document for no FCP gain.
  const cssLink = /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/
  const cssMatch = cssLink.exec(html)
  if (cssMatch) {
    const href = cssMatch[1]
    try {
      const css = readFileSync(join(dist, href.replace(/^\//, '')), 'utf8')
      // Cut on a rule boundary so no selector is left half-written.
      let cut = css.lastIndexOf('}', CRITICAL_BUDGET)
      if (cut < CRITICAL_BUDGET * 0.6) cut = CRITICAL_BUDGET
      const critical = css.slice(0, cut + 1)
      html = html.replace(
        cssMatch[0],
        `<style>${critical}</style>\n    <link rel="preload" as="style" href="${href}" />\n    <link rel="stylesheet" href="${href}" />`,
      )
    } catch {
      /* keep the link if the file is unreadable */
    }
  }

  return html
}

/** Replace the <head> of the template with the prerendered tags. */
function buildHtml({ body, head, preload }, { noindex = false } = {}) {
  let html = template

  // Drop the SPA's default title/description/OG block: the route owns them now.
  html = html.replace(/[ \t]*<title>[\s\S]*?<\/title>\n/, '')
  html = html.replace(/[ \t]*<meta\s+name="description"[\s\S]*?\/>\n/, '')
  html = html.replace(/[ \t]*<!-- ── Open Graph[\s\S]*?<meta name="twitter:image" content="[^"]*" \/>\n/, '')

  // Per-route hero preload — responsive, so the phone never downloads the
  // 1600px rendition and the desktop never double-fetches.
  if (preload) {
    const BASE = (process.env.VITE_BASE || '/').replace(/\/?$/, '/')
    preload = BASE + preload.replace(/^\//, '')
    const small = preload.replace(/\.webp$/, '-960.webp')
    const hasSmall = existsSync(join(root, 'public', small.replace(/^\//, '')))
    const attrs = hasSmall
      ? `href="${preload}" imagesrcset="${small} 960w, ${preload} ${imageWidth(preload)}w" imagesizes="100vw"`
      : `href="${preload}"`
    html = html.replace(/<link rel="preload" as="image"[^>]*>/, `<link rel="preload" as="image" ${attrs} type="image/webp" fetchpriority="high" />`)
  }

  html = inlineCritical(html)

  if (FONT_PRELOADS) html = html.replace('</head>', `    ${FONT_PRELOADS}\n  </head>`)

  const robots = noindex ? '<meta name="robots" content="noindex, nofollow" />\n    ' : ''
  html = html.replace('</head>', `    ${robots}${head}\n  </head>`)
  // React hoists image preloads inline during static render; the head already
  // carries the route's hero preload, so drop the duplicates.
  const cleanBody = body.replace(/<link rel="preload"[^>]*\/?>/g, '')
  html = html.replace('<div id="root"></div>', `<div id="root">${cleanBody}</div>`)
  return deferBoot(html)
}

/** PNG/WebP intrinsic width — read from the IHDR/VP8X header, no dependency. */
function imageWidth(urlPath) {
  try {
    const buf = readFileSync(join(root, 'public', urlPath.replace(/^\//, '')))
    if (buf.toString('ascii', 12, 16) === 'VP8X') return 1 + buf.readUIntLE(24, 3)
    if (buf.toString('ascii', 12, 16) === 'VP8 ') {
      const start = buf.indexOf(Buffer.from([0x9d, 0x01, 0x2a]))
      return buf.readUInt16LE(start + 3) & 0x3fff
    }
    if (buf.toString('ascii', 12, 16) === 'VP8L') {
      const bits = buf.readUInt32LE(21)
      return (bits & 0x3fff) + 1
    }
    if (buf.toString('ascii', 1, 4) === 'PNG') return buf.readUInt32BE(16)
  } catch {
    /* fall through */
  }
  return 1600
}

/** The two fonts used above the fold, preloaded with their hashed filenames. */
function fontPreloads() {
  const assetDir = join(dist, 'assets')
  const wanted = ['inter-latin-wght-normal', 'stack-sans-notch-latin-wght-normal']
  let files = []
  try {
    files = readFileSync ? execFileSync('ls', [assetDir], { encoding: 'utf8' }).split('\n') : []
  } catch {
    files = []
  }
  return files
    .filter((f) => f.endsWith('.woff2') && wanted.some((w) => f.startsWith(w)))
    .map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${(process.env.VITE_BASE || '/').replace(/\/?$/, '/')}assets/${f}" />`)
    .join('\n    ')
}

const FONT_PRELOADS = fontPreloads()

let count = 0
for (const route of ROUTES) {
  const rendered = render(route.path)
  const outFile = join(dist, route.out)
  mkdirSync(dirname(outFile), { recursive: true })
  writeFileSync(outFile, buildHtml({ ...rendered, preload: route.preload }))
  count += 1
  console.log(`  ✓ ${route.path.padEnd(24)} ${route.out}`)
}

// Bare shell for client-only routes (staff portal, token links, upload pages).
// No prerendered body, so React mounts into an empty #root as it always did.
const spaShell = deferBoot(
  (() => {
    // Client-only routes have no prerendered body, so they can afford a much
    // larger slice: the wizard hero paints without waiting for the full sheet.
    let html = inlineCritical(
      template.replace(/[ \t]*<title>[\s\S]*?<\/title>\n/, '    <title>United World Express</title>\n'),
      40000,
    )
    if (FONT_PRELOADS) html = html.replace('</head>', `    ${FONT_PRELOADS}\n  </head>`)
    return html
  })().replace('</head>', '    <meta name="robots" content="noindex, nofollow" />\n  </head>'),
)
writeFileSync(join(dist, 'spa.html'), spaShell)
console.log('  ✓ spa.html              shell for staff / token routes')

// Themed 404 — real file, served with a 404 status by ErrorDocument.
const notFound = render('/this-page-does-not-exist')
writeFileSync(join(dist, '404.html'), buildHtml(notFound, { noindex: true }))
console.log('  ✓ 404                   404.html')

// sitemap.xml — public pages only
const today = new Date().toISOString().slice(0, 10)
const priorities = {
  '/': '1.0',
  '/carrier-services': '0.9',
  '/insurance': '0.9',
  '/permits-certificates': '0.8',
  '/track': '0.8',
  '/contact': '0.7',
  '/about': '0.6',
  '/privacy-policy': '0.2',
  '/terms': '0.2',
}
const urls = ROUTES.map(
  (r) => `  <url>
    <loc>${SITE}${r.path === '/' ? '/' : r.path}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${r.path === '/' ? 'weekly' : 'monthly'}</changefreq>
    <priority>${priorities[r.path] ?? '0.5'}</priority>
  </url>`,
).join('\n')

writeFileSync(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`,
)
console.log('  ✓ sitemap.xml (9 public URLs)')

// Google Search Console verification, when the owner has pasted the token.
const companyTs = readFileSync(join(root, 'src/config/company.ts'), 'utf8')
const token = /GOOGLE_SITE_VERIFICATION\s*=\s*'([^']*)'/.exec(companyTs)?.[1] ?? ''
const marker = /^[ \t]*<!--%GOOGLE_SITE_VERIFICATION%-->$/m
for (const file of ['index.html', '404.html']) {
  const p = join(dist, file)
  const current = readFileSync(p, 'utf8')
  if (!marker.test(current)) continue
  writeFileSync(
    p,
    current.replace(marker, token ? `    <meta name="google-site-verification" content="${token}" />` : ''),
  )
}

rmSync(ssrDir, { recursive: true, force: true })
console.log(`\n✔ prerendered ${count} routes + 404.html + sitemap.xml`)
