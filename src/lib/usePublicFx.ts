import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Replicates the live site's client-side behaviors (site-scrape/body-clean.html):
 *  - 3D tilt cards (.tilt-card), fine pointers only
 *  - fixed spotlight following the cursor, fine pointers only
 *  - navbar shrink (py-4 -> py-2) after 50px of scroll
 *
 * Runs as a passive effect so hydration has finished before anything in here
 * writes to the DOM (a layout effect mutating markup mid-hydration made React
 * bail out with "hydration failed", regenerating the tree client-side).
 */
export function usePublicFx() {
  const { pathname, hash } = useLocation()

  // Anchor scrolling (e.g. /permits-certificates#twic)
  useEffect(() => {
    if (!hash) return
    const target = document.querySelector(hash)
    if (target) {
      const headerOffset = 100
      const top = target.getBoundingClientRect().top + window.pageYOffset - headerOffset
      window.scrollTo({ top, behavior: 'smooth' })
    }
  }, [pathname, hash])

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)').matches
    const controller = new AbortController()
    const { signal } = controller

    // Reveals are pure CSS now (see .reveal in src/index.css): nothing here
    // touches React's markup, so hydration stays clean.

    // Counters are server-rendered at their final values (no count-up): the
    // animation meant mutating text nodes React owns, which is exactly what
    // React complains about ("hydration failed") when it runs mid-hydration.

    // ---- Spotlight cursor glow ----
    if (fine) {
      const spotlight = document.getElementById('spotlight')
      if (spotlight) {
        document.addEventListener(
          'mousemove',
          (e) => {
            spotlight.style.left = `${e.clientX}px`
            spotlight.style.top = `${e.clientY}px`
          },
          { signal },
        )
      }

      // ---- 3D tilt cards ----
      document.querySelectorAll<HTMLElement>('.tilt-card').forEach((card) => {
        card.addEventListener(
          'mousemove',
          (e) => {
            const rect = card.getBoundingClientRect()
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top
            const rotateX = (y - rect.height / 2) / 20
            const rotateY = (rect.width / 2 - x) / 20
            card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-5px)`
          },
          { signal },
        )
        card.addEventListener(
          'mouseleave',
          () => {
            card.style.transform = ''
          },
          { signal },
        )
      })
    }

    // ---- Navbar shrink on scroll ----
    const navbar = document.getElementById('navbar')
    const onScroll = () => {
      if (!navbar) return
      if (window.pageYOffset > 50) {
        navbar.classList.add('py-2')
        navbar.classList.remove('py-4')
      } else {
        navbar.classList.add('py-4')
        navbar.classList.remove('py-2')
      }
    }
    window.addEventListener('scroll', onScroll, { signal, passive: true })
    onScroll()

    return () => {
      controller.abort()
    }
  }, [pathname])
}
