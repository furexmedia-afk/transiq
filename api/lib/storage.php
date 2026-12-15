<?php
/**
 * /api/storage/v1/* — the documents bucket.
 *
 *   POST   /object/<bucket>/<path>      upload (raw body or multipart)
 *   DELETE /object/<bucket>             remove { paths: [...] }
 *   POST   /sign/<bucket>/<path>        { expiresIn } -> { signedUrl }
 *   GET    /object/<bucket>/<path>?token=&exp=   download via signed URL
 */

declare(strict_types=1);

function storage_dispatch(array $seg): never
{
    // seg: ['storage','v1', area, bucket, ...path]
    $area = $seg[2] ?? '';
    $bucket = $seg[3] ?? '';
    $path = implode('/', array_slice($seg, 4));

    if ($bucket === '') respond_error('Bucket required.', 400);

    if ($area === 'sign' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $u = require_user();
        $in = json_input();
        $exp = time() + (int) ($in['expiresIn'] ?? 120);
        $sig = storage_sig($bucket, $path, $exp);
        $cfg = require dirname(__DIR__) . '/config.php';
        $base = $cfg['public_site_url'] !== '' ? $cfg['public_site_url'] : '';
        respond(['signedUrl' => $base . '/api/storage/v1/object/' . rawurlencode($bucket) . '/' . $path . '?token=' . $sig . '&exp=' . $exp]);
    }

    if ($area === 'object' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
        $token = (string) ($_GET['token'] ?? '');
        $exp = (int) ($_GET['exp'] ?? 0);
        if ($exp < time() || !hash_equals(storage_sig($bucket, $path, $exp), $token)) {
            respond_error('Invalid or expired token.', 403);
        }
        $file = storage_path($bucket, $path);
        if (!is_file($file)) respond_error('Not found.', 404);
        $mime = mime_content_type($file) ?: 'application/octet-stream';
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($file));
        readfile($file);
        exit;
    }

    if ($area === 'object' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        require_role('owner', 'dispatch', 'billing');
        $file = storage_path($bucket, $path);
        $dir = dirname($file);
        if (!is_dir($dir)) mkdir($dir, 0755, true);
        $raw = file_get_contents('php://input');
        if ($raw === false || $raw === '') {
            respond_error('Empty upload.', 400);
        }
        if (is_file($file) && ($_SERVER['HTTP_X_UPSERT'] ?? '') !== 'true') {
            respond_error('The resource already exists.', 409);
        }
        file_put_contents($file, $raw);
        respond(['data' => ['path' => $path, 'id' => $path, 'Key' => $bucket . '/' . $path]]);
    }

    if ($area === 'object' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'DELETE') {
        require_role('owner', 'dispatch', 'billing');
        $in = json_input();
        foreach (($in['paths'] ?? []) as $p) {
            $file = storage_path($bucket, (string) $p);
            if (is_file($file)) unlink($file);
        }
        respond(['data' => ['message' => 'ok']]);
    }

    respond_pg_error('Not found', 404, '');
}

function storage_path(string $bucket, string $path): string
{
    $cfg = require dirname(__DIR__) . '/config.php';
    $safe = str_replace(['..', "\0"], '', $path);
    return rtrim($cfg['storage_root'], '/') . '/' . $bucket . '/' . ltrim($safe, '/');
}

function storage_sig(string $bucket, string $path, int $exp): string
{
    $cfg = require dirname(__DIR__) . '/config.php';
    return hash_hmac('sha256', "$bucket|$path|$exp", $cfg['token_secret']);
}
