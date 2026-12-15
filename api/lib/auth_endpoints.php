<?php
/** /api/auth/* — password + refresh grants, current user, logout. */

declare(strict_types=1);

function auth_dispatch(string $action): never
{
    if ($action === 'token' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $in = json_input();
        $grant = $in['grant_type'] ?? 'password';

        if ($grant === 'refresh_token') {
            $claims = verify_token((string) ($in['refresh_token'] ?? ''));
            if (!$claims || ($claims['typ'] ?? '') !== 'refresh') {
                respond_error('Invalid refresh token.', 400);
            }
            $u = row('SELECT id, email FROM auth_users WHERE id = ?', [$claims['sub']]);
            if (!$u) respond_error('Invalid refresh token.', 400);
            respond(mint_session($u));
        }

        $email = (string) ($in['email'] ?? '');
        $password = (string) ($in['password'] ?? '');
        if ($email === '' || $password === '') respond_error('Missing email or password.', 400);
        $u = verify_login($email, $password);
        if (!$u) respond_error('Invalid login credentials.', 400);
        respond(mint_session(['id' => $u['id'], 'email' => $u['email']]));
    }

    if ($action === 'user') {
        $u = require_user();
        $rowU = row('SELECT id, email, created_at FROM auth_users WHERE id = ?', [$u['sub']]);
        if (!$rowU) respond_error('Not signed in.', 401);
        respond(['user' => user_json($rowU)]);
    }

    if ($action === 'logout') {
        respond(['message' => 'Signed out.']);
    }

    respond_pg_error('Not found', 404, '');
}

function user_json(array $u): array
{
    return [
        'id' => $u['id'],
        'email' => $u['email'] ?? null,
        'aud' => 'authenticated',
        'role' => 'authenticated',
        'created_at' => iso_out($u['created_at'] ?? null),
        'user_metadata' => ['full_name' => $u['full_name'] ?? ''],
        'app_metadata' => [],
    ];
}

function iso_out(?string $v): ?string
{
    if ($v === null) return null;
    return preg_replace('/ /', 'T', $v) . (str_contains($v, '+') ? '' : '+00:00');
}

function mint_session(array $u): array
{
    $cfg = require dirname(__DIR__) . '/config.php';
    $access = mint_token(['sub' => $u['id'], 'typ' => 'access'], $cfg['token_ttl']);
    $refresh = mint_token(['sub' => $u['id'], 'typ' => 'refresh'], $cfg['refresh_ttl']);
    $rowU = row('SELECT id, email, full_name, created_at FROM auth_users LEFT JOIN profiles ON profiles.id = auth_users.id WHERE auth_users.id = ?', [$u['id']]);
    $user = user_json($rowU ?? ['id' => $u['id'], 'email' => $u['email']]);
    return [
        'access_token' => $access,
        'refresh_token' => $refresh,
        'token_type' => 'bearer',
        'expires_in' => $cfg['token_ttl'],
        'expires_at' => time() + $cfg['token_ttl'],
        'user' => $user,
    ];
}
