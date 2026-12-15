import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { AccessPanel, AuthLoadingScreen } from '@/components/auth/AuthStatusScreens'

/**
 * Guards /admin/* routes.
 *
 * Behaviour:
 *  - While the session is restoring OR roles are loading -> branded loading.
 *  - No authenticated staff session                       -> redirect to /admin/login
 *    (remembering the intended destination).
 *  - Signed in but the user_roles lookup failed           -> backend-not-ready panel.
 *  - Signed in but holds zero roles                       -> "no staff access" panel.
 *  - Otherwise                                            -> render the admin area.
 *
 * Authorization is enforced server-side by Row Level Security (has_role()).
 * This wrapper is the UX gate, not the security boundary.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, loading, isStaff, rolesError } = useAuth()
  const location = useLocation()

  if (loading) {
    return <AuthLoadingScreen />
  }

  if (!session) {
    return <Navigate to="/admin/login" replace state={{ from: location }} />
  }

  if (rolesError) {
    return (
      <AccessPanel icon="backend" title="Staff roles are unavailable">
        The role lookup failed:
        <code className="mx-1 rounded bg-ink/40 px-1.5 py-0.5 font-mono text-xs text-warning">
          {rolesError}
        </code>
        <br />
        The staff schema is probably not applied — run{' '}
        <code className="rounded bg-ink/40 px-1.5 py-0.5 font-mono text-xs text-warning">
          supabase/migrations/20261130170000_staff_auth.sql
        </code>{' '}
        against the project (see README → Staff access).
      </AccessPanel>
    )
  }

  if (!isStaff) {
    return (
      <AccessPanel icon="no-role" title="No staff role assigned">
        Your account{' '}
        <span className="font-bold text-white">{session.user.email}</span> can sign in
        but holds no operations role. Ask an owner to grant you{' '}
        <span className="font-bold text-white">dispatch</span> or{' '}
        <span className="font-bold text-white">billing</span> from the Staff page.
      </AccessPanel>
    )
  }

  return (
    <>
      {/* Announce to assistive tech that this area is restricted */}
      <span className="sr-only" role="note">
        <ShieldCheck aria-hidden="true" /> Staff-only area. Access is logged.
      </span>
      {children}
    </>
  )
}
