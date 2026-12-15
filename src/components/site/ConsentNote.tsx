import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

/**
 * The line that has to sit beside every public submit button, per the launch
 * checklist. `tone` matches the surface it lands on so it stays legible on the
 * dark banners without inventing a new colour.
 */
export function ConsentNote({
  tone = 'light',
  className,
  terms = false,
}: {
  tone?: 'light' | 'dark'
  className?: string
  /** Add the “and Terms & Conditions” half (agreements, insurance wizard). */
  terms?: boolean
}) {
  // The underline is always present and solid, so the link never relies on
  // colour alone (WCAG 1.4.1 + axe link-in-text-block).
  const link = tone === 'dark' ? 'consent-link text-white' : 'consent-link text-brand'
  return (
    <p className={cn('text-[11px] leading-5', tone === 'dark' ? 'text-white/60' : 'text-muted', className)}>
      By submitting you agree to our{' '}
      <Link to="/privacy-policy" className={link}>
        Privacy Policy
      </Link>
      {terms ? (
        <>
          {' '}
          and{' '}
          <Link to="/terms" className={link}>
            Terms &amp; Conditions
          </Link>
        </>
      ) : null}
      .
    </p>
  )
}
