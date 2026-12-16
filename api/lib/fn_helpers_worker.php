<?php
/**
 * Worker-side handlers for each job type. Endpoints enqueue; this file does
 * the slow work (render + email) so every button answers instantly.
 */

declare(strict_types=1);

require_once __DIR__ . '/pdf_dispatch_agreement.php';

function worker_run(array $job): void
{
    $type = (string) $job['type'];
    $relatedId = (string) ($job['related_id'] ?? '');
    $recipient = (string) ($job['recipient'] ?? '');

    switch ($type) {
        case 'dispatch_agreement_email':
            worker_dispatch_agreement_email($relatedId, $recipient === 'company');
            break;
        case 'dispatch_agreement_signed_email':
            worker_dispatch_agreement_signed_email($relatedId);
            break;
        case 'insurance_email_client':
            worker_insurance_email($relatedId, false);
            break;
        case 'insurance_email_company':
            worker_insurance_email($relatedId, true);
            break;
        case 'quote_email':
            worker_quote_email($relatedId);
            break;
        case 'contact_email':
            worker_contact_email($relatedId);
            break;
        default:
            // Legacy job types (rate con / master agreement render+email) are
            // handled by the ports landing next; leave them queued.
            return;
    }
}

function worker_company(): array
{
    return (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
}

/* ── dispatch agreement ───────────────────────────────────────────────────── */

function worker_dispatch_agreement_email(string $id, bool $companyCopy): void
{
    $a = row('SELECT * FROM dispatch_agreements WHERE id = ?', [$id]);
    if (!$a) return;
    $cfg = require dirname(__DIR__, 2) . '/config.php';
    $pdfPath = rtrim($cfg['storage_root'], '/') . '/' . $a['pdf_path'];

    $signUrl = ($cfg['public_site_url'] !== '' ? $cfg['public_site_url'] : '') . '/sign/dispatch/' . rawurlencode((string) $a['sign_token']);
    $body = mail_shell('Dispatch Service Agreement', mail_kv_table([
        'Carrier' => $a['carrier_name'],
        'Selected option' => 'Option ' . $a['selected_option'],
        'Reservation fee' => $a['option' . $a['selected_option'] . '_fee'],
        'Agreement' => 'See the attached PDF (also signable online)',
    ]) . '<p style="margin-top:18px"><a href="' . htmlspecialchars($signUrl) . '" style="background:#f23621;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Review &amp; Sign</a></p>');

    $dispatchFrom = env('MAIL_FROM_DISPATCH') !== '' ? env('MAIL_FROM_DISPATCH') : ($cfg['smtp']['from_onboarding'] ?: $cfg['smtp']['user']);
    $companyCopyTo = env('DISPATCH_COPY_EMAIL') !== '' ? env('DISPATCH_COPY_EMAIL') : '';

    if ($companyCopy) {
        // Company copy — configured dispatch inbox (NOT onboarding / billing).
        if ($companyCopyTo === '') return; // configured later by the owner
        smtp_send_dispatch($dispatchFrom, 'Dispatch Desk', [$companyCopyTo], 'Dispatch Agreement — ' . $a['carrier_name'], $body);
    } else {
        smtp_send_dispatch($dispatchFrom, 'Dispatch Desk', [(string) $a['recipient_email']], 'Your Dispatch Service Agreement — ' . $a['carrier_name'], $body);
    }
}

function worker_dispatch_agreement_signed_email(string $id): void
{
    $a = row('SELECT * FROM dispatch_agreements WHERE id = ?', [$id]);
    if (!$a) return;
    $cfg = require dirname(__DIR__, 2) . '/config.php';
    $body = mail_shell('Signed Dispatch Agreement', mail_kv_table([
        'Carrier' => $a['carrier_name'],
        'Signed by' => $a['signed_name'],
        'Signed at' => $a['signed_at'],
    ]) . '<p style="margin-top:16px">The signed copy is attached and stored with the agreement record.</p>');
    $dispatchFrom = env('MAIL_FROM_DISPATCH') !== '' ? env('MAIL_FROM_DISPATCH') : ($cfg['smtp']['from_onboarding'] ?: $cfg['smtp']['user']);
    $to = array_values(array_filter([(string) $a['recipient_email'], env('DISPATCH_COPY_EMAIL')]));
    smtp_send_dispatch($dispatchFrom, 'Dispatch Desk', $to, 'Signed Dispatch Agreement — ' . $a['carrier_name'], $body);
}

function smtp_send_dispatch(string $from, string $name, array $to, string $subject, string $html): void
{
    if (!$to) return;
    $ok = smtp_send('dispatch', $name, $to, $subject, $html);
    if (!$ok) throw new RuntimeException('SMTP send failed (dispatch)');
}

/* ── insurance application ────────────────────────────────────────────────── */

function worker_insurance_email(string $id, bool $companyCopy): void
{
    $a = row('SELECT * FROM carrier_agreement_submissions WHERE id = ?', [$id]);
    if (!$a) return;
    $cfg = require dirname(__DIR__, 2) . '/config.php';

    // Owner copy shows EVERYTHING — license and truck details are always
    // visible (owner requirement), sent FROM notifications@ so it is not a
    // self-send, delivered to the onboarding inbox.
    $rows = [
        'Company' => $a['company_name'],
        'Carrier' => $a['carrier_name'],
        'MC' => $a['carrier_mc'],
        'DOT' => $a['carrier_dot'],
        'Driver license' => $a['license_number'],
        'Truck number' => $a['truck_number'],
        'Phone' => $a['phone'],
        'Email' => $a['email'],
    ];
    $body = mail_shell('Insurance Application', mail_kv_table($rows));

    if ($companyCopy) {
        $owner = env('INSURANCE_OWNER_EMAIL') !== '' ? env('INSURANCE_OWNER_EMAIL') : ($cfg['smtp']['from_onboarding'] ?: '');
        if ($owner === '') return;
        $ok = smtp_send('notifications', 'Insurance Desk', [$owner], 'Insurance Application — ' . $a['company_name'], $body);
    } else {
        $ok = smtp_send('onboarding', 'Insurance Desk', [(string) $a['email']], 'Your Insurance Application — received', $body);
    }
    if (!$ok) throw new RuntimeException('SMTP send failed (insurance)');
}

/* ── quote + contact ──────────────────────────────────────────────────────── */

function worker_quote_email(string $id): void
{
    $r = row('SELECT * FROM quote_requests WHERE id = ?', [$id]);
    if (!$r) return;
    $cfg = require dirname(__DIR__, 2) . '/config.php';
    $owner = env('QUOTE_OWNER_EMAIL') !== '' ? env('QUOTE_OWNER_EMAIL') : ($cfg['smtp']['from_onboarding'] ?: '');
    $body = mail_shell('New Quote Request', mail_kv_table([
        'Name' => $r['name'], 'Email' => $r['email'], 'Phone' => $r['phone'],
        'Service' => $r['service'], 'Message' => $r['message'],
    ]));
    if ($owner !== '' && !smtp_send('onboarding', 'Quote Desk', [$owner], 'Quote request — ' . $r['name'], $body)) {
        throw new RuntimeException('SMTP send failed (quote)');
    }
}

function worker_contact_email(string $id): void
{
    $r = row('SELECT * FROM contact_messages WHERE id = ?', [$id]);
    if (!$r) return;
    $cfg = require dirname(__DIR__, 2) . '/config.php';
    $owner = env('QUOTE_OWNER_EMAIL') !== '' ? env('QUOTE_OWNER_EMAIL') : ($cfg['smtp']['from_onboarding'] ?: '');
    $body = mail_shell('New Contact Message', mail_kv_table([
        'Name' => $r['name'], 'Phone' => $r['phone'], 'Message' => $r['message'],
    ]));
    if ($owner !== '' && !smtp_send('onboarding', 'Contact Desk', [$owner], 'Contact message — ' . $r['name'], $body)) {
        throw new RuntimeException('SMTP send failed (contact)');
    }
}
