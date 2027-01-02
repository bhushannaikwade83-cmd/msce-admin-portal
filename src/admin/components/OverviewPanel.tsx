import { useEffect, useState, type CSSProperties } from 'react'
import type { DashboardTab } from '../layouts/DashboardLayout'

type TileMeta = { label: string; description: string; icon: string; from: string; to: string }

// Same labels and icons as the navbar; each tile opens that page.
const TILE_META: Partial<Record<DashboardTab, TileMeta>> = {
  admins: { label: 'Admins & Access', description: 'Institute admins, invites and access status', icon: '🔐', from: '#1d4ed8', to: '#1e3a8a' },
  instructors: { label: 'Instructors', description: 'Instructor records and assignments', icon: '👨‍🏫', from: '#0f766e', to: '#115e59' },
  institutes: { label: 'Institutes', description: 'Browse and manage registered institutes', icon: '🏫', from: '#7c3aed', to: '#5b21b6' },
  add: { label: 'Add Institute', description: 'Register a new institution', icon: '➕', from: '#ea580c', to: '#9a3412' },
  exams: { label: 'Exams', description: 'Exam centres, batches and entries', icon: '📝', from: '#db2777', to: '#9d174d' },
  students: { label: 'Students', description: 'Search and open student records', icon: '👨‍🎓', from: '#0891b2', to: '#155e75' },
  addstudent: { label: 'Add Student', description: 'Add a student to an institute', icon: '➕', from: '#16a34a', to: '#166534' },
  bulkimport: { label: 'Bulk Import (PDF)', description: 'Import students from PDF lists', icon: '📄', from: '#a16207', to: '#713f12' },
  quicksearch: { label: 'Quick Search', description: 'Find any student or institute fast', icon: '🔍', from: '#4f46e5', to: '#312e81' },
  integrity: { label: 'Cheat watch', description: 'Attendance and integrity alerts', icon: '🛡️', from: '#dc2626', to: '#991b1b' },
  reports: { label: 'Reports', description: 'Attendance and exam reports', icon: '📑', from: '#475569', to: '#1e293b' },
}

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

export function OverviewPanel({
  tabs,
  onOpen,
}: {
  tabs: DashboardTab[]
  onOpen: (t: DashboardTab) => void
}) {
  const now = useClock()
  const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const time = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const items = tabs.filter((t) => t !== 'overview' && TILE_META[t])

  return (
    <div className="ov-root">
      <section className="ov-hero">
        <span className="ov-orb ov-orb-a" aria-hidden />
        <span className="ov-orb ov-orb-b" aria-hidden />
        <span className="ov-orb ov-orb-c" aria-hidden />
        <div className="ov-hero-inner">
          <div>
            <div className="ov-eyebrow">MSCE Admin Portal · Operations Console</div>
            <h2 className="ov-greeting">{greeting}, Admin</h2>
            <p className="ov-sub">Choose a section to get started. Everything is connected to the mobile app.</p>
          </div>
          <div className="ov-clock">
            <div className="ov-clock-time">{time}</div>
            <div className="ov-clock-date">{date}</div>
          </div>
        </div>
      </section>

      <section className="ov-grid">
        {items.map((id, i) => {
          const m = TILE_META[id]!
          const style = {
            '--from': m.from,
            '--to': m.to,
            animationDelay: `${i * 70}ms`,
          } as CSSProperties
          return (
            <button
              key={id}
              type="button"
              className="ov-tile"
              style={style}
              onClick={() => onOpen(id)}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
                e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
              }}
            >
              <span className="ov-tile-spot" aria-hidden />
              <span className="ov-tile-icon-wrap" aria-hidden>
                <span className="ov-tile-icon">{m.icon}</span>
              </span>
              <span className="ov-tile-body">
                <span className="ov-tile-title">{m.label}</span>
                <span className="ov-tile-desc">{m.description}</span>
              </span>
              <span className="ov-tile-arrow" aria-hidden>→</span>
            </button>
          )
        })}
      </section>
    </div>
  )
}
