<?php
/**
 * Minimal PDF writer (core Helvetica/Helvetica-Bold, absolute positioning).
 * Deliberately small: enough to render documents faithfully from data and to
 * re-render them in signed state (signature drawn into the same layout).
 * Page units are PostScript points (612x792 US Letter).
 */
declare(strict_types=1);

class PdfWriter
{
    public float $w = 612;
    public float $h = 792;
    /** @var string[] */
    private array $pages = [];
    private string $buf = '';

    public function addPage(): void
    {
        if ($this->buf !== '') {
            $this->pages[] = $this->buf;
        }
        $this->buf = '';
    }

    public function finish(): string
    {
        if ($this->buf !== '') {
            $this->pages[] = $this->buf;
        }
        $this->buf = '';
        return $this->build();
    }

    /* ── drawing (origin bottom-left, like pdf-lib) ──────────────────────── */

    public function text(float $x, float $y, string $s, float $size = 10, bool $bold = false, string $color = '0 0 0'): void
    {
        $font = $bold ? '/F2' : '/F1';
        $s = $this->escape($s);
        $this->buf .= sprintf("q %s rg BT %s %.2F Tf %.2F %.2F Td (%s) Tj ET Q\n", $color, $font, $size, $x, $y, $s);
    }

    /** Text with explicit horizontal scaling to fit a width (approximation). */
    public function textFit(float $x, float $y, string $s, float $size, float $maxW, bool $bold = false): void
    {
        $est = $this->width($s, $size, $bold);
        $scale = $est > $maxW && $est > 0 ? $maxW / $est : 1.0;
        $font = $bold ? '/F2' : '/F1';
        $s = $this->escape($s);
        $this->buf .= sprintf("q BT %s %.2F Tf %.2F %.2F Td %.3F Tz (%s) Tj ET Q\n", $font, $size, $x, $y, $scale * 100, $s);
    }

    public function line(float $x1, float $y1, float $x2, float $y2, float $lw = 0.8, string $color = '0 0 0'): void
    {
        $this->buf .= sprintf("q %s RG %.2F w %.2F %.2F m %.2F %.2F l S Q\n", $color, $lw, $x1, $y1, $x2, $y2);
    }

    public function rect(float $x, float $y, float $w, float $h, ?string $fill = null, ?string $stroke = null, float $lw = 0.8): void
    {
        $ops = sprintf("%.2F %.2F %.2F %.2F re\n", $x, $y, $w, $h);
        if ($fill !== null) $this->buf .= sprintf("q %s rg %s f Q\n", $fill, $ops);
        if ($stroke !== null) $this->buf .= sprintf("q %s RG %.2F w %s S Q\n", $stroke, $lw, $ops);
    }

    /** Embed a PNG (8-bit RGB/RGBA, non-interlaced) drawn at (x,y) with width. */
    public function image(float $x, float $y, float $w, string $pngBytes): void
    {
        [$iw, $ih, $data] = self::pngToJpeglessRgb($pngBytes);
        if ($data === null || $iw < 1) return;
        $h = $w * $ih / $iw;
        $imgName = 'Im' . (count($this->images) + 1);
        $this->images[$imgName] = ['w' => $iw, 'h' => $ih, 'data' => $data];
        $this->buf .= sprintf("q %.2F 0 0 %.2F %.2F %.2F cm /%s Do Q\n", $w, $h, $x, $y, $imgName);
    }

    /** @var array<string,array{w:int,h:int,data:string}> */
    private array $images = [];

    /** rough width estimate for Helvetica */
    public function width(string $s, float $size, bool $bold = false): float
    {
        return strlen($s) * $size * ($bold ? 0.55 : 0.5);
    }

    private function escape(string $s): string
    {
        $s = self::toWinAnsi($s);
        $s = str_replace('\\', '\\\\', $s);
        $s = str_replace('(', '\\(', $s);
        $s = str_replace(')', '\\)', $s);
        return $s;
    }

    /** Map common Unicode punctuation to WinAnsi bytes (core fonts). */
    private static function toWinAnsi(string $s): string
    {
        $map = [
            "\u{2013}" => chr(0x96), // en dash
            "\u{2014}" => chr(0x97), // em dash
            "\u{2018}" => chr(0x91),
            "\u{2019}" => chr(0x92),
            "\u{201C}" => chr(0x93),
            "\u{201D}" => chr(0x94),
            "\u{2026}" => chr(0x85),
            "\u{2022}" => chr(0x95),
            "\u{00D7}" => chr(0xD7), // ×
            "\u{2248}" => '~',        // ≈ (no WinAnsi code)
            "\u{00A0}" => ' ',
        ];
        $s = strtr($s, $map);
        if (function_exists('iconv')) {
            $c = @iconv('UTF-8', 'Windows-1252//TRANSLIT//IGNORE', $s);
            if ($c !== false) return $c;
        }
        return $s;
    }

    /** Decode PNG to raw RGB via a minimal unfilter (8-bit, no interlace). */
    private static function pngToJpeglessRgb(string $png): array
    {
        if (substr($png, 0, 8) !== "\x89PNG\r\n\x1a\n") return [0, 0, null];
        $pos = 8;
        $w = $h = 0;
        $idat = '';
        $ct = 0;
        while ($pos < strlen($png)) {
            $len = unpack('N', substr($png, $pos, 4))[1];
            $type = substr($png, $pos + 4, 4);
            $chunk = substr($png, $pos + 8, $len);
            if ($type === 'IHDR') {
                $w = unpack('N', substr($chunk, 0, 4))[1];
                $h = unpack('N', substr($chunk, 4, 4))[1];
                $ct = ord($chunk[9]);
            } elseif ($type === 'IDAT') {
                $idat .= $chunk;
            } elseif ($type === 'IEND') {
                break;
            }
            $pos += 12 + $len;
        }
        if ($w < 1 || $h < 1 || ($ct !== 2 && $ct !== 6)) return [0, 0, null];
        $raw = zlib_decode($idat);
        if ($raw === false) return [0, 0, null];
        $bpp = $ct === 6 ? 4 : 3;
        $stride = $w * $bpp;
        $out = '';
        $prev = str_repeat("\x00", $stride);
        $p = 0;
        for ($y = 0; $y < $h; $y++) {
            $filter = ord($raw[$p++]);
            $line = substr($raw, $p, $stride);
            $p += $stride;
            $line = self::unfilter($filter, $line, $prev, $bpp);
            $prev = $line;
            for ($x = 0; $x < $w; $x++) {
                $out .= substr($line, $x * $bpp, 3);
            }
        }
        return [$w, $h, $out];
    }

    private static function unfilter(int $filter, string $line, string $prev, int $bpp): string
    {
        $len = strlen($line);
        if ($filter === 0) return $line;
        $out = $line;
        for ($i = 0; $i < $len; $i++) {
            $a = $i >= $bpp ? ord($out[$i - $bpp]) : 0;
            $b = ord($prev[$i]);
            $c = $i >= $bpp ? ord($prev[$i - $bpp]) : 0;
            $x = ord($line[$i]);
            if ($filter === 1) $x = ($x + $a) & 0xff;
            elseif ($filter === 2) $x = ($x + $b) & 0xff;
            elseif ($filter === 3) $x = ($x + intdiv($a + $b, 2)) & 0xff;
            elseif ($filter === 4) {
                $p = $a + $b - $c;
                $pa = abs($p - $a);
                $pb = abs($p - $b);
                $pc = abs($p - $c);
                $x = ($x + ($pa <= $pb && $pa <= $pc ? $a : ($pb <= $pc ? $b : $c))) & 0xff;
            }
            $out[$i] = chr($x);
        }
        return $out;
    }

    private function build(): string
    {
        $nPages = count($this->pages);
        $objects = [];
        $objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
        $kids = [];
        for ($i = 0; $i < $nPages; $i++) {
            $kids[] = (3 + $i * 2) . ' 0 R';
        }
        $objects[2] = sprintf("<< /Type /Pages /Kids [%s] /Count %d >>", implode(' ', $kids), $nPages);

        $imgIds = [];
        $imgObjStart = 3 + $nPages * 2 + 2;
        $imgN = 0;
        foreach ($this->images as $name => $data) {
            $imgIds[$name] = $imgObjStart + $imgN * 2;
            $imgN++;
        }

        $fontBase = 3 + $nPages * 2;
        for ($i = 0; $i < $nPages; $i++) {
            $pageId = 3 + $i * 2;
            $contentId = $pageId + 1;
            $imgRes = '';
            if ($imgIds) {
                $parts = [];
                foreach ($imgIds as $name => $id) {
                    $parts[] = '/' . $name . ' ' . $id . ' 0 R';
                }
                $imgRes = ' /XObject << ' . implode(' ', $parts) . ' >>';
            }
            $objects[$pageId] = sprintf(
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2F %.2F] /Resources << /Font << /F1 %d 0 R /F2 %d 0 R >>%s >> /Contents %d 0 R >>",
                $this->w,
                $this->h,
                $fontBase,
                $fontBase + 1,
                $imgRes,
                $contentId
            );
            $objects[$contentId] = "<< /Length " . strlen($this->pages[$i]) . " >>\nstream\n" . $this->pages[$i] . "endstream";
        }

        $objects[$fontBase] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
        $objects[$fontBase + 1] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

        foreach ($this->images as $name => $img) {
            $id = $imgIds[$name];
            $compressed = gzcompress($img['data'], 6);
            $objects[$id] = sprintf(
                "<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length %d >>\nstream\n%s\nendstream",
                $img['w'],
                $img['h'],
                strlen($compressed),
                $compressed
            );
        }

        $pdf = "%PDF-1.4\n";
        $offsets = [];
        ksort($objects);
        foreach ($objects as $id => $body) {
            $offsets[$id] = strlen($pdf);
            $pdf .= $id . " 0 obj\n" . $body . "\nendobj\n";
        }
        $max = max(array_keys($objects));
        $xrefPos = strlen($pdf);
        $pdf .= "xref\n0 " . ($max + 1) . "\n0000000000 65535 f \n";
        for ($i = 1; $i <= $max; $i++) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$i] ?? 0);
        }
        $pdf .= "trailer\n<< /Size " . ($max + 1) . " /Root 1 0 R >>\nstartxref\n" . $xrefPos . "\n%%EOF";
        return $pdf;
    }

}
