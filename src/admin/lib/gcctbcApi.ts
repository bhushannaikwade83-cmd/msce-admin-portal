/**
 * Client for the website's own PHP API (website-api/ folder), which reads the
 * EXAMSTUDENTSCENTRE11 database. It is separate from the GCC TBC exam app's
 * backend, so changes to one do not affect the other.
 *
 * Base URL: set VITE_GCCTBC_API_BASE in .env.local to override.
 */

const DEFAULT_API_BASE = 'https://api1.digitrixmedia.com/MSCE_WEBSITE_API/api'

function apiBase(): string {
  const fromEnv = (import.meta.env.VITE_GCCTBC_API_BASE as string | undefined)?.trim()
  return (fromEnv || DEFAULT_API_BASE).replace(/\/$/, '')
}

async function getJson<T>(
  path: string,
  params: Record<string, string> = {},
  base: string = apiBase(),
): Promise<T> {
  const url = new URL(`${base}/${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, value)
  }
  // no-store: the browser must not reuse an old response (the server sends max-age=86400)
  const res = await fetch(url.toString(), { cache: 'no-store' })
  if (!res.ok) {
    throw new Error(`${path} failed: HTTP ${res.status}`)
  }
  const data = await res.json()
  if (data?.ok !== true) {
    throw new Error(data?.message || `${path} failed`)
  }
  return data as T
}

export interface GccTbcCentre {
  id: string
  centre_code: string
  district_code: string | null
  centre_name: string | null
  district_name: string | null
  taluka_name: string | null
  address_line1: string | null
  pc_count: number | null
  capacity: number | null
  spare_capacity: number | null
  batch_capacity: number | null
  batch_change: number | null
  username: string | null
  login_latitude: number | null
  login_longitude: number | null
  login_at: string | null
  created_at: string
  updated_at: string
}

export interface GccTbcStudentRow {
  id: string
  student_id: string | null
  mscecd: string | null
  centre_id: string | null
  centre_code: string | null
  course: string | null
  seat_number: string | null
  exam_date: string | null
  start_time: string | null
  end_time: string | null
  batch_name: string | null
  student_name: string | null
  photo: string | null
  encrypted_id: string | null
  entry_photo_url: string | null
  entry_at: string | null
  entry_latitude: number | null
  entry_longitude: number | null
  is_marked: boolean
  is_enabled: boolean
}

export interface GccTbcDevice {
  device_id: string
  device_name: string | null
  latitude: number | null
  longitude: number | null
  first_login_at: string
  last_login_at: string
  login_count: number
}

export async function fetchGccTbcCentres(search = ''): Promise<GccTbcCentre[]> {
  const data = await getJson<{ centres: GccTbcCentre[] }>('list_centres.php', { search })
  return data.centres
}

export async function fetchGccTbcStudents(centreCode: string, search = ''): Promise<GccTbcStudentRow[]> {
  const data = await getJson<{ rows: GccTbcStudentRow[] }>('get_exam_students.php', {
    centre_code: centreCode,
    search,
  })
  return data.rows
}

export async function fetchGccTbcCentreDevices(centreCode: string): Promise<GccTbcDevice[]> {
  const data = await getJson<{ devices: GccTbcDevice[] }>('list_centre_devices.php', {
    centre_code: centreCode,
  })
  return data.devices
}

// ---- January 2027 batch and photo endpoints (read the main exam-app database) ----

export interface JanCentre {
  centre_code: string
  centre_name: string | null
  exam_type?: 'typewriting' | 'shorthand'
  batch_count: number
  student_count: number
}

export interface JanBatch {
  batch_name: string
  exam_date: string
  start_time: string | null
  end_time: string | null
  total_students: number
  photos_uploaded: number
  all_photos_uploaded: boolean
  button_active?: boolean
  attendance_button_active: boolean
}

export interface JanPhoto {
  no: number
  optional: boolean
  url: string | null
  uploaded_at: string | null
}

// January 2027 endpoints live in the exam app API folder (MSCE_EXAM_APP/api/jan2027_*.php).
const JAN_API_BASE = 'https://api1.digitrixmedia.com/MSCE_EXAM_APP/api'

export async function fetchJanCentres(date = ''): Promise<JanCentre[]> {
  const data = await getJson<{ centres: JanCentre[] }>('jan2027_batch_centres.php', { date }, JAN_API_BASE)
  return data.centres
}

export interface JanBatchStudent {
  student_name: string
  seat_no: string
  subject_name: string | null
  present: boolean
  entry_at: string | null
  entry_photo_url: string | null
  photo_url: string | null
}

export interface JanBatchStudents {
  summary: { total: number; present: number; absent: number }
  students: JanBatchStudent[]
}

export async function fetchJanBatchStudents(
  centreCode: string,
  examDate: string,
  batch: string,
  startTime = '',
): Promise<JanBatchStudents> {
  const data = await getJson<{ ok: boolean } & JanBatchStudents>(
    'jan2027_batch_students.php',
    { centre_code: centreCode, exam_date: examDate, batch, start_time: startTime },
    JAN_API_BASE,
  )
  return { summary: data.summary, students: data.students }
}

/** Turns a batch's button or attendance flag ON/OFF in the database. Needs the server admin key. */
export async function setJanBatchFlag(input: {
  centre_code: string
  exam_date: string
  batch_name: string
  field: 'button_active' | 'attendance_button_active'
  value: 0 | 1
  adminKey: string
}): Promise<void> {
  const res = await fetch(`${JAN_API_BASE}/jan2027_set_batch_button.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Key': input.adminKey },
    body: JSON.stringify({
      centre_code: input.centre_code,
      exam_date: input.exam_date,
      batch_name: input.batch_name,
      field: input.field,
      value: input.value,
    }),
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) {
    throw new Error(data.message ?? `Update failed (HTTP ${res.status})`)
  }
}

export async function fetchJanCentreBatches(centreCode: string, date = ''): Promise<JanBatch[]> {
  const data = await getJson<{ batches: JanBatch[] }>(
    'jan2027_centre_batches.php',
    { centre_code: centreCode, date },
    JAN_API_BASE,
  )
  return data.batches
}

export async function fetchJanBatchPhotos(centreCode: string, batchName: string): Promise<JanPhoto[]> {
  const data = await getJson<{ photos: JanPhoto[] }>(
    'jan2027_batch_photos.php',
    { centre_code: centreCode, batch_name: batchName },
    JAN_API_BASE,
  )
  return data.photos
}
