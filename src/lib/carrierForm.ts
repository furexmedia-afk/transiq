/**
 * Zod schema for the carrier create/edit form. Mirrors the carriers table
 * constraints; money-free, so plain string rules.
 */
import { z } from 'zod'

export interface CarrierFormValues {
  legal_name: string
  mc_number: string
  dot_number: string
  contact_name: string
  phone: string
  email: string
  address: string
  insurance_expiry: string
}

export const EMPTY_CARRIER_FORM: CarrierFormValues = {
  legal_name: '',
  mc_number: '',
  dot_number: '',
  contact_name: '',
  phone: '',
  email: '',
  address: '',
  insurance_expiry: '',
}

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} is too long (max ${max} chars)`)

export const carrierFormSchema = z.object({
  legal_name: z
    .string()
    .trim()
    .min(2, 'Legal name is required (min 2 chars)')
    .max(200, 'Legal name is too long (max 200 chars)'),
  mc_number: z
    .string()
    .trim()
    .max(20, 'MC # is too long (max 20 chars)')
    .regex(/^[A-Za-z0-9 .-]*$/, 'MC # may only contain letters, digits, spaces, dots and dashes'),
  dot_number: z
    .string()
    .trim()
    .max(20, 'DOT # is too long')
    .regex(/^\d*$/, 'DOT # must be digits only'),
  contact_name: optionalText(120, 'Contact name'),
  phone: optionalText(32, 'Phone'),
  email: z
    .string()
    .trim()
    .max(200, 'Email is too long')
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Email is not a valid address'),
  address: optionalText(300, 'Address'),
  insurance_expiry: z
    .string()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Insurance expiry is not a valid date'),
})

export type CarrierFormParsed = z.infer<typeof carrierFormSchema>

export function carrierIssues(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => {
    const path = issue.path.join('.')
    return path ? `${path.replace(/_/g, ' ')}: ${issue.message}` : issue.message
  }))].slice(0, 6)
}
