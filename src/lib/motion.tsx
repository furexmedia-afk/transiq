/* ─────────────────────────────────────────────────────────────────────────────
   MOTION — single source of truth for every animation on the public site.

   This used to be a framer-motion wrapper. It is now ~1 KB of CSS + an
   IntersectionObserver, which keeps the motion identical (0 → 1 opacity,
   0.94 → 1 scale / 24 px lift, 700 ms, cubic-bezier(.16,1,.3,1), 80 ms sibling
   rhythm) while taking a ~45 KB gzipped runtime out of every public page.

   Deliberate difference from the framer version: the prerendered HTML is
   VISIBLE. framer wrote `style="opacity:0"` into the static markup, which made
   the hero — the LCP element on a phone — invisible until the bundle ran. Here
   the hidden state is only applied on the client, and only to elements that are
   still below the fold.
   ──────────────────────────────────────────────────────────────────────────── */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

export const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
export const DUR = 0.7
export const STAGGER = 0.08

type VariantName = 'fadeUp' | 'fadeIn' | 'scaleIn' | 'slideLeft' | 'slideRight'

/** Distance the variant travels. Mirrors the framer variants 1:1. */
const OFFSET: Record<VariantName, string> = {
  fadeUp: 'translateY(24px)',
  fadeIn: 'none',
  scaleIn: 'scale(0.94)',
  slideLeft: 'translateX(-40px)',
  slideRight: 'translateX(40px)',
}

interface RevealProps {
  children: ReactNode
  variant?: VariantName
  /** Seconds — matches the reference's 0.08 s sibling rhythm. */
  delay?: number
  className?: string
  style?: CSSProperties
  as?: 'div' | 'section' | 'figure' | 'li' | 'span'
}

/**
 * Scroll-triggered reveal that plays once, the first time the element comes
 * into view. Below-the-fold elements start hidden (client only, after mount);
 * anything already on screen — and every element with JS disabled — is simply
 * visible, so nothing can be left mid-animation or unstyled.
 */
export function Reveal({ children, variant = 'scaleIn', delay = 0, className, style, as = 'div' }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null)
  const [state, setState] = useState<'static' | 'hidden' | 'in'>('static')

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const reduce =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || typeof IntersectionObserver !== 'function') return
    // Above the fold: render finished. Below the fold: start hidden, then play.
    const box = node.getBoundingClientRect()
    if (box.top < window.innerHeight * 0.9) return

    setState('hidden')
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState('in')
          io.disconnect()
        }
      },
      { threshold: 0.2, rootMargin: '0px 0px -5% 0px' },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [])

  const Tag = as as 'div'
  const hidden = state === 'hidden'
  const shown = state === 'in'

  return (
    <Tag
      ref={ref as never}
      className={['reveal', hidden ? 'reveal--pending' : '', shown ? 'reveal--in' : '', className]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--reveal-offset': OFFSET[variant],
          '--reveal-delay': `${delay}s`,
          ...style,
        } as CSSProperties
      }
    >
      {children}
    </Tag>
  )
}
