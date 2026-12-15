/**
 * Appointment wall-clock helpers.
 *
 * load_stops.appointment_start/end are timestamptz. The UI edits them as
 * wall-clock strings ("2026-12-02T09:30") in a per-stop IANA time zone, so a
 * dispatcher can enter "09:30 America/Chicago" and have it stored as the
 * correct absolute instant (DST included).
 */

import { APP_TIME_ZONE } from './time'

export const TIMEZONE_OPTIONS = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Mexico_City',
  'America/Vancouver',
  'Etc/UTC',
  'Europe/London',
  'Europe/Madrid',
  'Asia/Karachi',
  'Asia/Dubai',
  'Asia/Singapore',
] as const

/**
 * Default zone for new stops/appointments = the business zone (Chicago).
 * Intentionally NOT the device zone: an admin travelling abroad must still
 * create appointments on Central time unless they pick another zone.
 */
export const browserTimeZone = (): string => APP_TIME_ZONE

/** "(GMT-6) America/Chicago" style label for a zone; falls back to the raw name. */
export const timeZoneLabel = (tz: string): string => {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value
    return part ? `${tz} · ${part}` : tz
  } catch {
    return tz
  }
}

const wallParts = (date: Date, timeZone: string) => {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const parts = dtf.formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return {
    y: Number(get('year')),
    mo: Number(get('month')),
    d: Number(get('day')),
    h: Number(get('hour')) % 24,
    mi: Number(get('minute')),
    s: Number(get('second')),
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** timestamptz ISO string -> datetime-local wall string rendered in `timeZone`. */
export function isoToWall(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const p = wallParts(date, timeZone)
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`
}

/** datetime-local wall string interpreted in `timeZone` -> timestamptz ISO string. */
export function wallToIso(wall: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(wall.trim())
  if (!match) return null
  const [, y, mo, d, h, mi, s] = match
  const guess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? '0'))
  const offsetAt = (ts: number) => {
    const p = wallParts(new Date(ts), timeZone)
    return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - ts
  }
  let ts = guess - offsetAt(guess)
  // One refinement pass handles the DST transition edges.
  const refined = guess - offsetAt(ts)
  if (refined !== ts) ts = refined
  return new Date(ts).toISOString()
}
