import { COMPANY_LOGO, COMPANY_NAME } from '@/config/company'
import { LogoFull } from '@/components/brand/Logo'

/**
 * Shared document brand lockup (agreement / wizard / PDF headers).
 * The brand mark plus the wordmark, charcoal on the light
 * document chrome. Renders nothing at all until COMPANY_LOGO or COMPANY_NAME
 * is filled in company.ts.
 */
export function DocBrand({
  className,
  textClass,
  tone = 'light',
  size = 'md',
}: {
  className?: string
  textClass?: string
  tone?: 'light' | 'dark'
  size?: 'sm' | 'md' | 'lg'
}) {
  if (!COMPANY_LOGO && !COMPANY_NAME) return null
  return (
    <span className={className ?? 'flex items-center gap-3'}>
      <LogoFull tone={tone} size={size} wordClassName={textClass} />
    </span>
  )
}
