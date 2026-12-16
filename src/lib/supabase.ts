/**
 * Self-hosted API client — drop-in replacement for the old Supabase client.
 *
 * Exposes the exact surface the app uses (PostgREST-style query builder,
 * auth, rpc, storage) but talks to the self-hosted PHP API on the same
 * origin:  /api/rest/<table>, /api/auth/*, /api/rpc/<fn>, /api/storage/*,
 * /api/functions/v1/<fn>. No external service is required.
 *
 * Sessions are stored under a `sb-*-auth-token` localStorage key so the
 * existing staff-route detection keeps working.
 */

import type { ApiError, ApiResponse, Session, User } from '@/lib/supabaseTypes'
import { isPreviewSession, previewQuery, previewUser, PREVIEW_ENABLED, PREVIEW_USER_ID } from '@/lib/previewData'

export type {
  ApiError,
  ApiResponse,
  Session,
  User,
  SupabaseClient,
  QueryBuilderLike,
  StorageBucketLike,
} from '@/lib/supabaseTypes'

const STORAGE_KEY = 'sb-selfhost-auth-token'

/* ── API base: same origin by default; override with VITE_API_BASE ────────── */
const apiBase = (): string => {
  const base = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''
  return base.replace(/\/$/, '')
}

/* ── Session persistence ──────────────────────────────────────────────────── */

interface StoredSession {
  access_token: string
  refresh_token: string
  expires_at: number
  user: User
}

function readStored(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSession
    return parsed && parsed.access_token ? parsed : null
  } catch {
    return null
  }
}

function writeStored(s: StoredSession | null): void {
  try {
    if (s) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
    else window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* storage blocked */
  }
}

/* ── Auth event bus (onAuthStateChange) ───────────────────────────────────── */

type AuthListener = (event: string, session: Session | null) => void
const listeners = new Set<AuthListener>()

function emitAuth(event: string, session: Session | null): void {
  for (const l of [...listeners]) {
    try {
      l(event, session)
    } catch {
      /* listener error must never break auth */
    }
  }
}

function toSession(s: StoredSession): Session {
  return {
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expires_at: s.expires_at,
    token_type: 'bearer',
    user: s.user,
  } as Session
}

/* ── HTTP helpers ─────────────────────────────────────────────────────────── */

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const stored = readStored()
  const headers = new Headers(init.headers)
  if (stored) headers.set('Authorization', `Bearer ${stored.access_token}`)
  return fetch(`${apiBase()}${path}`, { ...init, headers })
}

async function parseJson<T>(res: Response): Promise<ApiResponse<T>> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: ApiError | string; count?: number }
  if (!res.ok) {
    const err =
      typeof body.error === 'string'
        ? { message: body.error, code: String(res.status) }
        : ((body.error as ApiError) ?? { message: `Request failed (${res.status})`, code: String(res.status) })
    return { data: null as unknown as T, error: err, count: null }
  }
  if (body && typeof body === 'object' && 'error' in body && body.error) {
    const err = typeof body.error === 'string' ? { message: body.error } : (body.error as ApiError)
    return { data: null as unknown as T, error: err, count: null }
  }
  return { data: body as T, error: null, count: typeof body.count === 'number' ? body.count : null }
}

/* ── Query builder ────────────────────────────────────────────────────────── */

type FilterOp =
  | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte'
  | 'like' | 'ilike' | 'is' | 'in' | 'or' | 'match' | 'contains'

class QueryBuilder<T = any> implements PromiseLike<ApiResponse<T>> {
  private table: string
  private method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET'
  private bodyValue?: unknown
  private selectCols = '*'
  private wantSelect = true
  private returning = false
  private isHead = false
  private countMode: string | null = null
  private filters: string[] = []
  private orders: string[] = []
  private limitN: number | null = null
  private offsetN: number | null = null
  private singleMode: false | 'single' | 'maybe' = false
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } | null = null

  constructor(table: string) {
    this.table = table
  }

  select(cols = '*', opts?: { count?: string; head?: boolean }): this {
    if (this.method !== 'GET' && !this.wantSelect) {
      this.returning = true
    }
    this.selectCols = cols
    this.wantSelect = true
    if (opts?.count) this.countMode = opts.count
    if (opts?.head) this.isHead = true
    return this
  }

  insert(values: unknown): this {
    this.method = 'POST'
    this.bodyValue = values
    this.wantSelect = false
    return this
  }

  update(values: unknown): this {
    this.method = 'PATCH'
    this.bodyValue = values
    this.wantSelect = false
    return this
  }

  upsert(values: unknown, opts?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
    this.method = 'POST'
    this.bodyValue = values
    this.wantSelect = false
    this.upsertOpts = opts ?? {}
    return this
  }

  delete(): this {
    this.method = 'DELETE'
    this.wantSelect = false
    return this
  }

  private addFilter(col: string, op: FilterOp, value: unknown): this {
    if (op === 'or') {
      this.filters.push(`or=${value}`)
    } else if (op === 'in') {
      const arr = Array.isArray(value) ? value : [value]
      const list = arr.map((v) => (v === null ? 'null' : typeof v === 'string' ? `"${v.replace(/"/g, '\\"')}"` : String(v)))
      this.filters.push(`${col}=in.(${list.join(',')})`)
    } else if (op === 'is') {
      this.filters.push(`${col}=is.${value === null ? 'null' : String(value)}`)
    } else if (op === 'match') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        this.filters.push(`${k}=eq.${encodeVal(v)}`)
      }
    } else if (op === 'contains') {
      this.filters.push(`${col}=contains.${JSON.stringify(value)}`)
    } else {
      this.filters.push(`${col}=${op}.${encodeVal(value)}`)
    }
    return this
  }

  eq(col: string, value: unknown): this { return this.addFilter(col, 'eq', value) }
  neq(col: string, value: unknown): this { return this.addFilter(col, 'neq', value) }
  gt(col: string, value: unknown): this { return this.addFilter(col, 'gt', value) }
  gte(col: string, value: unknown): this { return this.addFilter(col, 'gte', value) }
  lt(col: string, value: unknown): this { return this.addFilter(col, 'lt', value) }
  lte(col: string, value: unknown): this { return this.addFilter(col, 'lte', value) }
  like(col: string, value: unknown): this { return this.addFilter(col, 'like', value) }
  ilike(col: string, value: unknown): this { return this.addFilter(col, 'ilike', value) }
  is(col: string, value: unknown): this { return this.addFilter(col, 'is', value) }
  in(col: string, value: unknown[]): this { return this.addFilter(col, 'in', value) }
  match(value: Record<string, unknown>): this { return this.addFilter('', 'match', value) }
  contains(col: string, value: unknown): this { return this.addFilter(col, 'contains', value) }
  or(expr: string): this { return this.addFilter('', 'or', expr) }

  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string }): this {
    const asc = opts?.ascending !== false
    const prefix = opts?.foreignTable ? `${opts.foreignTable}.` : ''
    this.orders.push(`${prefix}${col}.${asc ? 'asc' : 'desc'}`)
    return this
  }

  limit(n: number, opts?: { foreignTable?: string }): this {
    if (opts?.foreignTable) this.filters.push(`__limit_${opts.foreignTable}=${n}`)
    else this.limitN = n
    return this
  }

  range(from: number, to: number): this {
    this.offsetN = from
    this.limitN = to - from + 1
    return this
  }

  single(): this { this.singleMode = 'single'; return this }
  maybeSingle(): this { this.singleMode = 'maybe'; return this }

  then<R1 = ApiResponse<T>, R2 = never>(
    onfulfilled?: ((value: ApiResponse<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return this.execute().then(onfulfilled, onrejected)
  }

  private async execute(): Promise<ApiResponse<T>> {
    if (isPreviewSession()) {
      return previewQuery({
        table: this.table,
        method: this.method,
        filters: this.filters,
        orders: this.orders,
        limitN: this.limitN,
        offsetN: this.offsetN,
        singleMode: this.singleMode,
        returning: this.returning,
        bodyValue: this.bodyValue,
        isHead: this.isHead,
        countMode: this.countMode,
      }) as unknown as ApiResponse<T>
    }
    const params = new URLSearchParams()
    if (this.wantSelect || this.returning || this.isHead) params.set('select', this.selectCols)
    for (const f of this.filters) {
      const i = f.indexOf('=')
      params.append(f.slice(0, i), f.slice(i + 1))
    }
    if (this.orders.length) params.set('order', this.orders.join(','))
    if (this.limitN !== null) params.set('limit', String(this.limitN))
    if (this.offsetN !== null) params.set('offset', String(this.offsetN))
    if (this.countMode) params.set('count', this.countMode)
    if (this.singleMode) params.set('__single', this.singleMode)
    if (this.upsertOpts?.onConflict) params.set('on_conflict', this.upsertOpts.onConflict)

    const headers: Record<string, string> = {}
    let body: string | undefined
    if (this.method !== 'GET') {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(this.bodyValue ?? {})
      if (this.returning) headers['Prefer'] = 'return=representation'
      if (this.upsertOpts) {
        headers['Prefer'] = this.upsertOpts.ignoreDuplicates
          ? 'resolution=ignore-duplicates,return=representation'
          : 'resolution=merge-duplicates,return=representation'
      }
    }
    if (this.isHead) {
      const res = await apiFetch(`/api/rest/${this.table}?${params.toString()}`, { method: 'HEAD', headers })
      if (!res.ok) return { data: null as unknown as T, error: { message: `Request failed (${res.status})`, code: String(res.status) }, count: 0 }
      const cr = res.headers.get('Content-Range') ?? ''
      const total = cr.includes('/') ? Number(cr.split('/')[1]) : 0
      return { data: null as unknown as T, error: null, count: Number.isFinite(total) ? total : 0 }
    }

    const res = await apiFetch(`/api/rest/${this.table}?${params.toString()}`, {
      method: this.method,
      headers,
      body,
    })
    const parsed = await parseJson<T>(res)
    if (parsed.count === null) {
      const cr = res.headers.get('Content-Range') ?? ''
      if (cr.includes('/')) {
        const total = Number(cr.split('/')[1])
        if (Number.isFinite(total)) parsed.count = total
      }
    }
    return parsed
  }
}

function encodeVal(v: unknown): string {
  if (v === null) return 'null'
  if (typeof v === 'string') return v
  return String(v)
}

/* ── Storage bucket (documents) ───────────────────────────────────────────── */

class StorageBucket {
  private bucket: string

  constructor(bucket: string) {
    this.bucket = bucket
  }

  async upload(
    path: string,
    fileBody: Blob | ArrayBuffer | Uint8Array | File,
    opts?: { contentType?: string; upsert?: boolean },
  ): Promise<ApiResponse<{ path: string }>> {
    const res = await apiFetch(`/api/storage/v1/object/${this.bucket}/${path.replace(/^\//, '')}`, {
      method: 'POST',
      headers: {
        ...(opts?.contentType ? { 'Content-Type': opts.contentType } : {}),
        ...(opts?.upsert ? { 'x-upsert': 'true' } : {}),
      },
      body: fileBody as BodyInit,
    })
    return parseJson(res)
  }

  async remove(paths: string[]): Promise<ApiResponse<{ data: unknown }>> {
    const res = await apiFetch(`/api/storage/v1/object/${this.bucket}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths }),
    })
    return parseJson(res)
  }

  async createSignedUrl(path: string, expiresIn = 120): Promise<ApiResponse<{ signedUrl: string }>> {
    const res = await apiFetch(`/api/storage/v1/sign/${this.bucket}/${path.replace(/^\//, '')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn }),
    })
    return parseJson(res)
  }

  getPublicUrl(path: string): ApiResponse<{ publicUrl: string }> {
    return {
      data: { publicUrl: `${apiBase()}/api/storage/v1/object/public/${this.bucket}/${path.replace(/^\//, '')}` },
      error: null,
      count: null,
    }
  }
}

/* ── Auth ─────────────────────────────────────────────────────────────────── */

let refreshInFlight: Promise<void> | null = null

async function refreshSession(): Promise<void> {
  const stored = readStored()
  if (!stored?.refresh_token) return
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const res = await fetch(`${apiBase()}/api/auth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: stored.refresh_token }),
      })
      const body = (await res.json().catch(() => ({}))) as Partial<StoredSession> & { error?: string }
      if (res.ok && body.access_token) {
        const next: StoredSession = {
          access_token: body.access_token,
          refresh_token: body.refresh_token ?? stored.refresh_token,
          expires_at: body.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
          user: body.user ?? stored.user,
        }
        writeStored(next)
        emitAuth('TOKEN_REFRESHED', toSession(next))
      } else if (res.status === 400 || res.status === 401) {
        writeStored(null)
        emitAuth('SIGNED_OUT', null)
      }
    })().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

async function ensureFreshToken(): Promise<void> {
  const stored = readStored()
  if (!stored) return
  if (stored.expires_at && stored.expires_at * 1000 - Date.now() < 60_000) {
    await refreshSession()
  }
}

const auth = {
  async getSession(): Promise<{ data: { session: Session | null }; error: ApiError | null }> {
    await ensureFreshToken()
    const stored = readStored()
    return { data: { session: stored ? toSession(stored) : null }, error: null }
  },

  async getUser(): Promise<{ data: { user: User | null }; error: ApiError | null }> {
    await ensureFreshToken()
    const stored = readStored()
    if (!stored) return { data: { user: null }, error: { message: 'Not signed in.' } }
    const res = await apiFetch('/api/auth/user')
    const body = (await res.json().catch(() => ({}))) as { user?: User; error?: string }
    if (!res.ok) return { data: { user: null }, error: { message: body.error ?? 'Not signed in.' } }
    return { data: { user: body.user ?? stored.user }, error: null }
  },

  async signInWithPassword(creds: { email: string; password: string }): Promise<{ data: { session: Session | null; user: User | null }; error: ApiError | null }> {
    const res = await fetch(`${apiBase()}/api/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'password', email: creds.email, password: creds.password }),
    })
    const body = (await res.json().catch(() => ({}))) as StoredSession & { error?: string }
    if (!res.ok || !body.access_token) {
      return {
        data: { session: null, user: null },
        error: { message: body.error ?? 'Invalid login credentials.', code: String(res.status) },
      }
    }
    const stored: StoredSession = {
      access_token: body.access_token,
      refresh_token: body.refresh_token ?? '',
      expires_at: body.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
      user: body.user,
    }
    writeStored(stored)
    const session = toSession(stored)
    emitAuth('SIGNED_IN', session)
    return { data: { session, user: stored.user }, error: null }
  },

  async signOut(): Promise<{ error: ApiError | null }> {
    const stored = readStored()
    if (stored) {
      await fetch(`${apiBase()}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stored.access_token}` },
        body: '{}',
      }).catch(() => undefined)
    }
    writeStored(null)
    emitAuth('SIGNED_OUT', null)
    return { error: null }
  },

  onAuthStateChange(callback: AuthListener): { data: { subscription: { unsubscribe: () => void } } } {
    listeners.add(callback)
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            listeners.delete(callback)
          },
        },
      },
    }
  },
}

/* ── Client ───────────────────────────────────────────────────────────────── */

export const isSupabaseConfigured = true

export const supabase = {
  from(table: string): QueryBuilder<any> {
    return new QueryBuilder<any>(table)
  },
  async rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<ApiResponse<T>> {
    if (isPreviewSession()) {
      return { data: [] as unknown as T, error: null, count: null }
    }
    const res = await apiFetch(`/api/rpc/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args ?? {}),
    })
    return parseJson<T>(res)
  },
  auth,
  storage: {
    from(bucket: string): StorageBucket {
      return new StorageBucket(bucket)
    },
  },
}

/**
 * Admin preview: opens the staff portal with clearly-labeled sample data on
 * static hosting. Real sign-in is unchanged and takes over once the API runs.
 */
export function enterPreviewAdmin(): void {
  if (!PREVIEW_ENABLED) return
  const user = previewUser()
  writeStored({
    access_token: 'preview-token',
    refresh_token: '',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: user as unknown as User,
  })
  emitAuth('SIGNED_IN', toSession(readStored() as StoredSession))
}

export { isPreviewSession, PREVIEW_USER_ID }

export type SupabaseClientLike = typeof supabase
