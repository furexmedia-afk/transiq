<?php
/**
 * Staff auth — HMAC-signed bearer tokens replacing Supabase Auth.
 *
 * Passwords are verified against auth_users.password_hash (phpass /
 * password_verify). Roles come from user_roles (never trusted from the token
 * for authorization decisions; the token only carries the user id).
 */

declare(strict_types=1);

require_once __DIR__ . '/db.php';

function token_secret(): string
{
    static $s = null;
    if ($s === null) {
        $cfg = require dirname(__DIR__) . '/config.php';
        $s = $cfg['token_secret'];
    }
    return $s;
}

function b64url_encode(string $b): string
{
    return rtrim(strtr(base64_encode($b), '+/', '-_'), '=');
}

function b64url_decode(string $b): string
{
    return (string) base64_decode(strtr($b, '-_', '+/'));
}

function mint_token(array $claims, int $ttl): string
{
    $claims['iat'] = time();
    $claims['exp'] = time() + $ttl;
    $payload = b64url_encode(json_encode($claims, JSON_UNESCAPED_SLASHES));
    $sig = b64url_encode(hash_hmac('sha256', $payload, token_secret(), true));
    return $payload . '.' . $sig;
}

function verify_token(string $token): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 2) return null;
    [$payload, $sig] = $parts;
    $expected = b64url_encode(hash_hmac('sha256', $payload, token_secret(), true));
    if (!hash_equals($expected, $sig)) return null;
    $claims = json_decode(b64url_decode($payload), true);
    if (!is_array($claims)) return null;
    if (($claims['exp'] ?? 0) < time()) return null;
    return $claims;
}

/** Current user claims from the Authorization header, or null. */
function current_user(): ?array
{
    static $cached = false;
    static $claims = null;
    if ($cached) return $claims;
    $cached = true;
    $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if ($hdr === '') {
        // Some SAPIs expose it differently.
        $hdr = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    }
    if (preg_match('/^Bearer\s+(\S+)$/i', $hdr, $m)) {
        $claims = verify_token($m[1]);
    }
    return $claims;
}

function require_user(): array
{
    $u = current_user();
    if (!$u) respond_error('Not signed in.', 401);
    return $u;
}

/** Roles of a user id (from user_roles). */
function user_roles(string $userId): array
{
    return array_column(rows('SELECT role FROM user_roles WHERE user_id = ?', [$userId]), 'role');
}

function require_role(string ...$roles): array
{
    $u = require_user();
    $mine = user_roles($u['sub']);
    if (!array_intersect($roles, $mine)) respond_error('Forbidden.', 403);
    $u['roles'] = $mine;
    return $u;
}

function is_staff(?array $user = null): bool
{
    $user = $user ?? current_user();
    if (!$user) return false;
    return count(user_roles($user['sub'])) > 0;
}

/** Verify email + password; returns the auth_users row or null. */
function verify_login(string $email, string $password): ?array
{
    $u = row('SELECT * FROM auth_users WHERE email = ? LIMIT 1', [strtolower(trim($email))]);
    if (!$u) return null;
    if (!password_verify($password, $u['password_hash'])) return null;
    return $u;
}
