/** Formatting helpers for the staff portal (money is always integer cents). */

import { APP_TIME_ZONE, appWallParts } from './time'

export function centsToDollars(cents: number | null | undefined): number {
  return typeof cents === 'number' ? cents / 100 : 0
}

export function formatMoney(cents: number | null | undefined, fallback = '—'): string {
  if (typeof cents !== 'number') return fallback
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(cents / 100)
}

/** Parses user input like "1,890.00" / "$1890" into integer cents; null when unreadable. */
export function parseDollarsToCents(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '')
  if (cleaned === '') return null
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100)
}

/** Renders cents back into an editable string like "1890.00". */
export function centsToInputValue(cents: number | null | undefined): string {
  if (typeof cents !== 'number') return ''
  return (cents / 100).toFixed(2)
}

export function formatDateISO(iso: string | null | undefined, fallback = '—'): string {
  if (!iso) return fallback
  const date = new Date(iso.length > 10 ? iso : `${iso}T12:00:00`)
  if (Number.isNaN(date.getTime())) return fallback
  const p = appWallParts(date)
  if (!p) return fallback
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export function formatDateLong(iso: string | null | undefined, fallback = '—'): string {
  if (!iso) return fallback
  const date = new Date(iso.length > 10 ? iso : `${iso}T00:00:00`)
  if (Number.isNaN(date.getTime())) return fallback
  return date.toLocaleDateString('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}
