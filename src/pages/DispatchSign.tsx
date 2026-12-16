import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { asset } from '@/components/site/ui'
import { Seo } from '@/lib/seo'
import { callPublicFunction } from '@/lib/functions'

interface DispatchInfo {
  carrier_name: string
  doc_id: string
  selected_option: string
  option1_total: string
  option2_total: string
  option3_total: string
  status: string
  already_signed: boolean
}

/** Public signing page for the Dispatch Service Agreement (/sign/dispatch/:token). */
export default function DispatchSign() {
  const { token = '' } = useParams()
  const [info, setInfo] = useState<DispatchInfo | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'signed' | 'error'>('loading')
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      const res = await callPublicFunction<{ ok?: boolean; agreement?: DispatchInfo; error?: string }>(
        'get-dispatch-agreement',
        { query: { token } },
      )
      if (res.ok && res.data.agreement) {
        setInfo(res.data.agreement)
        setState(res.data.agreement.already_signed ? 'signed' : 'ready')
      } else {
        setError(res.data.error ?? 'This link is invalid or has expired.')
        setState('error')
      }
    })()
  }, [token])

  async function handleSign(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const res = await callPublicFunction<{ ok?: boolean; already_signed?: boolean; error?: string }>(
      'sign-dispatch-agreement',
      { body: { token, signed_name: name, signed_title: title } },
    )
    setBusy(false)
    if (res.ok) setState('signed')
    else setError(res.data.error ?? 'Signing failed. Please try again.')
  }

  return (
    <>
      <Seo path="/sign/dispatch" title="Sign Dispatch Agreement" description="Secure electronic signature for your dispatch service agreement." />
      <section className="relative overflow-hidden pt-[130px]">
        <div className="mx-auto max-w-[760px] px-5 pb-24">
          <p className="tq-kicker">[ Secure Signing ]</p>
          <h1 className="tq-display tq-h2 mt-5 text-[var(--lg-ink)]" aria-label="Dispatch Service Agreement">
            <span aria-hidden="true">
              Dispatch <span className="tq-ital">Agreement</span>
            </span>
          </h1>

          {state === 'loading' && <p className="mt-8 text-[var(--lg-body)]">Loading agreement…</p>}

          {state === 'error' && (
            <p className="mt-8 rounded-[12px] border border-ink/10 bg-white p-6 text-[var(--lg-ink)]">{error}</p>
          )}

          {info && (state === 'ready' || state === 'signed') && (
            <div className="tq-card mt-8 rounded-[16px] p-8">
              <p className="text-[13px] text-[var(--lg-body)]">{info.doc_id}</p>
              <h2 className="mt-2 text-[22px] font-bold text-[var(--lg-ink)]">{info.carrier_name}</h2>
              <dl className="mt-6 space-y-2 text-[15px]">
                <div className="flex justify-between border-b border-ink/10 pb-2">
                  <dt className="text-[var(--lg-body)]">Selected option</dt>
                  <dd className="font-bold text-[var(--lg-ink)]">Option {info.selected_option}</dd>
                </div>
                <div className="flex justify-between border-b border-ink/10 pb-2">
                  <dt className="text-[var(--lg-body)]">Totals</dt>
                  <dd className="font-bold text-[var(--lg-ink)]">
                    {info.option1_total} / {info.option2_total} / {info.option3_total}
                  </dd>
                </div>
              </dl>

              {state === 'signed' ? (
                <p className="mt-8 rounded-[10px] bg-[var(--lg-lime)] px-4 py-3 text-[13px] font-bold uppercase tracking-[0.14em] text-[var(--lg-ink)]" role="status">
                  Signed — your countersigned copy is on its way to your inbox.
                </p>
              ) : (
                <form onSubmit={handleSign} className="mt-8 space-y-4">
                  <div>
                    <label className="tq-kicker block" htmlFor="sign-name">
                      Full name <span className="text-[var(--lg-red)]">*</span>
                    </label>
                    <input
                      id="sign-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-2 w-full rounded-[10px] border border-ink/10 bg-surface px-4 py-3 text-[15px] focus:border-[var(--lg-red)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="tq-kicker block" htmlFor="sign-title">
                      Title (optional)
                    </label>
                    <input
                      id="sign-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="mt-2 w-full rounded-[10px] border border-ink/10 bg-surface px-4 py-3 text-[15px] focus:border-[var(--lg-red)] focus:outline-none"
                    />
                  </div>
                  {error && <p className="text-[13px] text-[var(--lg-red)]">{error}</p>}
                  <button type="submit" disabled={busy} className="tq-btn w-full justify-center disabled:opacity-60">
                    <span className="tq-btn__dot" aria-hidden="true" />
                    {busy ? 'Signing…' : 'Sign Agreement'}
                  </button>
                </form>
              )}
            </div>
          )}

          <p className="mt-10 text-[13px] text-[var(--lg-body)]">
            Questions? Email{' '}
            <img src={asset('images/tq/logo.svg')} alt="" className="inline h-4 w-auto align-middle opacity-60" />{' '}
            the dispatch desk using the contact details on our Contact page.
          </p>
        </div>
      </section>
    </>
  )
}
