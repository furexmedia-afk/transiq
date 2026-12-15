import { Suspense, lazy, useEffect } from 'react'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useSearchParams,
} from 'react-router-dom'
import { AuthProvider } from '@/lib/auth'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { RequireRole } from '@/components/auth/RequireRole'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { AdminLayout } from '@/components/layout/AdminLayout'
import Home from '@/pages/Home'
import CarrierServices from '@/pages/CarrierServices'
import PermitsCertificates from '@/pages/PermitsCertificates'
import Insurance from '@/pages/Insurance'
import Track from '@/pages/Track'
import { hasName, name } from '@/config/company'
import { CookieConsent } from '@/components/site/CookieConsent'
import { TqLayout } from '@/tq/TqLayout'
import { Seo } from '@/lib/seo'
import { applyStoredConsent } from '@/lib/analytics'

/* ── Transiq-reproduction marketing pages (demo content) ──────────────────── */
const TqAbout = lazy(() => import('@/tq/pages').then((m) => ({ default: m.AboutTq })))
const TqFleet = lazy(() => import('@/tq/pages').then((m) => ({ default: m.FleetTq })))
const TqBlog = lazy(() => import('@/tq/pages').then((m) => ({ default: m.BlogTq })))
const TqService = lazy(() => import('@/tq/pages').then((m) => ({ default: m.ServiceDetailTq })))
const TqTeam = lazy(() => import('@/tq/pages').then((m) => ({ default: m.TeamDetailTq })))
const TqContact = lazy(() => import('@/tq/pages').then((m) => ({ default: m.ContactTq })))
const TqNotFound = lazy(() => import('@/tq/pages').then((m) => ({ default: m.NotFoundTq })))

function LegalPage({ which, title }: { which: string; title: string }) {
  const Comp = lazy(() => import('@/tq/pages').then((m) => ({ default: () => <m.LegalTq which={which} title={title} /> })))
  return (
    <Suspense fallback={<RouteFallback />}>
      <Comp />
    </Suspense>
  )
}

/* ── Token / document pages are code-split too ──────────────────────────────
   None of these routes is prerendered, so the visitor always waits for JS; the
   chunk (agreement wizard, insurance wizard, signing pages) is fetched only on
   those URLs instead of costing every public page a download. */
const RateConSign = lazy(() => import('@/pages/RateConSign'))
const SignAgreement = lazy(() => import('@/pages/SignAgreement'))
const CarrierAgreement = lazy(() => import('@/pages/CarrierAgreement'))
const InsuranceAgreement = lazy(() => import('@/pages/InsuranceAgreement'))
const CarrierUpload = lazy(() => import('@/pages/CarrierUpload'))

/* ── Staff portal is code-split: none of this reaches a public visitor ─────── */
const AdminLogin = lazy(() => import('@/pages/admin/AdminLogin'))
const Dashboard = lazy(() => import('@/pages/admin/Dashboard'))
const Loads = lazy(() => import('@/pages/admin/Loads'))
const Carriers = lazy(() => import('@/pages/admin/Carriers'))
const CarrierDetail = lazy(() => import('@/pages/admin/CarrierDetail'))
const CarrierForm = lazy(() => import('@/pages/admin/CarrierForm'))
const AddLoad = lazy(() => import('@/pages/admin/AddLoad'))
const RateConHistory = lazy(() => import('@/pages/admin/RateConHistory'))
const CarrierAgreements = lazy(() => import('@/pages/admin/CarrierAgreements'))
const CarrierAgreementDetail = lazy(() => import('@/pages/admin/CarrierAgreementDetail'))
const RateCon = lazy(() => import('@/pages/admin/RateCon'))
const Staff = lazy(() => import('@/pages/admin/Staff'))
const TemplateEditor = lazy(() => import('@/pages/admin/TemplateEditor'))
const RateconsNew = lazy(() => import('@/pages/admin/RateconsNew'))
const CompanySettings = lazy(() => import('@/pages/admin/CompanySettings'))
const Jobs = lazy(() => import('@/pages/admin/Jobs'))
const Audit = lazy(() => import('@/pages/admin/Audit'))
const TestChecklist = lazy(() => import('@/pages/admin/TestChecklist'))
const QuoteRequests = lazy(() => import('@/pages/admin/QuoteRequests'))


/** Scroll to top on navigation (or to the anchor when the URL has a hash). */
function RouteEffects() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (pathname.startsWith('/admin')) {
      const key = pathname.split('/')[2] ?? ''
      const label = key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Staff Portal'
      document.title = `${label}${hasName ? ` | ${name}` : ''}`
    }
    if (!hash) {
      window.scrollTo(0, 0)
    }
  }, [pathname, hash])
  return null
}

/**
 * “Create New RateCon” and the sidebar entry open the standalone Rate
 * Confirmation System. The load-linked editor is only reached when you are
 * editing a saved row or starting from a load.
 */
function RateconNewEntry() {
  const [params] = useSearchParams()
  const editing = params.get('ratecon_id') ?? params.get('load_id')
  return editing ? <RateconsNew /> : <RateCon />
}

/**
 * Token, signature, upload, agreement and staff routes are never indexed:
 * they carry customer data, one-time links or thin transactional copy.
 * robots.txt disallows them too, this is the belt-and-braces meta tag.
 */
const NOINDEX_ROUTES: Array<{ prefix: string; title: string; description: string }> = [
  { prefix: '/admin', title: 'Staff Portal', description: 'Private staff portal. Access is restricted to authorised accounts.' },
  { prefix: '/sign/agreement', title: 'Sign Your Agreement', description: 'Secure electronic signature page for your carrier agreement.' },
  { prefix: '/sign/ratecon', title: 'Sign Your Rate Confirmation', description: 'Secure electronic signature page for your rate confirmation.' },
  { prefix: '/carrier/upload', title: 'Upload Delivery Paperwork', description: 'Secure upload link for bills of lading, proof of delivery and delivery photos.' },
  { prefix: '/carrier-agreement', title: 'Carrier Setup Agreement', description: 'Complete your carrier onboarding and brokering agreement online.' },
  { prefix: '/Carrier_Aggrement', title: 'Carrier Setup Agreement', description: 'Complete your carrier onboarding and brokering agreement online.' },
  { prefix: '/insurance-agreement', title: 'Insurance Application & Rate Check', description: 'Commercial trucking insurance application and rate check for owner-operators and fleets.' },
  { prefix: '/insurance_agreement', title: 'Insurance Application & Rate Check', description: 'Commercial trucking insurance application and rate check for owner-operators and fleets.' },
]

function NoIndexRoutes() {
  const { pathname } = useLocation()
  const match = NOINDEX_ROUTES.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`))
  if (!match) return null
  return <Seo title={match.title} description={match.description} path={pathname} noindex />
}

/** Blank-but-themed paint while a lazy staff route loads. */
function RouteFallback() {
  return <div className="min-h-[60vh] bg-white" aria-busy="true" />
}

/** Restores a stored cookie choice on load so analytics only ever runs after accept. */
function ConsentBootstrap() {
  useEffect(() => {
    applyStoredConsent()
  }, [])
  return null
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <NoIndexRoutes />
        <ConsentBootstrap />
        <RouteEffects />
        {/* Suspense sits only around the code-split staff portal: the public
            routes are prerendered and hydrate against static HTML, so any
            boundary above them shows up as a hydration mismatch. */}
        <Routes>
          {/* ── Transiq-reproduction marketing site (demo content) ──── */}
          <Route element={<TqLayout />}>
            <Route index element={<Home />} />
            <Route path="/about" element={<Suspense fallback={<RouteFallback />}><TqAbout /></Suspense>} />
            <Route path="/fleet" element={<Suspense fallback={<RouteFallback />}><TqFleet /></Suspense>} />
            <Route path="/blog" element={<Suspense fallback={<RouteFallback />}><TqBlog /></Suspense>} />
            <Route path="/service/:slug" element={<Suspense fallback={<RouteFallback />}><TqService /></Suspense>} />
            <Route path="/team/:slug" element={<Suspense fallback={<RouteFallback />}><TqTeam /></Suspense>} />
            <Route path="/contact" element={<Suspense fallback={<RouteFallback />}><TqContact /></Suspense>} />
            <Route path="/privacy-policy" element={<LegalPage which="privacy" title="Privacy policy" />} />
            <Route path="/terms-conditions" element={<LegalPage which="terms" title="Terms & Conditions" />} />
            <Route path="/terms" element={<LegalPage which="terms" title="Terms & Conditions" />} />
            <Route path="/refund-policy" element={<LegalPage which="refund" title="Refund-Policy" />} />
            <Route path="*" element={<Suspense fallback={<RouteFallback />}><TqNotFound /></Suspense>} />
          </Route>

          {/* ── Workflow pages (tracking, business services) ────────── */}
          <Route element={<PublicLayout />}>
            <Route path="/carrier-services" element={<CarrierServices />} />
            <Route path="/permits-certificates" element={<PermitsCertificates />} />
            <Route path="/insurance" element={<Insurance />} />
            <Route path="/track" element={<Track />} />
            <Route path="/track/:trackingId" element={<Track />} />
          </Route>

          {/* ── Staff portal ────────────────────────────────────────── */}
          <Route path="/sign/agreement/:token" element={<Suspense fallback={<RouteFallback />}><SignAgreement /></Suspense>} />
          <Route path="/sign/ratecon/:token" element={<Suspense fallback={<RouteFallback />}><RateConSign /></Suspense>} />
          <Route path="/carrier/upload/:token" element={<Suspense fallback={<RouteFallback />}><CarrierUpload /></Suspense>} />
          {/* Carrier onboarding agreement — standalone page, mirrors the legacy PHP wizard */}
          <Route path="/carrier-agreement" element={<Suspense fallback={<RouteFallback />}><CarrierAgreement /></Suspense>} />
          <Route path="/Carrier_Aggrement/Carrier_Trucking_Agreement" element={<Suspense fallback={<RouteFallback />}><CarrierAgreement /></Suspense>} />
          <Route path="/Carrier_Aggrement/Carrier_Trucking_Agreement.php" element={<Suspense fallback={<RouteFallback />}><CarrierAgreement /></Suspense>} />
          {/* Same component, same flow — only the refundable deposit differs ($1,000 vs $500). */}
          <Route path="/Carrier_Aggrement/Carrier_Trucking_Agreement2" element={<Suspense fallback={<RouteFallback />}><CarrierAgreement variant="v2" /></Suspense>} />
          {/* Insurance application & binder — standalone page, mirrors the legacy PHP wizard */}
          <Route path="/insurance-agreement" element={<Suspense fallback={<RouteFallback />}><InsuranceAgreement /></Suspense>} />
          <Route path="/insurance_agreement" element={<Suspense fallback={<RouteFallback />}><InsuranceAgreement /></Suspense>} />
          <Route path="/insurance_agreement.php" element={<Suspense fallback={<RouteFallback />}><InsuranceAgreement /></Suspense>} />
          <Route path="/admin/login" element={<Suspense fallback={<RouteFallback />}><AdminLogin /></Suspense>} />
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <Suspense fallback={<RouteFallback />}>
                  <AdminLayout />
                </Suspense>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="loads" element={<Loads />} />
            <Route path="carriers" element={<Carriers />} />
            <Route path="carriers/new" element={<CarrierForm />} />
            <Route path="carriers/:id" element={<CarrierDetail />} />
            <Route path="carriers/:id/edit" element={<CarrierForm />} />
            <Route path="loads/new" element={<AddLoad />} />
            <Route path="loads/:id/edit" element={<AddLoad />} />
            {/* ONE RateConfirmation form (the standalone system). The editor page
                is only used when a row/load is passed in for editing. */}
            <Route path="ratecon" element={<RateCon />} />
            <Route path="ratecons" element={<RateConHistory />} />
            {/* Executed public carrier agreements (Standard $500 / V2 $1,000) */}
            <Route path="agreements" element={<CarrierAgreements />} />
            <Route path="agreements/:id" element={<CarrierAgreementDetail />} />
            <Route
              path="ratecons/new"
              element={<RateconNewEntry />}
            />
            <Route path="ratecon/history" element={<Navigate to="/admin/ratecons" replace />} />
            <Route path="company" element={<CompanySettings />} />
            <Route path="quotes" element={<QuoteRequests />} />
            <Route path="jobs" element={<Jobs />} />
            <Route path="audit" element={<Audit />} />
            <Route
              path="test-checklist"
              element={
                <RequireRole role="owner">
                  <TestChecklist />
                </RequireRole>
              }
            />
            <Route
              path="staff"
              element={
                <RequireRole role="owner">
                  <Staff />
                </RequireRole>
              }
            />
            <Route
              path="templates"
              element={
                <RequireRole role="owner">
                  <TemplateEditor />
                </RequireRole>
              }
            />
            {/* /admin/* unknown -> dashboard for now */}
            <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
          </Route>
        </Routes>
        <CookieConsent />
      </BrowserRouter>
    </AuthProvider>
  )
}
