import { isPreviewSession } from '@/lib/previewData'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  FileText,
  History,
  Home,
  LogOut,
  Plus,
} from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { headerButtonBase, headerButtonBlack, headerButtonOutline } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { wordmarkUpper } from '@/config/company'
import { LogoMark } from '@/components/brand/Logo'

const GRID_BACKGROUND = {
  backgroundColor: '#fbfbf9',
  backgroundImage:
    'linear-gradient(to right, rgba(15,23,42,0.055) 1px, transparent 1px),' +
    'linear-gradient(to bottom, rgba(15,23,42,0.055) 1px, transparent 1px)',
  backgroundSize: '46px 46px',
} as const

interface NavButton {
  label: string
  to: string
  icon: typeof Home
  variant: 'outline' | 'black'
  onClick?: () => void
}

/** Header subtitle per route (cosmetic; adds no menu items). */
const subtitleFor = (path: string): string => {
  if (path === '/admin/dashboard' || path === '/admin') return 'Load Management Dashboard'
  if (path.startsWith('/admin/loads')) return 'Load Management System'
  if (path === '/admin/ratecon' || path === '/admin/ratecons/new') return 'Rate Confirmation System'
  if (path.startsWith('/admin/ratecons')) return 'Rate Confirmation History'
  if (path.startsWith('/admin/templates')) return 'Template Library'
  if (path.startsWith('/admin/carriers')) return 'Carrier Management'
  if (path.startsWith('/admin/audit')) return 'Audit Trail'
  if (path.startsWith('/admin/test-checklist')) return 'Staging Checklist'
  if (path.startsWith('/admin/agreements')) return 'Carrier Agreements'
  if (path.startsWith('/admin/jobs')) return 'Job Log'
  if (path.startsWith('/admin/company')) return 'Company Settings'
  if (path.startsWith('/admin/staff')) return 'Staff Onboarding'
  return 'Staff Portal'
}

export function AdminLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const { signOut } = useAuth()
  const path = location.pathname

  const handleLogout = async () => {
    await signOut()
    navigate('/admin/login', { replace: true })
  }

  // The visible menu is intentionally minimal — exactly:
  //   Home · Add Loads · Rate Confirmation · Ratecon History · Logout
  // Hidden routes (carriers, templates, company, audit, jobs, checklist,
  // staff) remain reachable by direct URL; they are owner/staff tools.
  const buttons: NavButton[] = [
    {
      label: 'Home',
      to: '/admin/dashboard',
      icon: Home,
      variant: path === '/admin/dashboard' || path === '/admin' ? 'black' : 'outline',
    },
    {
      label: 'Add Loads',
      to: '/admin/loads/new',
      icon: Plus,
      variant: path.startsWith('/admin/loads') ? 'black' : 'outline',
    },
    {
      label: 'Rate Confirmation',
      to: '/admin/ratecon',
      icon: FileText,
      variant: path === '/admin/ratecon' || path === '/admin/ratecons/new' ? 'black' : 'outline',
    },
    {
      label: 'Ratecon History',
      to: '/admin/ratecons',
      icon: History,
      variant: path.startsWith('/admin/ratecons') ? 'black' : 'outline',
    },
    {
      label: 'Dispatch Agmts',
      to: '/admin/dispatch-agreements',
      icon: FileText,
      variant: path.startsWith('/admin/dispatch-agreements') ? 'black' : 'outline',
    },
    { label: 'Logout', to: '', icon: LogOut, variant: 'outline', onClick: () => void handleLogout() },
  ]

  return (
    <div className="skin-admin flex min-h-screen flex-col" style={GRID_BACKGROUND}>
      {isPreviewSession() && (
        <p
          className="sticky top-0 z-30 bg-[var(--lg-lime)] px-4 py-2 text-center text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--lg-ink)]"
          role="status"
        >
          Admin preview — sample data. Changes are not saved. Real sign-in activates when the API is deployed.
        </p>
      )}
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-ink/[0.06] bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/admin/dashboard"
            className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
            aria-label="Staff portal home"
          >
            <LogoMark className="h-9 w-9 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-extrabold leading-none tracking-[0.14em] text-ink">
                {wordmarkUpper}
              </span>
              <span className="mt-1 block text-[7px] font-semibold uppercase leading-none tracking-[0.3em] text-body sm:text-[8px]">
                {subtitleFor(path)}
              </span>
            </span>
          </Link>

          <nav aria-label="Admin actions" className="flex items-center gap-2 overflow-x-auto py-2">
            {buttons.map(({ label, to, icon: Icon, variant, onClick }) =>
              onClick ? (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  className={cn(headerButtonBase, variant === 'black' ? headerButtonBlack : headerButtonOutline)}
                >
                  <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span className="hidden min-[420px]:inline">{label}</span>
                </button>
              ) : (
                <Link
                  key={label}
                  to={to}
                  className={cn(headerButtonBase, variant === 'black' ? headerButtonBlack : headerButtonOutline)}
                >
                  <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span className="hidden min-[420px]:inline">{label}</span>
                </Link>
              ),
            )}
          </nav>
        </div>
      </header>

      {/* Page content */}
      <main id="admin-content" className="mx-auto w-full max-w-[1400px] flex-1 px-3 py-5 sm:px-6 sm:py-7">
        <Outlet />
      </main>

      <footer className="border-t border-ink/[0.05] bg-white/60 py-3 text-center text-[9px] font-medium uppercase tracking-[0.25em] text-muted">
        {wordmarkUpper} · Freight &amp; Carrier Solutions
      </footer>
    </div>
  )
}
