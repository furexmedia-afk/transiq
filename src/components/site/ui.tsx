import { useId, useState, type ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COMPANY_LOGO, hasName } from '@/config/company'
import { LogoFull } from '@/components/brand/Logo'

/**
 * Absolute asset URL that respects Vite's `base` (GitHub Pages serves the app
 * from /iq-freight-web/, a custom domain from /). Always use this for images.
 */
export function asset(path: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
}

/* ─────────────────────────────────────────────────────────────────────────────
   Public-site design primitives (Logisti-style). Visual only — these wrap the
   same routes/handlers the site already used.
   ──────────────────────────────────────────────────────────────────────────── */

/* The project has exactly ONE button: `components/site/Button.tsx`.
   `Btn` stays as the historic alias so existing call sites keep working. */
export { Button, type ButtonProps, type ButtonVariant } from './Button'
export { Button as Btn } from './Button'

/** Small uppercase pill that labels a section. */
export function Eyebrow({ children, tone = 'light', className }: { children: ReactNode; tone?: 'light' | 'ink'; className?: string }) {
  return <span className={cn('lg-eyebrow', tone === 'ink' && 'lg-eyebrow--ink', className)}>{children}</span>
}

/** Eyebrow + big heading + optional sub-copy and right-hand action. */
export function SectionHead({
  eyebrow,
  title,
  sub,
  action,
  align = 'left',
  tone = 'light',
  className,
}: {
  eyebrow?: string
  title: ReactNode
  sub?: ReactNode
  action?: ReactNode
  align?: 'left' | 'center'
  tone?: 'light' | 'ink'
  className?: string
}) {
  return (
    <div
      className={cn(
        align === 'center' ? 'flex flex-col items-center text-center gap-5' : 'lg-head-row',
        className,
      )}
    >
      <div className={cn('reveal', align === 'center' ? 'max-w-3xl' : 'max-w-2xl')}>
        {eyebrow && <Eyebrow tone={tone}>{eyebrow}</Eyebrow>}
        <h2 className={cn('lg-h2', eyebrow && 'mt-5', tone === 'ink' && 'text-white')}>{title}</h2>
        {sub && <p className={cn('lg-lead mt-5', tone === 'ink' && 'text-white/65')}>{sub}</p>}
      </div>
      {action && <div className="reveal shrink-0">{action}</div>}
    </div>
  )
}

/** Fixed-ratio photo with hover zoom. */
export function Photo({
  src,
  alt,
  ratio = '4 / 3',
  className,
  veil,
  zoom = true,
  rounded = true,
}: {
  src: string
  alt: string
  ratio?: string
  className?: string
  veil?: boolean
  zoom?: boolean
  rounded?: boolean
}) {
  return (
    <div
      className={cn('lg-photo', zoom && 'lg-photo--zoom', rounded && 'lg-photo--r16', className)}
      style={{ aspectRatio: ratio }}
    >
      <img src={src} alt={alt} loading="lazy" decoding="async" />
      {veil && <span className="lg-photo__veil" aria-hidden="true" />}
    </div>
  )
}

/** Counter that animates when it scrolls into view (wired by usePublicFx). */
export function Counter({ value, suffix = '', prefix = '' }: { value: number; suffix?: string; prefix?: string }) {
  return (
    <span className="lg-counter">
      {prefix}
      <span className="counter-value" data-target={value}>
        0
      </span>
      {suffix}
    </span>
  )
}

/** Bordered stat pair/triple used in the About band. */
export function StatBoxes({ items }: { items: { value: number; suffix?: string; label: string }[] }) {
  return (
    <div className="grid grid-cols-2 divide-x divide-[var(--lg-line-soft)] rounded-[var(--lg-radius)] border border-[var(--lg-line-soft)] bg-white">
      {items.map((s) => (
        <div key={s.label} className="px-6 py-6">
          <div className="lg-h2 !text-[2.25rem]">
            <Counter value={s.value} suffix={s.suffix ?? '+'} />
          </div>
          <div className="mt-1 text-[0.8125rem] text-[var(--lg-muted)]">{s.label}</div>
        </div>
      ))}
    </div>
  )
}

export interface FaqItem {
  q: string
  a: string
}

/** Accessible accordion — one panel open at a time. */
export function Faq({ items }: { items: FaqItem[] }) {
  const [open, setOpen] = useState<number | null>(0)
  const baseId = useId()
  return (
    <div>
      {items.map((item, i) => {
        const isOpen = open === i
        const panelId = `${baseId}-panel-${i}`
        const btnId = `${baseId}-btn-${i}`
        return (
          <div key={item.q} className={cn('lg-faq__item', isOpen && 'is-open')}>
            <button
              id={btnId}
              type="button"
              className="lg-faq__btn"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpen(isOpen ? null : i)}
            >
              <span>{item.q}</span>
              <span className="lg-faq__toggle" aria-hidden="true">
                {isOpen ? <Minus size={15} strokeWidth={3} /> : <Plus size={15} strokeWidth={3} />}
              </span>
            </button>
            <div id={panelId} role="region" aria-labelledby={btnId} className={cn('lg-faq__panel', isOpen && 'is-open')}>
              <div className="lg-faq__body">{item.a}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Brand lockup for the public site — the brand mark plus the
 * wordmark (white on the dark navbar/footer).
 * Renders the neutral placeholder only if the logo and the name are both unset.
 */
export function Brand({ className, nameClass }: { className?: string; nameClass?: string }) {
  if (!COMPANY_LOGO && !hasName) return null
  return (
    <span className={cn('lg-brand', className)}>
      <LogoFull
        tone="dark"
        size="sm"
        markClassName="lg-brand__mark !h-[30px] !w-[30px]"
        wordClassName={cn('!text-[13px] !tracking-[0.12em]', nameClass)}
      />
    </span>
  )
}
