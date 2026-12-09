<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
$path = __DIR__ . '/index.html';
if (!is_file($path)) {
    http_response_code(500);
    echo 'Homepage missing.';
    exit;
}
readfile($path);
