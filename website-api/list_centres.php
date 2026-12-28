<?php
// GET ?search=  -> { ok, centres: [...] }  (shape matches src/admin/lib/gcctbcApi.ts GccTbcCentre)
require_once __DIR__ . '/config.php';
send_cors_headers();

$search = trim((string) ($_GET['search'] ?? ''));
$conn = db_connect();

$sql = 'SELECT centre_code, centre_name FROM exam_centres';
$params = [];
$types = '';
if ($search !== '') {
    $sql .= ' WHERE centre_code LIKE ? OR centre_name LIKE ?';
    $like = '%' . $search . '%';
    $params = [$like, $like];
    $types = 'ss';
}
$sql .= ' ORDER BY centre_code ASC';

$stmt = $conn->prepare($sql);
if ($types !== '') $stmt->bind_param($types, ...$params);
$stmt->execute();
$res = $stmt->get_result();

$centres = [];
while ($r = $res->fetch_assoc()) {
    $centres[] = [
        'id' => (string) $r['centre_code'],
        'centre_code' => (string) $r['centre_code'],
        'district_code' => null,
        'centre_name' => text_or_null($r['centre_name']),
        'district_name' => null,
        'taluka_name' => null,
        'address_line1' => null,
        'pc_count' => null,
        'capacity' => null,
        'spare_capacity' => null,
        'batch_capacity' => null,
        'batch_change' => null,
        'username' => null,
        'login_latitude' => null,
        'login_longitude' => null,
        'login_at' => null,
        'created_at' => '',
        'updated_at' => '',
    ];
}
$stmt->close();
$conn->close();
json_out(['ok' => true, 'centres' => $centres]);
