<?php
/**
 * /api/functions/v1/* — workflow endpoints (same JSON contracts the
 * frontend's callPublicFunction / callStaffFunction already speak).
 *
 * Implemented in this pass:
 *   dispatch-agreement-create / -send / get-dispatch-agreement / sign-dispatch-agreement
 *   insurance-agreement-submit  (company copy ALWAYS to the onboarding inbox,
 *                                sent FROM notifications@ — license + truck
 *                                details are visible in the copy)
 *   submit-quote, contact-submit
 *   public-track
 * The remaining legacy renderers (rate con PDF, master agreement PDF,
 * insurance application PDF) are ported next and will drop into these same
 * endpoints without any frontend change.
 */

declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/http.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/mailer.php';
require_once __DIR__ . '/pdf_dispatch_agreement.php';
require_once __DIR__ . '/pdf_insurance.php';
require_once __DIR__ . '/fn_workflows.php';

function fn_dispatch(array $seg): void
{
    // seg: ['functions','v1','<name>']
    $name = $seg[2] ?? '';
    $in = json_input();

    switch ($name) {
        case 'dispatch-agreement-create': fn_dispatch_create($in);
        case 'dispatch-agreement-send': fn_dispatch_send($in);
        case 'get-dispatch-agreement': fn_dispatch_get();
        case 'sign-dispatch-agreement': fn_dispatch_sign($in);
        case 'insurance-agreement-submit': fn_insurance_submit($in);
        case 'submit-quote': fn_submit_quote($in);
        case 'contact-submit': fn_contact_submit($in);
        case 'public-track': fn_public_track();
        default:
            respond(['ok' => false, 'error' => 'Function not available yet: ' . $name], 501);
    }
}

/* ── Dispatch Service Agreement ───────────────────────────────────────────── */

function fn_dispatch_doc_id(): string
{
    $n = row('SELECT COUNT(*) AS c FROM dispatch_agreements')['c'] ?? 0;
    return 'DISP-' . gmdate('Y') . '-' . str_pad((string) ((int) $n + 1), 4, '0', STR_PAD_LEFT);
}

function fn_dispatch_create(array $in): never
{
    $u = require_role('owner', 'dispatch', 'billing');
    $id = uuid4();
    q(
        'INSERT INTO dispatch_agreements
         (id, carrier_name, load_example_amount, period_label, selected_option,
          option1_description, option1_total, option1_fee,
          option2_description, option2_total, option2_fee,
          option3_description, option3_total, option3_fee,
          notes, status, recipient_email, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [
            $id,
            (string) ($in['carrier_name'] ?? ''),
            (float) ($in['load_example_amount'] ?? 0),
            (string) ($in['period_label'] ?? '4 months ≈ 120 days'),
            (string) ($in['selected_option'] ?? '3'),
            (string) ($in['option1_description'] ?? '5% per load'),
            (string) ($in['option1_total'] ?? ''),
            (string) ($in['option1_fee'] ?? ''),
            (string) ($in['option2_description'] ?? ''),
            (string) ($in['option2_total'] ?? ''),
            (string) ($in['option2_fee'] ?? ''),
            (string) ($in['option3_description'] ?? 'One-time fee'),
            (string) ($in['option3_total'] ?? ''),
            (string) ($in['option3_fee'] ?? ''),
            (string) ($in['notes'] ?? ''),
            'draft',
            (string) ($in['recipient_email'] ?? ''),
            $u['sub'],
            nowIso(),
            nowIso(),
        ]
    );
    $row = row('SELECT * FROM dispatch_agreements WHERE id = ?', [$id]);
    respond(['ok' => true, 'agreement' => $row, 'doc_id' => fn_dispatch_doc_id()]);
}

function fn_dispatch_row(string $id): array
{
    $row = row('SELECT * FROM dispatch_agreements WHERE id = ?', [$id]);
    if (!$row) respond_error('Not found.', 404);
    return $row;
}

function fn_dispatch_render(array $a, bool $signed): string
{
    $company = (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
    $load = number_format((float) $a['load_example_amount'], 2, '.', ',');
    return dispatch_agreement_pdf([
        'carrier_name' => $a['carrier_name'],
        'load_example_display' => '$' . $load,
        'period_label' => $a['period_label'],
        'option1_line1' => $a['option1_description'] . ' — calculated from load example $' . $load . '.',
        'option1_line2' => 'Reservation Fee Required: Carrier must pay ' . $a['option1_fee'] . ' to reserve his dispatcher.',
        'option2_line1' => $a['option2_description'] . ' for the service period.',
        'option2_line2' => 'Reservation Fee Required: Carrier must pay ' . $a['option2_fee'] . ' to reserve his dispatcher.',
        'option3_line1' => $a['option3_total'] . ' flat for the full service period. Reservation Fee Required: Carrier must pay ' . $a['option3_fee'] . ' to reserve his dispatcher.',
        'option3_line2' => '',
        'option1_description' => $a['option1_description'],
        'option1_total' => $a['option1_total'],
        'option1_fee' => $a['option1_fee'],
        'option2_description' => $a['option2_description'],
        'option2_total' => $a['option2_total'],
        'option2_fee' => $a['option2_fee'],
        'option3_description' => $a['option3_description'],
        'option3_total' => $a['option3_total'],
        'option3_fee' => $a['option3_fee'],
        'selected_option' => $a['selected_option'],
        'signed_name' => $signed ? $a['signed_name'] : '',
        'signed_title' => $signed ? ($a['signed_title'] ?? '') : '',
        'signed_at_display' => $signed && $a['signed_at'] ? gmdate('Y-m-d', strtotime($a['signed_at'])) : '',
        'doc_id' => fn_dispatch_doc_id(),
    ], [
        'legal_name' => $company['legal_name'] ?? '',
        'signer_title' => 'Authorized Signatory',
        'signed_at_display' => $signed ? gmdate('Y-m-d') : '',
    ]);
}

function fn_dispatch_send(array $in): never
{
    require_role('owner', 'dispatch', 'billing');
    $id = (string) ($in['id'] ?? '');
    $a = fn_dispatch_row($id);
    $to = (string) ($in['recipient_email'] ?? $a['recipient_email'] ?? '');
    if ($to === '' || !str_contains($to, '@')) respond_error('Recipient email required.', 400);

    $pdf = fn_dispatch_render($a, false);
    $cfg = require dirname(__DIR__) . '/config.php';
    $dir = rtrim($cfg['storage_root'], '/') . '/documents/dispatch-agreements';
    if (!is_dir($dir)) mkdir($dir, 0755, true);
    $path = $dir . '/' . $id . '.pdf';
    file_put_contents($path, $pdf);

    $token = bin2hex(random_bytes(32));
    q(
        'UPDATE dispatch_agreements SET status = ?, recipient_email = ?, sign_token = ?, token_expires_at = ?, pdf_path = ?, email_status = ?, updated_at = ? WHERE id = ?',
        ['sent', $to, $token, gmdate('Y-m-d H:i:s', time() + 14 * 86400), 'documents/dispatch-agreements/' . $id . '.pdf', 'queued', nowIso(), $id]
    );

    job_enqueue('dispatch_agreement_email', $id, 'dispatch_agreement', $to, [], 'dispatch-' . $id . '-client');
    job_enqueue('dispatch_agreement_email', $id, 'dispatch_agreement', 'company', [], 'dispatch-' . $id . '-company');

    respond(['ok' => true, 'sign_url' => '/sign/dispatch/' . $token, 'message' => 'Dispatch agreement queued for delivery.']);
}

function fn_dispatch_get(): never
{
    $token = (string) ($_GET['token'] ?? '');
    $a = row('SELECT * FROM dispatch_agreements WHERE sign_token = ?', [$token]);
    if (!$a || (int) strtotime((string) $a['token_expires_at']) < time()) {
        respond_error('This link is invalid or has expired.', 404);
    }
    respond([
        'ok' => true,
        'agreement' => [
            'carrier_name' => $a['carrier_name'],
            'doc_id' => fn_dispatch_doc_id(),
            'selected_option' => $a['selected_option'],
            'option1_total' => $a['option1_total'],
            'option2_total' => $a['option2_total'],
            'option3_total' => $a['option3_total'],
            'status' => $a['status'],
            'already_signed' => $a['signed_at'] !== null,
        ],
    ]);
}

function fn_dispatch_sign(array $in): never
{
    $token = (string) ($in['token'] ?? '');
    $a = row('SELECT * FROM dispatch_agreements WHERE sign_token = ?', [$token]);
    if (!$a || (int) strtotime((string) $a['token_expires_at']) < time()) {
        respond_error('This link is invalid or has expired.', 404);
    }
    if ($a['signed_at'] !== null) {
        respond(['ok' => true, 'already_signed' => true, 'signed_at' => $a['signed_at']]);
    }
    $name = trim((string) ($in['signed_name'] ?? ''));
    if (mb_strlen($name) < 2) respond_error('Please type your full name to sign.', 400);

    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    $ua = substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 512);
    q(
        'UPDATE dispatch_agreements SET status = ?, signed_name = ?, signed_title = ?, signed_at = ?, signed_ip = ?, signed_user_agent = ?, sign_token = NULL, updated_at = ? WHERE id = ?',
        ['signed', $name, (string) ($in['signed_title'] ?? ''), nowIso(), $ip, $ua, nowIso(), $a['id']]
    );
    // signed PDF is re-rendered from data with the signature block filled
    $signedRow = fn_dispatch_row((string) $a['id']);
    $pdf = fn_dispatch_render($signedRow, true);
    $cfg = require dirname(__DIR__) . '/config.php';
    $dir = rtrim($cfg['storage_root'], '/') . '/documents/dispatch-agreements';
    file_put_contents($dir . '/' . $a['id'] . '-signed.pdf', $pdf);
    q('UPDATE dispatch_agreements SET signed_pdf_path = ? WHERE id = ?', ['documents/dispatch-agreements/' . $a['id'] . '-signed.pdf', $a['id']]);

    job_enqueue('dispatch_agreement_signed_email', (string) $a['id'], 'dispatch_agreement', (string) $a['recipient_email'], [], 'dispatch-' . $a['id'] . '-signed');
    respond(['ok' => true, 'message' => 'Signed. Your countersigned copy is on its way.']);
}

/* ── Insurance application ────────────────────────────────────────────────── */

function fn_insurance_submit(array $in): never
{
    // Stored with FULL detail — license + truck information is carried
    // visibly into the company copy (owner request: never hidden).
    $id = uuid4();
    q(
        'INSERT INTO carrier_agreement_submissions
         (id, carrier_name, company_name, carrier_mc, carrier_dot, license_number, truck_number, phone, email, agreement_variant, signature, print_name, submitted_ip, created_at, executed_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [
            $id,
            (string) ($in['carrier_name'] ?? ''),
            (string) ($in['company_name'] ?? ''),
            (string) ($in['mc_number'] ?? ''),
            (string) ($in['dot_number'] ?? ''),
            (string) ($in['license_number'] ?? ''),
            (string) ($in['truck_number'] ?? ''),
            (string) ($in['phone'] ?? ''),
            (string) ($in['email'] ?? ''),
            'insurance_application',
            (string) ($in['signature'] ?? ''),
            (string) ($in['print_name'] ?? ''),
            $_SERVER['REMOTE_ADDR'] ?? '',
            nowIso(),
            nowIso(),
        ]
    );
    $company = (array) (row('SELECT * FROM company_profile LIMIT 1') ?? []);
    $rowI = (array) row('SELECT * FROM carrier_agreement_submissions WHERE id = ?', [$id]);
    $rel = fn_store('insurance', $id, insurance_pdf($rowI, $company));
    q('UPDATE carrier_agreement_submissions SET pdf_path = ?, pdf_filename = ? WHERE id = ?', [$rel, 'InsuranceApplication-' . $id . '.pdf', $id]);
    $cfg = require dirname(__DIR__) . '/config.php';
    $ownerCopy = env('INSURANCE_OWNER_EMAIL') !== '' ? env('INSURANCE_OWNER_EMAIL') : ($cfg['smtp']['from_onboarding'] ?: '');

    job_enqueue('insurance_email_client', $id, 'insurance_application', (string) ($in['email'] ?? ''), [], 'insurance-' . $id . '-client');
    job_enqueue('insurance_email_company', $id, 'insurance_application', $ownerCopy, [], 'insurance-' . $id . '-company');

    respond(['ok' => true, 'message' => 'Application received. A copy is on its way to your inbox.']);
}

/* ── Quote + contact ──────────────────────────────────────────────────────── */

function fn_submit_quote(array $in): never
{
    if (!empty($in['website'])) respond(['ok' => true]); // honeypot: silently drop
    $id = uuid4();
    q(
        'INSERT INTO quote_requests (id, name, email, phone, service, message, status, source, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)',
        [
            $id,
            (string) ($in['name'] ?? ''),
            (string) ($in['email'] ?? ''),
            (string) ($in['phone'] ?? ''),
            (string) ($in['service'] ?? 'General'),
            (string) ($in['message'] ?? ''),
            'new',
            (string) ($in['site'] ?? ''),
            nowIso(),
            nowIso(),
        ]
    );
    job_enqueue('quote_email', $id, 'quote_request', env('QUOTE_OWNER_EMAIL'), [], 'quote-' . $id);
    respond(['ok' => true]);
}

function fn_contact_submit(array $in): never
{
    if (!empty($in['website'])) respond(['ok' => true]);
    $id = uuid4();
    q(
        'INSERT INTO contact_messages (id, name, phone, message, status, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?)',
        [$id, (string) ($in['name'] ?? ''), (string) ($in['phone'] ?? ''), (string) ($in['message'] ?? ''), 'new', nowIso(), nowIso()]
    );
    job_enqueue('contact_email', $id, 'contact_message', env('QUOTE_OWNER_EMAIL'), [], 'contact-' . $id);
    respond(['ok' => true]);
}

/* ── Public tracking ──────────────────────────────────────────────────────── */

function fn_public_track(): never
{
    $id = trim((string) ($_GET['id'] ?? ''));
    if (mb_strlen($id) < 3) respond_error('Enter a valid tracking or PRO number.', 400);

    $load = row(
        'SELECT * FROM loads WHERE UPPER(tracking_id) = ? OR (pro_number IS NOT NULL AND UPPER(pro_number) = ?) LIMIT 1',
        [strtoupper($id), strtoupper($id)]
    );
    if (!$load) {
        $alias = row('SELECT load_id FROM load_pro_aliases WHERE UPPER(alias) = ? LIMIT 1', [strtoupper($id)]);
        if ($alias) $load = row('SELECT * FROM loads WHERE id = ?', [$alias['load_id']]);
    }
    if (!$load) {
        $alias = row('SELECT load_id FROM tracking_id_aliases WHERE UPPER(old_tracking_id) = ? LIMIT 1', [strtoupper($id)]);
        if ($alias) $load = row('SELECT * FROM loads WHERE id = ?', [$alias['load_id']]);
    }
    if (!$load) respond(['error' => 'not_found'], 404);

    $carrier = row('SELECT legal_name, dot_number FROM carriers WHERE id = ?', [$load['carrier_id']]);
    $equipment = row('SELECT truck_number, equipment_type FROM equipment WHERE id = ?', [$load['equipment_id']]);
    $stops = rows('SELECT leg, stop_order, stop_type, address, city, state, zip, appointment_start, appointment_end, mileage FROM load_stops WHERE load_id = ? ORDER BY leg, stop_order', [$load['id']]);
    $events = rows('SELECT event_type, status, location_text, occurred_at FROM tracking_events WHERE load_id = ? AND is_public = 1 ORDER BY occurred_at', [$load['id']]);

    respond([
        'tracking' => [
            'tracking_id' => $load['tracking_id'],
            'status' => $load['status'],
            'start_date' => $load['start_date'],
            'equipment_type' => $equipment['equipment_type'] ?? null,
            'bol_on_file' => (bool) row('SELECT id FROM documents WHERE load_id = ? AND doc_type = \'bol\' LIMIT 1', [$load['id']]),
            'carrier_name' => $carrier['legal_name'] ?? null,
            'dot_number' => $carrier['dot_number'] ?? $load['dot_number'],
            'truck_number' => $equipment['truck_number'] ?? null,
            'cargo_description' => $load['cargo_description'],
            'stops' => $stops,
            'events' => $events,
        ],
    ]);
}
