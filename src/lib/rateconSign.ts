/** Shared types for the public Rate Confirmation signing page (/sign/ratecon/:token). */

export interface BlockRun {
  text: string
  bold: boolean
}
export interface Block {
  kind: 'h3' | 'p' | 'li'
  runs: BlockRun[]
}

export interface RateconSnapshotStop {
  label?: unknown
  pickup_address?: unknown
  delivery_address?: unknown
  appointment_date?: unknown
  appointment_time?: unknown
  hours?: unknown
  contact_phone?: unknown
  pieces?: unknown
  weight_lbs?: unknown
}

export interface RateconSignInfo {
  ok: true
  action: 'info'
  doc_id: string
  pro_number: string
  revision: number
  issued_at: string | null
  pdf_filename: string
  confirmation: { full: string; date_only: string; box: string }
  snapshot: Record<string, unknown>
  blocks: {
    special_instructions: Block[]
    remarks: Block[]
    payment_options: Block[]
    master_agreement_supplement: Block[]
  }
  company: { legalName: string; address: string; phone: string; email: string }
  sign: { signature_max_bytes: number }
}

export interface RateconSignError {
  ok: false
  reason?: string
  message?: string
  error?: string
  signed_at?: string | null
  expires_at?: string | null
}

export type LoadedSignState =
  | { kind: 'ready'; info: RateconSignInfo }
  | { kind: 'already_signed'; signedAt: string | null }
  | { kind: 'unavailable' }
  | { kind: 'error'; message: string }
