/**
 * Transiq reproduction — motion.
 *
 * Timings are the confirmed observations from the brief:
 *  - marquee: ~60px/s, seamless, no hover change
 *  - CTA stats: opacity 0 + 150px down → 0.9s cubic-bezier(0.44,0,0.56,1),
 *    starts near 50% visibility, plays once
 *  - blog image: opacity 0 + scale 1.1 → 0.6s linear, plays once
 *  - blog text: opacity 0 + 92px right → 0.6s cubic-bezier(0.44,0,0.56,1), once
 *  - process line: scroll-linked spring (stiffness 500, damping 60, mass 1),
 *    desktop travel ≈ 953px, scaled to the timeline height on smaller screens
 *  - process step reveal: ≈0.4s with a small bounce, replays with scroll direction
 *
 * Everything respects prefers-reduced-motion (final state, no animation).
 */
import { useEffect, useRef } from 'react'

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const IO_THRESHOLD: Record<string, number> = {
  ctaStats: 0.5,
  blogImg: 0.15,
  blogText: 0.15,
  fadeUp: 0.15,
}

const STYLE: Record<string, { from: string; duration: string; easing: string }> = {
  ctaStats: { from: 'translateY(150px)', duration: '0.9s', easing: 'cubic-bezier(0.44, 0, 0.56, 1)' },
  blogImg: { from: 'scale(1.1)', duration: '0.6s', easing: 'linear' },
  blogText: { from: 'translateX(92px)', duration: '0.6s', easing: 'cubic-bezier(0.44, 0, 0.56, 1)' },
  fadeUp: { from: 'translateY(28px)', duration: '0.6s', easing: 'cubic-bezier(0.44, 0, 0.56, 1)' },
}

/** Entrance reveal: one-shot, per-variant transform/duration/easing. */
export function useTqReveal<T extends HTMLElement>(variant: keyof typeof STYLE = 'fadeUp') {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (prefersReducedMotion()) {
      el.classList.add('is-in')
      return
    }
    const st = STYLE[variant] ?? STYLE.fadeUp
    el.dataset.tqAnim = variant
    el.style.transform = st.from
    el.style.transition = `opacity ${st.duration} ${st.easing}, transform ${st.duration} ${st.easing}`
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            el.classList.add('is-in')
            el.style.transform = 'none'
            io.disconnect()
          }
        }
      },
      { threshold: IO_THRESHOLD[variant] ?? 0.15 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [variant])
  return ref
}

/**
 * Marquee speed: ~60px/s regardless of content width. The track holds the
 * content twice; one loop moves half the track width.
 */
export function useMarquee<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const half = el.scrollWidth / 2
      if (half > 0) el.style.setProperty('--tq-marquee-dur', `${half / 60}s`)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  return ref
}

/**
 * Per-step reveal: 0.4s with a small bounce. Resets when it leaves the
 * viewport so the animation replays in both scroll directions (reference).
 */
export function useStepReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (prefersReducedMotion()) {
      el.classList.add('is-in')
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          el.classList.toggle('is-in', e.isIntersecting)
        }
      },
      { threshold: 0.55 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return ref
}

/**
 * Scroll-linked process line with spring smoothing
 * (stiffness 500, damping 60, mass 1). Travel ≈953px desktop, scaled to the
 * timeline height on smaller screens. Returns a ref for the line element.
 */
export function useSpringLine(timelineRef: { current: HTMLElement | null }) {
  const lineRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const line = lineRef.current
    const timeline = timelineRef.current
    if (!line || !timeline) return
    if (prefersReducedMotion()) {
      line.style.height = '100%'
      return
    }
    const k = 500
    const c = 60
    const m = 1
    let x = 0
    let v = 0
    let target = 0
    let raf = 0
    let last = performance.now()

    const measure = () => {
      const rect = timeline.getBoundingClientRect()
      const vh = window.innerHeight
      /* Full travel = the rendered track height. Progress reaches 1 exactly
         when the track's end (end of step 04) arrives at 85% of the viewport,
         so the red fill always reaches the bottom. */
      const travel = rect.height
      const progress = Math.min(1, Math.max(0, (vh * 0.85 - rect.top) / travel))
      target = progress * travel
      wake()
    }
    /* Only animate while the spring is unsettled — a perpetual rAF loop made
       the page jitter on some machines. */
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const a = (k * (target - x) - c * v) / m
      v += a * dt
      x += v * dt
      line.style.height = `${Math.max(0, x)}px`
      if (Math.abs(target - x) < 0.3 && Math.abs(v) < 0.3) {
        x = target
        line.style.height = `${Math.max(0, x)}px`
        raf = 0
        return
      }
      raf = requestAnimationFrame(tick)
    }
    const wake = () => {
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(tick)
      }
    }
    measure()
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [timelineRef])
  return lineRef
}
