<?php
/**
 * Mail + job queue.
 *
 * Every outbound message goes through the job_log table: endpoints enqueue
 * and answer instantly; a worker (cron/cli) renders the PDF, sends the email
 * and retries on failure — the same pipeline the workflow has always used.
 *
 * Mailboxes (server env, all configurable later):
 *   MAIL_FROM_BILLING      — rate con mail (client copy + company copy)
 *   MAIL_FROM_ONBOARDING   — agreement + insurance (client copy + company copy)
 *   MAIL_FROM_NOTIFICATIONS— owner copies (avoids self-send spam filtering)
 *   MAIL_FROM_DISPATCH     — dispatch agreement mail (client + company copy)
 *   DISPATCH_COPY_EMAIL    — dispatch agreement company copy (NOT onboarding/billing)
 *   INSURANCE_OWNER_EMAIL  — insurance company copy (onboarding inbox)
 *   QUOTE_OWNER_EMAIL      — quote leads
 */

declare(strict_types=1);

require_once __DIR__ . '/db.php';

function mail_config(): array
{
    static $cfg = null;
    if ($cfg === null) {
        $cfg = require dirname(__DIR__) . '/config.php';
    }
    return $cfg;
}

/* ── job queue ────────────────────────────────────────────────────────────── */

function job_enqueue(string $type, ?string $relatedId, ?string $relatedType, ?string $recipient, array $payload, ?string $idempotencyKey = null): string
{
    $id = uuid4();
    q(
        'INSERT INTO job_log (id, type, related_id, related_type, recipient, status, error, idempotency_key, actor, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, \'pending\', NULL, ?, ?, ?, ?)',
        [$id, $type, $relatedId, $relatedType, $recipient, $idempotencyKey, current_user()['sub'] ?? null, nowIso(), nowIso()]
    );
    // payload lives beside the row in a small JSON column-free store: reuse error? No —
    // keep payload in the related row (documents/agreements store their own data).
    return $id;
}

function job_mark(string $id, string $status, ?string $error = null): void
{
    q('UPDATE job_log SET status = ?, error = ?, updated_at = ? WHERE id = ?', [$status, $error, nowIso(), $id]);
}

function job_claim_pending(int $limit = 5): array
{
    return rows(
        "SELECT * FROM job_log WHERE status IN ('pending','failed') AND (error IS NULL OR created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)) ORDER BY created_at ASC LIMIT $limit"
    );
}

/* ── SMTP (SSL on 465, Hostinger-style) ───────────────────────────────────── */

function smtp_send(string $fromMailbox, string $fromName, array $to, string $subject, string $html, array $bcc = []): bool
{
    $cfg = mail_config()['smtp'];
    $user = $cfg['user'];
    $pass = match ($fromMailbox) {
        'onboarding' => $cfg['pass_onboarding'] !== '' ? $cfg['pass_onboarding'] : $cfg['pass'],
        'billing' => $cfg['pass_billing'] !== '' ? $cfg['pass_billing'] : $cfg['pass'],
        default => $cfg['pass'],
    };
    $from = match ($fromMailbox) {
        'onboarding' => $cfg['from_onboarding'] !== '' ? $cfg['from_onboarding'] : $user,
        'billing' => $cfg['from_billing'] !== '' ? $cfg['from_billing'] : $user,
        'dispatch' => env('MAIL_FROM_DISPATCH') !== '' ? env('MAIL_FROM_DISPATCH') : $user,
        'notifications' => $cfg['from_notifications'] !== '' ? $cfg['from_notifications'] : $user,
        default => $user,
    };

    $fp = @stream_socket_client('ssl://' . $cfg['host'] . ':' . $cfg['port'], $errno, $errstr, 20, STREAM_CLIENT_CONNECT);
    if (!$fp) return false;
    stream_set_timeout($fp, 30);

    $read = function () use ($fp): string {
        $out = '';
        while ($line = fgets($fp, 515)) {
            $out .= $line;
            if (isset($line[3]) && $line[3] === ' ') break;
        }
        return $out;
    };
    $cmd = function (string $c, string $expect) use ($fp, $read): bool {
        fwrite($fp, $c . "\r\n");
        $r = $read();
        return str_starts_with($r, $expect);
    };

    $ok = str_starts_with($read(), '220');
    $ok = $ok && $cmd('EHLO ' . ($cfg['host']), '250');
    $ok = $ok && $cmd('AUTH LOGIN', '334');
    $ok = $ok && $cmd(base64_encode($user), '334');
    $ok = $ok && $cmd(base64_encode($pass), '235');
    $ok = $ok && $cmd('MAIL FROM:<' . $from . '>', '250');
    $recips = array_merge($to, $bcc);
    foreach ($recips as $r) {
        $ok = $ok && $cmd('RCPT TO:<' . $r . '>', '250');
    }
    $ok = $ok && $cmd('DATA', '354');

    $headers = 'From: ' . $fromName . ' <' . $from . ">\r\n";
    $headers .= 'To: ' . implode(', ', $to) . "\r\n";
    if ($bcc) $headers .= 'Bcc: ' . implode(', ', $bcc) . "\r\n";
    $headers .= 'Subject: ' . $subject . "\r\n";
    $headers .= "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n";
    $headers .= 'Date: ' . date('r') . "\r\n";
    $body = $headers . "\r\n" . $html . "\r\n";
    $body = preg_replace('/^\./m', '..', $body);
    fwrite($fp, $body . "\r\n.\r\n");
    $ok = $ok && str_starts_with($read(), '250');
    $cmd('QUIT', '221');
    fclose($fp);
    return $ok;
}

/* ── attachments (MIME multipart/mixed) ───────────────────────────────────── */

/** Send an HTML email with PDF attachments: [['name'=>..,'bytes'=>..], ...] */
function smtp_send_attach(string $fromMailbox, string $fromName, array $to, string $subject, string $html, array $attachments = [], array $bcc = []): bool
{
    if (!$attachments) {
        return smtp_send($fromMailbox, $fromName, $to, $subject, $html, $bcc);
    }
    $cfg = mail_config()['smtp'];
    $user = $cfg['user'];
    $pass = match ($fromMailbox) {
        'onboarding' => $cfg['pass_onboarding'] !== '' ? $cfg['pass_onboarding'] : $cfg['pass'],
        'billing' => $cfg['pass_billing'] !== '' ? $cfg['pass_billing'] : $cfg['pass'],
        default => $cfg['pass'],
    };
    $from = match ($fromMailbox) {
        'onboarding' => $cfg['from_onboarding'] !== '' ? $cfg['from_onboarding'] : $user,
        'billing' => $cfg['from_billing'] !== '' ? $cfg['from_billing'] : $user,
        'dispatch' => env('MAIL_FROM_DISPATCH') !== '' ? env('MAIL_FROM_DISPATCH') : $user,
        default => $user,
    };

    $fp = @stream_socket_client('ssl://' . $cfg['host'] . ':' . $cfg['port'], $errno, $errstr, 20, STREAM_CLIENT_CONNECT);
    if (!$fp) return false;
    stream_set_timeout($fp, 60);
    $read = function () use ($fp): string {
        $out = '';
        while ($line = fgets($fp, 515)) {
            $out .= $line;
            if (isset($line[3]) && $line[3] === ' ') break;
        }
        return $out;
    };
    $cmd = function (string $c, string $expect) use ($fp, $read): bool {
        fwrite($fp, $c . "\r\n");
        return str_starts_with($read(), $expect);
    };

    $ok = str_starts_with($read(), '220');
    $ok = $ok && $cmd('EHLO ' . $cfg['host'], '250');
    $ok = $ok && $cmd('AUTH LOGIN', '334');
    $ok = $ok && $cmd(base64_encode($user), '334');
    $ok = $ok && $cmd(base64_encode($pass), '235');
    $ok = $ok && $cmd('MAIL FROM:<' . $from . '>', '250');
    foreach (array_merge($to, $bcc) as $r) {
        $ok = $ok && $cmd('RCPT TO:<' . $r . '>', '250');
    }
    $ok = $ok && $cmd('DATA', '354');

    $boundary = 'khb' . bin2hex(random_bytes(10));
    $headers = 'From: ' . $fromName . ' <' . $from . ">\r\n";
    $headers .= 'To: ' . implode(', ', $to) . "\r\n";
    if ($bcc) $headers .= 'Bcc: ' . implode(', ', $bcc) . "\r\n";
    $headers .= 'Subject: ' . $subject . "\r\n";
    $headers .= "MIME-Version: 1.0\r\n";
    $headers .= 'Content-Type: multipart/mixed; boundary="' . $boundary . '"\r\n';

    $body = $headers . "\r\n";
    $body .= '--' . $boundary . "\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n" . $html . "\r\n";
    foreach ($attachments as $a) {
        $name = preg_replace('/[^A-Za-z0-9._-]/', '_', (string) ($a['name'] ?? 'attachment.pdf'));
        $body .= '--' . $boundary . "\r\n";
        $body .= 'Content-Type: application/pdf; name="' . $name . '"' . "\r\n";
        $body .= "Content-Transfer-Encoding: base64\r\n";
        $body .= 'Content-Disposition: attachment; filename="' . $name . '"' . "\r\n\r\n";
        $body .= chunk_split(base64_encode((string) ($a['bytes'] ?? ''))) . "\r\n";
    }
    $body .= '--' . $boundary . "--\r\n";
    $body = preg_replace('/^\./m', '..', $body);
    fwrite($fp, $body . "\r\n.\r\n");
    $ok = $ok && str_starts_with($read(), '250');
    $cmd('QUIT', '221');
    fclose($fp);
    return $ok;
}

/* Owner-specified routing:
   rate cons     : FROM billing@    — client copy + company copy TO billing@
   agreements    : FROM onboarding@ — client copy + company copy TO onboarding@
   insurance     : FROM onboarding@ — client copy + company copy TO onboarding@
   dispatch      : FROM dispatch@   — client copy + company copy TO DISPATCH_COPY_EMAIL */
function mail_copy_to(string $kind): string
{
    $cfg = mail_config()['smtp'];
    return match ($kind) {
        'ratecon' => $cfg['from_billing'] !== '' ? $cfg['from_billing'] : env('MAIL_FROM_BILLING'),
        'agreement', 'insurance' => $cfg['from_onboarding'] !== '' ? $cfg['from_onboarding'] : env('MAIL_FROM_ONBOARDING'),
        'dispatch' => env('DISPATCH_COPY_EMAIL'),
        default => env('QUOTE_OWNER_EMAIL'),
    };
}

/* ── shared email chrome ──────────────────────────────────────────────────── */

function mail_shell(string $title, string $bodyHtml): string
{
    return '<div style="font-family:Arial,Helvetica,sans-serif;background:#f5f1eb;padding:28px">'
        . '<div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2e2de;border-radius:14px;padding:32px">'
        . '<h2 style="margin:0 0 18px;font-size:20px;color:#212121">' . htmlspecialchars($title) . '</h2>'
        . $bodyHtml
        . '<p style="margin-top:28px;font-size:12px;color:#727272">This message was sent automatically. Replies are monitored.</p>'
        . '</div></div>';
}

function mail_kv_table(array $rows): string
{
    $html = '<table style="width:100%;border-collapse:collapse;font-size:14px;color:#212121">';
    foreach ($rows as $k => $v) {
        $html .= '<tr><td style="padding:6px 10px 6px 0;color:#727272;white-space:nowrap">' . htmlspecialchars((string) $k) . '</td>'
            . '<td style="padding:6px 0;font-weight:bold">' . htmlspecialchars((string) $v) . '</td></tr>';
    }
    return $html . '</table>';
}
