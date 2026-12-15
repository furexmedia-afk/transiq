/**
 * Zod schemas for the load form (Add/Edit).
 *
 * FREE TEXT form (parity with the legacy add-load.php): no format
 * restrictions and no required fields except the status dropdown — anything
 * the dispatcher types is accepted. Machine sanity lives in max lengths only.
 */
import { z } from 'zod'
import type { LoadStatus } from '@/lib/database.types'

export const LOAD_STATUSES = ['booked', 'in_transit', 'delivered'] as const satisfies readonly LoadStatus[]

/** Tracking ID: free-standing, optional, never generated. */
export const TRACKING_RE = /^[A-Z0-9-]{3,40}$/

/**
 * PRO / tracking number.
 *
 * Entered by hand when the customer or broker has one, or left BLANK — the
 * server then issues one (`UWE-XXXXXX`), exactly like the old "blank =
 * auto-generate" behaviour. When it is typed it must be 3–30 characters of
 * A–Z, 0–9 and dashes.
 */
export const PRO_RE = /^[A-Z0-9-]{3,30}$/

/** What the server issues when the field is left blank. */
export const AUTO_PRO_PREFIX = 'UWE-'

/** Trim + upper-case, the one normalisation every caller uses. */
export function normalizePro(value: string): string {
  return value.trim().toUpperCase()
}

export const loadFormSchema = z.object({
  tracking_id: z
    .string()
    .trim()
    .transform((v) => (v === '' ? '' : normalizePro(v)))
    .refine((v) => v === '' || TRACKING_RE.test(v), 'Tracking ID must be 3–40 characters: letters, numbers and dashes only.'),
  pro_number: z
    .string()
    .trim()
    // Blank is allowed, and nothing is generated — the load is simply untracked
    // until someone fills one in.
    .transform((v) => (v === '' ? '' : normalizePro(v)))
    .refine((v) => v === '' || PRO_RE.test(v), 'PRO number must be 3–30 characters: letters, numbers and dashes only.'),
  status: z.enum(LOAD_STATUSES),
  carrier_name: z.string().trim().max(200),
  driver_name: z.string().trim().max(200),
  truck_number: z.string().trim().max(80),
  dot_number: z.string().trim().max(60),
  slot_fee_status: z.string().trim().max(120),
  trips_per_week: z.string().trim().max(60),
  round_trip_rate: z.string().trim().max(60),
  outbound_route: z.string().trim().max(5000),
  return_route: z.string().trim().max(5000),
  pickup_address: z.string().trim().max(600),
  delivery_address: z.string().trim().max(600),
  miles_per_side: z.string().trim().max(60),
  round_trip_miles: z.string().trim().max(60),
  cargo_description: z.string().trim().max(600),
  outbound_weight: z.string().trim().max(60),
  backhaul_weight: z.string().trim().max(60),
  start_date: z.string().trim().max(20),
  contract_type: z.string().trim().max(200),
  contract_purpose: z.string().trim().max(300),
  refundable_status: z.string().trim().max(120),
  applies_toward_contract: z.string().trim().max(60),
  notes: z.string().trim().max(5000),
})

export type LoadFormInput = z.input<typeof loadFormSchema>

/** Flatten a ZodError into a readable "path: message" list (unique, capped). */
export function zodIssues(error: z.ZodError): string[] {
  const seen = new Set<string>()
  for (const issue of error.issues) {
    const path = issue.path.join('.')
    seen.add(path ? `${path}: ${issue.message}` : issue.message)
  }
  return [...seen].slice(0, 6)
}
