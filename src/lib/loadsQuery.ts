/**
 * Shared "find loads" query for the staff portal.
 *
 * Matches a search string against loads.tracking_id, loads.pro_number and the
 * carrier's legal_name (two queries merged — PostgREST cannot OR a parent
 * column with an embedded child column in one flat filter reliably), and can
 * also filter by status/carrier/start-date range (applied the same way on
 * both branches). Results are capped; callers paginate client-side.
 *
 * supabase-js filter builders return `this`, so the filters below reassign
 * cleanly without casts.
 */
import { supabase } from '@/lib/supabase'

export interface LoadListItem {
  id: string
  tracking_id: string
  pro_number: string | null
  status: string
  dot_number: string | null
  start_date: string | null
  round_trip_rate_cents: number
  created_at: string
  carrier_name: string | null
  driver_name: string | null
  truck_number: string | null
  carriers: { legal_name: string | null } | { legal_name: string | null }[] | null
  drivers: { name: string | null } | { name: string | null }[] | null
  equipment: { truck_number: string | null } | { truck_number: string | null }[] | null
}

export interface LoadFilters {
  /** Search against tracking ID / PRO # / carrier name. */
  q?: string
  status?: string
  carrierId?: string
  /** start_date >= from (YYYY-MM-DD) */
  from?: string
  /** start_date <= to (YYYY-MM-DD) */
  to?: string
  limit?: number
}

const SELECT =
  'id, tracking_id, pro_number, status, dot_number, start_date, round_trip_rate_cents, created_at, ' +
  'carrier_name, driver_name, truck_number, ' +
  'carriers(legal_name), drivers(name), equipment(truck_number)'

export async function fetchLoads(filters: LoadFilters): Promise<{ rows: LoadListItem[]; error: string | null }> {
  const client = supabase
  if (!client) return { rows: [], error: 'Backend not connected.' }
  const limit = Math.min(Math.max(filters.limit ?? 500, 1), 500)
  const q = (filters.q ?? '').trim()
  const status = filters.status && filters.status !== 'all' ? filters.status : null
  const carrierId = filters.carrierId && filters.carrierId !== 'all' ? filters.carrierId : null
  const from = filters.from || null
  const to = filters.to || null

  // The filter-builder generics are per-call-site — keep this helper loosely
  // typed and let each call site re-narrow. Runtime behavior is unchanged.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const applyFilters = (query: any): any => {
    if (status) query = query.eq('status', status)
    if (carrierId) query = query.eq('carrier_id', carrierId)
    if (from) query = query.gte('start_date', from)
    if (to) query = query.lte('start_date', to)
    return query
  }
  const baseQuery = () => client.from('loads').select(SELECT)

  try {
    if (q.length >= 2) {
      const pattern = `%${q}%`
      const [byLoad, byCarrier] = await Promise.all([
        applyFilters(baseQuery()).or(`tracking_id.ilike.${pattern},pro_number.ilike.${pattern},carrier_name.ilike.${pattern},driver_name.ilike.${pattern},truck_number.ilike.${pattern}`).order('created_at', { ascending: false }).limit(limit),
        applyFilters(client.from('loads').select(SELECT.replace('carriers(', 'carriers!inner('))).ilike('carriers.legal_name', pattern).order('created_at', { ascending: false }).limit(limit),
      ])
      if (byLoad.error) throw new Error(byLoad.error.message)
      if (byCarrier.error) throw new Error(byCarrier.error.message)
      const merged = new Map<string, LoadListItem>()
      for (const row of [...(byLoad.data ?? []), ...(byCarrier.data ?? [])] as unknown as LoadListItem[]) {
        if (!merged.has(row.id)) merged.set(row.id, row)
      }
      const rows = [...merged.values()].sort((a, b) => b.created_at.localeCompare(a.created_at))
      return { rows, error: null }
    }

    const res = await applyFilters(baseQuery()).order('created_at', { ascending: false }).limit(limit)
    if (res.error) throw new Error(res.error.message)
    return { rows: (res.data ?? []) as unknown as LoadListItem[], error: null }
  } catch (err) {
    return { rows: [], error: err instanceof Error ? err.message : 'Failed to load loads.' }
  }
}

/** Exact count of loads per status (booked / in_transit / delivered). */
export async function fetchStatusCounts(): Promise<{ booked: number | null; in_transit: number | null; delivered: number | null }> {
  const empty = { booked: null, in_transit: null, delivered: null }
  const client = supabase
  if (!client) return empty
  const countFor = (status: string) =>
    client.from('loads').select('id', { count: 'exact', head: true }).eq('status', status)
  const [b, t, d] = await Promise.all([countFor('booked'), countFor('in_transit'), countFor('delivered')])
  return {
    booked: b.error ? null : b.count ?? null,
    in_transit: t.error ? null : t.count ?? null,
    delivered: d.error ? null : d.count ?? null,
  }
}
