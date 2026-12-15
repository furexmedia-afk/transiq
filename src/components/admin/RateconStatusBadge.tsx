import { CheckCircle2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { displayRateconStatus, DISPLAY_STATUS_LABEL, DISPLAY_STATUS_STYLE } from '@/lib/rateconDisplay'

/**
 * Shared status badge for Rate Confirmations. One place so the History table,
 * the load detail revisions list and any future surface render identical
 * colors and labels.
 *
 * Display rule: never-voided + unexpired signing link ⇒ ACTIVE (never
 * "superseded"). Pass `tokenExpiresAt` so expiry is factored in; stored
 * 'superseded' values collapse into ACTIVE/EXPIRED automatically.
 */
export function RateconStatusBadge({
  status,
  tokenExpiresAt,
  showIcon = false,
  className,
}: {
  status: string
  tokenExpiresAt?: string | null
  showIcon?: boolean
  className?: string
}) {
  const display = displayRateconStatus(status, tokenExpiresAt)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.18em]',
        DISPLAY_STATUS_STYLE[display],
        className,
      )}
    >
      {showIcon && display === 'signed' && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
      {DISPLAY_STATUS_LABEL[display]}
    </span>
  )
}
