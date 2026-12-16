<?php
/**
 * Central configuration. Every value comes from the environment
 * (set them in the host's hPanel or a .env loaded by the server).
 * Company identity lives in the database (company_profile table) — the
 * defaults below are deliberately empty and must be filled in later.
 */

declare(strict_types=1);

if (!function_exists('env')) {
function env(string $key, string $default = ''): string
{
    $v = getenv($key);
    return $v === false ? $default : $v;
}
}

return [
    'db' => [
        'host' => env('DB_HOST', '127.0.0.1'),
        'port' => (int) env('DB_PORT', '3306'),
        'name' => env('DB_NAME', 'freight'),
        'user' => env('DB_USER', 'root'),
        'pass' => env('DB_PASS', ''),
        'charset' => 'utf8mb4',
    ],

    // HMAC secret for API access tokens — SET THIS to a long random string.
    'token_secret' => env('API_TOKEN_SECRET', 'change-me-in-production'),
    'token_ttl' => (int) env('API_TOKEN_TTL', '3600'),
    'refresh_ttl' => (int) env('API_REFRESH_TTL', '2592000'),

    // Public tracking rate-limit salt (same role as the old VITE_TRACK_HASH_SALT).
    'track_hash_salt' => env('PUBLIC_TRACK_HASH_SALT', 'track-salt'),

    'smtp' => [
        'host' => env('SMTP_HOST', 'smtp.hostinger.com'),
        'port' => (int) env('SMTP_PORT', '465'),
        'user' => env('SMTP_USER', ''),
        'pass' => env('SMTP_PASS', ''),
        'pass_onboarding' => env('SMTP_PASS_ONBOARDING', ''),
        'pass_billing' => env('SMTP_PASS_BILLING', ''),
        'from_onboarding' => env('MAIL_FROM_ONBOARDING', 'onboarding@shipwithkhlogistics.com'),
        'from_billing' => env('MAIL_FROM_BILLING', 'billing@shipwithkhlogistics.com'),
        'from_notifications' => env('MAIL_FROM_NOTIFICATIONS', 'notifications@shipwithkhlogistics.com'),
    ],

    'public_site_url' => rtrim(env('PUBLIC_SITE_URL', ''), '/'),
    'alert_email' => env('ALERT_EMAIL', ''),

    // Where uploaded/signed documents are stored (outside the web root is best).
    'storage_root' => env('STORAGE_ROOT', dirname(__DIR__, 2) . '/storage'),
    'documents_bucket' => 'documents',

    // Signing-token lifetime for rate cons (hours).
    'ratecon_token_ttl_hours' => (int) env('RATECON_TOKEN_TTL_HOURS', '240'),
    'agreement_token_ttl_hours' => (int) env('AGREEMENT_TOKEN_TTL_HOURS', '336'),
];
