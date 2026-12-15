/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  CARRIER AGREEMENT VARIANTS — single source of truth for the deposit amount.
 *
 *  Two public URLs render the SAME component (src/pages/CarrierAgreement.tsx):
 *
 *    standard → /Carrier_Aggrement/Carrier_Trucking_Agreement    $500 deposit
 *    v2       → /Carrier_Aggrement/Carrier_Trucking_Agreement2   $1,000 deposit
 *
 *  Nothing else differs between them. The page never sends a dollar amount to
 *  the server — it sends the variant id, and `carrier-agreement-submit` looks the
 *  amount up in its own copy of this table (supabase/functions/_shared/
 *  carrier_agreement_variants.ts), so the fee cannot be edited in the browser.
 *
 *  Keep the two files in sync; the amounts here and there must match.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type AgreementVariant = 'standard' | 'v2'

export interface AgreementVariantConfig {
  /** Variant id — also what the page posts to the edge function. */
  id: AgreementVariant
  /**
   * Refundable commitment deposit (USD) charged to "New / Limited operating
   * history" carriers. Established carriers never pay it.
   */
  depositAmount: number
  /** Admin-facing label, e.g. "Standard – $500". */
  adminLabel: string
  /** Short admin label, e.g. "Standard". */
  adminShort: string
}

export const AGREEMENT_VARIANTS: Record<AgreementVariant, AgreementVariantConfig> = {
  standard: {
    id: 'standard',
    depositAmount: 500,
    adminLabel: 'Standard – $500',
    adminShort: 'Standard',
  },
  v2: {
    id: 'v2',
    depositAmount: 1000,
    adminLabel: 'V2 – $1,000',
    adminShort: 'V2',
  },
}

export const DEFAULT_AGREEMENT_VARIANT: AgreementVariant = 'standard'

/** `$1,000` style money (no cents — every deposit here is a whole dollar). */
export function formatUsd(amount: number): string {
  return `$${Math.max(0, Math.round(amount)).toLocaleString('en-US')}`
}

/** `$500 Refundable` / `$1,000 Refundable` badge text for the lane-option card. */
export function depositBadge(depositAmount: number): string {
  return `${formatUsd(depositAmount)} Refundable`
}

/** Admin label for a stored variant id, tolerant of legacy/unknown values. */
export function variantAdminLabel(variant: string | null | undefined): string {
  const key = (variant ?? '').toLowerCase()
  return key === 'v2' ? AGREEMENT_VARIANTS.v2.adminLabel : AGREEMENT_VARIANTS.standard.adminLabel
}
