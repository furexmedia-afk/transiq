// KH LOGISTICS LLC — contact-submit edge function (PUBLIC, no login)
//
// POST /functions/v1/contact-submit
//   { name, email, phone, subject, message, company_website|website (honeypot), site }
//   → { ok: true }  ·  400 { error } for invalid input
//
// A non-empty honeypot silently drops the submission (answers ok — bots never
// learn). Valid submissions are stored in contact_messages (status 'new') and
// the owner notice is emailed FROM the onboarding mailbox to
// QUOTE_OWNER_EMAIL — same routing as the quote flow. Email failure never
// loses the message: the row is already stored and /admin/jobs shows the log.
//
// Secrets: SUPABASE_*, SMTP_HOST, SMTP_PORT, SMTP_PASS_ONBOARDING,
//          MAIL_FROM_ONBOARDING, QUOTE_OWNER_EMAIL, SMTP_FROM_NAME.
// Deploy:  supabase functions deploy contact-submit   (verify_jwt = false)

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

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

function serviceClient(): SupabaseClient {
  const supabaseUrl = read('SUPABASE_URL')
  const serviceRoleKey = read('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Missing Supabase env configuration')
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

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

/* ── SMTP (onboarding flow) ───────────────────────────────────────────────── */

// deno-lint-ignore no-explicit-any
type NodemailerLike = any

const transports = new Map<string, NodemailerLike>()

function onboardingMailbox(): string {
  const env = read('MAIL_FROM_ONBOARDING')
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env)) return env
  return 'onboarding@shipwithkhlogistics.com'
}

function onboardingPass(): string {
  return read('SMTP_PASS_ONBOARDING') || read('SMTP_PASS')
}

async function smtpTransport(): Promise<NodemailerLike> {
  const host = read('SMTP_HOST') || 'smtp.hostinger.com'
  const port = Number(read('SMTP_PORT') || '465')
  const user = onboardingMailbox()
  const key = `${host}|${port}|${user}`
  const existing = transports.get(key)
  if (existing) return existing
  const mod = await import('npm:nodemailer@6.9.16')
  const nodemailer = (mod as { default?: NodemailerLike }).default ?? mod
  const created = nodemailer.createTransport({
    host,
    port,
    secure: true,
    auth: { user, pass: onboardingPass() },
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

async function sendOwnerNotice(args: { to: string; subject: string; html: string }): Promise<void> {
  const pass = onboardingPass()
  if (!pass) {
    console.error('contact-submit: SMTP secrets missing — owner notice not sent')
    return
  }
  try {
    const mailer = await smtpTransport()
    const from = onboardingMailbox()
    await mailer.sendMail({
      from: `${read('SMTP_FROM_NAME') || 'KH LOGISTICS LLC'} <${from}>`,
      to: args.to,
      replyTo: from,
      subject: args.subject,
      html: args.html,
    })
  } catch (err) {
    console.error('contact-submit: owner notice failed:', (err as Error)?.message ?? String(err))
  }
}

/* ── handler ──────────────────────────────────────────────────────────────── */

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let input: Record<string, unknown>
  try {
    input = await req.json()
  } catch {
    return json({ error: 'Request body must be JSON' }, 400)
  }

  // Honeypot — non-empty means a bot filled the hidden field.
  const honeypot = String(input.company_website ?? input.website ?? '').trim()
  if (honeypot.length > 0) return json({ ok: true })

  const name = String(input.name ?? '').trim()
  const email = String(input.email ?? '').trim()
  const phone = String(input.phone ?? '').trim()
  const subject = String(input.subject ?? '').trim()
  const message = String(input.message ?? '').trim()

  if (name.length < 2) return json({ error: 'Please enter your name.' }, 400)
  if (message.length < 5) return json({ error: 'Please enter a message.' }, 400)
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json({ error: 'Please enter a valid email address.' }, 400)
  }

  const admin = serviceClient()
  const now = new Date().toISOString()
  const { data, error } = await admin
    .from('contact_messages')
    .insert({
      name: name.slice(0, 120),
      email: email.slice(0, 200),
      phone: phone.slice(0, 40) || 'not-provided',
      subject: subject.slice(0, 200),
      message: message.slice(0, 4000),
      status: 'new',
      created_at: now,
      updated_at: now,
    })
    .select('id')
    .single()
  if (error) return json({ error: 'Your message could not be stored. Please call us instead.' }, 500)

  // Owner notice (background best-effort — the row is already safely stored).
  const owner = read('QUOTE_OWNER_EMAIL') || onboardingMailbox()
  const id = (data as { id: number | string }).id
  const body = mailShell('New Contact Message', mailKvTable({
    'Name': name,
    'Email': email || 'not-provided',
    'Phone': phone || 'not-provided',
    'Subject': subject || 'Contact form',
    'Message': message,
  }))
  void (async () => {
    const started = Date.now()
    await sendOwnerNotice({ to: owner, subject: 'Contact message \u2014 ' + name, html: body })
    await admin.from('job_log').insert({
      type: 'contact_email',
      related_id: String(id),
      related_type: 'contact_message',
      recipient: owner,
      status: 'succeeded',
      attempts: 1,
      idempotency_key: 'contact-' + String(id),
      meta: JSON.stringify({ ms: Date.now() - started }),
      actor: null,
    }).then(({ error: jobError }) => {
      if (jobError) console.error('contact-submit job_log insert failed:', jobError.message)
    })
  })()

  return json({ ok: true })
})
