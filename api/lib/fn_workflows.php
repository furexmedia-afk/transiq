<?php
/**
 * Rate con + carrier agreement workflow endpoints (same JSON contracts the
 * frontend speaks). Routing per owner:
 *   rate con    : FROM billing@    — client copy + company copy TO billing@
 *   agreements  : FROM onboarding@ — client copy + company copy TO onboarding@
 */

declare(strict_types=1);

require_once __DIR__ . '/pdf_ratecon.php';
require_once __DIR__ . '/pdf_agreement.php';

function fn_storage_dir(string $sub): string
{
    $cfg = require dirname(__DIR__) . '/config.php';
    $dir = rtrim($cfg['storage_root'], '/') . '/documents/' . $sub;
    if (!is_dir($dir)) mkdir($dir, 0755, true);
    return $dir;
}

function fn_store(string $sub, string $id, string $pdf, string $suffix = ''): string
{
    $cfg = require dirname(__DIR__) . '/config.php';
    $rel = 'documents/' . $sub . '/' . $id . $suffix . '.pdf';
    file_put_contents(rtrim($cfg['storage_root'], '/') . '/' . $rel, $pdf);
    return $rel;
}

/* ── rate confirmation ────────────────────────────────────────────────────── */

function fn_generate_ratecon(array $in): void
{
    require_role('owner', 'dispatch', 'billing');
    $rid = (string) ($in['ratecon_id'] ?? '');
    $company = (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
    if ($rid !== '') {
        $r = row('SELECT * FROM ratecons WHERE id = ?', [$rid]);
        if (!$r) respond_error('Rate confirmation not found.', 404);
        $payload = json_decode((string) ($r['render_payload'] ?? '{}'), true) ?: (array) $r;
        $payload['doc_id'] = $r['doc_id'];
        $payload['pro_number'] = $r['pro_number'] ?? ($payload['pro_number'] ?? '');
    } else {
        $payload = $in;
        $rid = uuid4();
        $docId = 'RC-' . gmdate('Y') . '-' . str_pad((string) (1 + (int) (row('SELECT COUNT(*) AS c FROM ratecons')['c'] ?? 0)), 4, '0', STR_PAD_LEFT);
        q('INSERT INTO ratecons (id, load_id, carrier_id, pro_number, status, doc_id, render_payload, pdf_status, recipient_email, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
            [$rid, $payload['load_id'] ?? null, $payload['carrier_id'] ?? null, $payload['pro_number'] ?? null, 'draft',
             $docId, json_encode($payload), 'pending', $payload['recipient_email'] ?? null,
             current_user()['sub'] ?? null, nowIso(), nowIso()]);
        $payload['doc_id'] = $docId;
    }
    $pdf = ratecon_pdf($payload, $company);
    $rel = fn_store('ratecons', $rid, $pdf);
    $token = bin2hex(random_bytes(32));
    q('UPDATE ratecons SET pdf_path = ?, sign_token = ?, token_expires_at = ?, pdf_status = ?, updated_at = ? WHERE id = ?',
        [$rel, $token, gmdate('Y-m-d H:i:s', time() + 10 * 86400), 'ready', nowIso(), $rid]);
    job_enqueue('ratecon_email_client', $rid, 'ratecon', (string) ($payload['recipient_email'] ?? ''), [], 'rc-' . $rid . '-client');
    job_enqueue('ratecon_email_company', $rid, 'ratecon', 'billing', [], 'rc-' . $rid . '-company');
    respond(['ok' => true, 'status' => 'ready', 'path' => $rel, 'ratecon_id' => $rid, 'sign_url' => '/sign/ratecon/' . $token]);
}

function fn_send_ratecon(array $in): void
{
    require_role('owner', 'dispatch', 'billing');
    $rid = (string) ($in['ratecon_id'] ?? '');
    $r = row('SELECT * FROM ratecons WHERE id = ?', [$rid]);
    if (!$r) respond_error('Rate confirmation not found.', 404);
    if (($r['pdf_path'] ?? '') === '') {
        fn_generate_ratecon(['ratecon_id' => $rid]);
        return;
    }
    job_enqueue('ratecon_email_client', $rid, 'ratecon', (string) ($r['recipient_email'] ?? ($in['recipient'] ?? '')), [], 'rc-' . $rid . '-client-' . time());
    job_enqueue('ratecon_email_company', $rid, 'ratecon', 'billing', [], 'rc-' . $rid . '-company-' . time());
    respond(['ok' => true, 'status' => 'sent', 'recipient' => $r['recipient_email'] ?? null, 'sending' => true]);
}

function fn_get_ratecon_by_token(): void
{
    $token = (string) ($_GET['token'] ?? '');
    $r = row('SELECT * FROM ratecons WHERE sign_token = ?', [$token]);
    if (!$r || (int) strtotime((string) $r['token_expires_at']) < time()) respond_error('This link is invalid or has expired.', 404);
    if (($_GET['action'] ?? '') === 'download') {
        $cfg = require dirname(__DIR__) . '/config.php';
        $file = rtrim($cfg['storage_root'], '/') . '/' . $r['pdf_path'];
        if (!is_file($file)) respond_error('Document missing.', 404);
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="RateConfirmation-' . preg_replace('/[^A-Za-z0-9-]/', '', (string) $r['pro_number']) . '.pdf"');
        readfile($file);
        exit;
    }
    $payload = json_decode((string) ($r['render_payload'] ?? '{}'), true) ?: [];
    respond(['ok' => true, 'ratecon' => array_merge($payload, [
        'doc_id' => $r['doc_id'], 'pro_number' => $r['pro_number'], 'status' => $r['status'],
        'already_signed' => $r['signed_at'] !== null,
    ])]);
}

function fn_sign_ratecon(array $in): void
{
    $token = (string) ($in['token'] ?? '');
    $r = row('SELECT * FROM ratecons WHERE sign_token = ?', [$token]);
    if (!$r || (int) strtotime((string) $r['token_expires_at']) < time()) respond_error('This link is invalid or has expired.', 404);
    if ($r['signed_at'] !== null) respond(['ok' => true, 'already_signed' => true, 'signed_at' => $r['signed_at']]);
    $name = trim((string) ($in['signed_name'] ?? ($in['signature_carrier'] ?? '')));
    if (mb_strlen($name) < 2) respond_error('Please type your full name to sign.', 400);
    $cfg = require dirname(__DIR__) . '/config.php';
    $unsigned = rtrim($cfg['storage_root'], '/') . '/' . $r['pdf_path'];
    $sha = is_file($unsigned) ? hash_file('sha256', $unsigned) : '';
    q('UPDATE ratecons SET status = ?, signed_at = ?, signer_name = ?, signed_title = ?, signer_ip = ?, signer_user_agent = ?, signed_sha256 = ?, sign_token = NULL, updated_at = ? WHERE id = ?',
        ['signed', nowIso(), $name, (string) ($in['signed_title'] ?? ''), $_SERVER['REMOTE_ADDR'] ?? '',
         substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 512), $sha, nowIso(), $r['id']]);
    $payload = json_decode((string) ($r['render_payload'] ?? '{}'), true) ?: [];
    $payload['signature_carrier'] = $name;
    $company = (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
    $rel = fn_store('ratecons', (string) $r['id'], ratecon_pdf($payload, $company), '-signed');
    q('UPDATE ratecons SET signed_pdf_path = ?, signed_pdf_status = ? WHERE id = ?', [$rel, 'ready', $r['id']]);
    job_enqueue('ratecon_signed_email', (string) $r['id'], 'ratecon', (string) $r['recipient_email'], [], 'rc-' . $r['id'] . '-signed');
    respond(['ok' => true, 'message' => 'Signed. Your signed copy is on its way.']);
}

/* ── carrier master agreement (both variants) ─────────────────────────────── */

function fn_carrier_agreement_submit(): void
{
    $in = json_decode(file_get_contents('php://input') ?: '', true) ?: [];
    if (isset($_POST['carrier-name'])) {
        $in = [
            'carrier_name' => $_POST['carrier-name'] ?? '', 'company_name' => $_POST['company-name'] ?? '',
            'carrier_mc' => $_POST['carrier_mc'] ?? '', 'carrier_dot' => $_POST['carrier_usdot'] ?? '',
            'license_number' => $_POST['driving_license_number'] ?? '', 'truck_number' => $_POST['truck_num'] ?? '',
            'phone' => $_POST['carrier-phone'] ?? '', 'email' => $_POST['carrier-email'] ?? '',
            'signature' => $_POST['signature'] ?? '', 'print_name' => $_POST['signature-name'] ?? '',
            'agreement_variant' => $_POST['agreement_variant'] ?? 'standard',
        ];
    }
    $id = uuid4();
    q('INSERT INTO carrier_agreement_submissions
       (id, carrier_name, company_name, carrier_mc, carrier_dot, license_number, truck_number, phone, email, payment_method, signature, print_name, agreement_variant, submitted_ip, created_at, executed_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [$id, (string) ($in['carrier_name'] ?? ''), (string) ($in['company_name'] ?? ''), (string) ($in['carrier_mc'] ?? ''),
         (string) ($in['carrier_dot'] ?? ''), (string) ($in['license_number'] ?? ''), (string) ($in['truck_number'] ?? ''),
         (string) ($in['phone'] ?? ''), (string) ($in['email'] ?? ''), (string) ($in['payment_method'] ?? ''),
         (string) ($in['signature'] ?? ''), (string) ($in['print_name'] ?? ''),
         (string) ($in['agreement_variant'] ?? 'standard'), $_SERVER['REMOTE_ADDR'] ?? '', nowIso(), nowIso()]);
    $company = (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
    $rowA = (array) row('SELECT * FROM carrier_agreement_submissions WHERE id = ?', [$id]);
    $rel = fn_store('agreements', $id, agreement_pdf($rowA, $company));
    q('UPDATE carrier_agreement_submissions SET pdf_path = ?, pdf_filename = ?, email_status = ? WHERE id = ?',
        [$rel, 'CarrierAgreement-' . $id . '.pdf', 'queued', $id]);
    job_enqueue('agreement_email_client', $id, 'agreement', (string) ($in['email'] ?? ''), [], 'agr-' . $id . '-client');
    job_enqueue('agreement_email_company', $id, 'agreement', 'onboarding', [], 'agr-' . $id . '-company');
    respond(['ok' => true, 'message' => 'Agreement submitted. Copies are on their way to both parties.']);
}

function fn_render_agreement(array $in): void
{
    require_role('owner', 'dispatch', 'billing');
    $id = (string) ($in['agreement_id'] ?? '');
    $a = row('SELECT * FROM agreements WHERE id = ?', [$id]);
    if (!$a) respond_error('Agreement not found.', 404);
    $company = (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
    $rel = fn_store('agreements', $id, agreement_pdf($a, $company));
    q('UPDATE agreements SET pdf_path = ?, updated_at = ? WHERE id = ?', [$rel, nowIso(), $id]);
    respond(['ok' => true, 'path' => $rel]);
}

function fn_send_agreement(array $in): void
{
    require_role('owner', 'dispatch', 'billing');
    $id = (string) ($in['agreement_id'] ?? '');
    $a = row('SELECT * FROM agreements WHERE id = ?', [$id]);
    if (!$a) respond_error('Agreement not found.', 404);
    if (($a['pdf_path'] ?? '') === '') fn_render_agreement(['agreement_id' => $id]);
    $token = bin2hex(random_bytes(32));
    q('UPDATE agreements SET sign_token = ?, token_expires_at = ?, status = ?, updated_at = ? WHERE id = ?',
        [$token, gmdate('Y-m-d H:i:s', time() + 14 * 86400), 'sent', nowIso(), $id]);
    job_enqueue('agreement_email_client', $id, 'agreement', (string) ($a['email'] ?? ($in['recipient'] ?? '')), [], 'agr-' . $id . '-send');
    job_enqueue('agreement_email_company', $id, 'agreement', 'onboarding', [], 'agr-' . $id . '-send-co');
    respond(['ok' => true, 'sign_url' => '/sign/agreement/' . $token]);
}

function fn_get_agreement_by_token(): void
{
    $token = (string) ($_GET['token'] ?? '');
    $a = row('SELECT * FROM agreements WHERE sign_token = ?', [$token]);
    if (!$a || (int) strtotime((string) $a['token_expires_at']) < time()) respond_error('This link is invalid or has expired.', 404);
    respond(['ok' => true, 'agreement' => [
        'agreement_id' => $a['id'], 'html' => '', 'carrier_name' => $a['carrier_name'] ?? '',
        'template_name' => $a['template_name'] ?? 'Carrier Master Agreement',
        'already_signed' => $a['signed_at'] !== null,
    ]]);
}

function fn_sign_agreement(array $in): void
{
    $token = (string) ($in['token'] ?? '');
    $a = row('SELECT * FROM agreements WHERE sign_token = ?', [$token]);
    if (!$a || (int) strtotime((string) $a['token_expires_at']) < time()) respond_error('This link is invalid or has expired.', 404);
    if ($a['signed_at'] !== null) respond(['ok' => true, 'already_signed' => true, 'signed_at' => $a['signed_at']]);
    $name = trim((string) ($in['signed_name'] ?? ($in['signature_name'] ?? '')));
    if (mb_strlen($name) < 2) respond_error('Please type your full name to sign.', 400);
    $cfg = require dirname(__DIR__) . '/config.php';
    $unsigned = rtrim($cfg['storage_root'], '/') . '/' . $a['pdf_path'];
    $sha = is_file($unsigned) ? hash_file('sha256', $unsigned) : '';
    q('UPDATE agreements SET status = ?, signed_name = ?, signed_title = ?, signed_at = ?, signed_ip = ?, signed_user_agent = ?, signed_sha256 = ?, sign_token = NULL, updated_at = ? WHERE id = ?',
        ['signed', $name, (string) ($in['signed_title'] ?? ''), nowIso(), $_SERVER['REMOTE_ADDR'] ?? '',
         substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 512), $sha, nowIso(), $a['id']]);
    $company = (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
    $signed = (array) row('SELECT * FROM agreements WHERE id = ?', [$a['id']]);
    $rel = fn_store('agreements', (string) $a['id'], agreement_pdf($signed, $company, [
        'agreement_id' => (string) $a['id'], 'carrier' => (string) ($a['carrier_name'] ?? ''),
        'signed_name' => $name, 'signed_title' => (string) ($in['signed_title'] ?? ''),
        'signed_at' => nowIso(), 'signed_ip' => $_SERVER['REMOTE_ADDR'] ?? '', 'sha256' => $sha,
    ]), '-signed');
    q('UPDATE agreements SET signed_pdf_path = ?, updated_at = ? WHERE id = ?', [$rel, nowIso(), $a['id']]);
    job_enqueue('agreement_signed_email', (string) $a['id'], 'agreement', (string) ($a['email'] ?? ''), [], 'agr-' . $a['id'] . '-signed');
    respond(['ok' => true, 'message' => 'Agreement signed. Your executed copy is on its way.']);
}
