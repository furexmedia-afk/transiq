<?php
/**
 * Front controller for the self-hosted API.
 *
 *   POST /api/auth/token      password / refresh_token grants
 *   GET  /api/auth/user       current user
 *   POST /api/auth/logout     sign out (client-side token drop)
 *   ANY  /api/rest/<table>    PostgREST-subset queries (lib/rest.php)
 *   POST /api/rpc/<fn>        stored-procedure equivalents (lib/rpc.php)
 *   ANY  /api/storage/v1/*    documents bucket (lib/storage.php)
 *   ANY  /api/functions/v1/*  workflow functions (lib/functions/*.php)
 */

declare(strict_types=1);

require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/auth.php';

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = preg_replace('#^/api#', '', $path);
$seg = array_values(array_filter(explode('/', trim($path, '/'))));

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization, apikey, x-upsert');
header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

$area = $seg[0] ?? '';

if ($area === 'auth') {
    require __DIR__ . '/lib/auth_endpoints.php';
    auth_dispatch($seg[1] ?? '');
}

if ($area === 'rest') {
    require __DIR__ . '/lib/rest.php';
    rest_handle($seg[1] ?? '');
}

if ($area === 'rpc') {
    require __DIR__ . '/lib/rpc.php';
    rpc_dispatch($seg[1] ?? '');
}

if ($area === 'storage') {
    require __DIR__ . '/lib/storage.php';
    storage_dispatch($seg);
}

if ($area === 'functions') {
    require __DIR__ . '/lib/fn.php';
    fn_dispatch($seg); // /functions/v1/<name>
}

respond_pg_error('Not found', 404, '');
