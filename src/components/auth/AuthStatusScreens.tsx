import type { ReactNode } from 'react'
import { Loader2, LogOut, ShieldX, Wrench } from 'lucide-react'
import { LogoMark } from '@/components/Logo'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'

export function AuthLoadingScreen({ label = 'Verifying staff session…' }: { label?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink text-white">
      <LogoMark className="h-12 w-12 animate-pulse" />
      <div className="flex items-center gap-2 text-sm font-medium text-surface">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {label}
      </div>
    </div>
  )
}

/** Full-screen "signed in but not authorized" panel with a way out. */
export function AccessPanel({
  icon,
  title,
  children,
}: {
  icon: 'no-role' | 'backend'
  title: string
  children: ReactNode
}) {
  const { signOut } = useAuth()
  const Icon = icon === 'backend' ? Wrench : ShieldX

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-ink p-8 text-center shadow-lift">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-500/15 ring-1 ring-inset ring-brand-500/30">
          <Icon className="h-8 w-8 text-brand-400" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-xl font-extrabold tracking-tight text-white">{title}</h1>
        <div className="mt-2 text-sm leading-6 text-surface">{children}</div>
        <Button
          onClick={() => void signOut()}
          variant="outline-light"
          className="mt-6 w-full"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </Button>
        <a
          href={import.meta.env.BASE_URL}
          className="mt-4 inline-block text-xs font-semibold text-muted transition-colors hover:text-white"
        >
          ← Back to the public site
        </a>
      </div>
    </div>
  )
}
