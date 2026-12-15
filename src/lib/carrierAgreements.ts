/** Row shape of public.carrier_agreement_submissions (admin read-only views). */

export interface CarrierAgreementRow {
  id: string
  created_at: string
  executed_at: string | null
  agreement_variant: string
  deposit_amount: number
  tier: string
  carrier_name: string
  company_name: string | null
  carrier_mc: string | null
  carrier_dot: string | null
  license_number: string | null
  truck_number: string | null
  phone: string | null
  email: string
  payment_method: string | null
  services: string[] | null
  signature: string | null
  print_name: string | null
  pdf_path: string | null
  pdf_filename: string | null
  email_status: string | null
}

export const CARRIER_AGREEMENT_COLUMNS =
  'id, created_at, executed_at, agreement_variant, deposit_amount, tier, carrier_name, company_name, carrier_mc, carrier_dot, license_number, truck_number, phone, email, payment_method, services, signature, print_name, pdf_path, pdf_filename, email_status'
