/**
 * Client-side port of supabase/functions/_shared/template.ts.
 * Used ONLY for previews in the template editor and the issue wizard — the
 * edge functions remain the authoritative render path. Keep in sync.
 */

export const KNOWN_PLACEHOLDERS = [
  'carrier_legal_name',
  'carrier_mc_number',
  'carrier_dot_number',
  'carrier_address',
  'effective_date',
  'payment_terms',
  'insurance_requirements',
] as const

export type TemplateValues = Record<string, string>

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function renderTemplate(html: string, values: TemplateValues): string {
  return html.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, (raw, key: string) => {
    const value = values[key]
    if (value == null || value === '') return value === '' ? '' : raw
    return escapeHtml(value)
  })
}

/** Staff preview render: unknown/missing tokens are highlighted instead of raw. */
export function renderTemplatePreview(html: string, values: TemplateValues): string {
  return html.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, (raw, key: string) => {
    const value = values[key]
    if (value == null || value === '') {
      return `<mark class="missing-token">${raw}</mark>`
    }
    return escapeHtml(value)
  })
}

export const DEFAULT_PAYMENT_TERMS =
  'The Company pays net thirty (30) calendar days from receipt of a valid, undisputed invoice after delivery, via ACH or check. Invoices must reference the load number and be accompanied by a signed proof of delivery.'

export const DEFAULT_INSURANCE_REQUIREMENTS =
  'Commercial general liability of at least $1,000,000 per occurrence and $2,000,000 aggregate; automobile liability of at least $1,000,000; motor truck cargo insurance of at least $100,000; workers compensation as required by law.'

/** Wrap substituted HTML in a print-like document for iframe srcDoc previews. */
export function previewDocument(substitutedHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8" />
<style>
  :root { color-scheme: light; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #111; margin: 0; padding: 28px 34px; font-size: 12.5px; line-height: 1.55; }
  h1 { font-size: 17px; margin: 0 0 6px; font-family: Arial, Helvetica, sans-serif; letter-spacing: -0.01em; }
  h2 { font-size: 12px; margin: 16px 0 4px; font-family: Arial, Helvetica, sans-serif; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid #d8d8d8; padding-bottom: 3px; }
  p { margin: 6px 0; }
  ul { margin: 6px 0 6px 20px; padding: 0; }
  li { margin: 3px 0; }
  em { color: #666; }
  mark.missing-token { background: #fde68a; color: #92400e; padding: 0 3px; border-radius: 3px; font-family: monospace; font-size: 11px; }
</style></head><body>${substitutedHtml}</body></html>`
}
