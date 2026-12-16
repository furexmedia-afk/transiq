import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { callStaffFunction } from '@/lib/functions'
import { toast } from 'sonner'

interface DispatchRow {
  id: string
  carrier_name: string
  selected_option: string
  status: string
  recipient_email: string | null
  sign_token: string | null
  signed_name: string | null
  created_at: string
}

const EMPTY_FORM = {
  carrier_name: '',
  load_example_amount: '2258.50',
  period_label: '4 months ≈ 120 days',
  selected_option: '3',
  option1_description: '5% per load',
  option1_total: '',
  option1_fee: '',
  option2_description: '$250/week (17 weeks)',
  option2_total: '',
  option2_fee: '',
  option3_description: 'One-time fee',
  option3_total: '',
  option3_fee: '',
  recipient_email: '',
}

/** Staff: Dispatch Service Agreement — create, send for signature, monitor. */
export default function DispatchAgreements() {
  const { session } = useAuth()
  const [rows, setRows] = useState<DispatchRow[]>([])
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data } = await supabase!.from('dispatch_agreements').select('*').order('created_at', { ascending: false })
    setRows((data as DispatchRow[]) ?? [])
  }
  useEffect(() => {
    void load()
  }, [])

  async function create(send: boolean) {
    if (!session) return
    setBusy(true)
    const created = await callStaffFunction<{ ok?: boolean; agreement?: { id: string }; error?: string }>(
      'dispatch-agreement-create',
      { ...form, load_example_amount: Number(form.load_example_amount || 0) },
    )
    if (!created.ok || !created.data.agreement) {
      toast.error(created.data.error ?? 'Could not create the agreement.')
      setBusy(false)
      return
    }
    const id = created.data.agreement.id
    if (send) {
      const sent = await callStaffFunction<{ ok?: boolean; sign_url?: string; error?: string }>(
        'dispatch-agreement-send',
        { id, recipient_email: form.recipient_email },
      )
      if (sent.ok) toast.success('Agreement sent — signing link created.')
      else toast.error(sent.data.error ?? 'Could not send.')
    } else {
      toast.success('Draft saved.')
    }
    setForm({ ...EMPTY_FORM })
    setBusy(false)
    void load()
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold text-ink">Dispatch Agreements</h1>
        <p className="mt-1 text-sm text-muted">
          Fill the fee options, send for signature — the client signs online and both sides get the signed PDF.
          Company copy goes to the dispatch inbox (not onboarding/billing).
        </p>
      </header>

      {/* create form */}
      <section className="rounded-2xl border border-ink/10 bg-white p-6">
        <h2 className="text-lg font-bold text-ink">New agreement</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-muted">Carrier name</span>
            <input className="w-full rounded-lg border border-ink/10 px-3 py-2" value={form.carrier_name} onChange={(e) => setForm({ ...form, carrier_name: e.target.value })} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted">Load example amount ($)</span>
            <input className="w-full rounded-lg border border-ink/10 px-3 py-2" value={form.load_example_amount} onChange={(e) => setForm({ ...form, load_example_amount: e.target.value })} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted">Period</span>
            <input className="w-full rounded-lg border border-ink/10 px-3 py-2" value={form.period_label} onChange={(e) => setForm({ ...form, period_label: e.target.value })} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted">Selected option (1/2/3)</span>
            <input className="w-full rounded-lg border border-ink/10 px-3 py-2" value={form.selected_option} onChange={(e) => setForm({ ...form, selected_option: e.target.value })} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted">Client email</span>
            <input type="email" className="w-full rounded-lg border border-ink/10 px-3 py-2" value={form.recipient_email} onChange={(e) => setForm({ ...form, recipient_email: e.target.value })} />
          </label>
        </div>
        <div className="mt-4 flex gap-3">
          <button type="button" disabled={busy} onClick={() => void create(true)} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">
            Save &amp; send for signature
          </button>
          <button type="button" disabled={busy} onClick={() => void create(false)} className="rounded-xl border border-ink/15 px-5 py-2.5 text-sm font-bold text-ink disabled:opacity-60">
            Save draft
          </button>
        </div>
      </section>

      {/* list */}
      <section className="overflow-x-auto rounded-2xl border border-ink/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-ink/10 text-muted">
              <th className="px-4 py-3">Carrier</th>
              <th className="px-4 py-3">Option</th>
              <th className="px-4 py-3">Recipient</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Signed by</th>
              <th className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  No dispatch agreements yet.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-ink/5">
                <td className="px-4 py-3 font-semibold text-ink">{r.carrier_name}</td>
                <td className="px-4 py-3">Option {r.selected_option}</td>
                <td className="px-4 py-3">{r.recipient_email ?? '—'}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase ${r.status === 'signed' ? 'bg-success-soft text-success-ink' : 'bg-surface-pale text-ink'}`}>
                    {r.status}
                  </span>
                </td>
                <td className="px-4 py-3">{r.signed_name ?? '—'}</td>
                <td className="px-4 py-3 text-muted">{new Date(r.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="text-xs text-muted">
        Tip: preview the document at <Link className="underline" to="/contact">the dispatch desk</Link> — PDFs are generated on send.
      </p>
    </div>
  )
}
