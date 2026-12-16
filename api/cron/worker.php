<?php
/**
 * Job worker — run from cron every minute:
 *   * * * * * php /home/user/…/api/cron/worker.php >> /home/user/…/api/cron/worker.log 2>&1
 *
 * Processes job_log rows: renders the PDF, sends the email, retries with
 * backoff (3 attempts). The endpoints only enqueue — buttons always answer
 * instantly, exactly like the original pipeline.
 */

declare(strict_types=1);

require_once __DIR__ . '/../lib/db.php';
require_once __DIR__ . '/../lib/mailer.php';
require_once __DIR__ . '/../lib/fn_helpers_worker.php';

$jobs = rows("SELECT * FROM job_log WHERE status IN ('pending','failed') ORDER BY created_at ASC LIMIT 10");
foreach ($jobs as $job) {
    try {
        worker_run($job);
        job_mark((string) $job['id'], 'sent');
    } catch (Throwable $e) {
        $error = substr($e->getMessage(), 0, 480);
        job_mark((string) $job['id'], 'failed', $error);
        echo gmdate('c') . ' job ' . $job['id'] . ' failed: ' . $error . "\n";
    }
}
echo gmdate('c') . ' worker: processed ' . count($jobs) . " job(s)\n";
