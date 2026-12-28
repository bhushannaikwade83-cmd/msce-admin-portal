import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '../hooks/useAuth'
import {
  formatGpsPair,
  gpsLatitude,
  gpsLongitude,
  gpsUpdatedAt,
  type PortalGpsAdminLine,
  type PortalGpsSettingRow,
} from '../lib/instituteGpsPortal'
import { sortByInstituteId } from '../lib/instituteSort'
import {
  filterInstitutesByPortalPrefixes,
  findPortalDistrictByKey,
  findPortalDistrictForPrefixes,
  instituteRowMatchesPrefixes,
} from '../lib/portalDistricts'
import { fetchPortalInstituteAdminInvites } from '../lib/portalInstituteAdminInvites'
import { downloadInstituteDirectoryPdf } from '../lib/instituteDirectoryPdf'
import {
  downloadAttendanceSplitCsv,
  downloadAttendanceSplitPdf,
  downloadNoFacePhotoCsv,
  downloadNoFacePhotoPdf,
  downloadUsageReportCsv,
  downloadUsageReportPdf,
  fetchAttendanceSplit,
  fetchInstituteUsageRows,
  fetchInstitutesNoFacePhoto,
  summarizeUsage,
} from '../lib/instituteUsageReport'
import { usePortalAccess } from '../context/portal-access-context'
import { InstituteDistrictFilter } from './InstituteDistrictFilter'
import { fetchAllPaged } from '../lib/supabasePaged'
import { getSupabase } from '../lib/supabase'
import { InstituteGpsDialog } from './InstituteGpsDialog'
import { InstituteReportModal } from './InstituteReportModal'
import { ModalPortal } from './ModalPortal'

const TABLE_PAGE_SIZE_DEFAULT = 50
const TABLE_PAGE_SIZE_OPTIONS = [25, 50, 100] as const

export type InstituteRow = {
  id: string
  institute_code: string | null
  name: string | null
  city: string | null
  /** Present after migration 011; omitted from API if column does not exist */
  pincode?: string | null
  state: string | null
  is_active: boolean | null
  /** GPS restriction — true = locked (app enforces geo-fence), false/null = unlocked */
  gps_locked?: boolean | null
}

type ProfileAdminRow = {
  id: string
  email: string | null
  name: string | null
  role: string | null
  institute_id: string | null
}

function isInstituteAdminRole(role: string | null | undefined): boolean {
  const r = (role ?? '').toLowerCase()
  return r === 'admin' || r === 'super_admin'
}

function chunkIds(ids: string[], size: number): string[][] {
  const out: string[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}

function buildAdminGpsLines(
  instituteId: string,
  profiles: ProfileAdminRow[],
  gpsRows: PortalGpsSettingRow[],
): PortalGpsAdminLine[] {
  const admins = profiles.filter(
    (p) => p.institute_id === instituteId && isInstituteAdminRole(p.role),
  )
  const gpsForInst = gpsRows.filter((g) => g.institute_id === instituteId)
  const lines: PortalGpsAdminLine[] = []
  const coveredGps = new Set<string>()

  for (const p of admins) {
    const aid = String(p.id)
    const g = gpsForInst.find((x) => String(x.admin_id) === aid)
    if (g) coveredGps.add(String(g.admin_id))
    const label = (p.email?.trim() || p.name?.trim() || aid.slice(0, 8) + '…') as string
    lines.push({
      adminId: aid,
      label,
      hasRow: !!g,
      is_locked: g?.is_locked ?? null,
      latitude: gpsLatitude(g),
      longitude: gpsLongitude(g),
      updated_at: gpsUpdatedAt(g),
    })
  }

  for (const g of gpsForInst) {
    const aid = String(g.admin_id)
    if (coveredGps.has(aid)) continue
    lines.push({
      adminId: aid,
      label: aid.length > 12 ? `${aid.slice(0, 8)}…` : aid,
      hasRow: true,
      is_locked: g.is_locked,
      latitude: gpsLatitude(g),
      longitude: gpsLongitude(g),
      updated_at: gpsUpdatedAt(g),
    })
  }

  return lines.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
}

type Props = {
  reloadToken?: number
  embedded?: boolean
  readOnly?: boolean
  onAddInstitute?: () => void
}

type InstituteEditForm = {
  name: string
  institute_code: string
  location: string
  address: string
  city: string
  district: string
  taluka: string
  pincode: string
  state: string
  country: string
  mobile_no: string
  is_active: boolean
  admin_full_name: string
  admin_mobile: string
  admin_email: string
}

function formFromInstituteRow(row: Record<string, unknown>, adminInvite?: AdminInviteRow | null): InstituteEditForm {
  const pickR = (...keys: string[]): string =>
    keys.map((k) => row[k]).find((v) => v !== null && v !== undefined && String(v) !== '')?.toString() ?? ''
  return {
    name: String(row.name ?? ''),
    institute_code: String(row.institute_code ?? ''),
    location: pickR('location'),
    address: pickR('address'),
    city: String(row.city ?? ''),
    district: pickR('district'),
    taluka: pickR('taluka'),
    pincode: String(row.pincode ?? ''),
    state: String(row.state ?? ''),
    country: pickR('country') || 'India',
    mobile_no: pickR('mobile_no'),
    is_active: row.is_active !== false,
    admin_full_name: String(adminInvite?.full_name ?? ''),
    admin_mobile: String(adminInvite?.phone ?? ''),
    admin_email: String(adminInvite?.email ?? ''),
  }
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return String(iso)
  }
}

function InstituteEditDialog({
  institute,
  onClose,
  onSaved,
}: {
  institute: InstituteRow
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<InstituteEditForm>(() =>
    formFromInstituteRow(institute as Record<string, unknown>),
  )
  const [busy, setBusy] = useState(false)
  const [loadingRow, setLoadingRow] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoadingRow(true)
    setErr(null)
    void (async () => {
      try {
        const sb = getSupabase()
        const { data, error: qErr } = await sb.from('institutes').select('*').eq('id', institute.id).single()
        if (qErr) throw qErr

        // Fetch admin invite data
        const { data: adminInvite } = await sb
          .from('admin_invites')
          .select('full_name, phone, email')
          .eq('institute_id', institute.id)
          .maybeSingle()

        if (!cancelled && data) {
          setForm(formFromInstituteRow(data as Record<string, unknown>, adminInvite as AdminInviteRow | null))
        }
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : String(e))
          setForm(formFromInstituteRow(institute as Record<string, unknown>))
        }
      } finally {
        if (!cancelled) setLoadingRow(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [institute.id])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    const name = form.name.trim()
    if (!name) {
      setErr('Name is required.')
      return
    }
    setBusy(true)
    try {
      const sb = getSupabase()
      const pin = form.pincode.replace(/\D/g, '').slice(0, 6)

      // Update institute details
      const { error: uErr } = await sb
        .from('institutes')
        .update({
          name,
          institute_code: form.institute_code.trim() || null,
          location: form.location.trim() || null,
          address: form.address.trim() || null,
          city: form.city.trim() || null,
          district: form.district.trim() || null,
          taluka: form.taluka.trim() || null,
          state: form.state.trim() || null,
          country: form.country.trim() || 'India',
          mobile_no: form.mobile_no.trim() || null,
          pincode: pin.length === 6 ? pin : null,
          is_active: form.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('id', institute.id)
      if (uErr) throw uErr

      // Update admin invite details
      const adminName = form.admin_full_name.trim()
      const adminMobile = form.admin_mobile.trim()
      const adminEmail = form.admin_email.trim().toLowerCase()

      if (adminName || adminMobile || adminEmail) {
        const { error: adminErr } = await sb
          .from('admin_invites')
          .update({
            full_name: adminName || null,
            phone: adminMobile || null,
            email: adminEmail || null,
          })
          .eq('institute_id', institute.id)
        if (adminErr && adminErr.code !== 'PGRST116') {
          // PGRST116 = no rows found, which is ok if no invite exists yet
          throw adminErr
        }
      }

      onSaved()
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const inputDisabled = busy || loadingRow

  return (
    <ModalPortal>
      <div
        className="modal-overlay"
        role="dialog"
        aria-modal
        aria-labelledby="inst-edit-title"
        onClick={onClose}
      >
        <div
          className="modal-panel modal-panel-institute-edit card-elevated"
          onClick={(e) => e.stopPropagation()}
        >
        <div className="modal-head">
          <h2 id="inst-edit-title" style={{ margin: 0, fontSize: '1.05rem' }}>
            Edit institute
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>
            ✕
          </button>
        </div>
        <p className="modal-subtitle">
          Update institute details in the database. Changes apply immediately after you save.
        </p>
        <span className="modal-institute-id-badge">
          Institute ID <code>{institute.id}</code>
        </span>
        {err ? <p className="error" style={{ marginTop: '0.75rem' }}>{err}</p> : null}
        {loadingRow ? <p className="muted small" style={{ marginTop: '0.75rem' }}>Loading institute…</p> : null}
        <form className="modal-form modal-form-grid" onSubmit={(e) => void onSubmit(e)} autoComplete="off">
          <p className="form-section-label">Identity</p>
          <div className="field span-2">
            <label htmlFor="inst-edit-name">
              Name <span className="req">*</span>
            </label>
            <input
              id="inst-edit-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
              disabled={inputDisabled}
              autoComplete="organization"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-code">Institute code</label>
            <input
              id="inst-edit-code"
              type="text"
              value={form.institute_code}
              onChange={(e) => setForm((f) => ({ ...f, institute_code: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-mobile">Mobile</label>
            <input
              id="inst-edit-mobile"
              type="tel"
              inputMode="tel"
              value={form.mobile_no}
              onChange={(e) => setForm((f) => ({ ...f, mobile_no: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="tel"
            />
          </div>

          <p className="form-section-label">Location</p>
          <div className="field span-2">
            <label htmlFor="inst-edit-address">Address</label>
            <input
              id="inst-edit-address"
              type="text"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="street-address"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-city">City</label>
            <input
              id="inst-edit-city"
              type="text"
              value={form.city}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="address-level2"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-pincode">Pincode</label>
            <input
              id="inst-edit-pincode"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={form.pincode}
              onChange={(e) =>
                setForm((f) => ({ ...f, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }))
              }
              disabled={inputDisabled}
              autoComplete="postal-code"
              placeholder="6 digits"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-district">District</label>
            <input
              id="inst-edit-district"
              type="text"
              value={form.district}
              onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-taluka">Taluka</label>
            <input
              id="inst-edit-taluka"
              type="text"
              value={form.taluka}
              onChange={(e) => setForm((f) => ({ ...f, taluka: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-state">State</label>
            <input
              id="inst-edit-state"
              type="text"
              value={form.state}
              onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="address-level1"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-country">Country</label>
            <input
              id="inst-edit-country"
              type="text"
              value={form.country}
              onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="country-name"
            />
          </div>
          <div className="field span-2">
            <label htmlFor="inst-edit-location">Location (short label)</label>
            <input
              id="inst-edit-location"
              type="text"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="off"
            />
          </div>

          <p className="form-section-label">Status</p>
          <div className="field span-2 field-checkbox">
            <input
              id="inst-edit-active"
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              disabled={inputDisabled}
            />
            <label htmlFor="inst-edit-active">
              Institute is active (visible in app listings when your RLS allows)
            </label>
          </div>

          <p className="form-section-label">Admin details</p>
          <div className="field span-2">
            <label htmlFor="inst-edit-admin-name">Admin full name</label>
            <input
              id="inst-edit-admin-name"
              type="text"
              value={form.admin_full_name}
              onChange={(e) => setForm((f) => ({ ...f, admin_full_name: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="name"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-admin-mobile">Admin mobile number</label>
            <input
              id="inst-edit-admin-mobile"
              type="tel"
              inputMode="tel"
              value={form.admin_mobile}
              onChange={(e) => setForm((f) => ({ ...f, admin_mobile: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="tel"
            />
          </div>
          <div className="field">
            <label htmlFor="inst-edit-admin-email">Admin email ID</label>
            <input
              id="inst-edit-admin-email"
              type="email"
              value={form.admin_email}
              onChange={(e) => setForm((f) => ({ ...f, admin_email: e.target.value }))}
              disabled={inputDisabled}
              autoComplete="email"
            />
          </div>

          <p className="form-section-label span-2">GPS</p>
          <p className="muted small span-2" style={{ margin: 0, lineHeight: 1.45 }}>
            Per-admin GPS: use <strong>Clear GPS</strong> in the institutes table to save the current location as
            previous and set coordinates to null. The institute admin sets the new location in the app; the app locks GPS
            after save.
          </p>

          <div className="modal-form-actions span-2">
            <button type="button" className="btn btn-ghost" disabled={inputDisabled} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={inputDisabled}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
        </div>
      </div>
    </ModalPortal>
  )
}

type AdminInviteRow = {
  institute_id: string
  full_name: string | null
  phone: string | null
  email: string | null
  claimed: boolean | null
}

type AdminAccessKind = 'pending' | 'password_set' | 'no_invite'
type AdminAccessFilter = 'all' | 'pending' | 'password_set'

function adminAccessKind(
  instituteId: string,
  invites: Record<string, AdminInviteRow | null>,
): AdminAccessKind {
  const inv = invites[instituteId]
  if (!inv) return 'no_invite'
  return inv.claimed ? 'password_set' : 'pending'
}

function computeInstituteStats(
  scope: InstituteRow[],
  invites: Record<string, AdminInviteRow | null>,
) {
  let active = 0
  let pendingPassword = 0
  let passwordSetInApp = 0
  let noAdminInvite = 0
  for (const r of scope) {
    if (r.is_active !== false) active += 1
    const kind = adminAccessKind(r.id, invites)
    if (kind === 'no_invite') noAdminInvite += 1
    else if (kind === 'password_set') passwordSetInApp += 1
    else pendingPassword += 1
  }
  return {
    total: scope.length,
    active,
    inactive: scope.length - active,
    pendingPassword,
    passwordSetInApp,
    noAdminInvite,
  }
}

export function InstituteList({
  reloadToken = 0,
  embedded = false,
  readOnly = false,
  onAddInstitute,
}: Props) {
  const { user } = useAuth()
  const portal = usePortalAccess()
  const lockedDistrict = useMemo(
    () => findPortalDistrictForPrefixes(portal.institutePrefixes),
    [portal.institutePrefixes],
  )
  const [districtKey, setDistrictKey] = useState('')
  const [rows, setRows] = useState<InstituteRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [gpsColExists, setGpsColExists] = useState<boolean | null>(null) // null = unknown yet
  /** institute_id → each admin’s GPS row (profiles + gps_settings, RLS-scoped) */
  const [gpsAdminsByInstitute, setGpsAdminsByInstitute] = useState<Record<string, PortalGpsAdminLine[]>>({})
  const [adminInvitesByInstitute, setAdminInvitesByInstitute] = useState<Record<string, AdminInviteRow | null>>({})
  const [search, setSearch] = useState('')
  const [adminAccessFilter, setAdminAccessFilter] = useState<AdminAccessFilter>('all')
  const [tablePage, setTablePage] = useState(0)
  const [tablePageSize, setTablePageSize] = useState(TABLE_PAGE_SIZE_DEFAULT)
  const [editing, setEditing] = useState<InstituteRow | null>(null)
  const [gpsEditing, setGpsEditing] = useState<{ institute: InstituteRow; line: PortalGpsAdminLine } | null>(null)
  const [reportInstitute, setReportInstitute] = useState<InstituteRow | null>(null)
  const [pdfExporting, setPdfExporting] = useState(false)
  const [usageBusy, setUsageBusy] = useState(false)
  const [attendanceBusy, setAttendanceBusy] = useState(false)
  const [noPhotoBusy, setNoPhotoBusy] = useState(false)
  const [facePhotoStats, setFacePhotoStats] = useState({ total: 0, registered: 0, notRegistered: 0 })

  // Fetch face photo stats across all institutes
  useEffect(() => {
    async function fetchFaceStats() {
      try {
        const sb = getSupabase()
        // Get registered count (NOT NULL)
        const { data: registered, error: regError } = await sb
          .from('students')
          .select('id', { count: 'exact' })
          .not('face_photo_url', 'is', null)

        // Get total count
        const { data: total, error: totalError } = await sb
          .from('students')
          .select('id', { count: 'exact' })

        if (!regError && !totalError && registered && total) {
          const regCount = registered.length
          const totalCount = total.length
          setFacePhotoStats({
            total: totalCount,
            registered: regCount,
            notRegistered: Math.max(0, totalCount - regCount),
          })
        }
      } catch {
        // Silently fail - stats are optional
      }
    }

    if (rows.length > 0) {
      void fetchFaceStats()
    }
  }, [rows])

  const effectiveDistrictKey =
    portal.mode === 'district_viewer' && lockedDistrict ? lockedDistrict.key : districtKey

  const districtFilteredRows = useMemo(() => {
    if (!effectiveDistrictKey) return rows
    const district = findPortalDistrictByKey(effectiveDistrictKey)
    if (!district) return rows
    return rows.filter((r) => instituteRowMatchesPrefixes(r, district.prefixes))
  }, [rows, effectiveDistrictKey])

  const adminAccessFilteredRows = useMemo(() => {
    if (adminAccessFilter === 'all') return districtFilteredRows
    return districtFilteredRows.filter(
      (r) => adminAccessKind(r.id, adminInvitesByInstitute) === adminAccessFilter,
    )
  }, [districtFilteredRows, adminAccessFilter, adminInvitesByInstitute])

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return adminAccessFilteredRows
    return adminAccessFilteredRows.filter((r) => {
      const searchFields = [r.name, r.institute_code, r.id, r.city, r.state, r.pincode]
      const adminInvite = adminInvitesByInstitute[r.id]
      if (adminInvite?.full_name) {
        searchFields.push(adminInvite.full_name)
      }
      return searchFields
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [adminAccessFilteredRows, search, adminInvitesByInstitute])

  const stats = useMemo(
    () => computeInstituteStats(districtFilteredRows, adminInvitesByInstitute),
    [districtFilteredRows, adminInvitesByInstitute],
  )

  const selectedDistrict = effectiveDistrictKey
    ? findPortalDistrictByKey(effectiveDistrictKey)
    : null

  const listSummary = useMemo(() => {
    if (loading) return '…'
    const totalLoaded = rows.length
    const inDistrict = districtFilteredRows.length
    const inAdminFilter = adminAccessFilteredRows.length
    const shown = filteredRows.length
    const districtLabel = selectedDistrict?.name ?? 'all districts'

    if (search.trim()) {
      const parts = [`${shown.toLocaleString('en-IN')} matching search`]
      if (adminAccessFilter !== 'all') {
        parts.push(`of ${inAdminFilter.toLocaleString('en-IN')} in filter`)
      } else if (effectiveDistrictKey) {
        parts.push(`of ${inDistrict.toLocaleString('en-IN')} in ${districtLabel}`)
      } else {
        parts.push(`of ${totalLoaded.toLocaleString('en-IN')}`)
      }
      return parts.join(' · ')
    }

    if (adminAccessFilter === 'pending') {
      const remaining = inDistrict - inAdminFilter
      return [
        `Showing ${shown.toLocaleString('en-IN')} pending password setup`,
        remaining > 0 ? `${remaining.toLocaleString('en-IN')} remaining in ${districtLabel}` : null,
        effectiveDistrictKey
          ? `${inDistrict.toLocaleString('en-IN')} in ${districtLabel} · ${totalLoaded.toLocaleString('en-IN')} total loaded`
          : `${totalLoaded.toLocaleString('en-IN')} total loaded`,
      ]
        .filter(Boolean)
        .join(' · ')
    }

    if (adminAccessFilter === 'password_set') {
      const remaining = inDistrict - inAdminFilter
      return [
        `Showing ${shown.toLocaleString('en-IN')} password set in app`,
        remaining > 0 ? `${remaining.toLocaleString('en-IN')} remaining in ${districtLabel}` : null,
        effectiveDistrictKey
          ? `${inDistrict.toLocaleString('en-IN')} in ${districtLabel} · ${totalLoaded.toLocaleString('en-IN')} total loaded`
          : `${totalLoaded.toLocaleString('en-IN')} total loaded`,
      ]
        .filter(Boolean)
        .join(' · ')
    }

    if (effectiveDistrictKey) {
      return `${shown.toLocaleString('en-IN')} in ${districtLabel} · ${totalLoaded.toLocaleString('en-IN')} total loaded`
    }
    return `${shown.toLocaleString('en-IN')} of ${totalLoaded.toLocaleString('en-IN')} shown`
  }, [
    loading,
    rows.length,
    districtFilteredRows.length,
    adminAccessFilteredRows.length,
    filteredRows.length,
    search,
    adminAccessFilter,
    effectiveDistrictKey,
    selectedDistrict?.name,
  ])

  function toggleAdminAccessFilter(next: 'pending' | 'password_set') {
    setAdminAccessFilter((current) => (current === next ? 'all' : next))
    setTablePage(0)
  }

  const tablePageCount = Math.max(1, Math.ceil(filteredRows.length / tablePageSize))
  const safeTablePage = Math.min(tablePage, tablePageCount - 1)

  const paginatedRows = useMemo(() => {
    const start = safeTablePage * tablePageSize
    return filteredRows.slice(start, start + tablePageSize)
  }, [filteredRows, safeTablePage, tablePageSize])

  useEffect(() => {
    setTablePage(0)
  }, [search, tablePageSize, effectiveDistrictKey, adminAccessFilter])

  useEffect(() => {
    setAdminAccessFilter('all')
  }, [effectiveDistrictKey])

  useEffect(() => {
    if (tablePage > tablePageCount - 1) {
      setTablePage(Math.max(0, tablePageCount - 1))
    }
  }, [tablePage, tablePageCount])

  async function exportPasswordSetCsv() {
    try {
      const sb = getSupabase()
      setError(null)
      setInfo('📊 Fetching ALL password SET institutes...')

      // Step 1: Fetch ALL admin_invites with claimed=true
      const allInvites: Array<{ institute_id: string; total_students: number }> = []
      let offset = 0
      const pageSize = 1000

      while (true) {
        const { data, error } = await sb
          .from('admin_invites')
          .select('institute_id, total_students')
          .eq('claimed', true)
          .order('institute_id', { ascending: true })
          .range(offset, offset + pageSize - 1)

        if (error) throw error
        if (!data || data.length === 0) break

        allInvites.push(
          ...data.map((row) => ({
            institute_id: (row as unknown as Record<string, string>).institute_id,
            total_students: (row as unknown as Record<string, number>).total_students ?? 0,
          })),
        )

        if (data.length < pageSize) break
        offset += pageSize
      }

      // Step 2: Fetch ALL institutes with matching IDs
      const instituteIds = allInvites.map((inv) => inv.institute_id)
      const instituteMap = new Map<string, Record<string, string>>()

      if (instituteIds.length > 0) {
        offset = 0
        while (offset < instituteIds.length) {
          const batch = instituteIds.slice(offset, offset + 1000)
          const { data: insts, error: instError } = await sb
            .from('institutes')
            .select('id, name, city, pincode, state')
            .in('id', batch)

          if (instError) throw instError
          if (insts) {
            for (const inst of insts) {
              instituteMap.set((inst as unknown as Record<string, string>).id, inst as unknown as Record<string, string>)
            }
          }
          offset += 1000
        }
      }

      // Step 3: Build CSV
      const lines: string[] = ['Sr No,Institute ID,Name,City,Pincode,State,Total Students']
      allInvites.forEach((inv, idx) => {
        const inst = instituteMap.get(inv.institute_id)
        const name = inst?.name ?? 'Unknown'
        const city = inst?.city ?? '—'
        const pincode = inst?.pincode ?? '—'
        const state = inst?.state ?? '—'
        lines.push(`${idx + 1},"${inv.institute_id}","${name}","${city}","${pincode}","${state}",${inv.total_students}`)
      })

      const csvContent = lines.join('\n')
      const blob = new Blob(['﻿' + csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `password_set_institutes_${new Date().toISOString().slice(0, 10)}.csv`
      link.click()
      URL.revokeObjectURL(url)

      setInfo(`✅ Downloaded ${allInvites.length} password SET institutes`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function exportPasswordNotSetCsv() {
    try {
      const sb = getSupabase()
      setError(null)
      setInfo('📊 Fetching ALL password NOT SET institutes...')

      // Step 1: Fetch ALL admin_invites with claimed=false
      const allInvites: Array<{ institute_id: string; total_students: number }> = []
      let offset = 0
      const pageSize = 1000

      while (true) {
        const { data, error } = await sb
          .from('admin_invites')
          .select('institute_id, total_students')
          .eq('claimed', false)
          .order('institute_id', { ascending: true })
          .range(offset, offset + pageSize - 1)

        if (error) throw error
        if (!data || data.length === 0) break

        allInvites.push(
          ...data.map((row) => ({
            institute_id: (row as unknown as Record<string, string>).institute_id,
            total_students: (row as unknown as Record<string, number>).total_students ?? 0,
          })),
        )

        if (data.length < pageSize) break
        offset += pageSize
      }

      // Step 2: Fetch ALL institutes with matching IDs
      const instituteIds = allInvites.map((inv) => inv.institute_id)
      const instituteMap = new Map<string, Record<string, string>>()

      if (instituteIds.length > 0) {
        offset = 0
        while (offset < instituteIds.length) {
          const batch = instituteIds.slice(offset, offset + 1000)
          const { data: insts, error: instError } = await sb
            .from('institutes')
            .select('id, name, city, pincode, state')
            .in('id', batch)

          if (instError) throw instError
          if (insts) {
            for (const inst of insts) {
              instituteMap.set((inst as unknown as Record<string, string>).id, inst as unknown as Record<string, string>)
            }
          }
          offset += 1000
        }
      }

      // Step 3: Build CSV
      const lines: string[] = ['Sr No,Institute ID,Name,City,Pincode,State,Total Students']
      allInvites.forEach((inv, idx) => {
        const inst = instituteMap.get(inv.institute_id)
        const name = inst?.name ?? 'Unknown'
        const city = inst?.city ?? '—'
        const pincode = inst?.pincode ?? '—'
        const state = inst?.state ?? '—'
        lines.push(`${idx + 1},"${inv.institute_id}","${name}","${city}","${pincode}","${state}",${inv.total_students}`)
      })

      const csvContent = lines.join('\n')
      const blob = new Blob(['﻿' + csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `password_not_set_institutes_${new Date().toISOString().slice(0, 10)}.csv`
      link.click()
      URL.revokeObjectURL(url)

      setInfo(`✅ Downloaded ${allInvites.length} password NOT SET institutes`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function exportDirectoryPdf() {
    if (districtFilteredRows.length === 0) return
    setPdfExporting(true)
    setError(null)
    try {
      const sb = getSupabase()

      // Fetch student counts for all institutes (optimized single query)
      const allInstIds = rows.map((r) => r.id)
      const studentCountMap = new Map<string, number>()

      // Initialize all with 0
      allInstIds.forEach((id) => studentCountMap.set(id, 0))

      // Query student counts from institute_student_counts view
      setError(null)
      setInfo('📊 Fetching student counts from view...')

      try {
        // Get counts directly from the view
        const { data: counts, error: countError } = await sb
          .from('institute_student_counts')
          .select('id, student_count')

        if (countError) {
          throw countError
        }

        // Map counts by institute_id
        if (counts && counts.length > 0) {
          for (const row of counts) {
            studentCountMap.set(row.id, row.student_count)
          }

          const filledCount = Array.from(studentCountMap.values()).filter(c => c > 0).length
          const totalStudents = Array.from(studentCountMap.values()).reduce((a, b) => a + b, 0)

          setInfo(`✅ Total: ${totalStudents} students | ${filledCount} institutes have students`)
        } else {
          setError('No student count data found')
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        throw e
      }

      // Add student counts to rows
      const rowsWithCounts = rows.map((r) => ({
        ...r,
        studentCount: studentCountMap.get(r.id) ?? 0,
      }))

      const scopeLabel = selectedDistrict?.name ?? 'All districts'
      const scopeWithCounts = districtFilteredRows.map((r) => ({
        ...r,
        studentCount: studentCountMap.get(r.id) ?? 0,
      }))

      downloadInstituteDirectoryPdf({
        scopeLabel,
        scopeInstitutes: scopeWithCounts,
        allInstitutes: rowsWithCounts,
        invitesByInstituteId: adminInvitesByInstitute,
      })
      setInfo(`PDF exported for ${scopeLabel} (${districtFilteredRows.length.toLocaleString('en-IN')} institutes).`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPdfExporting(false)
    }
  }

  async function exportUsageReport(kind: 'pdf' | 'csv') {
    try {
      setUsageBusy(true)
      setError(null)
      const usageRows = await fetchInstituteUsageRows({ excludeTest: true })
      if (kind === 'pdf') downloadUsageReportPdf(usageRows)
      else downloadUsageReportCsv(usageRows)
      const s = summarizeUsage(usageRows)
      setInfo(
        `Usage report: ${s.total} institutes · using app ${s.using} · not using ${s.notUsing} (password not set ${s.passwordNotSet}, no invite ${s.noInvite}).`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setUsageBusy(false)
    }
  }

  async function exportAttendanceSplit(kind: 'pdf' | 'csv') {
    try {
      setAttendanceBusy(true)
      setError(null)
      const split = await fetchAttendanceSplit()
      if (kind === 'pdf') downloadAttendanceSplitPdf(split)
      else downloadAttendanceSplitCsv(split)
      setInfo(
        `Password set: ${split.passwordSetTotal} · marking attendance ${split.marking.length} · not marking ${split.notMarking.length}.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAttendanceBusy(false)
    }
  }

  async function exportNoFacePhoto(kind: 'pdf' | 'csv') {
    try {
      setNoPhotoBusy(true)
      setError(null)
      const report = await fetchInstitutesNoFacePhoto()
      if (kind === 'pdf') downloadNoFacePhotoPdf(report)
      else downloadNoFacePhotoCsv(report)
      const students = report.rows.reduce((sum, r) => sum + r.totalStudents, 0)
      setInfo(
        `Total institutes: ${report.totalInstitutes} · no face photo: ${report.rows.length} institutes · ${students} students.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setNoPhotoBusy(false)
    }
  }

  const load = useCallback(async () => {
    setError(null)
    setInfo(null)
    setLoading(true)
    try {
      const sb = getSupabase()
      // select('*') avoids 400 when `pincode` column is missing (migration 011 not applied yet).
      const raw = await fetchAllPaged<InstituteRow>((rangeFrom, rangeTo) =>
        sb
          .from('institutes')
          .select('*')
          .order('id', { ascending: true })
          .range(rangeFrom, rangeTo),
      )
      const fetched = sortByInstituteId(
        portal.mode === 'district_viewer' && portal.institutePrefixes.length > 0
          ? filterInstitutesByPortalPrefixes(raw, portal.institutePrefixes)
          : raw,
      )
      setRows(fetched)
      const inviteMap = await fetchPortalInstituteAdminInvites()
      setAdminInvitesByInstitute(inviteMap)
      // Detect whether gps_locked column exists in this schema
      if (fetched.length > 0) {
        setGpsColExists('gps_locked' in fetched[0])
      }

      if (user?.id) {
        const instituteIds = fetched.map((r) => r.id)
        const chunks = chunkIds(instituteIds, 100)
        let allGps: PortalGpsSettingRow[] = []
        let allProfiles: ProfileAdminRow[] = []
        let gpsErrMsg: string | null = null
        let profErrMsg: string | null = null

        const gpsResults = await Promise.all(
          chunks.map((ch) =>
            ch.length
              ? sb.from('gps_settings').select('*').in('institute_id', ch)
              : Promise.resolve({ data: [] as PortalGpsSettingRow[], error: null }),
          ),
        )
        for (const r of gpsResults) {
          if (r.error) {
            gpsErrMsg = r.error.message
            break
          }
          allGps = allGps.concat((r.data ?? []) as PortalGpsSettingRow[])
        }

        const profResults = await Promise.all(
          chunks.map((ch) =>
            ch.length
              ? sb
                  .from('profiles')
                  .select('id,email,name,role,institute_id')
                  .in('institute_id', ch)
              : Promise.resolve({ data: [] as ProfileAdminRow[], error: null }),
          ),
        )
        for (const r of profResults) {
          if (r.error) {
            profErrMsg = r.error.message
            break
          }
          allProfiles = allProfiles.concat((r.data ?? []) as ProfileAdminRow[])
        }

        if (gpsErrMsg) {
          setGpsAdminsByInstitute({})
          setError(gpsErrMsg)
        } else {
          if (profErrMsg) setError(profErrMsg)
          const map: Record<string, PortalGpsAdminLine[]> = {}
          for (const inst of fetched) {
            map[inst.id] = buildAdminGpsLines(inst.id, allProfiles, allGps)
          }
          setGpsAdminsByInstitute(map)
        }
      } else {
        setGpsAdminsByInstitute({})
      }
    } catch (e) {
      setRows([])
      setGpsAdminsByInstitute({})
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [user?.id, portal.mode, portal.institutePrefixes])

  useEffect(() => {
    try {
      getSupabase()
    } catch {
      return
    }
    void load()
  }, [load, user, reloadToken])

  const shell = embedded ? 'dash-section institutes-page' : 'card institutes-page'

  return (
    <div className={shell}>
      <div className="card-head institutes-page-head">
        <div>
          {!embedded ? <h2>Institutes</h2> : <span className="section-kicker">Institute directory</span>}
          <p className="muted small institutes-page-lead">
            {readOnly
              ? 'View institutes in your district (filtered by institute code). Editing is disabled.'
              : 'Manage institutes in the database. New institutes are registered as active automatically.'}
          </p>
        </div>
        <div className="card-head-actions">
          {onAddInstitute ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onAddInstitute} title="Open add institute form">
              ➕ New institute
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={exportDirectoryPdf}
            disabled={loading || pdfExporting || districtFilteredRows.length === 0}
            title="Download summary + district breakdown + institute lists (pending vs completed) as PDF"
          >
            {pdfExporting ? 'PDF…' : '📄 Directory PDF'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void exportUsageReport('pdf')}
            disabled={loading || usageBusy}
            title="PDF: summary + using-app list + not-using-app list (with address)"
          >
            {usageBusy ? 'Usage…' : '📄 Usage report PDF'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void exportUsageReport('csv')}
            disabled={loading || usageBusy}
            title="CSV: summary + all institutes with usage status (using / not using) and reason"
          >
            ⬇ Usage report CSV
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void exportAttendanceSplit('pdf')}
            disabled={loading || attendanceBusy}
            title="PDF: password-set institutes split into marking attendance and not marking attendance"
          >
            {attendanceBusy ? 'Attendance…' : '📄 Attendance split PDF'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void exportAttendanceSplit('csv')}
            disabled={loading || attendanceBusy}
            title="CSV: password-set institutes with attendance_status (marking / not marking)"
          >
            ⬇ Attendance split CSV
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void exportNoFacePhoto('pdf')}
            disabled={loading || noPhotoBusy}
            title="PDF: institutes where every student has no face photo (institute no, name, total students)"
          >
            {noPhotoBusy ? 'Face photo…' : '📄 No face photo PDF'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void exportNoFacePhoto('csv')}
            disabled={loading || noPhotoBusy}
            title="CSV: institutes where every student has no face photo (institute no, name, total students)"
          >
            ⬇ No face photo CSV
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={exportPasswordSetCsv}
            disabled={loading || rows.length === 0}
            title="Download password SET institutes as CSV"
          >
            ✅ Password Set CSV
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={exportPasswordNotSetCsv}
            disabled={loading || rows.length === 0}
            title="Download password NOT SET institutes as CSV"
          >
            ❌ Password Not Set CSV
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void load()} disabled={loading}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      <InstituteDistrictFilter
        rows={rows}
        districtKey={effectiveDistrictKey}
        onDistrictKeyChange={(key) => {
          setDistrictKey(key)
          setTablePage(0)
        }}
        filteredCount={districtFilteredRows.length}
        lockedDistrict={portal.mode === 'district_viewer' ? lockedDistrict : null}
        disabled={loading}
      />

      {selectedDistrict ? (
        <p className="muted small institutes-stats-scope-hint">
          Counts below are for <strong>{selectedDistrict.name}</strong> ({districtFilteredRows.length.toLocaleString('en-IN')}{' '}
          institutes). Click a password card to filter the table.
        </p>
      ) : (
        <p className="muted small institutes-stats-scope-hint">
          Select a district to narrow counts, or click a password card to filter the table.
        </p>
      )}

      <div className="institutes-stat-grid">
        <div className="institutes-stat-card">
          <span className="institutes-stat-value">{loading ? '…' : stats.total.toLocaleString('en-IN')}</span>
          <span className="institutes-stat-label">Total institutes</span>
        </div>
        <div className="institutes-stat-card institutes-stat-card--active">
          <span className="institutes-stat-value">{loading ? '…' : stats.active.toLocaleString('en-IN')}</span>
          <span className="institutes-stat-label">Active</span>
        </div>
        <div className="institutes-stat-card institutes-stat-card--muted">
          <span className="institutes-stat-value">{loading ? '…' : stats.inactive.toLocaleString('en-IN')}</span>
          <span className="institutes-stat-label">Inactive</span>
        </div>
        <button
          type="button"
          className={`institutes-stat-card institutes-stat-card--warn institutes-stat-card--clickable${adminAccessFilter === 'pending' ? ' is-active' : ''}`}
          onClick={() => toggleAdminAccessFilter('pending')}
          aria-pressed={adminAccessFilter === 'pending'}
          disabled={loading}
        >
          <span className="institutes-stat-value">
            {loading ? '…' : stats.pendingPassword.toLocaleString('en-IN')}
          </span>
          <span className="institutes-stat-label">Pending password setup</span>
          <span className="institutes-stat-hint">
            {adminAccessFilter === 'pending'
              ? 'Click to show all in district'
              : 'Click to list only pending setup'}
          </span>
        </button>
        <button
          type="button"
          className={`institutes-stat-card institutes-stat-card--active institutes-stat-card--clickable${adminAccessFilter === 'password_set' ? ' is-active' : ''}`}
          onClick={() => toggleAdminAccessFilter('password_set')}
          aria-pressed={adminAccessFilter === 'password_set'}
          disabled={loading}
        >
          <span className="institutes-stat-value">
            {loading ? '…' : stats.passwordSetInApp.toLocaleString('en-IN')}
          </span>
          <span className="institutes-stat-label">Password set in app</span>
          <span className="institutes-stat-hint">
            {adminAccessFilter === 'password_set'
              ? 'Click to show all in district'
              : 'Click to list only password completed'}
          </span>
        </button>
      </div>

      <div className="search-bar-row institutes-search-row">
        <div className="search-bar">
          <span className="search-icon">🔍</span>
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setTablePage(0)
            }}
            placeholder="Search institutes — name, code, city, state, id…"
            className="search-input"
            aria-label="Filter institutes"
          />
          {search ? (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              ✕
            </button>
          ) : null}
        </div>
        <span className="search-count" aria-live="polite">
          {listSummary}
        </span>
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.8rem',
            padding: '0.4rem 0.8rem',
            borderRadius: '0.375rem',
            backgroundColor: 'var(--surface-hover)',
            border: '1px solid var(--border-light)',
            fontSize: '0.8rem',
            fontWeight: 600,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <span>✅</span>
              <span style={{ color: 'var(--success)' }}>{facePhotoStats.registered}</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Reg</span>
            </div>
            <span style={{ color: 'var(--border)' }}>|</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <span>⏳</span>
              <span style={{ color: 'var(--warn)' }}>{facePhotoStats.notRegistered}</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Pend</span>
            </div>
            <span style={{ color: 'var(--border)' }}>|</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <span>👥</span>
              <span style={{ color: 'var(--text)' }}>{facePhotoStats.total}</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Tot</span>
            </div>
          </div>
        </div>
        {adminAccessFilter !== 'all' ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setAdminAccessFilter('all')
              setTablePage(0)
            }}
          >
            Clear password filter
          </button>
        ) : null}
      </div>
      {error ? <p className="error">{error}</p> : null}
      {info ? <p className="success">{info}</p> : null}

      <div className="table-wrap institutes-table-wrap">
        <table className="table-dash-compact institutes-directory-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Code</th>
              <th>ID</th>
              <th>City</th>
              <th>Pincode</th>
              <th>State</th>
              <th>Admin access</th>
              <th>Active</th>
              <th title={user ? 'GPS lock status per admin' : 'GPS lock status'}>GPS</th>
              {user ? <th>Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr>
                <td colSpan={user ? 10 : 9} className="muted">
                  No rows (or configure Supabase env first).
                </td>
              </tr>
            ) : filteredRows.length === 0 && !loading ? (
              <tr>
                <td colSpan={user ? 10 : 9} className="muted">
                  {search
                    ? `No institutes match “${search}”. Clear the search box to see all ${adminAccessFilteredRows.length} row(s) in this filter.`
                    : adminAccessFilter === 'pending'
                      ? 'No institutes with pending password setup in this filter.'
                      : adminAccessFilter === 'password_set'
                        ? 'No institutes with password set in app in this filter.'
                        : effectiveDistrictKey
                          ? 'No institutes match this district filter.'
                          : 'No institutes to show.'}
                </td>
              </tr>
            ) : (
              paginatedRows.map((r) => {
                const lines = user ? (gpsAdminsByInstitute[r.id] ?? []) : []
                const isGpsLockedLegacy = r.gps_locked === true
                const invite = adminInvitesByInstitute[r.id]
                return (
                  <tr key={r.id} className={r.is_active === false ? 'inst-row-inactive' : undefined}>
                    <td className="inst-name-cell" title={r.name ?? undefined}>
                      <strong>{r.name ?? '—'}</strong>
                    </td>
                    <td title={r.institute_code ?? undefined}>{r.institute_code ?? '—'}</td>
                    <td title={r.id}>
                      <code className="tiny">{r.id}</code>
                    </td>
                    <td title={r.city ?? undefined}>{r.city ?? '—'}</td>
                    <td title={r.pincode ?? undefined}>{r.pincode ?? '—'}</td>
                    <td title={r.state ?? undefined}>{r.state ?? '—'}</td>
                    <td>
                      {invite ? (
                        <div className="small inst-admin-access-cell">
                          <div>
                            {invite.claimed ? (
                              <span className="badge badge-present">Password set in app</span>
                            ) : (
                              <span className="badge badge-half">Pending password setup</span>
                            )}
                          </div>
                          <div style={{ marginTop: '0.35rem' }}>
                            <strong>{invite.full_name ?? '—'}</strong>
                          </div>
                          <div className="muted">{invite.phone ?? '—'}</div>
                          <div className="muted">{invite.email ?? '—'}</div>
                        </div>
                      ) : (
                        <span className="badge badge-muted">No admin invite</span>
                      )}
                    </td>
                    <td>
                      {r.is_active !== false ? (
                        <span className="badge badge-present">Active</span>
                      ) : (
                        <span className="badge badge-absent">Inactive</span>
                      )}
                    </td>
                    <td>
                      {user ? (
                        lines.length === 0 ? (
                          <span
                            className="badge badge-muted"
                            title="No admin profiles or GPS rows visible for this institute (RLS or none registered)."
                          >
                            —
                          </span>
                        ) : (
                          <ul className="gps-admin-stack">
                            {lines.map((line) => {
                              const coords = formatGpsPair(line.latitude, line.longitude)
                              return (
                                <li key={line.adminId}>
                                  <div className="gps-admin-line">
                                    <span className="gps-admin-label" title={line.label}>
                                      {line.label}
                                    </span>
                                    {coords ? (
                                      <span className="gps-admin-coords" title={coords}>
                                        {coords}
                                      </span>
                                    ) : (
                                      <span
                                        className="badge badge-muted"
                                        title="No coordinates — set in app or cleared from portal"
                                      >
                                        Not set
                                      </span>
                                    )}
                                    {line.updated_at ? (
                                      <span className="gps-admin-updated" title={fmtDateTime(line.updated_at)}>
                                        {fmtDateTime(line.updated_at)}
                                      </span>
                                    ) : null}
                                    {!readOnly && coords ? (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-gps-clear institutes-action-btn"
                                        onClick={() => setGpsEditing({ institute: r, line })}
                                      >
                                        Clear GPS
                                      </button>
                                    ) : !readOnly && line.hasRow ? (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-ghost institutes-action-btn"
                                        onClick={() => setGpsEditing({ institute: r, line })}
                                      >
                                        History
                                      </button>
                                    ) : null}
                                  </div>
                                </li>
                              )
                            })}
                          </ul>
                        )
                      ) : gpsColExists === false ? (
                        <span className="badge badge-muted" title="Column gps_locked not in DB yet">
                          —
                        </span>
                      ) : (
                        <span
                          className={`gps-badge ${isGpsLockedLegacy ? 'gps-locked' : 'gps-unlocked'}`}
                          title={isGpsLockedLegacy ? 'GPS locked' : 'GPS open'}
                        >
                          {isGpsLockedLegacy ? '🔒' : '🔓'}
                        </span>
                      )}
                    </td>
                    {user ? (
                      <td className="actions-cell">
                        <div className="inst-actions-row">
                          {!readOnly ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm institutes-action-btn"
                              title="Edit institute in database"
                              onClick={() => setEditing(r)}
                            >
                              Edit
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="btn btn-primary btn-sm institutes-action-btn"
                            title="Institute tabular attendance report"
                            onClick={() => setReportInstitute(r)}
                          >
                            Report
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      {filteredRows.length > 0 ? (
        <div className="institutes-panel-pager">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={safeTablePage <= 0}
            onClick={() => setTablePage((p) => Math.max(0, p - 1))}
          >
            Previous
          </button>
          <span className="muted small institutes-pager-meta">
            Page {safeTablePage + 1} of {tablePageCount} ({filteredRows.length.toLocaleString('en-IN')} rows)
          </span>
          <label className="institutes-page-size">
            <span className="muted small">Per page</span>
            <select
              value={tablePageSize}
              onChange={(e) => {
                setTablePageSize(Number(e.target.value))
                setTablePage(0)
              }}
              aria-label="Rows per page"
            >
              {TABLE_PAGE_SIZE_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={safeTablePage >= tablePageCount - 1}
            onClick={() => setTablePage((p) => Math.min(tablePageCount - 1, p + 1))}
          >
            Next
          </button>
        </div>
      ) : null}
      {editing && !readOnly ? (
        <InstituteEditDialog
          institute={editing}
          onClose={() => setEditing(null)}
          onSaved={() => void load()}
        />
      ) : null}
      {gpsEditing && !readOnly ? (
        <InstituteGpsDialog
          institute={gpsEditing.institute}
          line={gpsEditing.line}
          onClose={() => setGpsEditing(null)}
          onSaved={() => {
            setInfo('GPS settings updated.')
            void load()
          }}
        />
      ) : null}
      {reportInstitute ? (
        <InstituteReportModal institute={reportInstitute} onClose={() => setReportInstitute(null)} />
      ) : null}
    </div>
  )
}
