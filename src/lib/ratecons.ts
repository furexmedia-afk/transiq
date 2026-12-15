/** Shared types + helpers for the Rate Confirmation (ratecon) workflow. */
import type { RateconStatus } from '@/lib/database.types'
import { todayISOCentral } from './time'

export interface RateconStopRow {
  key: string
  label: string
  pickup_address: string
  delivery_address: string
  appointment_date: string
  appointment_time: string
  appointment_tz: string
  hours: string
  contact_phone: string
  pieces: string
  weight_lbs: string
}

export interface RateconRow {
  id: string
  load_id: string | null
  carrier_id: string | null
  pro_number: string | null
  revision: number
  template_version: number
  field_snapshot: Record<string, unknown>
  status: RateconStatus
  doc_id: string
  pdf_path: string | null
  signed_pdf_path: string | null
  issued_at: string | null
  signed_at: string | null
  signer_name: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export const RATE_CON_BLOCK_KEYS = [
  'special_instructions',
  'remarks',
  'payment_options',
  'master_agreement_supplement',
] as const
export type RateconBlockKey = (typeof RATE_CON_BLOCK_KEYS)[number]

export const RATE_CON_BLOCK_LABELS: Record<RateconBlockKey, string> = {
  special_instructions: 'Special instructions',
  remarks: 'Remarks',
  payment_options: 'Payment options',
  master_agreement_supplement: 'Master Motor Carrier Agreement Supplement',
}

/** Extract one sentinel-delimited block from the template body_html. */
export function extractRateconBlock(html: string, key: RateconBlockKey): string | null {
  const match = new RegExp(`<!--\\s*block:${key}\\s*-->([\\s\\S]*?)<!--\\s*/block\\s*-->`, 'i').exec(html)
  return match ? match[1].trim() : null
}

export function extractRateconBlocks(html: string): Record<RateconBlockKey, string | null> {
  return Object.fromEntries(RATE_CON_BLOCK_KEYS.map((key) => [key, extractRateconBlock(html, key)])) as Record<RateconBlockKey, string | null>
}

export const APPOINTMENT_TIMEZONES = [
  { value: 'America/Chicago', label: 'Central Time — America/Chicago' },
  { value: 'America/New_York', label: 'Eastern Time — America/New_York' },
  { value: 'America/Denver', label: 'Mountain Time — America/Denver' },
  { value: 'America/Phoenix', label: 'Arizona (no DST) — America/Phoenix' },
  { value: 'America/Los_Angeles', label: 'Pacific Time — America/Los_Angeles' },
  { value: 'America/Anchorage', label: 'Alaska — America/Anchorage' },
  { value: 'Pacific/Honolulu', label: 'Hawaii — Pacific/Honolulu' },
  { value: 'UTC', label: 'UTC' },
] as const

export const DEFAULT_TIMEZONE = 'America/Chicago'

// Business year is the Chicago calendar year, never the device year.
const CURRENT_YEAR = () => Number(todayISOCentral().slice(0, 4))

/**
 * Strict appointment validation. Returns an error message or null.
 * A half-filled appointment (date without time or vice versa) is an error;
 * a fully empty one is fine (drafts may not have appointments yet).
 * Years before the current year are REJECTED (the legacy form accepted
 * dates like 1222-02-12, which produced nonsense PDFs).
 */
export function validateAppointment(
  label: string,
  date: string,
  time: string,
): string | null {
  const hasDate = date.trim() !== ''
  const hasTime = time.trim() !== ''
  if (!hasDate && !hasTime) return null
  if (!hasDate) return `${label}: appointment time is set but the date is missing.`
  if (!hasTime) return `${label}: appointment date is set but the time is missing.`

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  if (!dateMatch) return `${label}: appointment date must be YYYY-MM-DD.`
  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  if (year < CURRENT_YEAR()) {
    return `${label}: appointment year ${year} is before ${CURRENT_YEAR()}. Please re-enter the date.`
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return `${label}: appointment date is not a real calendar date.`
  }
  const roundtrip = new Date(Date.UTC(year, month - 1, day))
  if (
    roundtrip.getUTCFullYear() !== year ||
    roundtrip.getUTCMonth() !== month - 1 ||
    roundtrip.getUTCDate() !== day
  ) {
    return `${label}: appointment date is not a real calendar date.`
  }

  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time.trim())
  if (!timeMatch) return `${label}: appointment time must be HH:MM (24-hour).`
  return null
}

/** Convert a wall time in an IANA zone to a UTC ISO string (best effort). */
export function wallTimeToUtcIso(date: string, time: string, timeZone: string): string | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (!dateMatch || !timeMatch) return null
  const [y, mo, d] = dateMatch.slice(1).map(Number)
  const [hh, mm] = timeMatch.slice(1).map(Number)
  const guess = Date.UTC(y, mo - 1, d, hh, mm)
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(guess)).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]),
    )
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour === '24' ? '00' : parts.hour),
      Number(parts.minute),
      0,
    )
    const offset = asUtc - guess
    return new Date(guess - offset).toISOString()
  } catch {
    return null
  }
}

/** Split a timestamptz into date/time wall parts in the given IANA zone. */
export function utcIsoToWall(iso: string, timeZone: string): { date: string; time: string } | null {
  const instant = new Date(iso)
  if (Number.isNaN(instant.getTime())) return null
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    const parts = Object.fromEntries(
      formatter.formatToParts(instant).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]),
    )
    const hour = parts.hour === '24' ? '00' : parts.hour
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${hour}:${parts.minute}` }
  } catch {
    return null
  }
}

/** Compose a mailing address from a load_stops row. */
export function stopRowAddress(stop: {
  address?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
}): string {
  return [stop.address, [stop.city, stop.state].filter(Boolean).join(', '), stop.zip]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(', ')
}
