import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDashChromeSync } from '../lib/syncDashChrome'
import { SUPPORT_EMAIL } from '../../siteSupport'

export type DashboardTab =
  | 'overview'
  | 'admins'
  | 'instructors'
  | 'institutes'
  | 'add'
  | 'students'
  | 'addstudent'
  | 'bulkimport'
  | 'quicksearch'
  | 'integrity'
  | 'reports'
  | 'exams'

type Props = {
  userEmail: string | null
  districtLabel?: string | null
  readOnly?: boolean
  allowedTabs?: DashboardTab[]
  activeTab: DashboardTab
  onTab: (t: DashboardTab) => void
  onSignOut: () => void | Promise<void>
  onChangePassword?: () => void
  children: ReactNode
}

type TabDef = {
  id: DashboardTab
  label: string
  icon: string
}

const tabs: TabDef[] = [
  { id: 'overview', label: 'Dashboard', icon: '🏠' },
  { id: 'admins', label: 'Admins & Access', icon: '🔐' },
  { id: 'instructors', label: 'Instructors', icon: '👨‍🏫' },
  { id: 'institutes', label: 'Institutes', icon: '🏫' },
  { id: 'add', label: 'Add Institute', icon: '➕' },
  { id: 'exams', label: 'Exams', icon: '📝' },
  { id: 'students', label: 'Students', icon: '👨‍🎓' },
  { id: 'addstudent', label: 'Add Student', icon: '➕' },
  { id: 'bulkimport', label: 'Bulk Import (PDF)', icon: '📄' },
  { id: 'quicksearch', label: 'Quick Search', icon: '🔍' },
  { id: 'integrity', label: 'Cheat watch', icon: '🛡️' },
  { id: 'reports', label: 'Reports', icon: '📑' },
]

export function DashboardLayout({
  userEmail,
  districtLabel,
  readOnly = false,
  allowedTabs,
  activeTab,
  onTab,
  onSignOut,
  onChangePassword,
  children,
}: Props) {
  const headerRef = useRef<HTMLElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const navScrollRef = useRef<HTMLDivElement>(null)
  const [signingOut, setSigningOut] = useState(false)
  const visibleTabs = allowedTabs?.length
    ? tabs.filter((t) => allowedTabs.includes(t.id))
    : tabs
  const currentTab = visibleTabs.find((x) => x.id === activeTab) ?? visibleTabs[0]

  useDashChromeSync(headerRef, navRef)

  // Keep the active tab visible when the page changes or the window resizes.
  useEffect(() => {
    const box = navScrollRef.current
    const active = box?.querySelector<HTMLElement>('.dash-topnav-item.is-active')
    active?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [activeTab])

  function scrollNav(by: number) {
    navScrollRef.current?.scrollBy({ left: by, behavior: 'smooth' })
  }

  // Mouse wheel (vertical) moves the tab bar sideways.
  function onNavWheel(e: React.WheelEvent<HTMLDivElement>) {
    const box = navScrollRef.current
    if (!box || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
    box.scrollLeft += e.deltaY
  }

  async function handleSignOut() {
    if (signingOut) return
    setSigningOut(true)
    try {
      await onSignOut()
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="dash-shell">
      <header ref={headerRef} className="gov-portal-header dash-shell-header" role="banner">
        <div className="gov-emblem" aria-hidden>
          <img src="/images/msce_attendance_app_logo.png" alt="" className="gov-emblem-img" />
        </div>
        <div className="gov-header-text">
          <div className="gov-header-title">MSCE Attendance App Admin Portal</div>
          <div className="gov-header-subtitle">Maharashtra State Council of Examination, Pune</div>
          <div className="gov-header-designation">Bhushan Naikwade, App Developer, MSCE Attendance App</div>
        </div>
        <div className="gov-header-right dash-header-actions">
          <span className="gov-badge gov-badge-portal">{districtLabel ? 'District' : 'Admin'}</span>
          {readOnly ? <span className="gov-badge gov-badge-muted">View only</span> : null}
          <span className="gov-badge gov-badge-secure">🔒 Secure</span>
          {districtLabel ? (
            <span className="dash-district-label" title="Institutes filtered by district code prefix">
              {districtLabel}
            </span>
          ) : null}
          <span className="dash-topnav-user" title={userEmail ?? ''}>
            {userEmail ?? '—'}
          </span>
          {onChangePassword && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onChangePassword()}
              title="Change your password"
            >
              🔐 Change Password
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm dash-signout-btn"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
          >
            {signingOut ? '…' : 'Sign out'}
          </button>
        </div>
      </header>

      <nav ref={navRef} className="dash-topnav" aria-label="Main navigation">
        <button
          type="button"
          className="dash-topnav-arrow"
          aria-label="Scroll menu left"
          onClick={() => scrollNav(-220)}
        >
          ‹
        </button>
        <div ref={navScrollRef} className="dash-topnav-scroll" onWheel={onNavWheel}>
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`dash-topnav-item${activeTab === t.id ? ' is-active' : ''}`}
              onClick={() => onTab(t.id)}
            >
              <span className="dash-nav-item-icon" aria-hidden>
                {t.icon}
              </span>
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="dash-topnav-arrow"
          aria-label="Scroll menu right"
          onClick={() => scrollNav(220)}
        >
          ›
        </button>
        <div className="dash-topnav-page" aria-current="page">
          <span aria-hidden>{currentTab?.icon}</span> {currentTab?.label}
        </div>
      </nav>

      <main className="dash-main-full">
        <div className="dash-content-full">{children}</div>
        <footer className="gov-footer gov-footer-full">
          <span>
            <span className="gov-footer-stripe">
              <span className="stripe-s" />
              <span className="stripe-w" />
              <span className="stripe-g" />
            </span>
            &nbsp;© Maharashtra State Council of Examination, Pune (MSCE)
          </span>
          <span className="gov-footer-support">
            <span className="gov-footer-support-label">Support:</span>
            <span className="gov-footer-support-name">Bhushan Naikwade</span>
            <a href="tel:+919773609077">9773609077</a>
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </span>
        </footer>
      </main>
    </div>
  )
}
