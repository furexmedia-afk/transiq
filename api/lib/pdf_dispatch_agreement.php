<?php
/**
 * Dispatch Service Agreement — faithful rebuild of the supplied reference
 * ("Dispatch Service Agreement – Fee Options", one page, US Letter).
 *
 * Layout mirrors the reference coordinates (extracted from the original PDF);
 * signature blocks are ADDED at the bottom per the owner's spec:
 *   client signature on the LEFT, company signature on the RIGHT.
 *
 * Renders from stored data, so a signed copy is the same document with the
 * signature block filled — the workflow matches the RateCon pattern
 * (staff fills -> client signs by token -> both sides get the PDF by email).
 */

declare(strict_types=1);

require_once __DIR__ . '/pdf.php';

function dispatch_agreement_pdf(array $d, ?array $company = null): string
{
    $p = new PdfWriter();
    $p->addPage();

    $ink = '0.13 0.13 0.13';
    $muted = '0.45 0.45 0.45';
    $red = '0.95 0.21 0.13';

    // ── title + carrier (reference: 18pt centered title, 13pt carrier) ────
    $title = 'Dispatch Service Agreement – Fee Options';
    $p->text(612 / 2 - $p->width($title, 18, true) / 2, 748, $title, 18, true, $ink);
    $p->text(46, 722, 'Carrier: ' . ($d['carrier_name'] ?? ''), 13, true, $ink);

    // ── load example line ─────────────────────────────────────────────────
    $p->text(46, 707, 'Load Example Used for Calculations:', 10, false, $ink);
    $p->text(212, 707, '= ' . ($d['load_example_display'] ?? '$0'), 10, false, $ink);

    $p->text(46, 659, $d['period_label'] ?? '4 months ≈ 120 days', 12, true, $ink);

    // ── Option 1 ──────────────────────────────────────────────────────────
    $p->text(43, 628, 'Option 1 – Percentage per Load', 12, true, $ink);
    $p->text(43, 613, $d['option1_line1'] ?? '', 10, false, $ink);
    $p->text(43, 601, $d['option1_line2'] ?? '', 10, false, $ink);

    // ── Option 2 ──────────────────────────────────────────────────────────
    $p->text(45, 551, 'Option 2 – Weekly Flat Rate', 12, true, $ink);
    $p->text(45, 534, $d['option2_line1'] ?? '', 10, false, $ink);
    $p->text(45, 522, $d['option2_line2'] ?? '', 10, false, $ink);

    // ── Option 3 (boxed, like the reference's recommended card) ───────────
    $p->rect(36, 424, 540, 66, '0.955 0.945 0.925', '0.82 0.80 0.76');
    $p->text(46, 469, 'Option 3 – One-Time Fee for 4 Month (Recommended)', 12, true, $ink);
    $p->text(46, 449, $d['option3_line1'] ?? '', 10, false, $ink);
    $p->text(46, 437, $d['option3_line2'] ?? '', 10, false, $ink);

    // ── comparison table (column x positions from the reference) ─────────
    $p->line(22, 405, 566, 405, 0.8, $muted);
    $p->text(22, 395, 'Option', 10, true, $ink);
    $p->text(74, 395, 'Description', 10, true, $ink);
    $p->text(352, 395, 'Total for 120 Days', 10, true, $ink);
    $p->text(482, 395, 'Reservation Fee', 10, true, $ink);
    $p->line(22, 388, 566, 388, 0.6, $muted);

    $rows = [
        ['1', $d['option1_description'] ?? '5% per load', $d['option1_total'] ?? '', $d['option1_fee'] ?? ''],
        ['2', $d['option2_description'] ?? '', $d['option2_total'] ?? '', $d['option2_fee'] ?? ''],
        ['3', $d['option3_description'] ?? 'One-time fee', $d['option3_total'] ?? '', $d['option3_fee'] ?? ''],
    ];
    $y = 372;
    foreach ($rows as $r) {
        $selected = ($d['selected_option'] ?? '') === $r[0];
        if ($selected) {
            $p->rect(18, $y - 5, 552, 15, '0.98 0.92 0.90', null);
        }
        $p->text(22, $y, $r[0], 10, $selected, $ink);
        $p->text(74, $y, $r[1], 10, $selected, $ink);
        $p->text(352, $y, $r[2], 10, $selected, $ink);
        $p->text(482, $y, $r[3], 10, $selected, $ink);
        $p->line(22, $y - 8, 566, $y - 8, 0.4, '0.8 0.8 0.8');
        $y -= 17;
    }

    $p->text(17, 304, 'Select exactly one option above. Reservation fee must be paid immediately to secure dispatcher assignment.', 10, false, $ink);

    // ── signature blocks (owner spec: client LEFT, company RIGHT) ─────────
    $p->line(46, 200, 286, 200, 0.9, $ink);
    $p->text(46, 186, 'Client Signature', 10, true, $ink);
    $p->text(46, 172, 'Name: ' . ($d['signed_name'] ?? ''), 9, false, $muted);
    $p->text(46, 160, 'Title: ' . ($d['signed_title'] ?? ''), 9, false, $muted);
    $p->text(46, 148, 'Date: ' . ($d['signed_at_display'] ?? ''), 9, false, $muted);

    $p->line(326, 200, 566, 200, 0.9, $ink);
    $p->text(326, 186, 'Company Signature', 10, true, $ink);
    $p->text(326, 172, 'Name: ' . ($company['signer_name'] ?? ''), 9, false, $muted);
    $p->text(326, 160, 'Title: ' . ($company['signer_title'] ?? 'Authorized Signatory'), 9, false, $muted);
    $p->text(326, 148, 'Date: ' . ($company['signed_at_display'] ?? ''), 9, false, $muted);

    // signature images (drawn above the lines when present)
    if (!empty($d['signature_png'])) {
        $p->image(52, 206, 180, $d['signature_png']);
    }
    if (!empty($company['signature_png'])) {
        $p->image(332, 206, 180, $company['signature_png']);
    }

    // ── footer chrome ─────────────────────────────────────────────────────
    $p->line(46, 110, 566, 110, 0.6, '0.8 0.8 0.8');
    $docId = $d['doc_id'] ?? '';
    $p->text(46, 96, ($company['legal_name'] ?? '') . ' • Dispatch Service Agreement • ' . $docId, 8, false, $muted);
    $p->text(500, 96, 'Page 1 of 1', 8, false, $muted);
    if (!empty($d['signed_at_display'])) {
        $p->text(46, 84, 'Digitally signed by ' . ($d['signed_name'] ?? '') . ' on ' . $d['signed_at_display'], 8, false, $muted);
    }

    return $p->finish();
}
