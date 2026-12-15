import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  CalendarClock,
  CircleCheck,
  Globe2,
  History,
  Loader2,
  Lock,
  MapPin,
  Plus,
  StickyNote,
  PackageCheck,
  PackageOpen,
  Truck,
  AlarmClockOff,
  Warehouse,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { LoadStatus } from '@/lib/database.types'
import { callStaffFunction } from '@/lib/functions'
import { Field, Pill, SelectInput, TextArea, TextInput } from '@/components/admin/ui'
import { nowInputValueCentral, formatDateTimeCentral, centralWallToIso } from '@/lib/time'

/**
 * Tracking updates — the admin-only event timeline for one load.
 *
 * Dispatch/owner can log: picked up / in transit / delayed / arrived / delivered,
 * with a location, an internal note, a timestamp, and a "Show on public tracking"
 * checkbox (writes tracking_events.is_public, which is what the public
 * /track timeline reads).
 *
 * Status events also advance loads.status — forward only, never backwards:
 *   picked_up · in_transit · delayed · arrived  →  in_transit
 *   delivered                                    →  delivered
 * The event row itself stores the same status text (the public payload shows it).
 * Both writes go through RLS as the signed-in staff member and are captured by
 * the audit triggers (tracking_events insert, loads update).
 *
 * Everything in this panel — especially internal notes — is staff-only and must
 * never be rendered on a public surface.
 */

const TRACKING_EVENT_TYPES = [
  { value: 'picked_up', label: 'Picked Up', Icon: PackageOpen },
  { value: 'in_transit', label: 'In Transit', Icon: Truck },
  { value: 'delayed', label: 'Delayed', Icon: AlarmClockOff },
  { value: 'arrived', label: 'Arrived', Icon: Warehouse },
  { value: 'delivered', label: 'Delivered', Icon: PackageCheck },
] as const

export type TrackingEventType = (typeof TRACKING_EVENT_TYPES)[number]['value']

const EVENT_LABEL: Record<string, string> = Object.fromEntries(
  TRACKING_EVENT_TYPES.map((t) => [t.value, t.label]),
)

/** Status the event maps to; the load advances to this only if it is ahead. */
const EVENT_TO_LOAD_STATUS: Record<TrackingEventType, LoadStatus> = {
  picked_up: 'in_transit',
  in_transit: 'in_transit',
  delayed: 'in_transit',
  arrived: 'in_transit',
  delivered: 'delivered',
}

const STATUS_RANK: Record<LoadStatus, number> = { booked: 0, in_transit: 1, delivered: 2 }

export interface TrackingEventRow {
  id: number
  event_type: string
  status: string | null
  location_text: string | null
  note: string | null
  occurred_at: string
  is_public: boolean
  created_by: string | null
}

// Occurred-at is entered and shown in Chicago (Central) time.
const toLocalInputValue = (date: Date): string => nowInputValueCentral(date)

const formatEventTime = (iso: string): string => formatDateTimeCentral(iso)

const trimOrNull = (value: string): string | null => {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

interface TrackingUpdatesProps {
  loadId: string
  /** owner/dispatch AND backend configured */
  canWrite: boolean
  /** current load status (from the form) — used for forward-only advancement */
  currentStatus: LoadStatus
  /** called with the new status when this panel advances loads.status */
  onStatusAdvance: (status: LoadStatus) => void
}

export function TrackingUpdates({ loadId, canWrite, currentStatus, onStatusAdvance }: TrackingUpdatesProps) {
  const { user } = useAuth()
  const [events, setEvents] = useState<TrackingEventRow[]>([])
  const [loading, setLoading] = useState(() => Boolean(supabase))
  const [submitting, setSubmitting] = useState(false)

  const [eventType, setEventType] = useState<TrackingEventType>('picked_up')
  const [locationText, setLocationText] = useState('')
  const [note, setNote] = useState('')
  const [occurredAt, setOccurredAt] = useState(() => toLocalInputValue(new Date()))
  const [isPublic, setIsPublic] = useState(true)

  const refresh = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('tracking_events')
      .select('id, event_type, status, location_text, note, occurred_at, is_public, created_by')
      .eq('load_id', loadId)
      .order('occurred_at', { ascending: false })
    if (error) {
      toast.error(`Could not load tracking history: ${error.message}`)
    } else {
      setEvents((data ?? []) as TrackingEventRow[])
    }
    setLoading(false)
  }, [loadId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // NOTE: rendered inside the load editor's <form>, so this cannot be a nested
  // <form> (the parser drops nested forms and the button would submit the
  // outer form instead). Plain button + explicit handler it is.
  const submitEvent = async () => {
    if (!supabase) return
    const whenIso = centralWallToIso(occurredAt)
    if (!whenIso) {
      toast.error('Enter a valid date and time.')
      return
    }

    setSubmitting(true)
    const mappedStatus = EVENT_TO_LOAD_STATUS[eventType]
    const { error: insertError } = await supabase.from('tracking_events').insert({
      load_id: loadId,
      event_type: eventType,
      status: mappedStatus,
      location_text: trimOrNull(locationText),
      note: trimOrNull(note),
      occurred_at: whenIso,
      is_public: isPublic,
      created_by: user?.id ?? null,
    })

    if (insertError) {
      toast.error(`Could not add tracking event: ${insertError.message}`)
      setSubmitting(false)
      return
    }

    // Advance loads.status forward only — never regress booked←delivered etc.
    if (STATUS_RANK[mappedStatus] > STATUS_RANK[currentStatus]) {
      const { error: statusError } = await supabase.from('loads').update({ status: mappedStatus }).eq('id', loadId)
      if (statusError) {
        toast.error(`Event saved, but the load status was not updated: ${statusError.message}`)
      } else {
        onStatusAdvance(mappedStatus)
        if (mappedStatus === 'delivered') {
          // Notify staff (never the carrier). Fire-and-forget: the delivered
          // status change must never be blocked by the email.
          void callStaffFunction<{ error?: string }>('send-delivery-notice', { load_id: loadId }).then((res) => {
            if (!res.ok) console.error('delivery-notice failed', res.status, res.data.error)
          })
        }
      }
    }

    toast.success(`${EVENT_LABEL[eventType]} logged${isPublic ? ' · shown on public tracking' : ' · private'}`)
    setLocationText('')
    setNote('')
    setOccurredAt(toLocalInputValue(new Date()))
    setIsPublic(true)
    setEventType('picked_up')
    await refresh()
    setSubmitting(false)
  }

  return (
    <div className="mt-3 rounded-2xl border border-ink/[0.08] bg-white">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-ink/[0.06] px-4 py-2.5">
        <p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body">
          <History className="h-3.5 w-3.5" aria-hidden="true" /> Tracking Updates
        </p>
        <span className="text-[10px] font-bold tabular-nums text-muted">
          {events.length} event{events.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Add form (owner/dispatch only) */}
      {canWrite && (
        <div className="border-b border-ink/[0.06] px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Event" htmlFor="te_event_type">
              <SelectInput id="te_event_type" value={eventType} onChange={(e) => setEventType(e.target.value as TrackingEventType)}>
                {TRACKING_EVENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Timestamp" htmlFor="te_occurred_at">
              <TextInput
                id="te_occurred_at"
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                required
              />
            </Field>
            <Field label="Location" htmlFor="te_location" className="sm:col-span-2">
              <TextInput
                id="te_location"
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="e.g. Dallas, TX — I-20 weigh station"
                autoComplete="off"
              />
            </Field>
            <Field label="Note (internal)" htmlFor="te_note" className="sm:col-span-2">
              <TextArea
                id="te_note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Dock 4, ask for receiver · detention risk · call consignee first…"
              />
            </Field>
          </div>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label htmlFor="te_is_public" className="flex cursor-pointer select-none items-start gap-2.5 text-[11px] font-medium text-body">
              <input
                id="te_is_public"
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-black"
              />
              <span>
                <span className="flex items-center gap-1.5 font-bold text-ink">
                  <Globe2 className="h-3.5 w-3.5" aria-hidden="true" /> Show on public tracking
                </span>
                <span className="mt-0.5 block text-[10px] text-muted">
                  Public milestones appear on /track. The note above is never public.
                </span>
              </span>
            </label>
            <button
              type="button"
              onClick={() => void submitEvent()}
              disabled={submitting}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-ink px-5 text-[10px] font-extrabold uppercase tracking-[0.22em] text-white transition hover:bg-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              Add Event
            </button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted">
            <CircleCheck className="h-3 w-3" aria-hidden="true" />
            Picked Up / Arrived / Delivered also advance the load status (forward only)
          </p>
        </div>
      )}

      {/* Full history — INCLUDING private events. Staff-only view. */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 px-4 py-6 text-[11px] font-semibold text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading history…
        </div>
      ) : events.length === 0 ? (
        <p className="px-4 py-6 text-center text-[11px] font-medium text-muted">
          {canWrite
            ? 'No tracking events yet. Log the first “Picked Up” to move this load to In Transit.'
            : 'No tracking events recorded for this load.'}
        </p>
      ) : (
        <ol className="relative ml-4 border-l border-ink/[0.08] py-4 pl-6">
          {events.map((event) => {
            const label = EVENT_LABEL[event.event_type] ?? event.event_type.replace(/_/g, ' ')
            return (
              <li key={event.id} className="relative pb-5 last:pb-1">
                <span
                  className={`absolute -left-[29px] top-1.5 h-3 w-3 rounded-full border-2 border-white ${
                    event.is_public ? 'bg-success' : 'bg-line'
                  }`}
                  aria-hidden="true"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink">{label}</span>
                  <Pill tone={event.is_public ? 'green' : 'gray'}>
                    {event.is_public ? (
                      <span className="inline-flex items-center gap-1"><Globe2 className="h-3 w-3" aria-hidden="true" />Public</span>
                    ) : (
                      <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" aria-hidden="true" />Private</span>
                    )}
                  </Pill>
                  {event.status && (
                    <span className="rounded-full border border-ink/10 bg-ink/[0.03] px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.15em] text-body">
                      {String(event.status).replace(/_/g, ' ')}
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-[10px] font-semibold tabular-nums text-muted">
                    <CalendarClock className="h-3 w-3" aria-hidden="true" />
                    {formatEventTime(event.occurred_at)}
                  </span>
                </div>
                {event.location_text && (
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-body">
                    <MapPin className="h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
                    {event.location_text}
                  </p>
                )}
                {event.note && (
                  <p className="mt-1 flex items-start gap-1.5 rounded-lg border border-warning-line/70 bg-warning-soft px-2 py-1.5 text-[10px] leading-4 text-warning-ink">
                    <StickyNote className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    <span><span className="font-extrabold uppercase tracking-wide">Internal note · </span>{event.note}</span>
                  </p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
