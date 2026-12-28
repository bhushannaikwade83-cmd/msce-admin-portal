<?php
// GET ?centre_code=&search=  -> { ok, rows: [...] }  (shape matches GccTbcStudentRow)
require_once __DIR__ . '/config.php';
send_cors_headers();

$centreCode = trim((string) ($_GET['centre_code'] ?? ''));
$search = trim((string) ($_GET['search'] ?? ''));
if ($centreCode === '') json_out(['ok' => false, 'message' => 'centre_code required'], 400);

$conn = db_connect();

$sql = 'SELECT id, centre_code, student_id, mscecd, course, seat_number, exam_date, start_time, end_time,
               batch_name, student_name, student_photo_url, attendance_photo_url, entry_at,
               entry_latitude, entry_longitude
        FROM exam_students
        WHERE centre_code = ?';
$types = 's';
$params = [$centreCode];
if ($search !== '') {
    $sql .= ' AND (student_name LIKE ? OR seat_number LIKE ? OR student_id LIKE ?)';
    $like = '%' . $search . '%';
    $types .= 'sss';
    array_push($params, $like, $like, $like);
}
$sql .= ' ORDER BY seat_number ASC, id ASC';

$stmt = $conn->prepare($sql);
$stmt->bind_param($types, ...$params);
$stmt->execute();
$res = $stmt->get_result();

$rows = [];
while ($r = $res->fetch_assoc()) {
    $entryPhoto = text_or_null($r['attendance_photo_url']);
    $rows[] = [
        'id' => (string) $r['id'],
        'student_id' => text_or_null($r['student_id']),
        'mscecd' => text_or_null($r['mscecd']),
        'centre_id' => (string) $r['centre_code'],
        'centre_code' => (string) $r['centre_code'],
        'course' => text_or_null($r['course']),
        'seat_number' => text_or_null($r['seat_number']),
        'exam_date' => text_or_null($r['exam_date']),
        'start_time' => text_or_null($r['start_time']),
        'end_time' => text_or_null($r['end_time']),
        'batch_name' => text_or_null($r['batch_name']),
        'student_name' => text_or_null($r['student_name']),
        'photo' => text_or_null($r['student_photo_url']),
        'encrypted_id' => null,
        'entry_photo_url' => $entryPhoto,
        'entry_at' => text_or_null($r['entry_at']),
        'entry_latitude' => float_or_null($r['entry_latitude']),
        'entry_longitude' => float_or_null($r['entry_longitude']),
        'is_marked' => $entryPhoto !== null,
        'is_enabled' => true,
    ];
}
$stmt->close();
$conn->close();
json_out(['ok' => true, 'rows' => $rows]);
