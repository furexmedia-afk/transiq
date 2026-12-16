<?php
/**
 * Rate Confirmation PDF — US Letter, classic document layout:
 * letterhead, document bar, carrier/equipment blocks, lane + rate tables,
 * special instructions (yellow), payment options, signature lines.
 * Renders from the form payload the admin screen already sends.
 */

declare(strict_types=1);

require_once __DIR__ . '/pdf.php';

function ratecon_pdf(array $d, array $company = []): string
{
    $p = new PdfWriter();
    $p->addPage();
    $ink = '0.13 0.13 0.13';
    $muted = '0.45 0.45 0.45';
    $line = '0.75 0.75 0.75';
    $yellow = '0.992 0.945 0.769';

    $g = fn(string $k, string $def = '') => trim((string) ($d[$k] ?? $def));

    // letterhead
    $legal = $company['legal_name'] ?? $g('company_legal_name');
    $p->text(29, 756, $legal, 13, true, $ink);
    $auth = trim(($company['mc_number'] ?? $g('mc_number')) . ' · USDOT ' . ($company['usdot'] ?? ''));
    if ($auth !== '·') $p->text(29, 742, $auth, 8, false, $muted);
    $p->text(583 - $p->width('RATE CONFIRMATION', 15, true), 752, 'RATE CONFIRMATION', 15, true, $ink);
    $p->line(29, 734, 583, 734, 1.1, $ink);

    // doc bar
    $y = 720;
    $p->text(29, $y, 'PRO # ' . $g('pro_number', $g('doc_id')), 10, true, $ink);
    $p->text(230, $y, 'Date: ' . $g('date_of_lines', gmdate('Y-m-d')), 10, false, $ink);
    $p->text(400, $y, 'Generated: ' . $g('generated_at', gmdate('Y-m-d')), 10, false, $ink);

    // from / carrier blocks
    $y = 700;
    $p->rect(29, $y - 58, 268, 62, '0.96 0.96 0.96', '0.85 0.85 0.85');
    $p->rect(315, $y - 58, 268, 62, '0.96 0.96 0.96', '0.85 0.85 0.85');
    $p->text(38, $y, 'DISPATCH / FROM', 8, true, $muted);
    $p->text(38, $y - 16, $g('from_name'), 11, true, $ink);
    $p->text(38, $y - 30, $g('from_phone'), 9, false, $ink);
    $p->text(38, $y - 43, $g('from_email'), 9, false, $ink);
    $p->text(324, $y, 'CARRIER', 8, true, $muted);
    $p->text(324, $y - 16, $g('carrier_name'), 11, true, $ink);
    $p->text(324, $y - 30, 'MC: ' . $g('mc_number') . '   DOT: ' . $g('dot_number'), 9, false, $ink);
    $p->text(324, $y - 43, 'Ph: ' . $g('carrier_phone'), 9, false, $ink);

    // driver / equipment row
    $y = 626;
    $cols = [
        ['DRIVER', $g('driver_name')], ['CELL', $g('driver_cell')], ['TRUCK #', $g('truck_number')],
        ['TRAILER #', $g('trailer_number')], ['EQUIP', $g('size_type')], ['MILES', $g('miles')],
    ];
    $w = 554 / count($cols);
    foreach ($cols as $i => [$label, $val]) {
        $x = 29 + $i * $w;
        $p->text($x, $y, $label, 7.5, true, $muted);
        $p->text($x, $y - 13, $val, 9.5, true, $ink);
        if ($i > 0) $p->line($x - 6, $y + 6, $x - 6, $y - 20, 0.4, $line);
    }
    $p->line(29, $y + 12, 583, $y + 12, 0.8, $line);
    $p->line(29, $y - 24, 583, $y - 24, 0.8, $line);

    // loads / lanes
    $y = 588;
    $p->text(29, $y, 'PICKUP', 8, true, $muted);
    $p->text(29, $y - 14, $g('pickup_address'), 10, true, $ink);
    $p->text(315, $y, 'DELIVERY', 8, true, $muted);
    $p->text(315, $y - 14, $g('delivery_address'), 10, true, $ink);
    $y -= 32;
    $p->text(29, $y, 'CARGO', 8, true, $muted);
    $p->text(29, $y - 14, $g('description'), 9.5, false, $ink);
    $p->text(315, $y, 'WEIGHT / PIECES', 8, true, $muted);
    $p->text(315, $y - 14, trim($g('weight_lbs', $g('weightLbs')) . ' / ' . $g('pieces')), 9.5, false, $ink);

    // rate block
    $y = 508;
    $p->rect(29, $y - 74, 554, 82, '0.92 0.941 0.98', '0.45 0.56 0.67');
    $p->text(41, $y, 'COMPENSATION', 8, true, $muted);
    $p->text(41, $y - 20, 'Line Haul Rate', 10, false, $ink);
    $p->text(200, $y - 20, '$' . $g('line_haul_rate', $g('lineHaulRate', '0.00')), 11, true, $ink);
    $p->text(41, $y - 38, 'Total Rate', 10, false, $ink);
    $p->text(200, $y - 38, '$' . $g('total_rate', $g('totalRate', '0.00')), 12, true, $ink);
    $p->text(320, $y - 20, 'Hot Load: ' . $g('hot_load', $g('hotLoad', 'No')), 9, false, $ink);
    $p->text(320, $y - 38, 'Rate Basis: ' . ($g('contract_type') !== '' ? $g('contract_type') : 'Per Load'), 9, false, $ink);
    $p->text(41, $y - 58, '★ All rates must appear on all invoices and bills of lading for this shipment.', 8.5, true, '0.42 0.36 0.05');

    // special instructions
    $y = 418;
    $p->rect(29, $y - 86, 554, 92, $yellow, '0.35 0.35 0.35');
    $p->text(41, $y - 2, 'SPECIAL INSTRUCTIONS', 9, true, '0.42 0.36 0.05');
    $inst = $g('special_instructions', $g('specialInstructions'));
    $p->textFit(41, $y - 18, $inst !== '' ? $inst : '—', 9, 520, false);
    $p->text(41, $y - 62, 'Dispatch notes: ' . ($g('dispatch_notes', $g('dispatchNotes', '—'))), 8.5, false, $ink);

    // payment options
    $y = 312;
    $p->rect(29, $y - 60, 554, 66, '0.92 0.941 0.98', '0.45 0.56 0.67');
    $p->text(41, $y, 'PAYMENT OPTIONS', 8, true, $muted);
    $p->text(41, $y - 18, 'Quick Pay (24h): 3%     Standard (7 days): Net 7     Factoring: assign invoices to the broker as directed.', 9, false, $ink);
    $p->text(41, $y - 36, 'Carrier must submit invoice + original BOL/POD to billing. Detention after 2 free hours at $75/hr.', 8.5, false, $muted);
    $p->text(41, $y - 50, 'Claims must be filed within 9 months of delivery. This rate confirmation supersedes all prior rate discussions.', 8.5, false, $muted);

    // signatures
    $y = 216;
    $p->text(29, $y, 'CARRIER REPRESENTATIVE', 8, true, $muted);
    $p->line(29, $y - 34, 280, $y - 34, 0.9, $ink);
    $p->text(29, $y - 46, 'Signature / Date', 8, false, $muted);
    if (($d['signature_carrier'] ?? '') !== '') {
        $p->text(35, $y - 30, $g('signature_carrier'), 12, true, $ink);
    }
    $p->text(330, $y, 'BROKER REPRESENTATIVE', 8, true, $muted);
    $p->line(330, $y - 34, 583, $y - 34, 0.9, $ink);
    $p->text(330, $y - 46, 'Signature / Date', 8, false, $muted);

    // footer
    $p->line(29, 120, 583, 120, 0.6, $line);
    $p->text(29, 106, $legal . ' • Rate Confirmation • ' . $g('pro_number', $g('doc_id')), 8, false, $muted);
    $p->text(29, 94, 'Terms: 49 CFR 375/377 govern transportation. Unauthorized deductions prohibited. Venue: as stated on the bill of lading.', 7.5, false, $muted);
    $p->text(520, 106, 'Page 1 of 1', 8, false, $muted);

    return $p->finish();
}
