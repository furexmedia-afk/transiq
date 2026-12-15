import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronLeft,
  Eye,
  FileText,
  History,
  Loader2,
  Plus,
  Save,
  ShieldHalf,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import {  supabase } from '@/lib/supabase'
import { isSupabaseConfigured } from '@/lib/supabaseEnv'
import { useAuth } from '@/lib/auth'
import {
  DEFAULT_INSURANCE_REQUIREMENTS,
  DEFAULT_PAYMENT_TERMS,
  KNOWN_PLACEHOLDERS,
  previewDocument,
  renderTemplatePreview,
} from '@/lib/agreementTemplate'
import type { DocumentTemplateType } from '@/lib/database.types'
import type { DocumentTemplateRow } from '@/lib/agreements'
import { formatDateLong } from '@/lib/adminFormat'
import { AdminCard, Field, PageTitle, Pill, SelectInput, TextArea, TextInput } from '@/components/admin/ui'
import { cn } from '@/lib/utils'
import { todayISOCentral } from '@/lib/time'

const SAMPLE_VALUES: Record<string, string> = {
  carrier_legal_name: 'Acme Trucking LLC',
  carrier_mc_number: 'MC-123456',
  carrier_dot_number: 'USDOT 7654321',
  carrier_address: '123 Industrial Parkway, Chicago, IL 60632',
  effective_date: todayISOCentral(),
  payment_terms: DEFAULT_PAYMENT_TERMS,
  insurance_requirements: DEFAULT_INSURANCE_REQUIREMENTS,
}

export default function TemplateEditor() {
  const { user, isOwner } = useAuth()

  const [templates, setTemplates] = useState<DocumentTemplateRow[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creatingNew, setCreatingNew] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState<DocumentTemplateType>('master_agreement')
  const [bodyHtml, setBodyHtml] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  const refresh = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    const { data, error } = await supabase
      .from('document_templates')
      .select('id, type, name, version, body_html, is_active, created_by, created_at')
      .order('type')
      .order('name')
      .order('version', { ascending: false })
    if (error) {
      toast.error(`Could not load templates: ${error.message}`)
      setLoading(false)
      return
    }
    const rows = (data ?? []) as DocumentTemplateRow[]
    setTemplates(rows)
    setLoading(false)
    return rows
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const activeTemplates = useMemo(() => templates.filter((t) => t.is_active), [templates])

  const loadIntoEditor = useCallback((template: DocumentTemplateRow) => {
    setCreatingNew(false)
    setSelectedId(template.id)
    setName(template.name)
    setType(template.type)
    setBodyHtml(template.body_html)
    setDirty(false)
  }, [])

  const startNew = useCallback(() => {
    setCreatingNew(true)
    setSelectedId(null)
    setName('')
    setType('master_agreement')
    setBodyHtml(
      '<h1>{{carrier_legal_name}} — Agreement</h1>\n<p>Replace this placeholder with the legal text. Available placeholders: {{carrier_legal_name}}, {{carrier_mc_number}}, {{carrier_dot_number}}, {{carrier_address}}, {{effective_date}}, {{payment_terms}}, {{insurance_requirements}}.</p>',
    )
    setDirty(true)
  }, [])

  // Auto-select the active master agreement template on first load.
  useEffect(() => {
    if (selectedId === null && !creatingNew && templates.length > 0) {
      const preferred =
        templates.find((t) => t.is_active && t.type === 'master_agreement') ?? templates.find((t) => t.is_active) ?? templates[0]
      loadIntoEditor(preferred)
    }
  }, [templates, selectedId, creatingNew, loadIntoEditor])

  const previewHtml = useMemo(
    () => previewDocument(renderTemplatePreview(bodyHtml, SAMPLE_VALUES)),
    [bodyHtml],
  )

  const save = async () => {
    if (!supabase || !user) return
    const cleanName = name.trim()
    const cleanBody = bodyHtml.trim()
    if (cleanName.length < 3) {
      toast.error('Template name must be at least 3 characters.')
      return
    }
    if (cleanBody.length < 100) {
      toast.error('Template body is too short — it must be at least 100 characters.')
      return
    }

    setSaving(true)
    try {
      // Version lineage: new version = max(existing version for type+name) + 1.
      const siblings = templates.filter((t) => t.type === type && t.name === cleanName)
      const nextVersion = siblings.reduce((max, t) => Math.max(max, t.version), 0) + 1
      const previouslyActive = siblings.filter((t) => t.is_active)

      // 1) deactivate the current active version(s) so the partial unique
      //    index (one active per type+name) does not block the insert.
      if (previouslyActive.length > 0) {
        const { error: deactivateError } = await supabase
          .from('document_templates')
          .update({ is_active: false })
          .in('id', previouslyActive.map((t) => t.id))
        if (deactivateError) {
          toast.error(`Could not deactivate the current version: ${deactivateError.message}`)
          return
        }
      }

      // 2) insert the new version — history is never overwritten.
      const { data: inserted, error: insertError } = await supabase
        .from('document_templates')
        .insert({
          type,
          name: cleanName,
          version: nextVersion,
          body_html: cleanBody,
          is_active: true,
          created_by: user.id,
        })
        .select('id')
        .single()
      if (insertError) {
        // Roll back the deactivation so the template never disappears.
        if (previouslyActive.length > 0) {
          await supabase
            .from('document_templates')
            .update({ is_active: true })
            .in('id', previouslyActive.map((t) => t.id))
        }
        toast.error(`Could not save the new version: ${insertError.message}`)
        return
      }

      toast.success(
        siblings.length > 0
          ? `Saved as version ${nextVersion} — the previous version is kept in history.`
          : 'Template created.',
      )
      const rows = await refresh()
      const created = rows?.find((row) => row.id === inserted?.id)
      if (created) loadIntoEditor(created)
    } finally {
      setSaving(false)
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div role="alert" className="rounded-2xl border border-warning-line/70 bg-warning-soft px-5 py-4 text-[12px] font-medium text-warning-ink">
        Backend not connected — add <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_URL</code> and{' '}
        <code className="rounded bg-warning-soft px-1">VITE_SUPABASE_ANON_KEY</code> to <code className="rounded bg-warning-soft px-1">.env.local</code>, then restart.
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1400px]">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<FileText className="h-6 w-6" strokeWidth={2} aria-hidden="true" />} title="Template Library" />
        <div className="flex items-center gap-2">
          <Link
            to="/admin/dashboard"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-ink/[0.12] px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-body transition hover:border-ink/30 hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Dashboard
          </Link>
          <button
            type="button"
            onClick={startNew}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-[10px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> New Template
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(300px,360px)_1fr]">
        {/* Version list */}
        <AdminCard className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
            <h2 className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-ink">
              <History className="h-4 w-4 text-ink" aria-hidden="true" /> Versions
            </h2>
            <span className="rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-0.5 text-[9px] font-bold text-body">
              {activeTemplates.length} active
            </span>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-3 px-5 py-10 text-[11px] font-semibold text-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading templates…
            </div>
          ) : templates.length === 0 ? (
            <p className="px-5 py-10 text-center text-[11px] font-medium text-muted">
              No templates yet. Create the first one.
            </p>
          ) : (
            <ul className="max-h-[70vh] divide-y divide-ink/[0.05] overflow-y-auto">
              {templates.map((template) => {
                const isSelected = !creatingNew && template.id === selectedId
                return (
                  <li key={template.id}>
                    <button
                      type="button"
                      onClick={() => loadIntoEditor(template)}
                      aria-current={isSelected}
                      className={cn(
                        'block w-full px-5 py-3 text-left transition hover:bg-ink/[0.02]',
                        isSelected && 'bg-ink/[0.03] ring-1 ring-inset ring-ink/10',
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <Pill tone={template.is_active ? 'green' : 'gray'}>{template.is_active ? 'Active' : 'Archived'}</Pill>
                        <span className="font-mono text-[10px] font-bold text-body">v{template.version}</span>
                        <span className="rounded-full border border-ink/10 bg-ink/[0.03] px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.15em] text-body">
                          {template.type.replace('_', ' ')}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-[12px] font-bold text-ink" title={template.name}>
                        {template.name}
                      </span>
                      <span className="mt-0.5 block text-[9px] font-medium text-muted">{formatDateLong(template.created_at)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </AdminCard>

        {/* Editor + preview */}
        <div className="flex flex-col gap-5">
          <AdminCard className="px-5 py-4">
            <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
              <Field label="Template name" htmlFor="tpl_name">
                <TextInput
                  id="tpl_name"
                  value={name}
                  onChange={(e) => { setName(e.target.value); setDirty(true) }}
                  placeholder="Carrier Master Agreement"
                  readOnly={!isOwner || saving}
                />
              </Field>
              <Field label="Type" htmlFor="tpl_type">
                <SelectInput id="tpl_type" value={type} disabled={!creatingNew || !isOwner || saving} onChange={(e) => { setType(e.target.value as DocumentTemplateType); setDirty(true) }}>
                  <option value="master_agreement">Master Agreement</option>
                  <option value="ratecon">Rate Confirmation</option>
                </SelectInput>
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap items-start gap-2">
              <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-[0.2em] text-body">Placeholders</span>
              <div className="flex flex-wrap gap-1.5">
                {KNOWN_PLACEHOLDERS.map((token) => (
                  <code key={token} className="rounded-md border border-ink/10 bg-ink/[0.03] px-1.5 py-0.5 text-[9px] font-semibold text-body">{`{{${token}}}`}</code>
                ))}
              </div>
            </div>
          </AdminCard>

          <div className="grid flex-1 gap-5 xl:grid-cols-2">
            {/* Body editor */}
            <AdminCard className="flex flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-3">
                <h3 className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.22em] text-body">
                  <ShieldHalf className="h-4 w-4" aria-hidden="true" /> HTML body
                  {dirty && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-warning" aria-label="Unsaved changes" />}
                </h3>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || !dirty || !isOwner}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink px-4 text-[9px] font-extrabold uppercase tracking-[0.2em] text-white transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                  Save as new version
                </button>
              </div>
              <TextArea
                value={bodyHtml}
                onChange={(e) => { setBodyHtml(e.target.value); setDirty(true) }}
                readOnly={!isOwner || saving}
                spellCheck={false}
                aria-label="Template HTML body"
                className="min-h-[420px] flex-1 resize-y rounded-none border-0 p-5 font-mono text-[11px] leading-5 focus:ring-0"
              />
            </AdminCard>

            {/* Live preview */}
            <AdminCard className="flex min-h-[420px] flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-3">
                <h3 className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.22em] text-body">
                  <Eye className="h-4 w-4" aria-hidden="true" /> Live preview
                </h3>
                <span className="flex items-center gap-1.5 text-[9px] font-semibold text-muted">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Sample carrier data
                </span>
              </div>
              <iframe
                title="Template preview"
                sandbox=""
                srcDoc={previewHtml}
                className="w-full flex-1 border-0 bg-surface"
              />
            </AdminCard>
          </div>
        </div>
      </div>
    </div>
  )
}
