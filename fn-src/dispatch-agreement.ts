// KH LOGISTICS LLC — Dispatch Service Agreement edge functions (one core, four slugs)
//
// Serves all four routes by request path (with a body-shape fallback):
//   dispatch-agreement-create   (staff: owner/dispatch/billing)  POST {...form}
//   dispatch-agreement-send     (staff: owner/dispatch/billing)  POST { id, recipient_email? }
//   get-dispatch-agreement      (PUBLIC, token-gated)            GET  ?token=<64hex>
//   sign-dispatch-agreement     (PUBLIC, token-gated)            POST { token, signed_name, signed_title? }
//
// The PDF is a faithful rebuild of the supplied reference ("Dispatch Service
// Agreement – Fee Options", one page, US Letter) — layout mirrors the
// reference coordinates; signature blocks are added at the bottom per the
// owner's spec: client signature LEFT, company signature RIGHT.
//
// Email routing (owner spec): every message leaves FROM the dispatch mailbox
// (MAIL_FROM_DISPATCH) and carries the PDF. The client copy goes to the
// recipient; the company copy goes to DISPATCH_COPY_EMAIL (a separate
// address, not onboarding/billing). Signed copy goes to both in one message.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SMTP_HOST, SMTP_PORT (465),
//          SMTP_PASS_DISPATCH / SMTP_PASS_BILLING / SMTP_PASS,
//          MAIL_FROM_DISPATCH, DISPATCH_COPY_EMAIL, PUBLIC_SITE_URL, SMTP_FROM_NAME.
// Deploy: dispatch-agreement-create/send verify_jwt = true ·
//         get-dispatch-agreement/sign-dispatch-agreement verify_jwt = false.

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'npm:pdf-lib@1.17.1'

declare const Deno: {
  env: { get(key: string): string | undefined }
  serve(handler: (req: Request) => Response | Promise<Response>): void
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

const read = (key: string): string => (Deno.env.get(key) ?? '').trim()
const TOKEN_RE = /^[a-f0-9]{64}$/

function serviceClient(): SupabaseClient {
  const supabaseUrl = read('SUPABASE_URL')
  const serviceRoleKey = read('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Missing Supabase env configuration')
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

interface StaffAuthOk {
  userId: string
  email: string | null
}

async function requireStaffRole(
  req: Request,
  roles: string[] = ['owner', 'dispatch', 'billing'],
): Promise<StaffAuthOk | Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Missing Authorization header' }, 401)
  const supabaseUrl = read('SUPABASE_URL')
  const anonKey = read('SUPABASE_ANON_KEY')
  const serviceRoleKey = read('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: 'Function is missing Supabase env configuration' }, 500)
  }
  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: userData, error } = await caller.auth.getUser()
  const user = userData?.user
  if (error || !user) return json({ error: 'Invalid or expired session' }, 401)
  const admin = createClient(supabaseUrl, serviceRoleKey)
  const { data: rows, error: rolesError } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
  if (rolesError) return json({ error: `Role lookup failed: ${rolesError.message}` }, 500)
  const held = new Set((rows ?? []).map((row: { role: string }) => row.role))
  if (!roles.some((role) => held.has(role))) return json({ error: `Requires ${roles.join(' or ')} role` }, 403)
  return { userId: user.id, email: user.email ?? null }
}

/* ── PDF (pdf-lib port of pdf_dispatch_agreement.php) ─────────────────────── */

const WINANSI_SAFE = /[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u00A7]/g
function pdfText(value: unknown): string {
  return String(value ?? '')
    .replace(/\u2248/g, '~')
    .replace(/\u00A0/g, ' ')
    .replace(WINANSI_SAFE, '')
}

function money(value: number): string {
  return '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function utcDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

interface DispatchPdfData {
  carrier_name: string
  load_example_display: string
  period_label: string
  option1_line1: string
  option1_line2: string
  option2_line1: string
  option2_line2: string
  option3_line1: string
  option3_line2: string
  option1_description: string
  option1_total: string
  option1_fee: string
  option2_description: string
  option2_total: string
  option2_fee: string
  option3_description: string
  option3_total: string
  option3_fee: string
  selected_option: string
  signed_name: string
  signed_title: string
  signed_at_display: string
  doc_id: string
}

interface DispatchCompany {
  legal_name: string
  signer_title: string
  signed_at_display: string
}

async function buildDispatchPdf(d: DispatchPdfData, company: DispatchCompany): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 792])
  const regular: PDFFont = await doc.embedFont(StandardFonts.Helvetica)
  const bold: PDFFont = await doc.embedFont(StandardFonts.HelveticaBold)

  const ink = rgb(0.13, 0.13, 0.13)
  const muted = rgb(0.45, 0.45, 0.45)
  const grayLine = rgb(0.8, 0.8, 0.8)

  const text = (x: number, y: number, s: string, size: number, isBold = false, color = ink) => {
    page.drawText(pdfText(s), {
      x,
      y,
      size,
      font: isBold ? bold : regular,
      color,
    })
  }

  // title — centered like the reference
  const title = 'Dispatch Service Agreement \u2013 Fee Options'
  const titleWidth = bold.widthOfTextAtSize(title, 18)
  text(612 / 2 - titleWidth / 2, 748, title, 18, true)

  text(46, 722, 'Carrier: ' + d.carrier_name, 13, true)

  text(46, 707, 'Load Example Used for Calculations:', 10, false)
  text(212, 707, '= ' + d.load_example_display, 10, false)

  text(46, 659, d.period_label, 12, true)

  // Option 1
  text(43, 628, 'Option 1 \u2013 Percentage per Load', 12, true)
  text(43, 613, d.option1_line1, 10, false)
  text(43, 601, d.option1_line2, 10, false)

  // Option 2
  text(45, 551, 'Option 2 \u2013 Weekly Flat Rate', 12, true)
  text(45, 534, d.option2_line1, 10, false)
  text(45, 522, d.option2_line2, 10, false)

  // Option 3 (boxed, like the reference's recommended card)
  page.drawRectangle({
    x: 36,
    y: 424,
    width: 540,
    height: 66,
    color: rgb(0.955, 0.945, 0.925),
    borderColor: rgb(0.82, 0.8, 0.76),
    borderWidth: 0.8,
  })
  text(46, 469, 'Option 3 \u2013 One-Time Fee for 4 Month (Recommended)', 12, true)
  text(46, 449, d.option3_line1, 10, false)
  text(46, 437, d.option3_line2, 10, false)

  // comparison table
  page.drawLine({ start: { x: 22, y: 405 }, end: { x: 566, y: 405 }, thickness: 0.8, color: muted })
  text(22, 395, 'Option', 10, true)
  text(74, 395, 'Description', 10, true)
  text(352, 395, 'Total for 120 Days', 10, true)
  text(482, 395, 'Reservation Fee', 10, true)
  page.drawLine({ start: { x: 22, y: 388 }, end: { x: 566, y: 388 }, thickness: 0.6, color: muted })

  const rows: string[][] = [
    ['1', d.option1_description, d.option1_total, d.option1_fee],
    ['2', d.option2_description, d.option2_total, d.option2_fee],
    ['3', d.option3_description, d.option3_total, d.option3_fee],
  ]
  let y = 372
  for (const row of rows) {
    const selected = String(d.selected_option) === row[0]
    if (selected) {
      page.drawRectangle({ x: 18, y: y - 5, width: 552, height: 15, color: rgb(0.98, 0.92, 0.9) })
    }
    text(22, y, row[0], 10, selected)
    text(74, y, row[1], 10, selected)
    text(352, y, row[2], 10, selected)
    text(482, y, row[3], 10, selected)
    page.drawLine({ start: { x: 22, y: y - 8 }, end: { x: 566, y: y - 8 }, thickness: 0.4, color: grayLine })
    y -= 17
  }

  text(17, 304, 'Select exactly one option above. Reservation fee must be paid immediately to secure dispatcher assignment.', 10, false)

  // signature blocks (owner spec: client LEFT, company RIGHT)
  page.drawLine({ start: { x: 46, y: 200 }, end: { x: 286, y: 200 }, thickness: 0.9, color: ink })
  text(46, 186, 'Client Signature', 10, true)
  text(46, 172, 'Name: ' + d.signed_name, 9, false, muted)
  text(46, 160, 'Title: ' + d.signed_title, 9, false, muted)
  text(46, 148, 'Date: ' + d.signed_at_display, 9, false, muted)

  page.drawLine({ start: { x: 326, y: 200 }, end: { x: 566, y: 200 }, thickness: 0.9, color: ink })
  text(326, 186, 'Company Signature', 10, true)
  text(326, 172, 'Name: ', 9, false, muted)
  text(326, 160, 'Title: ' + (company.signer_title || 'Authorized Signatory'), 9, false, muted)
  text(326, 148, 'Date: ' + company.signed_at_display, 9, false, muted)

  // footer chrome
  page.drawLine({ start: { x: 46, y: 110 }, end: { x: 566, y: 110 }, thickness: 0.6, color: grayLine })
  text(46, 96, (company.legal_name || '') + ' \u2022 Dispatch Service Agreement \u2022 ' + d.doc_id, 8, false, muted)
  text(500, 96, 'Page 1 of 1', 8, false, muted)
  if (d.signed_at_display) {
    text(46, 84, 'Digitally signed by ' + d.signed_name + ' on ' + d.signed_at_display, 8, false, muted)
  }

  return await doc.save()
}

/* ── email chrome (mail_shell / mail_kv_table port) ───────────────────────── */

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function mailShell(title: string, bodyHtml: string): string {
  return '<div style="font-family:Arial,Helvetica,sans-serif;background:#f5f1eb;padding:28px">'
    + '<div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2e2de;border-radius:14px;padding:32px">'
    + '<h2 style="margin:0 0 18px;font-size:20px;color:#212121">' + esc(title) + '</h2>'
    + bodyHtml
    + '<p style="margin-top:28px;font-size:12px;color:#727272">This message was sent automatically. Replies are monitored.</p>'
    + '</div></div>'
}

function mailKvTable(rows: Record<string, string>): string {
  let html = '<table style="width:100%;border-collapse:collapse;font-size:14px;color:#212121">'
  for (const [key, value] of Object.entries(rows)) {
    html += '<tr><td style="padding:6px 10px 6px 0;color:#727272;white-space:nowrap">' + esc(key) + '</td>'
      + '<td style="padding:6px 0;font-weight:bold">' + esc(value) + '</td></tr>'
  }
  return html + '</table>'
}

/* ── SMTP (dispatch flow) ─────────────────────────────────────────────────── */

// deno-lint-ignore no-explicit-any
type NodemailerLike = any

const transports = new Map<string, NodemailerLike>()

function dispatchMailbox(): string {
  const env = read('MAIL_FROM_DISPATCH')
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env)) return env
  return 'billing@shipwithkhlogistics.com'
}

function dispatchPass(): string {
  return read('SMTP_PASS_DISPATCH') || read('SMTP_PASS_BILLING') || read('SMTP_PASS')
}

async function smtpTransport(): Promise<NodemailerLike> {
  const host = read('SMTP_HOST') || 'smtp.hostinger.com'
  const port = Number(read('SMTP_PORT') || '465')
  const user = dispatchMailbox()
  const key = `${host}|${port}|${user}`
  const existing = transports.get(key)
  if (existing) return existing
  const mod = await import('npm:nodemailer@6.9.16')
  const nodemailer = (mod as { default?: NodemailerLike }).default ?? mod
  const created = nodemailer.createTransport({
    host,
    port,
    secure: true,
    auth: { user, pass: dispatchPass() },
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  })
  transports.set(key, created)
  return created
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

interface Attach {
  filename: string
  bytes: Uint8Array
}

interface SendArgs {
  to: string[]
  subject: string
  html: string
  attachments: Attach[]
}

type SendOutcome = { ok: true; messageId: string | null } | { ok: false; error: string }

async function sendDispatchMail(args: SendArgs): Promise<SendOutcome> {
  const pass = dispatchPass()
  if (!pass) return { ok: false, error: 'missing_secret: SMTP_PASS_DISPATCH / SMTP_PASS_BILLING / SMTP_PASS' }
  const to = args.to.map((t) => t.trim()).filter((t) => t.length > 0)
  if (to.length === 0) return { ok: false, error: 'missing_recipient: no recipient address' }
  try {
    const mailer = await smtpTransport()
    const fromName = read('SMTP_FROM_NAME') || 'KH LOGISTICS LLC'
    const from = dispatchMailbox()
    const info = await mailer.sendMail({
      from: `Dispatch Desk <${from}>`,
      to: to.join(', '),
      replyTo: from,
      subject: args.subject,
      html: args.html,
      attachments: args.attachments.map((attachment) => ({
        filename: attachment.filename,
        content: toBase64(attachment.bytes),
        encoding: 'base64',
        contentType: 'application/pdf',
      })),
    })
    return { ok: true, messageId: (info as { messageId?: string } | null)?.messageId ?? null }
  } catch (err) {
    return { ok: false, error: `smtp_send_failed: ${(err as Error)?.message ?? String(err)}`.slice(0, 400) }
  }
}

/* ── job_log ──────────────────────────────────────────────────────────────── */

async function logJob(
  admin: SupabaseClient,
  args: {
    type: string
    relatedId: string
    relatedType: string
    recipient: string
    idempotencyKey: string
    meta?: Record<string, unknown>
    actor?: string | null
  },
): Promise<number> {
  const { data, error } = await admin
    .from('job_log')
    .insert({
      type: args.type,
      related_id: args.relatedId,
      related_type: args.relatedType,
      recipient: args.recipient,
      status: 'pending',
      attempts: 0,
      idempotency_key: args.idempotencyKey,
      meta: JSON.stringify(args.meta ?? {}),
      actor: args.actor ?? null,
    })
    .select('id')
    .single()
  if (error) {
    console.error('job_log insert failed:', error.message)
    return 0
  }
  return Number((data as { id: number }).id)
}

async function finishJob(
  admin: SupabaseClient,
  jobId: number,
  status: 'succeeded' | 'failed' | 'missing_secret',
  error: string | null,
  ms: number,
): Promise<void> {
  if (!jobId) return
  const { error: updateError } = await admin
    .from('job_log')
    .update({
      status,
      error: error ? error.slice(0, 400) : null,
      attempts: 1,
      updated_at: new Date().toISOString(),
      meta: JSON.stringify({ ms }),
    })
    .eq('id', jobId)
  if (updateError) console.error('job_log update failed:', updateError.message)
}

function jobStatus(outcome: SendOutcome): 'succeeded' | 'failed' | 'missing_secret' {
  if (outcome.ok) return 'succeeded'
  return outcome.error.startsWith('missing_secret') ? 'missing_secret' : 'failed'
}

/* ── shared lookups ───────────────────────────────────────────────────────── */

async function loadCompany(admin: SupabaseClient): Promise<DispatchCompany> {
  const { data } = await admin.from('company_profile').select('legal_name').limit(1).maybeSingle()
  return {
    legal_name: ((data as { legal_name?: string } | null)?.legal_name ?? 'KH LOGISTICS LLC').trim(),
    signer_title: 'Authorized Signatory',
    signed_at_display: '',
  }
}

async function docId(admin: SupabaseClient): Promise<string> {
  const { count } = await admin.from('dispatch_agreements').select('id', { count: 'exact', head: true })
  const n = (count ?? 0) + 1
  return 'DISP-' + new Date().getUTCFullYear() + '-' + String(n).padStart(4, '0')
}

interface DispatchRow {
  id: string
  carrier_name: string
  load_example_amount: number
  period_label: string
  selected_option: string
  option1_description: string
  option1_total: string
  option1_fee: string
  option2_description: string
  option2_total: string
  option2_fee: string
  option3_description: string
  option3_total: string
  option3_fee: string
  notes: string | null
  status: string
  recipient_email: string | null
  sign_token: string | null
  token_expires_at: string | null
  pdf_path: string | null
  signed_pdf_path: string | null
  signed_name: string | null
  signed_title: string | null
  signed_at: string | null
  email_status: string | null
  created_at: string
}

function composePdfData(a: DispatchRow, idDisplay: string, signed: boolean): DispatchPdfData {
  const load = money(Number(a.load_example_amount ?? 0))
  return {
    carrier_name: a.carrier_name,
    load_example_display: load,
    period_label: a.period_label,
    option1_line1: a.option1_description + ' \u2014 calculated from load example ' + load + '.',
    option1_line2: 'Reservation Fee Required: Carrier must pay ' + a.option1_fee + ' to reserve his dispatcher.',
    option2_line1: a.option2_description + ' for the service period.',
    option2_line2: 'Reservation Fee Required: Carrier must pay ' + a.option2_fee + ' to reserve his dispatcher.',
    option3_line1: a.option3_total + ' flat for the full service period. Reservation Fee Required: Carrier must pay ' + a.option3_fee + ' to reserve his dispatcher.',
    option3_line2: '',
    option1_description: a.option1_description,
    option1_total: a.option1_total,
    option1_fee: a.option1_fee,
    option2_description: a.option2_description,
    option2_total: a.option2_total,
    option2_fee: a.option2_fee,
    option3_description: a.option3_description,
    option3_total: a.option3_total,
    option3_fee: a.option3_fee,
    selected_option: a.selected_option,
    signed_name: signed ? (a.signed_name ?? '') : '',
    signed_title: signed ? (a.signed_title ?? '') : '',
    signed_at_display: signed && a.signed_at ? utcDate(new Date(a.signed_at)) : '',
    doc_id: idDisplay,
  }
}

function signUrlFor(token: string): string {
  const base = read('PUBLIC_SITE_URL') || 'https://shipwithkhlogistics.com'
  return base.replace(/\/+$/, '') + '/sign/dispatch/' + encodeURIComponent(token)
}

function fmtSignedAt(value: string | null): string {
  if (!value) return ''
  const d = new Date(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
}

/* ── handlers ─────────────────────────────────────────────────────────────── */

async function handleCreate(req: Request, input: Record<string, unknown>, admin: SupabaseClient): Promise<Response> {
  const staff = await requireStaffRole(req)
  if (staff instanceof Response) return staff
  const str = (v: unknown, fallback = '') => String(v ?? fallback).slice(0, 1000)
  const row = {
    carrier_name: str(input.carrier_name),
    load_example_amount: Number(input.load_example_amount ?? 0) || 0,
    period_label: str(input.period_label, '4 months \u2248 120 days'),
    selected_option: str(input.selected_option, '3'),
    option1_description: str(input.option1_description, '5% per load'),
    option1_total: str(input.option1_total),
    option1_fee: str(input.option1_fee),
    option2_description: str(input.option2_description),
    option2_total: str(input.option2_total),
    option2_fee: str(input.option2_fee),
    option3_description: str(input.option3_description, 'One-time fee'),
    option3_total: str(input.option3_total),
    option3_fee: str(input.option3_fee),
    notes: str(input.notes),
    status: 'draft',
    recipient_email: str(input.recipient_email),
    created_by: staff.userId,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
  if (!row.carrier_name.trim()) return json({ error: 'Carrier name is required.' }, 400)
  const { data, error } = await admin.from('dispatch_agreements').insert(row).select('*').single()
  if (error) return json({ error: 'Could not create the agreement: ' + error.message }, 500)
  return json({ ok: true, agreement: data, doc_id: await docId(admin) })
}

async function handleSend(req: Request, input: Record<string, unknown>, admin: SupabaseClient): Promise<Response> {
  const staff = await requireStaffRole(req)
  if (staff instanceof Response) return staff
  const id = String(input.id ?? '')
  const { data, error } = await admin.from('dispatch_agreements').select('*').eq('id', id).maybeSingle()
  if (error) return json({ error: 'Lookup failed: ' + error.message }, 500)
  const a = data as DispatchRow | null
  if (!a) return json({ error: 'Not found.' }, 404)

  const to = String(input.recipient_email ?? a.recipient_email ?? '').trim()
  if (!to.includes('@')) return json({ error: 'Recipient email required.' }, 400)

  const company = await loadCompany(admin)
  const unsigned = await buildDispatchPdf(composePdfData(a, await docId(admin), false), { ...company, signed_at_display: '' })
  const path = `dispatch-agreements/${id}.pdf`
  const { error: uploadError } = await admin.storage.from('documents').upload(path, unsigned, {
    contentType: 'application/pdf',
    upsert: true,
  })
  if (uploadError) return json({ error: 'PDF upload failed: ' + uploadError.message }, 503)

  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const expires = new Date(Date.now() + 14 * 86400 * 1000).toISOString()
  const { error: updateError } = await admin
    .from('dispatch_agreements')
    .update({
      status: 'sent',
      recipient_email: to,
      sign_token: token,
      token_expires_at: expires,
      pdf_path: path,
      email_status: 'queued',
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (updateError) return json({ error: 'Could not update the agreement: ' + updateError.message }, 500)

  const signUrl = signUrlFor(token)
  const body = mailShell('Dispatch Service Agreement', mailKvTable({
    'Carrier': a.carrier_name,
    'Selected option': 'Option ' + a.selected_option,
    'Reservation fee': (a as unknown as Record<string, string>)['option' + a.selected_option + '_fee'] ?? '',
  }) + '<p style="margin-top:18px"><a href="' + esc(signUrl) + '" style="background:#f23621;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Review &amp; Sign</a></p><p style="margin-top:12px">The agreement PDF is attached.</p>')

  const attach: Attach[] = [{ filename: 'DispatchAgreement.pdf', bytes: unsigned }]
  const copyTo = read('DISPATCH_COPY_EMAIL')
  const tasks: Promise<void>[] = []

  const clientJob = await logJob(admin, {
    type: 'agreement_email',
    relatedId: id,
    relatedType: 'dispatch_agreement',
    recipient: to,
    idempotencyKey: `dispatch-${id}-client`,
    meta: { flow: 'dispatch', variant: 'client' },
    actor: staff.userId,
  })
  tasks.push((async () => {
    const started = Date.now()
    const outcome = await sendDispatchMail({
      to: [to],
      subject: 'Your Dispatch Service Agreement \u2014 ' + a.carrier_name,
      html: body,
      attachments: attach,
    })
    await finishJob(admin, clientJob, jobStatus(outcome), outcome.ok ? null : outcome.error, Date.now() - started)
  })())

  if (copyTo) {
    const companyJob = await logJob(admin, {
      type: 'agreement_email',
      relatedId: id,
      relatedType: 'dispatch_agreement',
      recipient: copyTo,
      idempotencyKey: `dispatch-${id}-company`,
      meta: { flow: 'dispatch', variant: 'company' },
      actor: staff.userId,
    })
    tasks.push((async () => {
      const started = Date.now()
      const outcome = await sendDispatchMail({
        to: [copyTo],
        subject: 'Dispatch Agreement \u2014 ' + a.carrier_name,
        html: body,
        attachments: attach,
      })
      await finishJob(admin, companyJob, jobStatus(outcome), outcome.ok ? null : outcome.error, Date.now() - started)
    })())
  }

  await Promise.all(tasks)
  return json({ ok: true, sign_url: '/sign/dispatch/' + token, message: 'Dispatch agreement queued for delivery.' })
}

async function handleGet(url: URL, admin: SupabaseClient): Promise<Response> {
  const token = (url.searchParams.get('token') ?? '').trim().toLowerCase()
  if (!TOKEN_RE.test(token)) return json({ error: 'This link is invalid or has expired.' }, 404)
  const { data } = await admin
    .from('dispatch_agreements')
    .select('*')
    .eq('sign_token', token)
    .maybeSingle()
  const a = data as DispatchRow | null
  if (!a || (a.token_expires_at && new Date(a.token_expires_at).getTime() < Date.now())) {
    return json({ error: 'This link is invalid or has expired.' }, 404)
  }
  return json({
    ok: true,
    agreement: {
      carrier_name: a.carrier_name,
      doc_id: await docId(admin),
      selected_option: a.selected_option,
      option1_total: a.option1_total,
      option2_total: a.option2_total,
      option3_total: a.option3_total,
      status: a.status,
      already_signed: a.signed_at !== null,
    },
  })
}

async function handleSign(req: Request, input: Record<string, unknown>, admin: SupabaseClient): Promise<Response> {
  const token = String(input.token ?? '').trim().toLowerCase()
  if (!TOKEN_RE.test(token)) return json({ error: 'This link is invalid or has expired.' }, 404)

  const { data } = await admin.from('dispatch_agreements').select('*').eq('sign_token', token).maybeSingle()
  const a = data as DispatchRow | null
  if (!a || (a.token_expires_at && new Date(a.token_expires_at).getTime() < Date.now())) {
    return json({ error: 'This link is invalid or has expired.' }, 404)
  }
  if (a.signed_at !== null) {
    return json({ ok: true, already_signed: true, signed_at: a.signed_at })
  }

  const name = String(input.signed_name ?? '').trim()
  if (name.length < 2) return json({ error: 'Please type your full name to sign.' }, 400)
  const title = String(input.signed_title ?? '').trim()
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  const ua = (req.headers.get('user-agent') ?? 'unknown').slice(0, 300)
  const signedAt = new Date().toISOString()

  // Conditional transition — the idempotency gate (token is single-use).
  const { data: transitioned, error: updateError } = await admin
    .from('dispatch_agreements')
    .update({
      status: 'signed',
      signed_name: name,
      signed_title: title,
      signed_at: signedAt,
      signed_ip: ip.slice(0, 64),
      signed_user_agent: ua,
      sign_token: null,
      updated_at: signedAt,
    })
    .eq('id', a.id)
    .eq('sign_token', token)
    .is('signed_at', null)
    .select('id')
  if (updateError) return json({ error: 'Signing failed. Please try again.' }, 500)
  if (!transitioned || transitioned.length === 0) {
    const { data: current } = await admin
      .from('dispatch_agreements')
      .select('signed_at')
      .eq('id', a.id)
      .maybeSingle()
    if (current && (current as { signed_at: string | null }).signed_at) {
      return json({ ok: true, already_signed: true, signed_at: (current as { signed_at: string }).signed_at })
    }
    return json({ error: 'This link is invalid or has expired.' }, 404)
  }

  const signedRow: DispatchRow = {
    ...a,
    status: 'signed',
    signed_name: name,
    signed_title: title,
    signed_at: signedAt,
    sign_token: null,
  }
  const company = await loadCompany(admin)
  const companySigned: DispatchCompany = { ...company, signed_at_display: utcDate(new Date()) }
  const signedBytes = await buildDispatchPdf(composePdfData(signedRow, await docId(admin), true), companySigned)
  const signedPath = `dispatch-agreements/${a.id}-signed.pdf`
  const { error: uploadError } = await admin.storage.from('documents').upload(signedPath, signedBytes, {
    contentType: 'application/pdf',
    upsert: true,
  })
  if (uploadError) {
    console.error('signed dispatch PDF upload failed:', uploadError.message)
    return json({ error: 'Signed, but the signed PDF could not be stored. Ask us to check this agreement.' }, 503)
  }
  await admin.from('dispatch_agreements').update({ signed_pdf_path: signedPath }).eq('id', a.id)

  // Signed copy email — client + company copy in one message (owner routing).
  const copyTo = read('DISPATCH_COPY_EMAIL')
  const recipients = [a.recipient_email, copyTo].filter((v): v is string => Boolean(v && v.includes('@')))
  const body = mailShell('Signed Dispatch Agreement', mailKvTable({
    'Carrier': a.carrier_name,
    'Signed by': name,
    'Signed at': fmtSignedAt(signedAt),
  }) + '<p style="margin-top:16px">The signed copy is attached.</p>')
  const jobId = await logJob(admin, {
    type: 'signed_copy_email',
    relatedId: a.id,
    relatedType: 'dispatch_agreement',
    recipient: recipients.join(', '),
    idempotencyKey: `dispatch-${a.id}-signed`,
    meta: { flow: 'dispatch' },
    actor: null,
  })
  const started = Date.now()
  const outcome = await sendDispatchMail({
    to: recipients,
    subject: 'Signed Dispatch Agreement \u2014 ' + a.carrier_name,
    html: body,
    attachments: [{ filename: 'SignedDispatchAgreement.pdf', bytes: signedBytes }],
  })
  await finishJob(admin, jobId, jobStatus(outcome), outcome.ok ? null : outcome.error, Date.now() - started)

  return json({ ok: true, message: 'Signed. Your countersigned copy is on its way.' })
}

/* ── entry ────────────────────────────────────────────────────────────────── */

const KNOWN = new Set([
  'dispatch-agreement-create',
  'dispatch-agreement-send',
  'get-dispatch-agreement',
  'sign-dispatch-agreement',
])

function routeFor(url: URL, method: string, body: Record<string, unknown> | null): string {
  const seg = url.pathname.split('/').filter(Boolean).pop() ?? ''
  if (KNOWN.has(seg)) return seg
  if (method === 'GET') return 'get-dispatch-agreement'
  if (body && typeof body.token === 'string' && body.signed_name !== undefined) return 'sign-dispatch-agreement'
  if (body && typeof body.id === 'string') return 'dispatch-agreement-send'
  return 'dispatch-agreement-create'
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const url = new URL(req.url)
  let body: Record<string, unknown> | null = null
  if (req.method === 'POST') {
    try {
      body = await req.json()
    } catch {
      return json({ error: 'Request body must be JSON' }, 400)
    }
  }
  const route = routeFor(url, req.method, body)

  try {
    if (route === 'dispatch-agreement-create') {
      if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
      return await handleCreate(req, body ?? {}, serviceClient())
    }
    if (route === 'dispatch-agreement-send') {
      if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
      return await handleSend(req, body ?? {}, serviceClient())
    }
    if (route === 'get-dispatch-agreement') {
      if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
      return await handleGet(url, serviceClient())
    }
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    return await handleSign(req, body ?? {}, serviceClient())
  } catch (err) {
    console.error('dispatch-agreement crashed:', (err as Error)?.message ?? String(err))
    return json({ error: 'Unexpected server error' }, 500)
  }
})
