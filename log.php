<?php
declare(strict_types=1);

function site_log_dir(): string
{
    $outside = dirname(__DIR__) . '/branded-private';
    if (is_dir($outside) && is_writable($outside)) {
        return $outside;
    }
    if (!is_dir($outside) && @mkdir($outside, 0700, true) && is_dir($outside) && is_writable($outside)) {
        return $outside;
    }
    return __DIR__;
}

function site_log(string $ref, string $step, $detail = null): void
{
    $dir = site_log_dir();
    $path = $dir . '/site.log';
    if (is_file($path) && filesize($path) > 400000) {
        $tail = file_get_contents($path, false, null, -120000);
        if (is_string($tail)) {
            file_put_contents($path, $tail, LOCK_EX);
        }
    }
    $extra = $detail === null ? '' : ' ' . json_encode($detail, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (strlen($extra) > 900) {
        $extra = substr($extra, 0, 900) . '…';
    }
    $line = date('c') . ' ' . $ref . ' ' . $step . $extra . "\n";
    @file_put_contents($path, $line, FILE_APPEND | LOCK_EX);
    $loader = $dir . '/loader.log';
    @file_put_contents($loader, $line, FILE_APPEND | LOCK_EX);
}

function site_ref(): string
{
    return bin2hex(random_bytes(3));
}

if (realpath((string) ($_SERVER['SCRIPT_FILENAME'] ?? '')) === realpath(__FILE__)) {
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        http_response_code(405);
        echo '{"ok":false}';
        exit;
    }
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || strlen($raw) > 8000) {
        http_response_code(413);
        echo '{"ok":false}';
        exit;
    }
    $input = json_decode($raw, true);
    if (!is_array($input)) {
        http_response_code(400);
        echo '{"ok":false}';
        exit;
    }
    $step = substr(preg_replace('/[^a-z0-9._-]/i', '', (string) ($input['step'] ?? 'client')) ?? 'client', 0, 40);
    $ref = preg_match('/^[a-f0-9]{6}$/', (string) ($input['ref'] ?? '')) ? (string) $input['ref'] : site_ref();
    $detail = $input['detail'] ?? null;
    if (is_string($detail)) {
        $detail = substr($detail, 0, 500);
    }
    site_log($ref, 'client.' . $step, [
        'detail' => $detail,
        'ua' => substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 180),
        'ip' => (string) ($_SERVER['REMOTE_ADDR'] ?? ''),
    ]);
    echo json_encode(['ok' => true, 'ref' => $ref]);
}
