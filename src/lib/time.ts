/**
 * Single source of truth for the site's display time zone.
 *
 * The business operates out of Chicago, so every date/time the app renders,
 * every "today" it computes and every datetime-local default is in
 * America/Chicago (CST/CDT, DST handled by Intl) — NOT the visitor's device
 * zone. A dispatcher in Pakistan and a carrier in California see the same
 * clock. Do not use bare `toLocaleString()` / `getHours()` for anything the
 * user reads; use the helpers below.
 */

export const APP_TIME_ZONE = 'America/Chicago'

/** Human label used in UI copy, e.g. "Central Time (Chicago)". */
export const APP_TIME_ZONE_LABEL = 'Central Time (Chicago)'

/** Short zone abbreviation at a given instant, e.g. "CST" / "CDT". */
export function timeZoneAbbrev(date: Date | string | number = new Date(), timeZone = APP_TIME_ZONE): string {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  try {
    return (
      new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
        .formatToParts(d)
        .find((p) => p.type === 'timeZoneName')?.value ?? ''
    )
  } catch {
    return ''
  }
}

/** Broken-down wall-clock parts of an instant, in APP_TIME_ZONE. */
export function appWallParts(date: Date | string | number = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0')
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "YYYY-MM-DD" for the current Chicago calendar day. */
export function todayISOCentral(date: Date = new Date()): string {
  const p = appWallParts(date)
  if (!p) return ''
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** Value for <input type="datetime-local"> = now, as Chicago wall time. */
export function nowInputValueCentral(date: Date = new Date()): string {
  const p = appWallParts(date)
  if (!p) return ''
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/** datetime-local wall string ("2026-12-02T09:30") read as Chicago time -> ISO instant. */
export function centralWallToIso(wall: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(wall.trim())
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m
  const guess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? '0'))
  const offsetAt = (ts: number) => {
    const p = appWallParts(new Date(ts))
    if (!p) return 0
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ts
  }
  let ts = guess - offsetAt(guess)
  const refined = guess - offsetAt(ts) // one pass covers DST edges
  if (refined !== ts) ts = refined
  return new Date(ts).toISOString()
}

/** ISO instant -> Chicago wall string for datetime-local inputs. */
export function isoToInputValueCentral(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return nowInputValueCentral(d)
}

type DateStyle = 'short' | 'medium' | 'long' | 'full'

const DATE_OPTS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { month: 'short', day: 'numeric', year: 'numeric' },
  medium: { month: 'short', day: 'numeric', year: 'numeric' },
  long: { month: 'long', day: 'numeric', year: 'numeric' },
  full: { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
}

/** Date only, rendered in Chicago. `withZone` appends "CST"/"CDT". */
export function formatDateCentral(
  iso: string | Date | null | undefined,
  style: DateStyle = 'medium',
  fallback = '—',
  withZone = false,
): string {
  if (!iso) return fallback
  const d = iso instanceof Date ? iso : new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso)
  if (Number.isNaN(d.getTime())) return fallback
  const text = new Intl.DateTimeFormat('en-US', { ...DATE_OPTS[style], timeZone: APP_TIME_ZONE }).format(d)
  return withZone ? `${text} ${timeZoneAbbrev(d)}` : text
}

/** Date + time, rendered in Chicago, e.g. "Dec 2, 2026, 6:30 PM CST". */
export function formatDateTimeCentral(
  iso: string | Date | null | undefined,
  fallback = '—',
  withZone = true,
): string {
  if (!iso) return fallback
  const d = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(d.getTime())) return fallback
  const text = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d)
  return withZone ? `${text} ${timeZoneAbbrev(d)}` : text
}

/** Time only, rendered in Chicago, e.g. "6:30 PM CST". */
export function formatTimeCentral(iso: string | Date | null | undefined, fallback = '—'): string {
  if (!iso) return fallback
  const d = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(d.getTime())) return fallback
  return new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d) + ` ${timeZoneAbbrev(d)}`
}
