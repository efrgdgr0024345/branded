<?php
declare(strict_types=1);

require __DIR__ . '/log.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

$ref = site_ref();

function scan_fail(string $message, int $code = 400): void
{
    global $ref;
    site_log($ref, 'scan.fail', [
        'http' => $code,
        'error' => $message,
        'ip' => (string) ($_SERVER['REMOTE_ADDR'] ?? ''),
    ]);
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $message, 'ref' => $ref], JSON_UNESCAPED_UNICODE);
    exit;
}

function scan_key(): string
{
    $env = getenv('XAI_API_KEY');
    if (is_string($env) && trim($env) !== '') {
        return trim($env);
    }
    $paths = [
        dirname(__DIR__) . '/branded-private/xai.key',
        __DIR__ . '/../branded-private/xai.key',
    ];
    foreach ($paths as $path) {
        if (!is_file($path)) {
            continue;
        }
        $text = trim((string) file_get_contents($path));
        if ($text !== '') {
            return $text;
        }
    }
    return '';
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    scan_fail('Send a photo.', 405);
}

$raw = file_get_contents('php://input');
$rawLen = is_string($raw) ? strlen($raw) : 0;
site_log($ref, 'scan.start', [
    'bytes' => $rawLen,
    'ip' => (string) ($_SERVER['REMOTE_ADDR'] ?? ''),
    'ua' => substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 180),
]);
if (!is_string($raw) || $rawLen > 2200000) {
    scan_fail('That frame is too large. Move closer and try again.');
}
$input = json_decode($raw, true);
$image = is_array($input) ? (string) ($input['image'] ?? '') : '';
if (!str_starts_with($image, 'data:image/jpeg;base64,') && !str_starts_with($image, 'data:image/png;base64,')) {
    scan_fail('Use a photo from the camera.');
}

$gate = sys_get_temp_dir() . '/branded-scan-' . hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'local'));
$last = is_file($gate) ? (int) file_get_contents($gate) : 0;
if ((int) (microtime(true) * 1000) - $last < 2500) {
    scan_fail('Give it a second between reads.');
}
file_put_contents($gate, (string) (int) (microtime(true) * 1000), LOCK_EX);

$key = scan_key();
site_log($ref, 'scan.key', ['present' => $key !== '']);
if ($key === '') {
    scan_fail('Logo reading is not set up on this server yet.');
}

$brands = json_decode((string) file_get_contents(__DIR__ . '/brands.json'), true);
if (!is_array($brands)) {
    scan_fail('The company list is missing.');
}
site_log($ref, 'scan.catalogue', ['brands' => count($brands)]);
$known = [];
$catalogue = [];
foreach ($brands as $brand) {
    if (!is_array($brand) || !isset($brand['id'], $brand['name'])) {
        continue;
    }
    $known[(string) $brand['id']] = true;
    $catalogue[] = $brand['id'] . ' = ' . $brand['name'] . ' (' . ($brand['kind'] ?? '') . ')';
}

$prompt = implode("\n", [
    'Find the single most prominent commercial brand logo: on clothing, a price tag, packaging, or a shopfront.',
    'Reply with JSON only, no markdown:',
    '{"brandId": string|null, "item": string, "priceAud": number|null, "priceSeen": boolean, "x": number, "y": number}',
    'brandId MUST be one of these ids, or null if none of them is visible:',
    implode("\n", $catalogue),
    'item is a short name for the thing (milk, running shoe). Use "this sale" if unclear.',
    'priceAud is an Australian dollar amount ONLY if it is printed in the photo. Otherwise null.',
    'priceSeen is true only when you read a price. Never guess a brand or a price.',
    'x and y are the center of the price tag if one is visible, otherwise the center of the logo.',
    'x is a fraction of image width (0 left, 1 right). y is a fraction of image height (0 top, 1 bottom).',
]);

$payload = json_encode([
    'model' => 'grok-4.5',
    'temperature' => 0,
    'max_tokens' => 220,
    'messages' => [[
        'role' => 'user',
        'content' => [
            ['type' => 'image_url', 'image_url' => ['url' => $image, 'detail' => 'low']],
            ['type' => 'text', 'text' => $prompt],
        ],
    ]],
], JSON_UNESCAPED_UNICODE);

$ch = curl_init('https://api.x.ai/v1/chat/completions');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => $payload,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Authorization: Bearer ' . $key,
    ],
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 40,
]);
$body = curl_exec($ch);
$code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
$err = curl_error($ch);
unset($ch);
site_log($ref, 'scan.api', [
    'http' => $code,
    'curl' => $err,
    'bytes' => is_string($body) ? strlen($body) : 0,
]);
if ($body === false || $code !== 200) {
    scan_fail('Could not read that frame.');
}

$decoded = json_decode((string) $body, true);
$text = (string) ($decoded['choices'][0]['message']['content'] ?? '');
$start = strpos($text, '{');
$end = strrpos($text, '}');
if ($start === false || $end === false || $end <= $start) {
    scan_fail('Could not read that frame.');
}
$hit = json_decode(substr($text, $start, $end - $start + 1), true);
if (!is_array($hit)) {
    scan_fail('Could not read that frame.');
}
$brandId = isset($hit['brandId']) && is_string($hit['brandId']) ? strtolower(trim($hit['brandId'])) : null;
if ($brandId !== null && !isset($known[$brandId])) {
    $brandId = null;
}
$price = isset($hit['priceAud']) && is_numeric($hit['priceAud']) ? (float) $hit['priceAud'] : null;
if ($price !== null && ($price <= 0 || $price >= 1000000)) {
    $price = null;
}
$x = isset($hit['x']) && is_numeric($hit['x']) ? min(1, max(0, (float) $hit['x'])) : 0.5;
$y = isset($hit['y']) && is_numeric($hit['y']) ? min(1, max(0, (float) $hit['y'])) : 0.45;
$item = isset($hit['item']) && is_string($hit['item']) && trim($hit['item']) !== '' ? substr(trim($hit['item']), 0, 80) : 'this sale';
site_log($ref, 'scan.hit', [
    'brandId' => $brandId,
    'item' => $item,
    'priceAud' => $price,
    'priceSeen' => !empty($hit['priceSeen']) && $price !== null,
    'x' => $x,
    'y' => $y,
]);

echo json_encode([
    'ok' => true,
    'ref' => $ref,
    'hit' => [
        'brandId' => $brandId,
        'item' => $item,
        'priceAud' => $price,
        'priceSeen' => !empty($hit['priceSeen']) && $price !== null,
        'x' => $x,
        'y' => $y,
    ],
], JSON_UNESCAPED_UNICODE);
