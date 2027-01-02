import { useState, type CSSProperties, type ReactNode } from 'react';
import CentresPage from './CentresPage';
import ExamStudentsPage from './ExamStudentsPage';
import GccTbcExamsPage from './GccTbcExamsPage';
import January2027ExamPage from './January2027ExamPage';

type Page =
  | 'main'
  | 'centres'
  | 'students'
  | 'gcctbc'
  | 'jan2027'
  | 'july2026'
  | 'jan2027Tab'
  | 'jan2027Batches'
  | 'jan2027Students';

/* ---------- Design tokens ---------- */
const ink = '#0f172a';
const muted = '#64748b';
const pageBg =
  'radial-gradient(1200px 500px at 50% -10%, #dbeafe 0%, transparent 60%), linear-gradient(180deg, #f8fafc 0%, #eef2f7 100%)';

type Accent = { from: string; to: string; glow: string };
const BLUE: Accent = { from: '#2563eb', to: '#1e40af', glow: 'rgba(37, 99, 235, 0.35)' };
const PURPLE: Accent = { from: '#7c3aed', to: '#5b21b6', glow: 'rgba(124, 58, 237, 0.35)' };

const pageWrap: CSSProperties = {
  minHeight: '100vh',
  background: pageBg,
  padding: '40px 20px 80px',
};

const container: CSSProperties = { maxWidth: '1100px', margin: '0 auto' };

/* Header banner */
function Banner({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '20px',
        padding: '36px 40px',
        background: 'linear-gradient(135deg, #0b1f4d 0%, #1e3a8a 55%, #2563eb 100%)',
        color: 'white',
        boxShadow: '0 20px 40px -12px rgba(15, 23, 42, 0.45), inset 0 1px 0 rgba(255,255,255,0.15)',
        marginBottom: '36px',
      }}
    >
      <div
        style={{
          position: 'absolute',
          right: '-60px',
          top: '-60px',
          width: '240px',
          height: '240px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: '30%',
          bottom: '-90px',
          width: '260px',
          height: '260px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(96,165,250,0.35) 0%, transparent 70%)',
        }}
      />
      <div style={{ position: 'relative' }}>
        <div style={{ fontSize: '12px', letterSpacing: '0.18em', opacity: 0.75, marginBottom: '8px' }}>
          MSCE ADMIN · EXAMS
        </div>
        <h1 style={{ margin: 0, fontSize: '30px', fontWeight: 800, letterSpacing: '-0.01em', color: '#ffffff' }}>{title}</h1>
        <p style={{ margin: '8px 0 0', fontSize: '15px', color: 'rgba(255,255,255,0.9)' }}>{subtitle}</p>
      </div>
    </div>
  );
}

/* Dashboard-style tile (same look as the home page tiles, no background) */
function TileCard({
  icon,
  title,
  description,
  accent,
  index,
  onClick,
}: {
  icon: string
  title: string
  description: string
  accent: { from: string; to: string }
  index: number
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="ov-tile"
      style={{ '--from': accent.from, '--to': accent.to, animationDelay: `${index * 90}ms` } as CSSProperties}
      onClick={onClick}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
        e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
      }}
    >
      <span className="ov-tile-spot" aria-hidden />
      <span className="ov-tile-icon-wrap" aria-hidden>
        <span className="ov-tile-icon">{icon}</span>
      </span>
      <span className="ov-tile-body">
        <span className="ov-tile-title">{title}</span>
        <span className="ov-tile-desc">{description}</span>
      </span>
      <span className="ov-tile-arrow" aria-hidden>→</span>
    </button>
  )
}

/* Navigation card */
function ExamCard({
  icon,
  title,
  description,
  accent,
  onClick,
}: {
  icon: string;
  title: string;
  description: string;
  accent: Accent;
  onClick: () => void;
}) {
  const restShadow = '0 12px 28px -12px rgba(15,23,42,0.18), 0 2px 6px rgba(15,23,42,0.06)';
  return (
    <button
      onClick={onClick}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-6px)';
        e.currentTarget.style.boxShadow = `0 28px 50px -14px ${accent.glow}, 0 10px 20px rgba(15,23,42,0.08)`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.boxShadow = restShadow;
      }}
      style={{
        textAlign: 'left',
        background: 'white',
        border: '1px solid rgba(15,23,42,0.06)',
        borderRadius: '18px',
        padding: 0,
        overflow: 'hidden',
        cursor: 'pointer',
        transition: 'transform 0.25s ease, box-shadow 0.25s ease',
        boxShadow: restShadow,
        minHeight: '220px',
        display: 'flex',
        flexDirection: 'column',
        WebkitBoxReflect: 'below 6px linear-gradient(transparent 85%, rgba(15,23,42,0.05))',
      } as CSSProperties}
    >
      <div style={{ height: '8px', background: `linear-gradient(90deg, ${accent.from}, ${accent.to})` }} />
      <div style={{ padding: '26px 28px 24px', display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div
          style={{
            width: '62px',
            height: '62px',
            borderRadius: '16px',
            display: 'grid',
            placeItems: 'center',
            fontSize: '30px',
            background: `linear-gradient(135deg, ${accent.from}, ${accent.to})`,
            boxShadow: `0 10px 20px -8px ${accent.glow}, inset 0 1px 0 rgba(255,255,255,0.35)`,
          }}
        >
          {icon}
        </div>
        <div style={{ marginTop: '20px', fontSize: '20px', fontWeight: 700, color: ink }}>{title}</div>
        <div style={{ marginTop: '6px', fontSize: '14px', color: muted, lineHeight: 1.5 }}>{description}</div>
        <div
          style={{
            marginTop: 'auto',
            paddingTop: '22px',
            fontSize: '14px',
            fontWeight: 600,
            color: accent.to,
          }}
        >
          Open →
        </div>
      </div>
    </button>
  );
}

/* Sub-page top bar */
function SubPageHeader({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
}) {
  return (
    <div style={container}>
      <button
        onClick={onBack}
        style={{
          marginBottom: '20px',
          padding: '9px 16px',
          borderRadius: '10px',
          border: '1px solid rgba(15,23,42,0.1)',
          background: 'white',
          color: ink,
          fontWeight: 600,
          cursor: 'pointer',
          boxShadow: '0 4px 10px -6px rgba(15,23,42,0.25)',
        }}
      >
        ← Back to Exams
      </button>
      <Banner title={title} subtitle={subtitle} />
    </div>
  );
}

function Section({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
        gap: '28px',
      }}
    >
      {children}
    </div>
  );
}

export default function ExamsPage() {
  const [currentPage, setCurrentPage] = useState<Page>('main');

  if (currentPage === 'centres') {
    return <CentresPage onBack={() => setCurrentPage('main')} />;
  }
  if (currentPage === 'students') {
    return <ExamStudentsPage onBack={() => setCurrentPage('main')} />;
  }
  if (currentPage === 'gcctbc') {
    return <GccTbcExamsPage onBack={() => setCurrentPage('main')} />;
  }
  if (currentPage === 'jan2027') {
    return <January2027ExamPage onBack={() => setCurrentPage('main')} />;
  }
  if (currentPage === 'jan2027Batches') {
    return (
      <January2027ExamPage
        initialView="batches"
        onBack={() => setCurrentPage('jan2027Tab')}
      />
    );
  }
  if (currentPage === 'jan2027Students') {
    return (
      <January2027ExamPage
        initialView="students"
        onBack={() => setCurrentPage('jan2027Tab')}
      />
    );
  }

  if (currentPage === 'july2026') {
    return (
      <div style={pageWrap}>
        <SubPageHeader
          title="July 2026 Exam"
          subtitle="Exam centres and students"
          onBack={() => setCurrentPage('main')}
        />
        <div style={{ ...container, marginTop: '8px' }}>
          <Section>
            <ExamCard
              icon="📍"
              title="Exam Centres"
              description="Manage exam centers"
              accent={BLUE}
              onClick={() => setCurrentPage('centres')}
            />
            <ExamCard
              icon="👥"
              title="Exam Students"
              description="View and manage students"
              accent={PURPLE}
              onClick={() => setCurrentPage('students')}
            />
          </Section>
        </div>
      </div>
    );
  }

  if (currentPage === 'jan2027Tab') {
    return (
      <div style={pageWrap}>
        <SubPageHeader
          title="January 2027 Exam"
          subtitle="Batches and students"
          onBack={() => setCurrentPage('main')}
        />
        <div style={{ ...container, marginTop: '8px' }}>
          <div className="ov-tiles">
            <TileCard
              icon="🗂️"
              title="Centres"
              description="Batch date, time and students"
              accent={{ from: '#ea580c', to: '#9a3412' }}
              index={0}
              onClick={() => setCurrentPage('jan2027Batches')}
            />
            <TileCard
              icon="👥"
              title="Students"
              description="Search students by seat or name"
              accent={{ from: '#7c3aed', to: '#5b21b6' }}
              index={1}
              onClick={() => setCurrentPage('jan2027Students')}
            />
          </div>
        </div>
      </div>
    );
  }

  const mainTiles: { icon: string; title: string; description: string; accent: Accent; page: Page }[] = [
    { icon: '🗓️', title: 'July 2026 Exam', description: 'Exam centres and students', accent: BLUE, page: 'july2026' },
    { icon: '📲', title: '11 Centres Re Exam 2026', description: 'Re-exam for 11 centres', accent: PURPLE, page: 'gcctbc' },
    { icon: '📅', title: 'January 2027 Exam', description: 'Batches and students', accent: { from: '#ea580c', to: '#9a3412', glow: 'rgba(234, 88, 12, 0.35)' }, page: 'jan2027Tab' },
  ]
  return (
    <div style={pageWrap}>
      <div style={container}>
        <div className="ov-root">
          <section className="ov-hero">
            <span className="ov-orb ov-orb-a" aria-hidden />
            <span className="ov-orb ov-orb-b" aria-hidden />
            <span className="ov-orb ov-orb-c" aria-hidden />
            <div className="ov-hero-inner">
              <div>
                <div className="ov-eyebrow">MSCE Admin · Exams</div>
                <h2 className="ov-greeting">Exams Management</h2>
                <p className="ov-sub">Manage exam centres, students and batches for every exam session.</p>
              </div>
            </div>
          </section>
          <section className="ov-grid">
            {mainTiles.map((t, i) => (
              <button
                key={t.title}
                type="button"
                className="ov-tile"
                style={
                  {
                    '--from': t.accent.from,
                    '--to': t.accent.to,
                    animationDelay: `${i * 90}ms`,
                  } as CSSProperties
                }
                onClick={() => setCurrentPage(t.page)}
                onPointerMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
                  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
                }}
              >
                <span className="ov-tile-spot" aria-hidden />
                <span className="ov-tile-icon-wrap" aria-hidden>
                  <span className="ov-tile-icon">{t.icon}</span>
                </span>
                <span className="ov-tile-body">
                  <span className="ov-tile-title">{t.title}</span>
                  <span className="ov-tile-desc">{t.description}</span>
                </span>
                <span className="ov-tile-arrow" aria-hidden>→</span>
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
