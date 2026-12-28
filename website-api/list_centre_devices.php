<?php
// GET ?centre_code=  -> { ok, devices: [] }
// This database has no device-login log yet, so this always returns an empty list.
require_once __DIR__ . '/config.php';
send_cors_headers();

$centreCode = trim((string) ($_GET['centre_code'] ?? ''));
if ($centreCode === '') json_out(['ok' => false, 'message' => 'centre_code required'], 400);
json_out(['ok' => true, 'devices' => []]);
