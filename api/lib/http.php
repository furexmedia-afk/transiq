<?php
/** JSON request/response helpers. */

declare(strict_types=1);

function json_input(): array
{
    $raw = file_get_contents('php://input') ?: '';
    if ($raw === '') {
        $j = json_decode((string) ($_POST['json'] ?? ''), true);
        return is_array($j) ? $j : [];
    }
    $j = json_decode($raw, true);
    return is_array($j) ? $j : [];
}

function respond($data, int $status = 200, array $headers = []): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    foreach ($headers as $k => $v) header("$k: $v");
    if ($data === null) {
        echo '';
    } else {
        echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
    exit;
}

function respond_error(string $message, int $status = 400, array $extra = []): never
{
    respond(array_merge(['error' => $message], $extra), $status);
}

/** PostgREST-shaped error body. */
function respond_pg_error(string $message, int $status = 400, string $code = '', string $details = '', string $hint = ''): never
{
    respond(['message' => $message, 'code' => $code, 'details' => $details, 'hint' => $hint], $status);
}
