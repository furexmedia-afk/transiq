/** Insurance-expiry math shared by the carriers list + detail pages. */

import { appWallParts } from './time'

export type InsuranceState = 'expired' | 'expiring' | 'ok' | 'none'

export interface InsuranceStatus {
  state: InsuranceState
  /** Days from today until the expiry date (negative when expired). null when no date or unparseable. */
  daysLeft: number | null
  label: string
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function insuranceStatus(expiry: string | null | undefined, withinDays = 30): InsuranceStatus {
  if (!expiry) return { state: 'none', daysLeft: null, label: 'No expiry on file' }
  const date = new Date(`${expiry.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return { state: 'none', daysLeft: null, label: 'No expiry on file' }
  // "Today" is the Chicago calendar day, not the visitor's device day.
  const p = appWallParts(new Date())
  const todayCentral = new Date(Date.UTC(p ? p.year : 1970, p ? p.month - 1 : 0, p ? p.day : 1))
  const daysLeft = Math.round((date.getTime() - todayCentral.getTime()) / MS_PER_DAY)
  if (daysLeft < 0) {
    const days = Math.abs(daysLeft)
    return { state: 'expired', daysLeft, label: `Expired ${days} day${days === 1 ? '' : 's'} ago` }
  }
  if (daysLeft <= withinDays) {
    return { state: 'expiring', daysLeft, label: daysLeft === 0 ? 'Expires today' : `Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}` }
  }
  return { state: 'ok', daysLeft, label: `Valid for ${daysLeft} days` }
}
