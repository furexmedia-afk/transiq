import { StrictMode, useEffect, useState } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
// Variable fonts: one latin file per family covers 100–900, so the first paint
// pulls ~80 KB of type instead of ~176 KB across eight static faces.
import '@fontsource-variable/stack-sans-notch/wght.css'
import '@fontsource-variable/inter/wght.css'
import './index.css'
import '@fontsource/fragment-mono/400.css'
import './theme/logisti.css'
import App from './App.tsx'

/**
 * Toasts are client-only. Rendering the Toaster into prerendered markup would
 * be a hydration mismatch, so it mounts one frame later.
 */
function ClientToaster() {
  const [ready, setReady] = useState(false)
  const [Toaster, setToaster] = useState<React.ComponentType<Record<string, unknown>> | null>(null)
  useEffect(() => {
    setReady(true)
    // Toasts are staff-only UI — load the library after paint so public pages
    // never pay for it.
    const idle = (cb: () => void) =>
      'requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 2500 }) : setTimeout(cb, 1200)
    idle(() => {
      import('sonner').then((m) => setToaster(() => m.Toaster)).catch(() => {})
    })
  }, [])
  if (!ready || !Toaster) return null
  return <Toaster position="top-right" richColors closeButton toastOptions={{ duration: 4500 }} />
}

const container = document.getElementById('root')!
const tree = (
  <StrictMode>
    <App />
    <ClientToaster />
  </StrictMode>
)

/**
 * Prerendered routes ship real markup (see scripts/prerender.mjs), so the app
 * HYDRATES it instead of discarding the DOM and re-rendering. Staff-portal
 * routes have no prerendered HTML and mount normally.
 */
if (container.firstElementChild) {
  hydrateRoot(container, tree)
} else {
  createRoot(container).render(tree)
}
