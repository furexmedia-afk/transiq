/**
 * Admin preview mode — lets the site owner look inside the staff portal on a
 * static host (e.g. GitHub Pages) before the PHP API is deployed.
 *
 * HONEST BY DESIGN: the banner in the admin shell says "sample data", and no
 * mutation is persisted. The real sign-in path (POST /api/auth/token) is
 * untouched and takes over as soon as the backend exists.
 */

const ON = import.meta.env.VITE_PREVIEW_FEATURES !== 'false'

export const PREVIEW_USER_ID = ON ? 'preview-owner' : ''

/**
 * Preview features (admin preview + sample tracking) ship ONLY in the GitHub
 * Pages build. The Hostinger production build sets VITE_PREVIEW_FEATURES=false
 * and this whole surface is compiled out of the entry points that gate on it.
 */
export const PREVIEW_ENABLED = ON

export function isPreviewSession(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.localStorage.getItem('sb-selfhost-auth-token')
    if (!raw) return false
    const s = JSON.parse(raw) as { user?: { id?: string } }
    return s.user?.id === PREVIEW_USER_ID
  } catch {
    return false
  }
}

export function previewUser() {
  return {
    id: PREVIEW_USER_ID,
    email: 'owner@preview.local',
    aud: 'authenticated',
    role: 'authenticated',
    created_at: '2026-01-01T00:00:00+00:00',
    user_metadata: { full_name: 'Preview Owner' },
    app_metadata: {},
  }
}

/* ── sample tracking preview (clearly labeled in the UI) ──────────────────── */
/* Every preview literal sits behind the compile-time flag so the production
   (Hostinger) build strips it from the bundle entirely. */

export const SAMPLE_TRACKING = (ON ? {
  tracking_id: 'UWE-8K3M92X',
  status: 'in_transit',
  start_date: '2026-12-10',
  miles_total: 302,
  equipment_type: "53' Dry Van",
  bol_on_file: true,
  carrier_name: 'Simmons Logistics LLC',
  dot_number: '1000001',
  truck_number: 'T-101',
  outbound_route: 'Las Vegas, NV → Phoenix, AZ',
  return_route: 'Phoenix, AZ → Las Vegas, NV',
  pickup_address: '4850 N Rancho Dr, Las Vegas, NV 89130',
  delivery_address: '2501 W Buckeye Rd, Phoenix, AZ 85009',
  miles_per_side: '151',
  round_trip_miles: '302',
  cargo_description: 'Palletized beverage freight, 18 pallets',
  cargo_weight: 28500,
  outbound_weight: '28,500 lbs',
  backhaul_weight: '12,000 lbs',
  contract_type: 'Dedicated Lane',
  contract_details: 'Dedicated Lane — weekly round trip',
  contract_purpose: 'Retail replenishment',
  refundable_status: 'Not applicable',
  applies_toward_contract: 'Yes',
  slot_fee_status: 'Paid',
  slot_fee_cents: 15000,
  trips_per_week_text: '2',
  round_trip_rate_cents: 245000,
  round_trip_rate_text: '$2,450.00',
  pickup_coords: { lat: 36.2438, lng: -115.266 },
  delivery_coords: { lat: 33.4373, lng: -112.1458 },
  stops: [
    { leg: 'outbound', stop_order: 1, stop_type: 'pickup', address: '4850 N Rancho Dr', city: 'Las Vegas', state: 'NV', zip: '89130', appointment_start: '2026-12-10T08:00:00+00:00', appointment_end: '2026-12-10T12:00:00+00:00', mileage: 0 },
    { leg: 'outbound', stop_order: 2, stop_type: 'delivery', address: '2501 W Buckeye Rd', city: 'Phoenix', state: 'AZ', zip: '85009', appointment_start: '2026-12-11T09:00:00+00:00', appointment_end: '2026-12-11T13:00:00+00:00', mileage: 151 },
    { leg: 'return', stop_order: 1, stop_type: 'pickup', address: '2501 W Buckeye Rd', city: 'Phoenix', state: 'AZ', zip: '85009', appointment_start: '2026-12-11T15:00:00+00:00', appointment_end: null, mileage: 151 },
    { leg: 'return', stop_order: 2, stop_type: 'delivery', address: '4850 N Rancho Dr', city: 'Las Vegas', state: 'NV', zip: '89130', appointment_start: '2026-12-12T10:00:00+00:00', appointment_end: null, mileage: 302 },
  ],
  events: [
    { event_type: 'status', status: 'Booked', location_text: 'Las Vegas, NV', occurred_at: '2026-12-08T14:00:00+00:00' },
    { event_type: 'status', status: 'Picked up', location_text: 'Las Vegas, NV', occurred_at: '2026-12-10T09:15:00+00:00' },
    { event_type: 'status', status: 'In transit', location_text: 'Kingman, AZ', occurred_at: '2026-12-10T22:40:00+00:00' },
    { event_type: 'status', status: 'In transit', location_text: 'Wickenburg, AZ', occurred_at: '2026-12-11T02:10:00+00:00' },
  ],
} : {}) as unknown as import('@/lib/database.types').PublicTrackingPayload

/* ── sample rows (marked as sample in the UI banner) ──────────────────────── */

const iso = (d: string) => `${d}T09:00:00+00:00`

export const MOCK_TABLES: Record<string, Array<Record<string, unknown>>> = ON ? {
  user_roles: [
    { id: 1, user_id: PREVIEW_USER_ID, role: 'owner', created_at: iso('2026-01-01') },
    { id: 2, user_id: PREVIEW_USER_ID, role: 'dispatch', created_at: iso('2026-01-01') },
    { id: 3, user_id: PREVIEW_USER_ID, role: 'billing', created_at: iso('2026-01-01') },
  ],
  profiles: [
    { id: PREVIEW_USER_ID, email: 'owner@preview.local', full_name: 'Preview Owner', created_at: iso('2026-01-01') },
    { id: 'preview-staff-1', email: 'dispatch@preview.local', full_name: 'Dana Dispatch', created_at: iso('2026-02-01') },
    { id: 'preview-staff-2', email: 'billing@preview.local', full_name: 'Bill Billings', created_at: iso('2026-02-01') },
  ],
  carriers: [
    { id: 'c-1', legal_name: 'Simmons Logistics LLC', mc_number: 'MC-100001', dot_number: '1000001', phone: '(702) 555-0101', contact_name: 'Darrell Simmons', insurance_expiry: '2027-03-01', created_at: iso('2026-01-12') },
    { id: 'c-2', legal_name: 'Midwest Regional Carriers', mc_number: 'MC-100002', dot_number: '1000002', phone: '(702) 555-0102', contact_name: 'Rebecca Chen', insurance_expiry: '2027-06-15', created_at: iso('2026-02-04') },
    { id: 'c-3', legal_name: 'Thornton Transport Inc', mc_number: 'MC-100003', dot_number: '1000003', phone: '(702) 555-0103', contact_name: 'Marcus Thornton', insurance_expiry: '2026-12-20', created_at: iso('2026-03-01') },
  ],
  drivers: [
    { id: 'd-1', carrier_id: 'c-1', name: 'Darrell Simmons', phone: '(702) 555-0111', license_info: 'NV CDL-A', created_at: iso('2026-01-12') },
    { id: 'd-2', carrier_id: 'c-2', name: 'Rebecca Chen', phone: '(702) 555-0112', license_info: 'IL CDL-A', created_at: iso('2026-02-04') },
  ],
  equipment: [
    { id: 'e-1', carrier_id: 'c-1', truck_number: 'T-101', trailer_number: 'V-5301', equipment_type: "53' Dry Van", created_at: iso('2026-01-12') },
    { id: 'e-2', carrier_id: 'c-2', truck_number: 'T-102', trailer_number: 'R-5302', equipment_type: "53' Reefer", created_at: iso('2026-02-04') },
  ],
  loads: [
    {
      id: 'l-1', tracking_id: 'UWE-8K3M92X', pro_number: 'PRO-3928289', status: 'in_transit',
      carrier_id: 'c-1', driver_id: 'd-1', equipment_id: 'e-1', dot_number: '1000001',
      cargo_description: 'Palletized beverage freight', start_date: '2026-12-10',
      round_trip_rate_cents: 245000, created_at: iso('2026-12-08'), updated_at: iso('2026-12-13'),
      carriers: { legal_name: 'Simmons Logistics LLC' }, drivers: { name: 'Darrell Simmons' }, equipment: { truck_number: 'T-101' },
    },
    {
      id: 'l-2', tracking_id: 'UWE-4RT21PQ', pro_number: 'PRO-3928290', status: 'delivered',
      carrier_id: 'c-2', driver_id: 'd-2', equipment_id: 'e-2', dot_number: '1000002',
      cargo_description: 'Retail pallets, 12 pallets', start_date: '2026-12-01',
      round_trip_rate_cents: 189500, created_at: iso('2026-11-28'), updated_at: iso('2026-12-05'),
      carriers: { legal_name: 'Midwest Regional Carriers' }, drivers: { name: 'Rebecca Chen' }, equipment: { truck_number: 'T-102' },
    },
    {
      id: 'l-3', tracking_id: 'UWE-93KD0XL', pro_number: null, status: 'booked',
      carrier_id: 'c-3', driver_id: null, equipment_id: null, dot_number: '1000003',
      cargo_description: 'Machinery, 2 crates', start_date: '2026-12-18',
      round_trip_rate_cents: 320000, created_at: iso('2026-12-14'), updated_at: iso('2026-12-14'),
      carriers: { legal_name: 'Thornton Transport Inc' }, drivers: null, equipment: null,
    },
  ],
  load_stops: [
    { id: 1, load_id: 'l-1', leg: 'outbound', stop_type: 'pickup', facility_name: 'Beverage DC', city: 'Las Vegas', state: 'NV', zip: '89115', appointment_start: iso('2026-12-10') },
    { id: 2, load_id: 'l-1', leg: 'outbound', stop_type: 'delivery', facility_name: 'Retail DC', city: 'Phoenix', state: 'AZ', zip: '85009', appointment_start: iso('2026-12-11') },
  ],
  tracking_events: [
    { id: 1, load_id: 'l-1', status: 'Picked up', location_text: 'Las Vegas, NV', occurred_at: iso('2026-12-10'), is_public: true },
    { id: 2, load_id: 'l-1', status: 'In transit', location_text: 'Kingman, AZ', occurred_at: iso('2026-12-11'), is_public: true },
    { id: 3, load_id: 'l-2', status: 'Delivered', location_text: 'Chicago, IL', occurred_at: iso('2026-12-05'), is_public: true },
  ],
  documents: [
    { id: 'doc-1', load_id: 'l-1', carrier_id: 'c-1', doc_type: 'bol', storage_path: 'documents/l-1/bol.pdf', review_status: 'pending', created_at: iso('2026-12-10') },
    { id: 'doc-2', load_id: 'l-2', carrier_id: 'c-2', doc_type: 'pod', storage_path: 'documents/l-2/pod.pdf', review_status: 'reviewed', created_at: iso('2026-12-05') },
  ],
  rate_cons: [
    { id: 'rc-1', load_id: 'l-1', doc_id: 'RC-2026-0001', payment_status: 'pending', created_at: iso('2026-12-09') },
  ],
  ratecons: [
    { id: 'r-1', load_id: 'l-1', carrier_id: 'c-1', pro_number: 'PRO-3928289', status: 'issued', doc_id: 'RC-2026-0001', pdf_path: 'documents/ratecons/r-1.pdf', created_at: iso('2026-12-09') },
  ],
  carrier_agreement_submissions: [
    { id: 'ag-1', carrier_name: 'Simmons Logistics LLC', company_name: 'Simmons Logistics LLC', carrier_mc: 'MC-100001', carrier_dot: '1000001', email: 'dispatch@preview.local', agreement_variant: 'standard', created_at: iso('2026-01-15') },
    { id: 'ag-2', carrier_name: 'Thornton Transport Inc', company_name: 'Thornton Transport Inc', carrier_mc: 'MC-100003', carrier_dot: '1000003', email: 'ops@preview.local', agreement_variant: 'v2', created_at: iso('2026-03-02') },
  ],
  quote_requests: [
    { id: 'q-1', name: 'Jordan Lee', email: 'jordan@preview.local', phone: '(702) 555-0131', service: 'Dedicated Lanes', message: 'Need a weekly lane, LV to PHX.', status: 'new', created_at: iso('2026-12-14') },
    { id: 'q-2', name: 'Priya Shah', email: 'priya@preview.local', phone: '(702) 555-0132', service: 'Insurance', message: 'Quote for $1M auto liability.', status: 'contacted', created_at: iso('2026-12-12') },
  ],
  job_log: [
    { id: 1, type: 'ratecon_email', related_id: 'r-1', related_type: 'ratecon', recipient: 'dispatch@preview.local', status: 'sent', created_at: iso('2026-12-09') },
    { id: 2, type: 'agreement_email', related_id: 'ag-1', related_type: 'agreement', recipient: 'dispatch@preview.local', status: 'sent', created_at: iso('2026-01-15') },
  ],
  audit_events: [
    { id: 1, actor_id: PREVIEW_USER_ID, entity_type: 'loads', entity_id: 'l-1', action: 'insert', created_at: iso('2026-12-08') },
    { id: 2, actor_id: PREVIEW_USER_ID, entity_type: 'ratecons', entity_id: 'r-1', action: 'insert', created_at: iso('2026-12-09') },
    { id: 3, actor_id: 'preview-staff-1', entity_type: 'documents', entity_id: 'doc-2', action: 'update', created_at: iso('2026-12-05') },
  ],
  company_profile: [
    { id: 1, legal_name: 'United World Express Inc', address: '64 Tamarron Cliffs St., Las Vegas, NV 89148', phone: '(702) 495-6260', email: 'billing@unitedworldexpressinc.com', updated_at: iso('2026-12-01') },
  ],
  test_checklist_results: [
    { id: 1, step_key: 'public-pages', status: 'passed', notes: '', checked_by: PREVIEW_USER_ID, checked_at: iso('2026-12-15') },
    { id: 2, step_key: 'tracking-lookup', status: 'passed', notes: '', checked_by: PREVIEW_USER_ID, checked_at: iso('2026-12-15') },
  ],
  contact_messages: [
    { id: 1, name: 'Alex Rivera', phone: '(702) 555-0141', message: 'Question about trailer rental.', status: 'new', created_at: iso('2026-12-15') },
  ],
  dispatch_agreements: [
    { id: 'da-1', carrier_name: 'Simmons Logistics LLC', selected_option: '3', status: 'signed', recipient_email: 'dispatch@preview.local', sign_token: null, signed_name: 'Darrell Simmons', created_at: iso('2026-12-01') },
    { id: 'da-2', carrier_name: 'Thornton Transport Inc', selected_option: '1', status: 'sent', recipient_email: 'ops@preview.local', sign_token: 'preview-token-123', signed_name: null, created_at: iso('2026-12-12') },
  ],
  document_templates: [
    { id: 't-1', type: 'master_agreement', name: 'Carrier Master Agreement', is_active: true, created_at: iso('2026-01-01') },
  ],
  agreements: [],
  carrier_upload_tokens: [],
  load_pro_aliases: [],
  tracking_id_aliases: [],
} : {}

/* ── query support ────────────────────────────────────────────────────────── */

function decode(v: string): string {
  return v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1).replace(/\\"/g, '"') : v
}

export function previewQuery(args: {
  table: string
  method: string
  filters: string[]
  orders: string[]
  limitN: number | null
  offsetN: number | null
  singleMode: false | 'single' | 'maybe'
  returning: boolean
  bodyValue: unknown
  isHead: boolean
  countMode: string | null
}): { data: unknown; error: null; count: number | null } {
  const rows = (MOCK_TABLES[args.table] ?? []).map((r) => ({ ...r }))

  if (args.method !== 'GET') {
    if (args.isHead) return { data: null, error: null, count: rows.length }
    if (args.method === 'DELETE') return { data: args.returning ? [] : null, error: null, count: null }
    const body = args.bodyValue as Record<string, unknown> | Record<string, unknown>[]
    const created = Array.isArray(body) ? body.map((b, i) => ({ id: `preview-${i + 1}`, ...b })) : [{ id: 'preview-1', ...body }]
    return { data: args.returning ? created : null, error: null, count: null }
  }

  let out = rows
  for (const f of args.filters) {
    const i = f.indexOf('=')
    const col = f.slice(0, i)
    const v = f.slice(i + 1)
    const m = v.match(/^(eq|neq|gt|gte|lt|lte|in|is)\.(.*)$/s)
    if (!m || col.startsWith('__')) continue
    const [, op, raw] = m
    out = out.filter((row) => {
      const val = row[col]
      if (op === 'eq') return String(val) === decode(raw)
      if (op === 'neq') return String(val) !== decode(raw)
      if (op === 'is') return raw === 'null' ? val === null || val === undefined : String(val) === raw
      if (op === 'in') {
        const list = raw.replace(/^\(|\)$/g, '').split(',').map(decode)
        return list.includes(String(val))
      }
      if (op === 'gt') return String(val) > decode(raw)
      if (op === 'gte') return String(val) >= decode(raw)
      if (op === 'lt') return String(val) < decode(raw)
      if (op === 'lte') return String(val) <= decode(raw)
      return true
    })
  }

  for (const o of [...args.orders].reverse()) {
    const m = o.match(/^([\w.]+)\.(asc|desc)$/)
    if (!m) continue
    const dir = m[2] === 'asc' ? 1 : -1
    out = [...out].sort((a, b) => (String(a[m[1]] ?? '') > String(b[m[1]] ?? '') ? dir : -dir))
  }

  const count = out.length
  if (args.offsetN) out = out.slice(args.offsetN)
  if (args.limitN !== null) out = out.slice(0, args.limitN)

  if (args.isHead) return { data: null, error: null, count }
  if (args.singleMode === 'single' || args.singleMode === 'maybe') {
    return { data: out[0] ?? null, error: null, count: args.countMode ? count : null }
  }
  return { data: out, error: null, count: args.countMode ? count : null }
}
