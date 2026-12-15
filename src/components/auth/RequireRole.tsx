import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ShieldX } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import type { AppRole } from '@/lib/database.types'
import { AuthLoadingScreen } from '@/components/auth/AuthStatusScreens'
import { Button } from '@/components/ui/button'

/**
 * Client-side gate for role-specific admin screens (e.g. Staff, owner-only).
 * RLS remains the real boundary — this just keeps the UI honest.
 */
export function RequireRole({
  role,
  children,
}: {
  role: AppRole
  children: ReactNode
}) {
  const { roles, loading } = useAuth()

  if (loading) {
    return <AuthLoadingScreen label="Checking permissions…" />
  }

  if (!roles.includes(role)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-8 text-center shadow-card">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-pale ring-1 ring-inset ring-line-strong">
            <ShieldX className="h-8 w-8 text-muted" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-xl font-extrabold tracking-tight text-ink">
            Owner-only screen
          </h1>
          <p className="mt-2 text-sm leading-6 text-body">
            Managing staff and roles requires the{' '}
            <span className="font-bold text-ink">owner</span> role. Contact an owner
            if you need access.
          </p>
          <Button asChild variant="outline" className="mt-6">
            <Link to="/admin/dashboard">Back to Dashboard</Link>
          </Button>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
