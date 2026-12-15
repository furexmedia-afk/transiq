/**
 * Thin wrappers around the self-hosted API functions (/api/functions/v1/*).
 * Staff endpoints receive the current session's access token; public
 * endpoints (agreement-sign) are called without a token.
 * `body` may be a plain object (JSON) or a FormData instance (multipart —
 * Content-Type is left to the browser so the boundary is set correctly).
 */
import { supabase } from '@/lib/supabase'

export interface FunctionResult<T> {
  ok: boolean
  status: number
  data: T & { error?: string }
}

const baseUrl = (): string => (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? ''

export async function callPublicFunction<T>(
  name: string,
  init: { method?: string; body?: unknown; query?: Record<string, string> } = {},
): Promise<FunctionResult<T>> {
  const url = new URL(`${baseUrl()}/api/functions/v1/${name}`, window.location.origin)
  for (const [key, value] of Object.entries(init.query ?? {})) url.searchParams.set(key, value)
  const method = init.method ?? (init.body !== undefined ? 'POST' : 'GET')
  const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData
  const response = await fetch(url.toString(), {
    method,
    headers: {
      ...(init.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(init.body !== undefined ? { body: isForm ? (init.body as FormData) : JSON.stringify(init.body) } : {}),
  })
  const data = (await response.json().catch(() => ({}))) as T & { error?: string }
  return { ok: response.ok, status: response.status, data }
}

export async function callStaffFunction<T>(
  name: string,
  body: unknown,
): Promise<FunctionResult<T>> {
  const session = supabase ? (await supabase.auth.getSession()).data.session : null
  if (!session) {
    return { ok: false, status: 401, data: { error: 'Not signed in.' } as T & { error?: string } }
  }
  const response = await fetch(`${baseUrl()}/api/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body),
  })
  const data = (await response.json().catch(() => ({}))) as T & { error?: string }
  return { ok: response.ok, status: response.status, data }
}
