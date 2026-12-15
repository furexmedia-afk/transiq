import type { CarrierAgreementRow } from '@/lib/carrierAgreements'

/** Shared bits for the carrier-agreement admin list and detail views. */

export const VARIANT_TONE = { standard: 'gray', v2: 'red' } as const

export const laneOptionLabel = (tier: string): string =>
  tier === 'option_new_authority' ? 'New / Limited Operating History' : 'Established Carrier (2+ Years)'

export const emailStatusLabel = (status: string | null): string => {
  switch ((status ?? '').toLowerCase()) {
    case 'sent':
      return 'Sent'
    case 'missing_secret':
      return 'SMTP missing'
    case 'already_sent':
      return 'Already sent'
    case 'failed':
      return 'Failed'
    default:
      return '—'
  }
}

export const emailStatusTone = (status: string | null): 'green' | 'amber' | 'red' | 'gray' => {
  switch ((status ?? '').toLowerCase()) {
    case 'sent':
      return 'green'
    case 'missing_secret':
    case 'already_sent':
      return 'amber'
    case 'failed':
      return 'red'
    default:
      return 'gray'
  }
}

export const executedAtLabel = (row: Pick<CarrierAgreementRow, 'executed_at' | 'created_at'>): string => {
  const iso = row.executed_at ?? row.created_at
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Chicago',
  })
}
