/**
 * Shared display logic for Rate Confirmation status.
 *
 * Business rule (owner): a Rate Confirmation that was never voided and whose
 * signing link has not expired is ACTIVE — never "superseded". The stored
 * status column may still hold legacy 'superseded' rows (pre-2026-12); those
 * collapse into the same buckets:
 *
 *   voided                      → VOIDED   (terminal, link dead)
 *   signed                      → SIGNED   (terminal)
 *   issued / superseded + link expired (or never issued) → EXPIRED
 *   issued / superseded + link unexpired or never sent   → ACTIVE
 *
 * Stored 'draft' rows are shown as ACTIVE-ish drafts elsewhere; this helper
 * is used for the history surfaces where drafts are not shown.
 */
export type RateconDisplayStatus = 'active' | 'signed' | 'voided' | 'expired'

export function displayRateconStatus(
  status: string | null | undefined,
  tokenExpiresAt?: string | null,
  now: number = Date.now(),
): RateconDisplayStatus {
  if (status === 'voided') return 'voided'
  if (status === 'signed') return 'signed'
  // issued / superseded / anything not terminal-signed/voided
  if (tokenExpiresAt) {
    const expiry = new Date(tokenExpiresAt).getTime()
    if (!Number.isNaN(expiry) && expiry <= now) return 'expired'
  }
  return 'active'
}

export const DISPLAY_STATUS_LABEL: Record<RateconDisplayStatus, string> = {
  active: 'Active',
  signed: 'Signed',
  voided: 'Voided',
  expired: 'Expired',
}

export const DISPLAY_STATUS_STYLE: Record<RateconDisplayStatus, string> = {
  active: 'border-line bg-surface-pale text-ink',
  signed: 'border-success-line bg-success-soft text-success-ink',
  voided: 'border-danger-line bg-danger-soft text-danger-ink',
  expired: 'border-warning-line bg-warning-soft text-warning-ink',
}
