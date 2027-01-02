<?php
// ============================================================================
// Website API — config + helpers (database: EXAMSTUDENTSCENTRE11)
// Separate from the GCC TBC exam app's backend on purpose. Secrets are read from
// website-api/.env (gitignored) — never hardcode them here.
// ============================================================================

$__envFile = __DIR__ . '/.env';
$__env = file_exists($__envFile) ? (parse_ini_file($__envFile) ?: []) : [];

function cfg(string $key, $default = null) {
    global $__env;
    if (isset($__env[$key]) && $__env[$key] !== '') return $__env[$key];
    $v = getenv($key);
    return ($v !== false && $v !== '') ? $v : $default;
}

define('DB_HOST', (string) cfg('DB_HOST', 'localhost'));
define('DB_PORT', (int) cfg('DB_PORT', 3306));
define('DB_NAME', (string) cfg('DB_NAME', ''));
define('DB_USER', (string) cfg('DB_USER', ''));
define('DB_PASS', (string) cfg('DB_PASS', ''));

$ALLOWED_ORIGINS = array_values(array_filter(array_map('trim', explode(',', (string) cfg(
    'CORS_ORIGINS',
    'https://app.msceattendanceapp.in,http://localhost:5173,http://localhost:5174,http://localhost:5175'
)))));

function json_out($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function send_cors_headers(): void {
    global $ALLOWED_ORIGINS;
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && in_array($origin, $ALLOWED_ORIGINS, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
    }
    header('Access-Control-Allow-Methods: GET, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Max-Age: 86400');
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function db_connect(): mysqli {
    if (DB_NAME === '' || DB_USER === '') {
        json_out(['ok' => false, 'message' => 'Server not configured: create website-api/.env'], 500);
    }
    mysqli_report(MYSQLI_REPORT_OFF);
    $conn = @new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME, DB_PORT);
    if ($conn->connect_error) {
        error_log('website-api DB connect failed: ' . $conn->connect_error);
        json_out(['ok' => false, 'message' => 'Database connection failed'], 500);
    }
    $conn->set_charset('utf8mb4');
    return $conn;
}

function text_or_null($v): ?string {
    if ($v === null) return null;
    $s = trim((string) $v);
    return $s === '' ? null : $s;
}

function float_or_null($v): ?float {
    return ($v === null || $v === '') ? null : (float) $v;
}

// Main exam-app database (digitrix_MSCE_EXAM_APP): holds batch_details, batch_photos and
// exam_centres, which the January 2027 batch and photo screens read. Set MAIN_DB_* in .env.
function main_db_connect(): mysqli {
    $name = (string) cfg('MAIN_DB_NAME', '');
    $user = (string) cfg('MAIN_DB_USER', '');
    if ($name === '' || $user === '') {
        json_out(['ok' => false, 'message' => 'Main DB not configured: set MAIN_DB_* in website-api/.env'], 500);
    }
    mysqli_report(MYSQLI_REPORT_OFF);
    $conn = @new mysqli(
        (string) cfg('MAIN_DB_HOST', 'localhost'),
        $user,
        (string) cfg('MAIN_DB_PASS', ''),
        $name,
        (int) cfg('MAIN_DB_PORT', 3306)
    );
    if ($conn->connect_error) {
        error_log('website-api main DB connect failed: ' . $conn->connect_error);
        json_out(['ok' => false, 'message' => 'Main database connection failed'], 500);
    }
    $conn->set_charset('utf8mb4');
    return $conn;
}
