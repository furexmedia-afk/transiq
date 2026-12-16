import { cn } from '@/lib/utils'
import { COMPANY_LOGO, COMPANY_SHORT, wordmarkUpper } from '@/config/company'

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Brand logo lockups.
 *
 *  Mark: a rounded square holding a thinner inner rounded-square outline with
 *  the initials centred inside it. A rounded square with a thinner inner outline, retuned
 *  to the theme palette (brand red #B41211 / white / charcoal #1E1E1E).
 *
 *    variant="red"      red square · white inner outline · white letters
 *                       (light backgrounds and dark backgrounds alike)
 *    variant="reverse"  white square · red inner outline · red letters
 *                       (for dark surfaces where the red square would sink)
 *
 *  LogoFull pairs the mark with the wordmark set in
 *  Stack Sans Notch — charcoal on light backgrounds, white on dark ones.
 *
 *  Both take their colours from the theme tokens (no raw hex in the app).
 * ─────────────────────────────────────────────────────────────────────────────
 */



export type LogoVariant = 'red' | 'reverse'
export type LogoTone = 'light' | 'dark'

/** The square mark on its own. */
export function LogoMark({
  variant = 'red',
  className,
  title,
}: {
  /** 'red' = brand square with white outline/letters · 'reverse' = white square, red outline/letters. */
  variant?: LogoVariant
  className?: string
  /** Accessible name. Omit when the mark sits next to a visible wordmark. */
  title?: string
}) {
  void variant
  if (!COMPANY_LOGO && !COMPANY_SHORT) return null

  return (
    <img
      src={`${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/images/logo-kh.png`}
      alt={title ?? ''}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      className={cn('h-9 w-9 flex-none rounded-md object-contain', className)}
    />
  )
}

/** Mark + wordmark. Use `tone="dark"` (white type) on dark surfaces. */
export function LogoFull({
  variant = 'red',
  tone = 'light',
  size = 'md',
  className,
  markClassName,
  wordClassName,
  showWordmark = true,
}: {
  variant?: LogoVariant
  /** 'light' = charcoal wordmark on light surfaces · 'dark' = white wordmark on dark surfaces. */
  tone?: LogoTone
  size?: 'sm' | 'md' | 'lg'
  className?: string
  markClassName?: string
  wordClassName?: string
  showWordmark?: boolean
}) {
  const markSize = size === 'lg' ? 'h-14 w-14' : size === 'sm' ? 'h-8 w-8' : 'h-10 w-10'
  const textSize = size === 'lg' ? 'text-[19px]' : size === 'sm' ? 'text-[13px]' : 'text-[15px]'

  return (
    <span className={cn('inline-flex select-none items-center gap-3', className)}>
      <LogoMark variant={variant} className={cn(markSize, markClassName)} />
      {showWordmark && (
        <span
          className={cn(
            'font-display font-bold uppercase leading-none tracking-[0.06em]',
            !wordClassName && textSize,
            !wordClassName && (tone === 'dark' ? 'text-white' : 'text-ink'),
            wordClassName,
          )}
        >
          {wordmarkUpper || COMPANY_SHORT}
        </span>
      )}
    </span>
  )
}

/**
 * The full lockup as an inline data-URI-safe string, for places that can only
 * take an <img src> (favicons, print sheets). Not used by the app chrome.
 */
export function logoDataUri(variant: LogoVariant = 'red'): string {
  const square = variant === 'red' ? '%23B41211' : '%23FFFFFF'
  const detail = variant === 'red' ? '%23FFFFFF' : '%23B41211'
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>` +
    `<rect width='64' height='64' rx='14' fill='${square}'/>` +
    `<rect x='8.5' y='8.5' width='47' height='47' rx='8' fill='none' stroke='${detail}' stroke-width='1.75'/>` +
    `<text x='32' y='33' text-anchor='middle' dominant-baseline='central' fill='${detail}' ` +
    `font-family='Helvetica,Arial,sans-serif' font-weight='700' font-size='20'>${COMPANY_SHORT || 'KH'}</text>` +
    `</svg>`
  return `data:image/svg+xml;charset=utf-8,${svg}`
}
