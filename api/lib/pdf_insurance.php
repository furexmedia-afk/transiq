<?php
/**
 * Commercial Transportation Insurance Application PDF (2 pages).
 *
 * Page 1 — applicant profile, prior loss history, POWER UNITS (truck
 *          numbers always shown), trailers.
 * Page 2 — DRIVERS with LICENSE NUMBERS always shown, requested limits,
 *          fraud warning, signature block (client left, company right).
 */

declare(strict_types=1);

require_once __DIR__ . '/pdf.php';

function insurance_pdf(array $a, array $company = []): string
{
    $p = new PdfWriter();
    $ink = '0.13 0.13 0.13';
    $muted = '0.45 0.45 0.45';
    $navy = '0.05 0.12 0.22';
    $border = '0.72 0.76 0.82';
    $legal = $company['legal_name'] ?? 'KH LOGISTICS LLC';
    $g = fn(string $k, string $def = '') => trim((string) ($a[$k] ?? $def));

    $sec = function (string $title, float $y) use ($p, $navy): float {
        $p->text(36, $y, strtoupper($title), 10, true, $navy);
        $p->line(36, $y - 5, 559, $y - 5, 0.9, $navy);
        return $y - 22;
    };
    $kv = function (string $label, string $val, float $x, float $y) use ($p, $ink, $muted): void {
        $p->text($x, $y, strtoupper($label), 7, true, $muted);
        $p->text($x, $y - 12, $val !== '' ? $val : '—', 9.5, true, $ink);
    };

    // ── page 1 ────────────────────────────────────────────────────────────
    $p->addPage();
    $p->text(36, 760, $legal, 13, true, $ink);
    $p->text(559 - $p->width('INSURANCE APPLICATION', 13, true), 760, 'INSURANCE APPLICATION', 13, true, $ink);
    $p->line(36, 750, 559, 750, 1.1, $navy);

    $y = $sec('Section 1 — Applicant Profile', 728);
    $kv('Company / Legal name', $g('company_name', $g('carrier_name')), 36, $y);
    $kv('MC Number', $g('mc_number'), 220, $y);
    $kv('USDOT Number', $g('dot_number'), 340, $y);
    $kv('Phone', $g('phone'), 470, $y);
    $y -= 36;
    $kv('Email', $g('email'), 36, $y);
    $kv('Garaging ZIP', $g('garaging_zip'), 220, $y);
    $kv('Years in business', $g('years_in_business'), 340, $y);
    $kv('Requested effective date', $g('effective_date'), 470, $y);

    $y = $sec('Section 2 — Prior Loss History (last 3 years)', $y - 34);
    $kv('Prior losses', $g('prior_losses', 'None reported'), 36, $y);
    $kv('Prior carrier', $g('prior_carrier'), 220, $y);
    $kv('Currently insured', $g('currently_insured', 'Yes'), 340, $y);
    $kv('Claims detail', $g('claims_detail', '—'), 470, $y);

    // POWER UNITS — truck numbers always visible (owner requirement)
    $y = $sec('Section 3 — Power Units (trucks)', $y - 34);
    $p->rect(36, $y - 6, 523, 18, '0.93 0.94 0.96', null);
    $p->text(42, $y, 'UNIT #', 7.5, true, $muted);
    $p->text(130, $y, 'TRUCK NUMBER', 7.5, true, $muted);
    $p->text(260, $y, 'YEAR / MAKE', 7.5, true, $muted);
    $p->text(400, $y, 'VIN', 7.5, true, $muted);
    $y -= 16;
    $truck = $g('truck_number', '—');
    $units = $g('power_units', '');
    if ($units !== '') {
        foreach (explode(';', $units) as $i => $u) {
            $cols = array_pad(explode('|', $u), 4, '');
            $p->text(42, $y, (string) ($i + 1), 9, true, $ink);
            $p->text(130, $y, $cols[0] !== '' ? $cols[0] : $truck, 9, true, $ink); // truck number VISIBLE
            $p->text(260, $y, $cols[1], 9, false, $ink);
            $p->text(400, $y, $cols[2], 8.5, false, $ink);
            $p->line(36, $y - 5, 559, $y - 5, 0.4, '0.85 0.85 0.85');
            $y -= 18;
        }
    } else {
        $p->text(42, $y, '1', 9, true, $ink);
        $p->text(130, $y, $truck, 9, true, $ink); // truck number VISIBLE
        $p->text(260, $y, $g('truck_year_make', '—'), 9, false, $ink);
        $p->text(400, $y, $g('vin', '—'), 8.5, false, $ink);
        $p->line(36, $y - 5, 559, $y - 5, 0.4, '0.85 0.85 0.85');
        $y -= 18;
    }

    $y = $sec('Section 4 — Trailers', $y - 12);
    $kv('Trailer type / count', $g('trailer_type', '—'), 36, $y);
    $kv('Trailer numbers', $g('trailer_numbers', '—'), 260, $y);

    $p->text(36, 60, $legal . ' • Commercial Insurance Application', 8, false, $muted);
    $p->text(500, 60, 'Page 1 of 2', 8, false, $muted);

    // ── page 2 ────────────────────────────────────────────────────────────
    $p->addPage();
    $y = $sec('Section 5 — Drivers (licenses always shown)', 760);
    $p->rect(36, $y - 6, 523, 18, '0.93 0.94 0.96', null);
    $p->text(42, $y, '#', 7.5, true, $muted);
    $p->text(70, $y, 'DRIVER NAME', 7.5, true, $muted);
    $p->text(240, $y, 'LICENSE NUMBER', 7.5, true, $muted);
    $p->text(390, $y, 'STATE / DOB', 7.5, true, $muted);
    $p->text(500, $y, 'EXP', 7.5, true, $muted);
    $y -= 16;
    $lic = $g('license_number', '—');
    $drivers = $g('drivers', '');
    if ($drivers !== '') {
        foreach (explode(';', $drivers) as $i => $d) {
            $cols = array_pad(explode('|', $d), 5, '');
            $p->text(42, $y, (string) ($i + 1), 9, true, $ink);
            $p->text(70, $y, $cols[0] !== '' ? $cols[0] : $g('print_name', '—'), 9, true, $ink);
            $p->text(240, $y, $cols[1] !== '' ? $cols[1] : $lic, 9, true, $ink); // LICENSE VISIBLE
            $p->text(390, $y, $cols[2], 8.5, false, $ink);
            $p->text(500, $y, $cols[3], 8.5, false, $ink);
            $p->line(36, $y - 5, 559, $y - 5, 0.4, '0.85 0.85 0.85');
            $y -= 18;
        }
    } else {
        $p->text(42, $y, '1', 9, true, $ink);
        $p->text(70, $y, $g('print_name', $g('carrier_name', '—')), 9, true, $ink);
        $p->text(240, $y, $lic, 9, true, $ink); // LICENSE VISIBLE
        $p->text(390, $y, $g('license_state', '—') . ' / ' . $g('driver_dob', '—'), 8.5, false, $ink);
        $p->text(500, $y, $g('license_expiry', '—'), 8.5, false, $ink);
        $p->line(36, $y - 5, 559, $y - 5, 0.4, '0.85 0.85 0.85');
        $y -= 18;
    }

    $y = $sec('Section 6 — Requested Coverage', $y - 16);
    $kv('Auto liability', $g('auto_liability', '$1,000,000'), 36, $y);
    $kv('Cargo', $g('cargo_limit', '$100,000'), 220, $y);
    $kv('Physical damage', $g('physical_damage', 'Requested'), 340, $y);
    $kv('Bobtail / NTL', $g('bobtail', 'Requested'), 470, $y);

    // fraud warning
    $y -= 40;
    $p->rect(36, $y - 44, 523, 52, '0.99 0.95 0.94', '0.85 0.75 0.74');
    $p->text(44, $y - 4, 'FRAUD WARNING', 9, true, '0.6 0.1 0.1');
    $warn = 'Any person who knowingly presents false or misleading information for the purpose of defrauding an insurer commits a fraudulent insurance act, which may be a criminal offense and subjects the person to criminal and civil penalties.';
    $p->textFit(44, $y - 18, $warn, 8, 505, false);

    // signatures
    $y -= 76;
    $p->text(36, $y, 'APPLICANT', 8, true, $muted);
    $p->line(36, $y - 30, 286, $y - 30, 0.9, $ink);
    $p->text(36, $y - 42, 'Signature / Printed name / Date', 8, false, $muted);
    $p->text(326, $y, 'COMPANY', 8, true, $muted);
    $p->line(326, $y - 30, 559, $y - 30, 0.9, $ink);
    $p->text(326, $y - 42, 'Signature / Title / Date', 8, false, $muted);

    $p->text(36, 60, $legal . ' • Commercial Insurance Application', 8, false, $muted);
    $p->text(500, 60, 'Page 2 of 2', 8, false, $muted);

    return $p->finish();
}
