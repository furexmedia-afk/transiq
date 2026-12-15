import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, SupabaseClient, User } from '@/lib/supabaseTypes'
import type { AppRole } from '@/lib/database.types'

/** True on staff routes and whenever a Supabase auth token is already stored. */
function needsAuthClient(): boolean {
  if (typeof window === 'undefined') return false
  if (window.location.pathname.startsWith('/admin')) return true
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (key && /^sb-.*-auth-token(\.\d+)?$/.test(key) && window.localStorage.getItem(key)) return true
    }
  } catch {
    /* storage blocked — public visitor */
  }
  return false
}

/**
 * Staff-auth context, backed by Supabase Auth + the user_roles table.
 *
 * Only staff have accounts (invite-only, via the Staff page or the
 * Supabase dashboard). There is intentionally NO public sign-up anywhere in
 * this app — /admin/login is the only door in, and authorization is enforced
 * server-side by RLS via has_role()/is_staff(). These client flags drive UX
 * only — they are never the security boundary.
 */

interface AuthContextValue {
  session: Session | null
  user: User | null
  /** True while the initial session restore AND the role lookup are pending. */
  loading: boolean
  /** Roles of the current user, read from user_roles (never from the JWT). */
  roles: AppRole[]
  /** True when the user holds at least one staff role. */
  isStaff: boolean
  /** True when the user holds the owner role. */
  isOwner: boolean
  /** Set when the roles query failed (e.g. migration not applied yet). */
  rolesError: string | null
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  /**
   * The Supabase client is imported on demand. Public pages never call
   * useAuth(), so this chunk (supabase-js) is only fetched on the staff side
   * of the site — it used to sit in the main bundle every visitor downloaded.
   */
  const [client, setClient] = useState<SupabaseClient | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [sessionRestoring, setSessionRestoring] = useState(true)
  const [roles, setRoles] = useState<AppRole[]>([])
  const [rolesLoading, setRolesLoading] = useState(false)
  const [rolesError, setRolesError] = useState<string | null>(null)

  // Load the caller's roles whenever the session changes.
  useEffect(() => {
    if (!client || !session?.user?.id) {
      setRoles([])
      setRolesError(null)
      setRolesLoading(false)
      return
    }

    let cancelled = false
    setRolesLoading(true)

    client
      .from('user_roles')
      .select('role')
      .eq('user_id', session.user.id)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setRoles([])
          setRolesError(error.message)
        } else {
          setRoles((data ?? []).map((row: { role: AppRole }) => row.role))
          setRolesError(null)
        }
        setRolesLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [client, session?.user?.id])

  useEffect(() => {
    // Public pages never need the auth client (it is ~52 KB of admin/supabase
    // JS). Only fetch the chunk when this is a staff route or a session token
    // is already in storage, so anonymous visitors ship no staff code.
    if (!needsAuthClient()) {
      setSessionRestoring(false)
      return
    }
    let alive = true
    import('@/lib/supabase')
      .then((mod) => {
        if (alive) setClient(mod.supabase)
      })
      .catch(() => {
        if (alive) setClient(null)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    // Unconfigured mode (or the client chunk is still loading): no session yet.
    if (!client) {
      setSessionRestoring(false)
      return
    }

    let mounted = true
    setSessionRestoring(true)

    client.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return
        setSession(data.session)
        setSessionRestoring(false)
      })
      .catch(() => {
        if (!mounted) return
        setSession(null)
        setSessionRestoring(false)
      })

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [client])

  const loading = sessionRestoring || rolesLoading
  const isStaff = roles.length > 0
  const isOwner = roles.includes('owner')

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!client) {
      return {
        error:
          'Sign-in is unavailable right now. Please try again later.',
      }
    }
    const { error } = await client.auth.signInWithPassword({ email, password })
    return { error: error ? error.message : null }
  }, [client])

  const signOut = useCallback(async () => {
    setRoles([])
    if (!client) return
    await client.auth.signOut()
    setSession(null)
  }, [client])

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        roles,
        isStaff,
        isOwner,
        rolesError,
        signInWithPassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>')
  }
  return ctx
}
