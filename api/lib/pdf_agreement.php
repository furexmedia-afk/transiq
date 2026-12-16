<?php
/**
 * Carrier Master Agreement PDF.
 *
 * Pages: 1–2  agreement content (from the stored template text, sections flow)
 *         3   execution page — signature blocks (client left, company right)
 *         4   FMCSA Certificate of Motor Carrier Authority (the approved
 *             light ditto layout, company details + SERVICE DATE 10/31/2008)
 *         5   (signed only) signing certificate: who/when/where + SHA-256
 *
 * Renders from stored data so the signed copy = same document, signature
 * blocks filled + certificate page appended.
 */

declare(strict_types=1);

require_once __DIR__ . '/pdf.php';

/** Resolve certificate images in the deployed layout (web root /images/)
 *  and the development layout (public/images/). */
function cert_asset_bytes(string $name): string
{
    foreach ([
        dirname(__DIR__, 2) . '/images/' . $name,        // public_html/images (deployed)
        dirname(__DIR__, 2) . '/public/images/' . $name, // dev checkout
        dirname(__DIR__, 3) . '/public/images/' . $name,
    ] as $path) {
        if (is_file($path)) return (string) file_get_contents($path);
    }
    return '';
}

function agreement_certificate_page(PdfWriter $p, array $company): void
{
    $ink = '0.13 0.13 0.13';
    $muted = '0.45 0.45 0.45';
    // outer panel (light document style, per the approved screenshot)
    $p->rect(24, 32, 564, 728, '0.965 0.96 0.95', '0.82 0.82 0.80');
    // header row
    $p->rect(44, 686, 56, 56, '1 1 1', '0.85 0.85 0.85');
    $seal = cert_asset_bytes('dot-seal.png');
    if ($seal !== '') {
        $p->image(50, 692, 44, $seal);
    }
    $p->text(112, 722, 'U.S. Department of Transportation', 13, true, $ink);
    $p->text(112, 704, 'FEDERAL MOTOR CARRIER SAFETY ADMINISTRATION', 9, false, $muted);
    $p->text(398, 722, 'SERVICE DATE: 10/31/2008', 10, true, $ink);
    $p->text(398, 704, '1200 New Jersey Ave., S.E., Washington, DC 20590', 8, false, $muted);
    $p->line(44, 668, 568, 668, 0.7, '0.82 0.82 0.80');

    // certificate box
    $p->rect(44, 540, 524, 108, '1 1 1', '0.85 0.85 0.85');
    $label = 'CERTIFICATE OF MOTOR CARRIER AUTHORITY';
    $p->text(306 - $p->width($label, 9, true) / 2, 624, $label, 9, true, $muted);
    $mc = $company['mc_number'] ?? '';
    $usdot = $company['usdot'] ?? '';
    $main = $mc . ' • U.S. DOT No. ' . $usdot;
    $p->text(306 - $p->width($main, 15, true) / 2, 594, $main, 15, true, $ink);
    $co = ($company['legal_name'] ?? '') . ' • ' . strtoupper((string) ($company['address'] ?? ''));
    $p->text(306 - $p->width($co, 9, false) / 2, 570, $co, 9, false, $muted);

    // license paragraph
    $para = 'This License is evidence of the applicant\'s authority to engage in operations, in interstate or foreign commerce, as a broker, arranging for transportation of freight (except household goods) by Motor Vehicle. This authority remains effective subject to continuous public protection filings (49 CFR 387) and process agent designations (49 CFR 366).';
    $p->textFit(44, 508, $para, 10, 524, false);
    $p->textFit(44, 488, '', 10, 524);
    $p->line(44, 468, 568, 468, 0.7, '0.82 0.82 0.80');

    // signature row
    $sig = cert_asset_bytes('chief-signature.png');
    if ($sig !== '') {
        $p->image(52, 388, 110, $sig);
    }
    $p->text(44, 366, 'Jeffrey L. Secrist, Chief', 10, true, $ink);
    $p->text(44, 350, 'Information Technology Operations Division', 8, false, $muted);
    $p->text(420, 366, 'Verified Broker Representative', 10, true, $ink);
    $p->text(420, 350, ($company['legal_name'] ?? '') . ' • December 16, 2026', 8, false, $muted);
}

function agreement_signing_certificate(PdfWriter $p, array $meta): void
{
    $ink = '0.13 0.13 0.13';
    $muted = '0.45 0.45 0.45';
    $p->text(46, 742, 'SIGNING CERTIFICATE', 14, true, $ink);
    $p->line(46, 732, 566, 732, 1, $ink);
    $rows = [
        'Agreement' => $meta['agreement_id'] ?? '',
        'Carrier' => $meta['carrier'] ?? '',
        'Signed by' => $meta['signed_name'] ?? '',
        'Title' => $meta['signed_title'] ?? '',
        'Signed at (UTC)' => $meta['signed_at'] ?? '',
        'Network address' => $meta['signed_ip'] ?? '',
        'SHA-256 of the unsigned document' => $meta['sha256'] ?? '',
    ];
    $y = 700;
    foreach ($rows as $k => $v) {
        $p->text(46, $y, $k, 10, true, $ink);
        $p->text(260, $y, (string) $v, 9, false, $muted);
        $y -= 22;
    }
    $p->text(46, $y - 10, 'This certificate is generated automatically when the agreement is electronically signed.', 8.5, false, $muted);
}

function agreement_pdf(array $a, array $company, array $signing = []): string
{
    $p = new PdfWriter();
    $ink = '0.13 0.13 0.13';
    $muted = '0.45 0.45 0.45';
    $legal = $company['legal_name'] ?? 'KH LOGISTICS LLC';
    $carrier = (string) ($a['carrier_name'] ?? ($a['company_name'] ?? ''));
    $variant = (string) ($a['agreement_variant'] ?? 'standard');
    $deposit = $variant === 'v2' ? '$1,000' : '$500';

    // ── page 1 ────────────────────────────────────────────────────────────
    $p->addPage();
    $p->text(46, 748, $legal, 13, true, $ink);
    $p->text(566 - $p->width('CARRIER MASTER AGREEMENT', 13, true), 748, 'CARRIER MASTER AGREEMENT', 13, true, $ink);
    $p->line(46, 738, 566, 738, 1, $ink);

    $y = 710;
    $p->text(46, $y, 'This Carrier Master Agreement ("Agreement") is entered into by and between:', 10, false, $ink);
    $y -= 26;
    $p->text(46, $y, $legal . ' ("Broker")', 10, true, $ink);
    $y -= 16;
    $p->text(46, $y, ($company['address'] ?? '') . '  •  ' . ($company['email'] ?? ''), 9, false, $muted);
    $y -= 22;
    $p->text(46, $y, 'and', 10, false, $ink);
    $y -= 20;
    $p->text(46, $y, $carrier . ' ("Carrier")', 10, true, $ink);
    $y -= 16;
    $p->text(46, $y, 'MC: ' . ($a['carrier_mc'] ?? '') . '  •  DOT: ' . ($a['carrier_dot'] ?? '') . '  •  License: ' . ($a['license_number'] ?? '') . '  •  Truck: ' . ($a['truck_number'] ?? ''), 9, false, $muted);

    $sections = [
        ['1. Services', 'Carrier shall provide motor carrier transportation services as an independent contractor. Carrier maintains exclusive control over the manner and means of performing transportation, including the selection of drivers and equipment.'],
        ['2. Compensation', 'Broker shall pay Carrier the agreed rate per load as stated on each Rate Confirmation. Reservation fee for the selected dispatch tier: ' . $deposit . '. All invoices must reference the PRO number and be accompanied by the signed bill of lading and proof of delivery.'],
        ['3. Operating Authority', 'Carrier warrants that it holds valid operating authority, cargo liability insurance of not less than $100,000, and auto liability of not less than $1,000,000, and that all filings (BOC-3, UCR, MCS-150) are current. Copies shall be furnished to Broker upon request.'],
        ['4. Independent Contractor', 'Nothing herein creates an employment, partnership, or joint venture relationship. Carrier is solely responsible for its drivers, equipment, fuel, tolls, taxes, and permits.'],
        ['5. Cargo Claims & Liability', 'Carrier assumes liability for cargo from pickup to delivery. Claims must be filed within nine (9) months of delivery. Carrier shall not subcontract loads without prior written consent.'],
        ['6. Insurance', 'Carrier shall maintain the insurance limits above and name Broker as additional insured where required. Certificates must be delivered before the first load and upon every renewal.'],
        ['7. Term & Termination', 'This Agreement is effective on the service date stated on the authority certificate and remains in force until terminated by either party with seven (7) days written notice. Outstanding obligations survive termination.'],
        ['8. Governing Law', 'This Agreement is governed by the laws of the State of ' . (($company['state'] ?? 'Utah')) . '. Electronic signatures and counterparts are binding.'],
    ];
    foreach ($sections as [$h, $b]) {
        $y -= 34;
        $p->text(46, $y, $h, 10.5, true, $ink);
        $y -= 6;
        $words = explode(' ', $b);
        $lineBuf = '';
        foreach ($words as $w) {
            if ($p->width($lineBuf . ' ' . $w, 9.5) > 512) {
                $y -= 14;
                $p->text(46, $y, $lineBuf, 9.5, false, $ink);
                $lineBuf = $w;
            } else {
                $lineBuf = $lineBuf === '' ? $w : $lineBuf . ' ' . $w;
            }
        }
        if ($lineBuf !== '') {
            $y -= 14;
            $p->text(46, $y, $lineBuf, 9.5, false, $ink);
        }
        if ($y < 120) break;
    }
    $p->text(46, 60, $legal . ' • Carrier Master Agreement • ' . $carrier, 8, false, $muted);
    $p->text(520, 60, 'Page 1 of 2', 8, false, $muted);

    // ── page 2: execution ─────────────────────────────────────────────────
    $p->addPage();
    $p->text(46, 748, 'EXECUTION', 13, true, $ink);
    $p->line(46, 738, 566, 738, 1, $ink);
    $p->text(46, 710, 'By signing below, the parties agree to the terms of this Carrier Master Agreement.', 10, false, $ink);

    $p->text(46, 620, 'CARRIER', 9, true, $muted);
    $p->text(46, 600, $carrier, 11, true, $ink);
    $p->line(46, 540, 286, 540, 0.9, $ink);
    $p->text(46, 526, 'Signature', 8, false, $muted);
    $p->line(46, 470, 286, 470, 0.9, $ink);
    $p->text(46, 456, 'Printed name / Title', 8, false, $muted);
    $p->line(46, 400, 286, 400, 0.9, $ink);
    $p->text(46, 386, 'Date', 8, false, $muted);

    $p->text(326, 620, 'BROKER', 9, true, $muted);
    $p->text(326, 600, $legal, 11, true, $ink);
    $p->line(326, 540, 566, 540, 0.9, $ink);
    $p->text(326, 526, 'Signature', 8, false, $muted);
    $p->line(326, 470, 566, 470, 0.9, $ink);
    $p->text(326, 456, 'Printed name / Title', 8, false, $muted);
    $p->line(326, 400, 566, 400, 0.9, $ink);
    $p->text(326, 386, 'Date', 8, false, $muted);

    if (($a['signed_name'] ?? '') !== '') {
        $p->text(52, 548, (string) $a['signed_name'], 13, true, $ink);
        $p->text(52, 478, (string) ($a['signed_title'] ?? ''), 10, false, $ink);
        $p->text(52, 408, gmdate('Y-m-d', strtotime((string) ($a['signed_at'] ?? 'now'))), 10, false, $ink);
    }
    $p->text(46, 60, $legal . ' • Carrier Master Agreement • ' . $carrier, 8, false, $muted);
    $p->text(520, 60, 'Page 2 of 2', 8, false, $muted);

    // ── page 3: FMCSA certificate (approved ditto) ────────────────────────
    $p->addPage();
    agreement_certificate_page($p, [
        'mc_number' => $a['carrier_mc'] ?? ($company['mc_number'] ?? ''),
        'usdot' => $a['carrier_dot'] ?? ($company['usdot'] ?? ''),
        'legal_name' => $carrier !== '' ? $carrier : $legal,
        'address' => $a['carrier_address'] ?? ($company['address'] ?? ''),
    ]);

    // ── page 4 (signed only): signing certificate ─────────────────────────
    if ($signing) {
        $p->addPage();
        agreement_signing_certificate($p, $signing);
    }

    return $p->finish();
}
