import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { COMPANY_SHORT } from '@/config/company'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Crown,
  Loader2,
  Mail,
  RefreshCw,
  Settings,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import type { AppRole } from '@/lib/database.types'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const ROLE_META: Record<AppRole, { label: string; blurb: string; chip: string; dot: string }> = {
  owner: {
    label: 'Owner',
    blurb: 'Full access — staff, agreements, rates and everything else.',
    chip: 'border-brand-500/40 bg-brand-500/15 text-brand-300',
    dot: 'bg-brand-400',
  },
  dispatch: {
    label: 'Dispatch',
    blurb: 'Loads, carriers, tracking updates, documents, RateCons.',
    chip: 'border-line-strong/40 bg-line/10 text-muted',
    dot: 'bg-line',
  },
  billing: {
    label: 'Billing',
    blurb: 'Read loads & RateCons; manage rates and payment fields.',
    chip: 'border-success-line/40 bg-success/10 text-success',
    dot: 'bg-success',
  },
}

const ROLE_ORDER: AppRole[] = ['owner', 'dispatch', 'billing']

interface StaffMember {
  id: string
  full_name: string
  email: string | null
  created_at: string
  roles: AppRole[]
}

function initials(name: string, email: string | null): string {
  const source = name.trim() || email?.split('@')[0] || COMPANY_SHORT
  const parts = source.split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? (COMPANY_SHORT[0] ?? 'U')
  const second = parts.length > 1 ? parts[parts.length - 1][0] : (parts[0]?.[1] ?? '')
  return (first + second).toUpperCase()
}

export default function Staff() {
  const { user, session } = useAuth()

  const [members, setMembers] = useState<StaffMember[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyRole, setBusyRole] = useState<string | null>(null) // `${userId}:${role}`

  // Invite form state
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AppRole>('dispatch')
  const [inviting, setInviting] = useState(false)
  const [inviteNotice, setInviteNotice] = useState<{ ok: boolean; message: string } | null>(null)

  const ownerCount = useMemo(
    () => members.filter((m) => m.roles.includes('owner')).length,
    [members],
  )

  const load = useCallback(async () => {
    if (!supabase) {
      setMembers([])
      setLoadError(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)

    const [profilesRes, rolesRes] = await Promise.all([
      supabase.from('profiles').select('id, full_name, email, created_at').order('created_at', { ascending: true }),
      supabase.from('user_roles').select('user_id, role'),
    ])

    if (profilesRes.error || rolesRes.error) {
      setLoadError(profilesRes.error?.message ?? rolesRes.error?.message ?? 'Failed to load staff')
      setLoading(false)
      return
    }

    const rolesByUser = new Map<string, AppRole[]>()
    for (const row of rolesRes.data ?? []) {
      const list = rolesByUser.get(row.user_id) ?? []
      list.push(row.role)
      rolesByUser.set(row.user_id, list)
    }

    setMembers(
      (profilesRes.data ?? []).map((profile: Record<string, unknown> & { id: string }) => ({
        ...profile,
        roles: ROLE_ORDER.filter((r) => rolesByUser.get(profile.id)?.includes(r)),
      })),
    )
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const toggleRole = async (member: StaffMember, target: AppRole) => {
    if (!supabase) return
    const has = member.roles.includes(target)
    const grant = !has

    // Client-side guard mirroring the DB trigger: never strip the last owner.
    if (!grant && target === 'owner' && ownerCount <= 1) {
      setActionError('Cannot remove the last owner. Assign another owner first.')
      return
    }

    setActionError(null)
    setBusyRole(`${member.id}:${target}`)

    // Optimistic update
    setMembers((prev) =>
      prev.map((m) =>
        m.id === member.id
          ? { ...m, roles: grant ? ROLE_ORDER.filter((r) => [...m.roles, target].includes(r)) : m.roles.filter((r) => r !== target) }
          : m,
      ),
    )

    const { error } = grant
      ? await supabase.from('user_roles').insert({ user_id: member.id, role: target })
      : await supabase.from('user_roles').delete().eq('user_id', member.id).eq('role', target)

    if (error) {
      setActionError(error.message)
      await load() // re-sync from the server
    }
    setBusyRole(null)
  }

  const revokeAllRoles = async (member: StaffMember) => {
    if (!supabase) return
    if (member.roles.length === 0) return
    if (member.roles.includes('owner') && ownerCount <= 1) {
      setActionError('Cannot revoke all access: this is the last owner. Assign another owner first.')
      return
    }
    setActionError(null)
    setBusyRole(`${member.id}:all`)
    setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, roles: [] } : m)))
    const { error } = await supabase
      .from('user_roles')
      .delete()
      .eq('user_id', member.id)
      .in('role', member.roles)
    if (error) {
      setActionError(error.message)
      await load()
    }
    setBusyRole(null)
  }

  const handleInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setInviteNotice(null)

    if (!supabase || !session) {
      setInviteNotice({ ok: false, message: 'Supabase is not configured yet — cannot send invites.' })
      return
    }
    const cleanName = fullName.trim()
    const cleanEmail = email.trim().toLowerCase()
    if (cleanName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setInviteNotice({ ok: false, message: 'Enter a full name and a valid email address.' })
      return
    }

    setInviting(true)
    try {
      const baseUrl = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '') || window.location.origin
      const response = await fetch(`${baseUrl}/api/functions/v1/invite-staff`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ email: cleanEmail, full_name: cleanName, role }),
      })
      const payload = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) {
        setInviteNotice({ ok: false, message: payload.error ?? `Invite failed (HTTP ${response.status}).` })
      } else {
        setInviteNotice({
          ok: true,
          message: `Invitation sent to ${cleanEmail}. The link lands on /admin/login; the ${ROLE_META[role].label} role attaches automatically on acceptance.`,
        })
        setFullName('')
        setEmail('')
        setRole('dispatch')
        await load()
      }
    } catch (err) {
      setInviteNotice({ ok: false, message: `Network error: ${(err as Error).message}` })
    } finally {
      setInviting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Badge variant="brand" className="gap-1">
            <Crown className="h-3 w-3" aria-hidden="true" />
            Owner only
          </Badge>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            Staff &amp; Access
          </h1>
          <p className="mt-1 max-w-lg text-xs font-medium text-body sm:text-sm">
            Invite teammates and toggle roles. Enforced server-side by Postgres RLS —
            this screen is the steering wheel, not the seatbelt.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {/* Unconfigured banner */}
      {!isSupabaseConfigured && (
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning-ink">
          <Settings className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p>
            <span className="font-extrabold">Supabase is not connected yet.</span> Copy{' '}
            <code className="rounded bg-warning-soft px-1">.env.example</code> to{' '}
            <code className="rounded bg-warning-soft px-1">.env.local</code>, apply the staff
            migration, and deploy the <code className="rounded bg-warning-soft px-1">invite-staff</code>{' '}
            function — see README → Staff access.
          </p>
        </div>
      )}

      {loadError && (
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger-ink">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p>{loadError}</p>
        </div>
      )}
      {actionError && (
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger-ink">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p>{actionError}</p>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        {/* ─────────── Invite card ─────────── */}
        <Card className="p-6 lg:col-span-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-pale">
              <UserPlus className="h-5 w-5 text-ink" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-extrabold tracking-tight text-ink">Invite a teammate</h2>
          </div>
          <p className="mt-2 text-xs leading-5 text-body">
            Sends a Supabase Auth invite email. On acceptance, their profile is created and
            the selected role is attached automatically — no passwords are ever handled here.
          </p>

          <form onSubmit={handleInvite} className="mt-5 space-y-4" noValidate>
            <div>
              <Label htmlFor="full_name" required>Full name</Label>
              <Input
                id="full_name" autoComplete="off" placeholder="Nia Newby"
                value={fullName} onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5" disabled={inviting || !isSupabaseConfigured}
              />
            </div>
            <div>
              <Label htmlFor="invite_email" required>Work email</Label>
              <Input
                id="invite_email" type="email" autoComplete="off" placeholder="name@example.com"
                value={email} onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5" disabled={inviting || !isSupabaseConfigured}
              />
            </div>
            <div>
              <Label htmlFor="invite_role" required>Role</Label>
              <div className="relative mt-1.5">
                <select
                  id="invite_role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as AppRole)}
                  disabled={inviting || !isSupabaseConfigured}
                  className="flex h-11 w-full appearance-none rounded-md border border-input bg-white px-3 pr-10 text-sm font-semibold text-ink shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  {ROLE_ORDER.map((r) => (
                    <option key={r} value={r}>{ROLE_META[r].label}</option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              </div>
              <p className="mt-1.5 text-[11px] leading-4 text-body">{ROLE_META[role].blurb}</p>
            </div>

            <Button type="submit" variant="brand" className="w-full" disabled={inviting || !isSupabaseConfigured}>
              {inviting ? (
                <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Sending invite…</>
              ) : (
                <><Mail className="h-4 w-4" aria-hidden="true" /> Send Invite</>
              )}
            </Button>
          </form>

          {inviteNotice && (
            <div
              role="alert"
              className={cn(
                'mt-4 flex items-start gap-2 rounded-lg border p-3 text-xs leading-5',
                inviteNotice.ok
                  ? 'border-success-line bg-success-soft text-success-ink'
                  : 'border-danger-line bg-danger-soft text-danger-ink',
              )}
            >
              {inviteNotice.ok
                ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
              {inviteNotice.message}
            </div>
          )}
        </Card>

        {/* ─────────── Directory card ─────────── */}
        <Card className="lg:col-span-3">
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-body" aria-hidden="true" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-ink">
                Team ({members.length})
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-muted">
              {ownerCount} owner{ownerCount === 1 ? '' : 's'}
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 px-6 py-14 text-sm text-muted">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              Loading staff…
            </div>
          ) : members.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Users className="mx-auto h-10 w-10 text-surface" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-body">No staff yet</p>
              <p className="mt-1 text-xs text-muted">
                Invite your first teammate — or create the first owner account in Supabase
                (see README → Staff access).
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {members.map((member) => {
                const isSelf = member.id === user?.id
                return (
                  <li key={member.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink-soft text-xs font-bold text-white"
                      >
                        {initials(member.full_name, member.email)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">
                          {member.full_name || 'Unnamed'}
                          {isSelf && <span className="ml-2 text-[10px] font-bold uppercase tracking-widest text-brand-600">You</span>}
                        </p>
                        <p className="truncate text-xs text-body" title={member.email ?? ''}>
                          {member.email ?? 'no email on file'}
                        </p>
                      </div>
                    </div>

                    {/* Role toggles */}
                    <div className="flex flex-wrap items-center gap-1.5 pl-14 sm:pl-0">
                      {ROLE_ORDER.map((target) => {
                        const active = member.roles.includes(target)
                        const busy = busyRole === `${member.id}:${target}`
                        const blockedAsLastOwner =
                          active && target === 'owner' && ownerCount <= 1
                        return (
                          <button
                            key={target}
                            type="button"
                            disabled={busy || blockedAsLastOwner || !isSupabaseConfigured}
                            onClick={() => void toggleRole(member, target)}
                            aria-pressed={active}
                            title={
                              blockedAsLastOwner
                                ? 'Cannot remove the last owner'
                                : active
                                  ? `Revoke ${ROLE_META[target].label}`
                                  : `Grant ${ROLE_META[target].label}`
                            }
                            className={cn(
                              'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold uppercase tracking-wide transition-all',
                              active
                                ? cn(ROLE_META[target].chip, 'shadow-sm')
                                : 'border-line bg-white text-muted hover:border-line hover:text-body',
                              (busy || blockedAsLastOwner) && 'cursor-not-allowed opacity-60',
                            )}
                          >
                            {busy ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : active ? (
                              <Check className="h-3 w-3" aria-hidden="true" />
                            ) : null}
                            {ROLE_META[target].label}
                          </button>
                        )
                      })}
                      {/* Danger zone: strip ALL access */}
                      <button
                        type="button"
                        disabled={
                          !isSupabaseConfigured ||
                          member.roles.length === 0 ||
                          member.id === user?.id ||
                          busyRole === `${member.id}:all` ||
                          (member.roles.includes('owner') && ownerCount <= 1)
                        }
                        onClick={() => void revokeAllRoles(member)}
                        title={
                          member.id === user?.id
                            ? 'You cannot revoke your own access'
                            : member.roles.includes('owner') && ownerCount <= 1
                              ? 'Cannot revoke the last owner'
                              : 'Revoke every role (account stays, access ends)'
                        }
                        aria-label={`Revoke all roles for ${member.full_name || member.email}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-danger-line hover:bg-danger-soft hover:text-danger-ink disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {busyRole === `${member.id}:all` ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          <p className="border-t border-line px-6 py-3 text-[10px] leading-4 text-muted">
            Roles attach to the account, not the session — changes apply on the next request.
            Revoking every role from a teammate ends their access without deleting their account.
          </p>
        </Card>
      </div>
    </div>
  )
}
