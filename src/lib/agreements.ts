/** Shared types + helpers for the master agreement workflow. */
import type { AgreementStatus, DocumentTemplateType } from '@/lib/database.types'

export interface DocumentTemplateRow {
  id: string
  type: DocumentTemplateType
  name: string
  version: number
  body_html: string
  is_active: boolean
  created_by: string | null
  created_at: string
}

export interface AgreementRow {
  id: string
  carrier_id: string
  template_id: string
  template_version: number
  field_snapshot: Record<string, unknown>
  status: AgreementStatus
  sign_token: string | null
  token_expires_at: string | null
  pdf_path: string | null
  signed_pdf_path: string | null
  signed_name: string | null
  signed_title: string | null
  signed_at: string | null
  revision: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export const AGREEMENT_STATUS_META: Record<AgreementStatus, { label: string; tone: 'gray' | 'green' | 'amber' | 'blue' | 'red' }> = {
  draft: { label: 'Draft', tone: 'gray' },
  sent: { label: 'Sent for signature', tone: 'amber' },
  signed: { label: 'Signed', tone: 'green' },
  voided: { label: 'Voided', tone: 'red' },
}

/** Read a string field out of the frozen snapshot (never trusts shape). */
export function snapshotField(snapshot: Record<string, unknown>, key: string): string {
  const value = snapshot?.[key]
  return value == null ? '' : String(value)
}

/** Snapshot → the flat string map the template renderer expects. */
export function snapshotValues(snapshot: Record<string, unknown>): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(snapshot ?? {})) {
    if (key.startsWith('_')) continue
    if (value == null) continue
    values[key] = String(value)
  }
  return values
}
