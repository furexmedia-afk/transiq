import { useEffect } from 'react'
import { Button } from '@/components/site/Button'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Seo } from '@/lib/seo'
import { resolveLegacyRedirect } from '@/lib/legacyRedirects'

/** Site-styled 404. Copy mirrors the live hosting error page, verbatim. */
function NotFoundPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const legacyTarget = resolveLegacyRedirect(location.pathname, location.search, location.hash)

  // Old .php paths resolve to their new URLs (see src/lib/legacyRedirects.ts).
  useEffect(() => {
    if (legacyTarget) {
      navigate(legacyTarget, { replace: true })
    }
  }, [legacyTarget, navigate])

  if (legacyTarget) {
    return (
      <section className="flex min-h-[70vh] items-center justify-center pt-32 pb-20">
        <div className="text-center" role="status" aria-live="polite">
          <p className="text-sm font-bold uppercase tracking-[0.3em] text-body">This page has moved</p>
          <Link to={legacyTarget} className="mt-4 inline-flex items-center gap-2 text-white underline underline-offset-4 hover:text-muted">
            Continue to {legacyTarget}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="relative min-h-[70vh] flex items-center justify-center pt-32 pb-20 overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-white/5 rounded-full blur-3xl float-element" />
        <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-white/3 rounded-full blur-3xl float-element-delayed" />
      </div>

      <div className="relative z-10 max-w-2xl mx-auto px-6 text-center">
        <div className="text-8xl md:text-9xl font-bold text-white/10 font-display select-none mb-6" aria-hidden="true">
          404
        </div>
        <h1 className="text-3xl md:text-5xl font-bold mb-4">This Page Does Not Exist</h1>
        <p className="text-muted leading-relaxed max-w-lg mx-auto mb-10">
          Sorry, the page you are looking for could not be found. It&apos;s just an accident that was not intentional.
        </p>
        <div className="flex flex-wrap gap-4 justify-center">
          <Button to="/" variant="primary">Back to Homepage</Button>
          <Button to="/contact" variant="secondaryDark">Contact Us</Button>
        </div>
      </div>
    </section>
  )
}

/** Page head: title, canonical, OG/Twitter and structured data, all
 *  serialised into the prerendered HTML by src/entry-server.tsx. */
export default function NotFound() {
  return (
    <>
      <Seo
        title={"Page Not Found"}
        description={"The page you are looking for could not be found. Return to the homepage or contact us."}
        path="/_404"
        noindex
      />
      <NotFoundPage />
    </>
  )
}
