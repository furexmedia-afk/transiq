/** Carrier-scoped document helpers (W-9, insurance certificates, …). */
import type { DocumentType } from '@/lib/database.types'

export const CARRIER_DOC_TYPES = ['w9', 'insurance_certificate', 'master_agreement', 'other'] as const satisfies readonly DocumentType[]

export const CARRIER_DOC_LABELS: Record<DocumentType, string> = {
  bol: 'BOL',
  pod: 'POD',
  ratecon: 'RateCon',
  master_agreement: 'Master Agreement',
  other: 'Other',
  w9: 'W-9',
  insurance_certificate: 'Insurance Certificate',
}

export const CARRIER_DOC_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp'
const CARRIER_DOC_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
export const CARRIER_DOC_MAX_BYTES = 25 * 1024 * 1024

/** Returns an error message when the file is unusable, otherwise null. */
export function validateCarrierDocFile(file: File): string | null {
  if (!CARRIER_DOC_MIME.has(file.type)) return 'Documents must be a PDF or an image (JPG, PNG, WebP).'
  if (file.size > CARRIER_DOC_MAX_BYTES) return 'Document is larger than 25 MB.'
  return null
}
