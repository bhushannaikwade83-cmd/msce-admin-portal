import { jsPDF } from 'jspdf'
import { fetchPortalOnboardingRows, splitPortalOnboardingRows } from './adminOnboardingPortal'
import { compareInstituteId } from './instituteSort'
import { downloadJsPdf, pdfAutoTable, pdfLastAutoTableFinalY } from './pdfDownload'
import { csvEscape } from './reportCsv'
import { getSupabase } from './supabase'
import { fetchAllPaged } from './supabasePaged'

type InstituteRecord = {
  id: string
  institute_code?: string | null
  name?: string | null
  address?: string | null
  city?: string | null
  pincode?: string | null
  state?: string | null
}

const EXCLUDED_NAME_PATTERN = /demo|test|dummy|msce/i

export type UsageStatus = 'Using app' | 'Not using app'
export type UsageReason = 'Password set' | 'Password not set' | 'No admin invite'

export type InstituteUsageRow = InstituteRecord & {
  usage: UsageStatus
  reason: UsageReason
}

export type UsageSummary = {
  total: number
  using: number
  notUsing: number
  passwordNotSet: number
  noInvite: number
}

export async function fetchInstituteUsageRows(
  options: { excludeTest?: boolean } = {},
): Promise<InstituteUsageRow[]> {
  const sb = getSupabase()
  const institutes = await fetchAllPaged<InstituteRecord>((rangeFrom, rangeTo) =>
    sb.from('institutes').select('*').order('id', { ascending: true }).range(rangeFrom, rangeTo),
  )
  const split = await splitPortalOnboardingRows(await fetchPortalOnboardingRows())
  const claimed = new Set(split.completedInvites.map((i) => i.institute_id))
  const pending = new Set(split.pendingInvites.map((i) => i.institute_id))

  const scoped = options.excludeTest
    ? institutes.filter((r) => !EXCLUDED_NAME_PATTERN.test(r.name ?? ''))
    : institutes

  const rows: InstituteUsageRow[] = scoped.map((r) => {
    if (claimed.has(r.id)) return { ...r, usage: 'Using app', reason: 'Password set' }
    if (pending.has(r.id)) return { ...r, usage: 'Not using app', reason: 'Password not set' }
    return { ...r, usage: 'Not using app', reason: 'No admin invite' }
  })

  return rows.sort((a, b) => {
    if (a.usage !== b.usage) return a.usage === 'Using app' ? -1 : 1
    return compareInstituteId(a.id, b.id)
  })
}

export function summarizeUsage(rows: InstituteUsageRow[]): UsageSummary {
  let using = 0
  let passwordNotSet = 0
  let noInvite = 0
  for (const r of rows) {
    if (r.usage === 'Using app') using += 1
    else if (r.reason === 'Password not set') passwordNotSet += 1
    else noInvite += 1
  }
  return {
    total: rows.length,
    using,
    notUsing: rows.length - using,
    passwordNotSet,
    noInvite,
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export function downloadUsageReportCsv(rows: InstituteUsageRow[]): void {
  const s = summarizeUsage(rows)
  const lines: string[][] = [
    [
      `Total institutes: ${s.total} | Using app: ${s.using} | Not using app: ${s.notUsing} (Password not set: ${s.passwordNotSet}, No admin invite: ${s.noInvite})`,
    ],
    [],
    ['institute_code', 'institute_name', 'address', 'city', 'pincode', 'state', 'usage_status', 'reason'],
    ...rows.map((r) => [
      r.institute_code ?? '',
      r.name ?? '',
      r.address ?? '',
      r.city ?? '',
      r.pincode ?? '',
      r.state ?? '',
      r.usage,
      r.reason,
    ]),
  ]
  const text = lines.map((r) => r.map(csvEscape).join(',')).join('\n')
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Institute_App_Usage_${today()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

const TABLE_THEME = {
  styles: { fontSize: 8, cellPadding: 1.5 },
  headStyles: { fillColor: [0, 102, 204] as [number, number, number] },
}

export function downloadUsageReportPdf(rows: InstituteUsageRow[], generatedAt = new Date()): void {
  const s = summarizeUsage(rows)
  const using = rows.filter((r) => r.usage === 'Using app')
  const notUsing = rows.filter((r) => r.usage === 'Not using app')
  const margin = 10

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text('MSCE Admin Portal - Institute App Usage Report', margin, 15)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(`Generated: ${generatedAt.toLocaleString('en-IN')}`, margin, 21)

  pdfAutoTable(doc, {
    startY: 26,
    margin: { left: margin, right: margin },
    head: [['Category', 'Institutes']],
    body: [
      ['Total institutes', String(s.total)],
      ['Using app (password set)', String(s.using)],
      ['Not using app (total)', String(s.notUsing)],
      ['   - Password not set', String(s.passwordNotSet)],
      ['   - No admin invite', String(s.noInvite)],
    ],
    columnStyles: { 1: { halign: 'right' } },
    ...TABLE_THEME,
  })

  let y = (pdfLastAutoTableFinalY(doc) ?? 26) + 8
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text(`Using the app (${using.length})`, margin, y)
  pdfAutoTable(doc, {
    startY: y + 3,
    margin: { left: margin, right: margin },
    head: [['Code', 'Institute name', 'Address', 'City', 'Pincode', 'State']],
    body: using.map((r) => [
      r.institute_code ?? '',
      r.name ?? '',
      r.address ?? '',
      r.city ?? '',
      r.pincode ?? '',
      r.state ?? '',
    ]),
    ...TABLE_THEME,
  })

  y = (pdfLastAutoTableFinalY(doc) ?? y) + 8
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  if (y > doc.internal.pageSize.getHeight() - 30) {
    doc.addPage()
    y = margin
  }
  doc.text(`Not using the app (${notUsing.length})`, margin, y)
  pdfAutoTable(doc, {
    startY: y + 3,
    margin: { left: margin, right: margin },
    head: [['Code', 'Institute name', 'Address', 'City', 'Pincode', 'State', 'Reason']],
    body: notUsing.map((r) => [
      r.institute_code ?? '',
      r.name ?? '',
      r.address ?? '',
      r.city ?? '',
      r.pincode ?? '',
      r.state ?? '',
      r.reason,
    ]),
    ...TABLE_THEME,
  })

  downloadJsPdf(doc, `Institute_App_Usage_${today()}.pdf`)
}

export type AttendanceSplit = {
  passwordSetTotal: number
  marking: InstituteUsageRow[]
  notMarking: InstituteUsageRow[]
}

async function hasAttendanceRows(table: string, instituteId: string): Promise<boolean | null> {
  const sb = getSupabase()
  const { count, error } = await sb
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq('institute_id', instituteId)
  if (error) return null
  return (count ?? 0) > 0
}

export async function fetchAttendanceSplit(): Promise<AttendanceSplit> {
  const all = await fetchInstituteUsageRows()
  const passwordSet = all.filter((r) => r.usage === 'Using app')
  const marking = new Set<string>()
  const CONCURRENCY = 8

  for (let i = 0; i < passwordSet.length; i += CONCURRENCY) {
    const batch = passwordSet.slice(i, i + CONCURRENCY)
    const results = await Promise.all(
      batch.map(async (r) => {
        const attendance = await hasAttendanceRows('attendance', r.id)
        if (attendance === true) return true
        const teacher = await hasAttendanceRows('teacher_attendance', r.id)
        if (attendance === null && teacher === null) throw new Error(`Attendance check failed for ${r.institute_code ?? r.id}`)
        return teacher === true
      }),
    )
    batch.forEach((r, j) => {
      if (results[j]) marking.add(r.id)
    })
  }

  return {
    passwordSetTotal: passwordSet.length,
    marking: passwordSet.filter((r) => marking.has(r.id)),
    notMarking: passwordSet.filter((r) => !marking.has(r.id)),
  }
}

export function downloadAttendanceSplitCsv(split: AttendanceSplit): void {
  const lines: string[][] = [
    [
      `Password set institutes: ${split.passwordSetTotal} | Marking attendance: ${split.marking.length} | Not marking attendance: ${split.notMarking.length}`,
    ],
    [],
    ['institute_code', 'institute_name', 'address', 'city', 'pincode', 'state', 'attendance_status'],
    ...split.marking.map((r) => [
      r.institute_code ?? '', r.name ?? '', r.address ?? '', r.city ?? '', r.pincode ?? '', r.state ?? '', 'Marking attendance',
    ]),
    ...split.notMarking.map((r) => [
      r.institute_code ?? '', r.name ?? '', r.address ?? '', r.city ?? '', r.pincode ?? '', r.state ?? '', 'Not marking attendance',
    ]),
  ]
  const text = lines.map((r) => r.map(csvEscape).join(',')).join('\n')
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Attendance_Split_${today()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadAttendanceSplitPdf(split: AttendanceSplit, generatedAt = new Date()): void {
  const margin = 10
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text('MSCE Admin Portal - Password Set Institutes: Attendance Report', margin, 15)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(`Generated: ${generatedAt.toLocaleString('en-IN')}`, margin, 21)

  pdfAutoTable(doc, {
    startY: 26,
    margin: { left: margin, right: margin },
    head: [['Category', 'Institutes']],
    body: [
      ['Password set (using app)', String(split.passwordSetTotal)],
      ['Marking attendance', String(split.marking.length)],
      ['Not marking attendance', String(split.notMarking.length)],
    ],
    columnStyles: { 1: { halign: 'right' } },
    ...TABLE_THEME,
  })

  const bodyOf = (list: InstituteUsageRow[]) =>
    list.map((r) => [r.institute_code ?? '', r.name ?? '', r.address ?? '', r.city ?? '', r.pincode ?? '', r.state ?? ''])
  const head = [['Code', 'Institute name', 'Address', 'City', 'Pincode', 'State']]

  let y = (pdfLastAutoTableFinalY(doc) ?? 26) + 8
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text(`Marking attendance (${split.marking.length})`, margin, y)
  pdfAutoTable(doc, { startY: y + 3, margin: { left: margin, right: margin }, head, body: bodyOf(split.marking), ...TABLE_THEME })

  y = (pdfLastAutoTableFinalY(doc) ?? y) + 8
  if (y > doc.internal.pageSize.getHeight() - 30) {
    doc.addPage()
    y = margin
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text(`Not marking attendance (${split.notMarking.length})`, margin, y)
  pdfAutoTable(doc, { startY: y + 3, margin: { left: margin, right: margin }, head, body: bodyOf(split.notMarking), ...TABLE_THEME })

  downloadJsPdf(doc, `Attendance_Split_${today()}.pdf`)
}

export type NoFacePhotoRow = {
  institute_code: string | null
  name: string | null
  totalStudents: number
}

/**
 * Institutes that have at least one student and where every student has
 * face_photo_url null/empty. Institutes with zero students are skipped.
 */
export type NoFacePhotoReport = {
  totalInstitutes: number
  rows: NoFacePhotoRow[]
}

export async function fetchInstitutesNoFacePhoto(): Promise<NoFacePhotoReport> {
  const sb = getSupabase()
  const institutes = await fetchAllPaged<InstituteRecord>((rangeFrom, rangeTo) =>
    sb.from('institutes').select('id,institute_code,name').order('id', { ascending: true }).range(rangeFrom, rangeTo),
  )
  const students = await fetchAllPaged<{ id: string; institute_id: string; face_photo_url: string | null }>((rangeFrom, rangeTo) =>
    sb.from('students').select('id,institute_id,face_photo_url').order('id', { ascending: true }).range(rangeFrom, rangeTo),
  )

  const stats = new Map<string, { total: number; withPhoto: number }>()
  for (const s of students) {
    const cur = stats.get(s.institute_id) ?? { total: 0, withPhoto: 0 }
    cur.total += 1
    if (s.face_photo_url && s.face_photo_url.trim() !== '') cur.withPhoto += 1
    stats.set(s.institute_id, cur)
  }

  const rows = institutes
    .map((i) => ({ i, st: stats.get(i.id) }))
    .filter((x): x is { i: InstituteRecord; st: { total: number; withPhoto: number } } => !!x.st && x.st.total > 0 && x.st.withPhoto === 0)
    .map((x) => ({ institute_code: x.i.institute_code ?? null, name: x.i.name ?? null, totalStudents: x.st.total }))
    .sort((a, b) => compareInstituteId(a.institute_code ?? '', b.institute_code ?? ''))
  return { totalInstitutes: institutes.length, rows }
}

export function downloadNoFacePhotoCsv(report: NoFacePhotoReport): void {
  const rows = report.rows
  const totalStudents = rows.reduce((sum, r) => sum + r.totalStudents, 0)
  const lines: string[][] = [
    [`Total institutes: ${report.totalInstitutes} | Institutes with no face photo: ${rows.length} | Students in these institutes: ${totalStudents}`],
    [],
    ['institute_no', 'institute_name', 'total_students'],
    ...rows.map((r) => [r.institute_code ?? '', r.name ?? '', String(r.totalStudents)]),
  ]
  const text = lines.map((r) => r.map(csvEscape).join(',')).join('\n')
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Institutes_No_Face_Photo_${today()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadNoFacePhotoPdf(report: NoFacePhotoReport, generatedAt = new Date()): void {
  const rows = report.rows
  const totalStudents = rows.reduce((sum, r) => sum + r.totalStudents, 0)
  const margin = 10
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text('MSCE Admin Portal - Institutes With No Face Photo', margin, 15)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(`Generated: ${generatedAt.toLocaleString('en-IN')}`, margin, 21)
  doc.text(
    `Total institutes: ${report.totalInstitutes} | Institutes with no face photo: ${rows.length} | Total students in these institutes: ${totalStudents}`,
    margin,
    26,
  )

  pdfAutoTable(doc, {
    startY: 31,
    margin: { left: margin, right: margin },
    head: [['Institute no', 'Institute name', 'Total students']],
    body: rows.map((r) => [r.institute_code ?? '', r.name ?? '', String(r.totalStudents)]),
    columnStyles: { 2: { halign: 'right' } },
    ...TABLE_THEME,
  })

  downloadJsPdf(doc, `Institutes_No_Face_Photo_${today()}.pdf`)
}
