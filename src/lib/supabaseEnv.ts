/**
 * Backend availability flag.
 *
 * The app is self-hosted: the API lives on the same origin under /api
 * (override with VITE_API_BASE for split deploys). Deliberately
 * dependency-free — importing this file must never pull the API client into a
 * public page's bundle.
 */
const apiBaseEnv = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export const SUPABASE_URL = apiBaseEnv
export const SUPABASE_ANON_KEY = 'selfhosted'

export const isSupabaseConfigured = true
