#!/usr/bin/env node
/**
 * Theme guard — fails the build if a raw palette colour, raw hex colour or a
 * gradient utility appears anywhere outside the theme files.
 *
 * Allowed (the only palette the site uses):
 *   ink / ink-deep / ink-soft · body · muted · surface / surface-pale ·
 *   line / line-strong · brand (+ brand-dark/soft/line) · success · warning ·
 *   danger · signal · plain white / black scrims on media, white/NN overlays.
 *
 * Run standalone: `npm run check:colors`
 */
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const THEME_FILES = new Set(['src/index.css', 'src/theme/logisti.css', 'tailwind.config.js'])

const PALETTE = 'slate|zinc|gray|grey|neutral|stone|red|rose|pink|fuchsia|purple|violet|indigo|blue|sky|cyan|teal|emerald|green|lime|yellow|amber|orange|navy'
const PREFIX = 'bg|text|border|border-[tblrxy]|divide|ring|ring-offset|placeholder|fill|stroke|from|to|via|decoration|outline|caret|accent|shadow'

const RULES = [
  { name: 'raw Tailwind palette colour', re: new RegExp(`\\b(?:${PREFIX})-(?:${PALETTE})-\\d{2,3}\\b`, 'g') },
  { name: 'bg-black / text-black / border-black', re: /\b(?:bg|text|border|divide|ring|from|to|via)-black\b/g },
  { name: 'raw hex colour utility', re: new RegExp(`\\b(?:${PREFIX})-\\[#[0-9a-fA-F]{3,8}\\]`, 'g') },
  { name: 'gradient utility', re: /\bbg-gradient-to-[a-z]+\b/g },
]

const files = (() => {
  try {
    return execSync('git ls-files "src/**/*.ts" "src/**/*.tsx" "src/**/*.css" "src/**/*.html"', { cwd: root, encoding: 'utf8' })
  } catch {
    // No git — walk src/ directly.
    const out = []
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name)
        if (e.isDirectory()) walk(p)
        else if (/\.(ts|tsx|css|html)$/.test(e.name)) out.push(relative(root, p))
      }
    }
    walk(join(root, 'src'))
    return out.join('\n')
  }
})()
  .trim().split('\n').filter((f) => f && !THEME_FILES.has(f))

const hits = []
for (const file of files) {
  const lines = readFileSync(resolve(root, file), 'utf8').split('\n')
  lines.forEach((line, i) => {
    for (const rule of RULES) {
      const m = line.match(rule.re)
      if (m) hits.push(`${file}:${i + 1}  ${rule.name}  →  ${[...new Set(m)].join(', ')}`)
    }
  })
}

if (hits.length) {
  console.error(`\n✖ Theme guard: ${hits.length} hard-coded colour site(s) outside the theme.\n`)
  console.error(hits.slice(0, 60).join('\n'))
  if (hits.length > 60) console.error(`…and ${hits.length - 60} more`)
  console.error('\nUse the theme tokens (ink, body, muted, surface, line, brand, success, warning, danger) instead.\n')
  process.exit(1)
}
console.log('✓ Theme guard: no hard-coded colours outside the theme.')
