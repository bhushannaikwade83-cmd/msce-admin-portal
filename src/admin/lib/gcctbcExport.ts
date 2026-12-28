import { fetchGccTbcStudents, type GccTbcCentre, type GccTbcStudentRow } from './gcctbcApi'
import { csvEscape } from './reportCsv'

const STUDENT_HEADER = [
  'sr_no',
  'centre_code',
  'centre_name',
  'student_id',
  'mscecd',
  'seat_number',
  'student_name',
  'course',
  'exam_date',
  'start_time',
  'end_time',
  'batch_name',
  'student_photo_url',
  'attendance_photo_url',
  'entry_time',
  'entry_latitude',
  'entry_longitude',
  'attendance_status',
]

export function isStudentPresent(s: GccTbcStudentRow): boolean {
  return !!s.entry_photo_url && s.entry_photo_url.trim() !== ''
}

function formatEntryTime(raw: string | null): string {
  if (!raw) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(raw)
  if (!m) return raw
  const [, y, mo, d, h, mi, s] = m
  return `${d}/${mo}/${y} ${h}:${mi}:${s}`
}

function downloadLines(filename: string, lines: string[][]): void {
  const text = lines.map((r) => r.map(csvEscape).join(',')).join('\n')
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function safeName(s: string): string {
  return s.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)
}

function centreFilename(centre: GccTbcCentre): string {
  return `centre_${centre.centre_code}_${safeName(centre.centre_name ?? '')}.csv`
}

function centreCounts(students: GccTbcStudentRow[]) {
  const present = students.filter(isStudentPresent).length
  return { total: students.length, present, absent: students.length - present }
}

function buildCentreLines(centre: GccTbcCentre, students: GccTbcStudentRow[]): string[][] {
  const { total, present, absent } = centreCounts(students)
  const lines: string[][] = [
    [`Centre: ${centre.centre_code} - ${centre.centre_name ?? ''} | Total Students: ${total} | Present: ${present} | Absent: ${absent}`],
    [],
    STUDENT_HEADER,
  ]
  students.forEach((s, i) => {
    const attended = isStudentPresent(s)
    lines.push([
      String(i + 1),
      centre.centre_code,
      centre.centre_name ?? '',
      s.student_id ?? '',
      s.mscecd ?? '',
      s.seat_number ?? '',
      s.student_name ?? '',
      s.course ?? '',
      s.exam_date ?? '',
      s.start_time ?? '',
      s.end_time ?? '',
      s.batch_name ?? '',
      s.photo ?? '',
      attended ? s.entry_photo_url ?? '' : '',
      attended ? formatEntryTime(s.entry_at) : '',
      attended && s.entry_latitude != null ? String(s.entry_latitude) : '',
      attended && s.entry_longitude != null ? String(s.entry_longitude) : '',
      attended ? 'Present' : 'Absent',
    ])
  })
  return lines
}

export async function exportCentreCsv(centre: GccTbcCentre): Promise<number> {
  const students = await fetchGccTbcStudents(centre.centre_code)
  downloadLines(centreFilename(centre), buildCentreLines(centre, students))
  return students.length
}

export async function exportAllCentresCsv(
  centres: GccTbcCentre[],
  onProgress?: (done: number, total: number, centreCode: string) => void,
): Promise<void> {
  const summary: string[][] = [
    ['centre_code', 'centre_name', 'total_students', 'present', 'absent'],
  ]
  let grandTotal = 0
  let grandPresent = 0
  let grandAbsent = 0

  for (let i = 0; i < centres.length; i++) {
    const centre = centres[i]
    onProgress?.(i, centres.length, centre.centre_code)
    const students = await fetchGccTbcStudents(centre.centre_code)
    const { total, present, absent } = centreCounts(students)
    grandTotal += total
    grandPresent += present
    grandAbsent += absent
    summary.push([centre.centre_code, centre.centre_name ?? '', String(total), String(present), String(absent)])
    downloadLines(centreFilename(centre), buildCentreLines(centre, students))
  }

  summary.push(['TOTAL', '', String(grandTotal), String(grandPresent), String(grandAbsent)])
  downloadLines(`all_centres_summary_${today()}.csv`, summary)
  onProgress?.(centres.length, centres.length, '')
}
