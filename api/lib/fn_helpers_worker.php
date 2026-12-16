<?php
/**
 * Worker-side handlers. Routing per owner instruction:
 *   rate con   : FROM billing@    — client copy + company copy TO billing@
 *   agreements : FROM onboarding@ — client copy + company copy TO onboarding@
 *   insurance  : FROM onboarding@ — client copy + company copy TO onboarding@
 *   dispatch   : FROM dispatch@   — client copy + company copy TO DISPATCH_COPY_EMAIL
 * Every message carries its PDF.
 */

declare(strict_types=1);

require_once __DIR__ . '/pdf_dispatch_agreement.php';
require_once __DIR__ . '/pdf_ratecon.php';
require_once __DIR__ . '/pdf_agreement.php';
require_once __DIR__ . '/pdf_insurance.php';

function worker_run(array $job): void
{
    $type = (string) $job['type'];
    $id = (string) ($job['related_id'] ?? '');
    $recipient = (string) ($job['recipient'] ?? '');
    switch ($type) {
        case 'dispatch_agreement_email': worker_dispatch_agreement_email($id, $recipient === 'company'); break;
        case 'dispatch_agreement_signed_email': worker_dispatch_agreement_signed_email($id); break;
        case 'insurance_email_client': worker_insurance_email($id, false); break;
        case 'insurance_email_company': worker_insurance_email($id, true); break;
        case 'ratecon_email_client': worker_ratecon_email($id, false); break;
        case 'ratecon_email_company': worker_ratecon_email($id, true); break;
        case 'ratecon_signed_email': worker_ratecon_signed_email($id); break;
        case 'agreement_email_client': worker_agreement_email($id, false); break;
        case 'agreement_email_company': worker_agreement_email($id, true); break;
        case 'agreement_signed_email': worker_agreement_signed_email($id); break;
        case 'quote_email': worker_quote_email($id); break;
        case 'contact_email': worker_contact_email($id); break;
        default: return;
    }
}

function worker_company(): array { return (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []); }
function worker_cfg(): array { return require dirname(__DIR__, 2) . '/config.php'; }
function worker_bytes(string $rel): string
{
    $cfg = worker_cfg();
    $f = rtrim($cfg['storage_root'], '/') . '/' . $rel;
    return is_file($f) ? (string) file_get_contents($f) : '';
}

/* ── rate confirmation: billing@ → client + billing@ copy, PDF attached ───── */

function worker_ratecon_email(string $id, bool $companyCopy): void
{
    $r = row('SELECT * FROM ratecons WHERE id = ?', [$id]);
    if (!$r) return;
    $pro = (string) ($r['pro_number'] ?? $r['doc_id']);
    $pdfName = 'RateConfirmation-' . preg_replace('/[^A-Za-z0-9-]/', '', $pro) . '.pdf';
    $pdf = worker_bytes((string) $r['pdf_path']);
    $cfg = worker_cfg();
    $signUrl = ($cfg['public_site_url'] !== '' ? $cfg['public_site_url'] : '') . '/sign/ratecon/' . rawurlencode((string) $r['sign_token']);
    $body = mail_shell('Rate Confirmation — ' . $pro, mail_kv_table([
        'PRO Number' => $pro,
        'Doc ID' => $r['doc_id'],
        'Status' => 'Issued — signature requested',
    ]) . '<p style="margin-top:18px"><a href="' . htmlspecialchars($signUrl) . '" style="background:#f23621;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Review &amp; Sign</a></p><p style="margin-top:12px">The Rate Confirmation PDF is attached.</p>');
    $to = $companyCopy ? [mail_copy_to('ratecon')] : [(string) ($r['recipient_email'] ?? '')];
    if (!$to[0]) return;
    $ok = smtp_send_attach('billing', 'Billing Desk', $to, ($companyCopy ? 'Rate Confirmation — ' : 'Rate Confirmation — ') . $pro, $body, [['name' => $pdfName, 'bytes' => $pdf]]);
    if (!$ok) throw new RuntimeException('SMTP send failed (ratecon)');
}

function worker_ratecon_signed_email(string $id): void
{
    $r = row('SELECT * FROM ratecons WHERE id = ?', [$id]);
    if (!$r) return;
    $pro = (string) ($r['pro_number'] ?? $r['doc_id']);
    $pdfName = 'Signed-' . preg_replace('/[^A-Za-z0-9-]/', '', $pro) . '.pdf';
    $pdf = worker_bytes((string) $r['signed_pdf_path']);
    $body = mail_shell('Signed Rate Confirmation – ' . $pro, mail_kv_table([
        'PRO Number' => $pro, 'Signed by' => $r['signer_name'], 'Signed at' => $r['signed_at'],
    ]) . '<p style="margin-top:16px">The signed Rate Confirmation is attached for your records.</p>');
    $to = array_values(array_filter([(string) ($r['recipient_email'] ?? ''), mail_copy_to('ratecon')]));
    $ok = smtp_send_attach('billing', 'Billing Desk', $to, 'Signed Rate Confirmation – ' . $pro, $body, [['name' => $pdfName, 'bytes' => $pdf]]);
    if (!$ok) throw new RuntimeException('SMTP send failed (signed ratecon)');
}

/* ── carrier agreement: onboarding@ → client + onboarding@ copy ───────────── */

function worker_agreement_email(string $id, bool $companyCopy): void
{
    $a = row('SELECT * FROM carrier_agreement_submissions WHERE id = ?', [$id]);
    if (!$a) return;
    $pdf = worker_bytes((string) ($a['pdf_path'] ?? ''));
    $body = mail_shell('Carrier Master Agreement', mail_kv_table([
        'Carrier' => $a['company_name'] ?: $a['carrier_name'],
        'MC / DOT' => trim(($a['carrier_mc'] ?? '') . ' / ' . ($a['carrier_dot'] ?? ''), ' /'),
        'Variant' => ($a['agreement_variant'] ?? 'standard') === 'v2' ? 'V2 — $1,000 deposit' : 'Standard — $500 deposit',
    ]) . '<p style="margin-top:16px">The executed agreement PDF is attached for your records.</p>');
    $to = $companyCopy ? [mail_copy_to('agreement')] : [(string) ($a['email'] ?? '')];
    if (!$to[0]) return;
    $ok = smtp_send_attach('onboarding', 'Onboarding Desk', $to, 'Carrier Agreement — ' . ($a['company_name'] ?: $a['carrier_name']), $body, [['name' => 'CarrierAgreement.pdf', 'bytes' => $pdf]]);
    if (!$ok) throw new RuntimeException('SMTP send failed (agreement)');
}

function worker_agreement_signed_email(string $id): void
{
    $a = row('SELECT * FROM agreements WHERE id = ?', [$id]);
    if (!$a) return;
    $pdf = worker_bytes((string) ($a['signed_pdf_path'] ?? $a['pdf_path'] ?? ''));
    $body = mail_shell('Signed Carrier Agreement', mail_kv_table([
        'Carrier' => $a['carrier_name'] ?? '', 'Signed by' => $a['signed_name'] ?? '', 'Signed at' => $a['signed_at'] ?? '',
    ]) . '<p style="margin-top:16px">The signed agreement (with the authority certificate) is attached.</p>');
    $to = array_values(array_filter([(string) ($a['email'] ?? ''), mail_copy_to('agreement')]));
    $ok = smtp_send_attach('onboarding', 'Onboarding Desk', $to, 'Signed Carrier Agreement', $body, [['name' => 'SignedAgreement.pdf', 'bytes' => $pdf]]);
    if (!$ok) throw new RuntimeException('SMTP send failed (signed agreement)');
}

/* ── insurance: onboarding@ → client + onboarding@ copy, PDF attached ─────── */

function worker_insurance_email(string $id, bool $companyCopy): void
{
    $a = row('SELECT * FROM carrier_agreement_submissions WHERE id = ?', [$id]);
    if (!$a) return;
    $company = worker_company();
    $pdf = insurance_pdf($a, $company);
    $rows = [
        'Company' => $a['company_name'], 'Carrier' => $a['carrier_name'],
        'MC' => $a['carrier_mc'], 'DOT' => $a['carrier_dot'],
        'Driver license' => $a['license_number'], 'Truck number' => $a['truck_number'],
        'Phone' => $a['phone'], 'Email' => $a['email'],
    ];
    $body = mail_shell('Insurance Application', mail_kv_table($rows) . '<p style="margin-top:16px">The completed application PDF is attached (driver license and truck details included).</p>');
    $to = $companyCopy ? [mail_copy_to('insurance')] : [(string) ($a['email'] ?? '')];
    if (!$to[0]) return;
    $ok = smtp_send_attach('onboarding', 'Insurance Desk', $to, 'Insurance Application — ' . ($a['company_name'] ?: $a['carrier_name']), $body, [['name' => 'InsuranceApplication.pdf', 'bytes' => $pdf]]);
    if (!$ok) throw new RuntimeException('SMTP send failed (insurance)');
}

/* ── dispatch agreement (previous flow, unchanged routing) ────────────────── */

function worker_dispatch_agreement_email(string $id, bool $companyCopy): void
{
    $a = row('SELECT * FROM dispatch_agreements WHERE id = ?', [$id]);
    if (!$a) return;
    $pdf = worker_bytes((string) $a['pdf_path']);
    $cfg = worker_cfg();
    $signUrl = ($cfg['public_site_url'] !== '' ? $cfg['public_site_url'] : '') . '/sign/dispatch/' . rawurlencode((string) $a['sign_token']);
    $body = mail_shell('Dispatch Service Agreement', mail_kv_table([
        'Carrier' => $a['carrier_name'], 'Selected option' => 'Option ' . $a['selected_option'],
        'Reservation fee' => $a['option' . $a['selected_option'] . '_fee'],
    ]) . '<p style="margin-top:18px"><a href="' . htmlspecialchars($signUrl) . '" style="background:#f23621;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Review &amp; Sign</a></p><p style="margin-top:12px">The agreement PDF is attached.</p>');
    $dispatchFrom = env('MAIL_FROM_DISPATCH') !== '' ? env('MAIL_FROM_DISPATCH') : ($cfg['smtp']['from_onboarding'] ?: $cfg['smtp']['user']);
    $companyCopyTo = env('DISPATCH_COPY_EMAIL') !== '' ? env('DISPATCH_COPY_EMAIL') : '';
    if ($companyCopy) {
        if ($companyCopyTo === '') return;
        $ok = smtp_send_attach('dispatch', 'Dispatch Desk', [$companyCopyTo], 'Dispatch Agreement — ' . $a['carrier_name'], $body, [['name' => 'DispatchAgreement.pdf', 'bytes' => $pdf]]);
    } else {
        $ok = smtp_send_attach('dispatch', 'Dispatch Desk', [(string) $a['recipient_email']], 'Your Dispatch Service Agreement — ' . $a['carrier_name'], $body, [['name' => 'DispatchAgreement.pdf', 'bytes' => $pdf]]);
    }
    if (!$ok) throw new RuntimeException('SMTP send failed (dispatch)');
}

function worker_dispatch_agreement_signed_email(string $id): void
{
    $a = row('SELECT * FROM dispatch_agreements WHERE id = ?', [$id]);
    if (!$a) return;
    $pdf = worker_bytes((string) $a['signed_pdf_path']);
    $body = mail_shell('Signed Dispatch Agreement', mail_kv_table([
        'Carrier' => $a['carrier_name'], 'Signed by' => $a['signed_name'], 'Signed at' => $a['signed_at'],
    ]) . '<p style="margin-top:16px">The signed copy is attached.</p>');
    $cfg = worker_cfg();
    $dispatchFrom = env('MAIL_FROM_DISPATCH') !== '' ? env('MAIL_FROM_DISPATCH') : ($cfg['smtp']['from_onboarding'] ?: $cfg['smtp']['user']);
    $to = array_values(array_filter([(string) $a['recipient_email'], env('DISPATCH_COPY_EMAIL')]));
    if (!$to) return;
    $ok = smtp_send_attach('dispatch', 'Dispatch Desk', $to, 'Signed Dispatch Agreement — ' . $a['carrier_name'], $body, [['name' => 'SignedDispatchAgreement.pdf', 'bytes' => $pdf]]);
    if (!$ok) throw new RuntimeException('SMTP send failed (signed dispatch)');
}

/* ── quote + contact (unchanged) ──────────────────────────────────────────── */

function worker_quote_email(string $id): void
{
    $r = row('SELECT * FROM quote_requests WHERE id = ?', [$id]);
    if (!$r) return;
    $cfg = worker_cfg();
    $owner = env('QUOTE_OWNER_EMAIL') !== '' ? env('QUOTE_OWNER_EMAIL') : ($cfg['smtp']['from_onboarding'] ?: '');
    $body = mail_shell('New Quote Request', mail_kv_table(['Name' => $r['name'], 'Email' => $r['email'], 'Phone' => $r['phone'], 'Service' => $r['service'], 'Message' => $r['message']]));
    if ($owner !== '' && !smtp_send('onboarding', 'Quote Desk', [$owner], 'Quote request — ' . $r['name'], $body)) {
        throw new RuntimeException('SMTP send failed (quote)');
    }
}

function worker_contact_email(string $id): void
{
    $r = row('SELECT * FROM contact_messages WHERE id = ?', [$id]);
    if (!$r) return;
    $cfg = worker_cfg();
    $owner = env('QUOTE_OWNER_EMAIL') !== '' ? env('QUOTE_OWNER_EMAIL') : ($cfg['smtp']['from_onboarding'] ?: '');
    $body = mail_shell('New Contact Message', mail_kv_table(['Name' => $r['name'], 'Phone' => $r['phone'], 'Message' => $r['message']]));
    if ($owner !== '' && !smtp_send('onboarding', 'Contact Desk', [$owner], 'Contact message — ' . $r['name'], $body)) {
        throw new RuntimeException('SMTP send failed (contact)');
    }
}
