import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { asset } from '@/components/site/ui'

/**
 * Transiq-style page opening: cream field, mono breadcrumb, big split-letter
 * headline, wide rounded photograph with a floating stat card, then the lead
 * paragraph and actions. Visual only — same props as before.
 */

/** "About Company" → italic-serif first letters, exactly like the template. */
function SplitCaps({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((word, i) => (
        <span key={i}>
          {i > 0 && ' '}
          {word ? (
            <>
              <span className="tq-cap">{word[0]}</span>
              {word.slice(1)}
            </>
          ) : (
            word
          )}
        </span>
      ))}
    </>
  )
}

export function PageHero({
  title,
  lead,
  crumb,
  image,
  actions,
  meta,
}: {
  title: ReactNode
  lead?: ReactNode
  crumb: string
  image?: string
  actions?: ReactNode
  meta?: ReactNode
}) {
  return (
    <section className="relative overflow-hidden bg-[var(--lg-surface)] pt-[120px]">
      <div className="lg-container relative z-10 pb-16">
        <nav aria-label="Breadcrumb" className="tq-kicker flex items-center gap-2">
          <Link to="/" className="transition-colors hover:text-[var(--lg-ink)]">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="text-[var(--lg-ink)]">{crumb}</span>
        </nav>

        <h1 className="lg-h1 mt-6 max-w-4xl text-[var(--lg-ink)]">
          {typeof title === 'string' ? <SplitCaps text={title} /> : title}
        </h1>

        <div className="relative mt-10">
          <img
            src={asset(image ?? '/images/hero-truck.jpg')}
            alt=""
            className="tq-img h-[300px] w-full object-cover md:h-[420px]"
          />
          {meta && (
            <div className="tq-float-card absolute bottom-5 left-5 px-5 py-4">{meta}</div>
          )}
        </div>

        {lead && <p className="lg-lead mt-10 max-w-2xl text-[var(--lg-body)]">{lead}</p>}
        {actions && <div className="mt-8 flex flex-wrap gap-3">{actions}</div>}
      </div>
    </section>
  )
}
