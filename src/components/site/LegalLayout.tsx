import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { COMPANY_EMAIL, COMPANY_PHONE_PRIMARY, telHref } from '@/config/company'

export interface LegalSection {
  id: string
  heading: string
  /** Paragraphs and lists, already themed. */
  body: ReactNode
}

/**
 * Shared shell for the legal pages. Same type scale and colour grading as the
 * rest of the site: ink hero, white body on the light card, red for emphasis.
 */
export function LegalLayout({
  eyebrow,
  title,
  intro,
  updated,
  sections,
}: {
  eyebrow: string
  title: string
  intro: string
  updated: string
  sections: LegalSection[]
}) {
  return (
    <>
      <section className="lg-hero lg-on-ink relative overflow-hidden pb-16 pt-[190px]">
        <div className="lg-container relative z-10">
          <nav aria-label="Breadcrumb" className="lg-banner__crumb flex items-center gap-2 text-[13px]">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <span aria-hidden="true">›</span>
            <span className="is-current">{title}</span>
          </nav>
          <span className="lg-banner__eyebrow mt-6 inline-flex">{eyebrow}</span>
          <h1 className="lg-h1 mt-5 max-w-3xl text-white">{title}</h1>
          <p className="lg-lead mt-5 max-w-2xl">{intro}</p>
          <p className="mt-6 text-[13px] text-white/60">Last updated: {updated}</p>
        </div>
      </section>

      <section className="lg-section">
        <div className="lg-container grid gap-10 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="On this page" className="lg-legal-nav">
            <p className="lg-legal-nav__title">On this page</p>
            <ul>
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>{s.heading}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="lg-legal-card">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="lg-legal-section">
                <h2 className="lg-h3">{s.heading}</h2>
                <div className="lg-legal-body">{s.body}</div>
              </section>
            ))}
            <p className="lg-legal-foot">
              Questions about this page? Email{' '}
              {COMPANY_EMAIL && <a href={`mailto:${COMPANY_EMAIL}`} className="consent-link">{COMPANY_EMAIL}</a>}{' '}
              {COMPANY_EMAIL && COMPANY_PHONE_PRIMARY && 'or '}
              {COMPANY_PHONE_PRIMARY && <a href={telHref(COMPANY_PHONE_PRIMARY)} className="consent-link">{COMPANY_PHONE_PRIMARY}</a>}.
            </p>
          </div>
        </div>
      </section>
    </>
  )
}
