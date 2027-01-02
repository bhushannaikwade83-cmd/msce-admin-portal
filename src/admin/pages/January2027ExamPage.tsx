import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  fetchJanBatchPhotos,
  fetchJanCentreBatches,
  setJanBatchFlag,
  fetchJanBatchStudents,
  type JanBatchStudents,
  fetchJanCentres,
  type JanBatch,
  type JanCentre,
  type JanPhoto,
} from '../lib/gcctbcApi';

// January 2027 exam: two screens, Batches and Students.
// Data comes from the website's PHP API (website-api/): centres, then students per centre,
// filtered to January 2027 exam dates on the client.

type View = 'menu' | 'batches' | 'students';

interface Props {
  onBack: () => void;
  /** Open directly on Batches or Students (used by the January 2027 tab). */
  initialView?: View;
}

function formatDate(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}-${m}-${y}` : iso;
}

function formatTime(t: string): string {
  return t ? t.slice(0, 5) : '—';
}

const backButtonStyle = {
  padding: '9px 16px',
  background: 'rgba(255,255,255,0.14)',
  color: '#ffffff',
  border: '1px solid rgba(255,255,255,0.35)',
  borderRadius: '999px',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 600,
  boxShadow: '0 4px 12px -6px rgba(0,0,0,0.4)',
} as const;

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '16px',
        padding: '22px 26px',
        margin: '0 0 20px',
        borderRadius: '18px',
        background: 'linear-gradient(135deg, #0b1f4d 0%, #1e3a8a 55%, #2563eb 100%)',
        boxShadow: '0 18px 36px -16px rgba(15,23,42,0.5), inset 0 1px 0 rgba(255,255,255,0.15)',
        color: '#ffffff',
      }}
    >
      <button onClick={onBack} style={backButtonStyle}>
        ← Back
      </button>
      <h1 style={{ margin: 0, color: '#ffffff', fontSize: '24px', fontWeight: 800, letterSpacing: '-0.01em' }}>{title}</h1>
    </div>
  );
}

// ---------- Batches: centre -> batches -> seating photos ----------
function formatDateTime(v: string | null): string {
  if (!v) return '—';
  return v.replace('T', ' ').slice(0, 16);
}

type ExamType = 'typewriting' | 'shorthand'

function CentresView({ onBack, onPick, examType }: { onBack: () => void; onPick: (c: JanCentre) => void; examType: ExamType }) {
  const [centres, setCentres] = useState<JanCentre[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetchJanCentres('')
      .then(setCentres)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load centres'))
      .finally(() => setLoading(false));
  }, []);

  const typeOf = (c: JanCentre) => c.exam_type ?? 'typewriting';
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return centres.filter(
      (c) =>
        typeOf(c) === examType &&
        (!q || c.centre_code.toLowerCase().includes(q) || (c.centre_name ?? '').toLowerCase().includes(q)),
    );
  }, [centres, search, examType]);

  const accent = examType === 'shorthand'
    ? { from: '#7c3aed', to: '#5b21b6', soft: '#f5f3ff', label: 'Shorthand' }
    : { from: '#2563eb', to: '#1e40af', soft: '#eff6ff', label: 'Typewriting' }
  const totalBatches = visible.reduce((n, c) => n + c.batch_count, 0)
  const totalStudents = visible.reduce((n, c) => n + c.student_count, 0)

  return (
    <div className="jc-wrap" style={{ '--from': accent.from, '--to': accent.to, '--soft': accent.soft } as CSSProperties}>
      <Header title={`📅 ${accent.label} — Centres`} onBack={onBack} />

      <div className="jc-toolbar">
        <label className="jc-search">
          <span aria-hidden>🔍</span>
          <input
            placeholder="Search centre code or name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="jc-clear" onClick={() => setSearch('')} aria-label="Clear search">✕</button>
          )}
        </label>
        <div className="jc-chips">
          <span className="jc-chip"><b>{visible.length}</b> centres</span>
          <span className="jc-chip"><b>{totalBatches.toLocaleString('en-IN')}</b> batches</span>
          <span className="jc-chip"><b>{totalStudents.toLocaleString('en-IN')}</b> students</span>
        </div>
      </div>

      {loading ? (
        <p className="jc-msg">Loading centres…</p>
      ) : error ? (
        <p className="jc-msg jc-err">Error: {error}</p>
      ) : visible.length === 0 ? (
        <p className="jc-msg">No centres match “{search}”.</p>
      ) : (
        <div className="jc-card">
          <div className="jc-row jc-row-head">
            <span>Centre code</span>
            <span>Centre name</span>
            <span className="jc-num">Batches</span>
            <span className="jc-num">Students</span>
          </div>
          <div className="jc-body">
            {visible.map((c, i) => (
              <button
                type="button"
                key={c.centre_code}
                className="jc-row jc-row-item"
                style={{ animationDelay: `${Math.min(i, 20) * 25}ms` }}
                onClick={() => onPick(c)}
              >
                <span><span className="jc-code">{c.centre_code}</span></span>
                <span className="jc-name">{c.centre_name ?? '—'}</span>
                <span className="jc-num"><span className="jc-pill jc-pill-batch">{c.batch_count}</span></span>
                <span className="jc-num"><span className="jc-pill jc-pill-student">{c.student_count}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CentreBatchesView({
  centre,
  onBack,
  onPickBatch,
}: {
  centre: JanCentre;
  onBack: () => void;
  onPickBatch: (b: JanBatch) => void;
}) {
  const [batches, setBatches] = useState<JanBatch[]>([]);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  async function toggleFlag(b: JanBatch, field: 'button_active' | 'attendance_button_active') {
    let adminKey = sessionStorage.getItem('jan_admin_key') ?? ''
    if (!adminKey) {
      adminKey = window.prompt('Admin key daalein (server .env ki JAN_ADMIN_KEY):') ?? ''
      if (!adminKey) return
      sessionStorage.setItem('jan_admin_key', adminKey)
    }
    const next: 0 | 1 = b[field] ? 0 : 1
    const id = `${b.exam_date}|${b.batch_name}|${field}`
    setSavingKey(id)
    try {
      await setJanBatchFlag({
        centre_code: centre.centre_code,
        exam_date: b.exam_date,
        batch_name: b.batch_name,
        field,
        value: next,
        adminKey,
      })
      setBatches((prev) =>
        prev.map((x) =>
          x.exam_date === b.exam_date && x.batch_name === b.batch_name && x.start_time === b.start_time
            ? { ...x, [field]: next === 1 }
            : x,
        ),
      )
    } catch (e) {
      if (String((e as Error).message).includes('Unauthorized')) sessionStorage.removeItem('jan_admin_key')
      window.alert(`Save nahi hua: ${(e as Error).message}`)
    } finally {
      setSavingKey(null)
    }
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchJanCentreBatches(centre.centre_code)
      .then(setBatches)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load batches'))
      .finally(() => setLoading(false));
  }, [centre.centre_code]);

  const done = batches.filter((b) => b.all_photos_uploaded).length

  return (
    <div className="jb-wrap">
      <Header title={`🗂️ Centre ${centre.centre_code} — ${centre.centre_name ?? ''}`} onBack={onBack} />

      {loading ? (
        <p className="jc-msg">Loading batches…</p>
      ) : error ? (
        <p className="jc-msg jc-err">Error: {error}</p>
      ) : batches.length === 0 ? (
        <p className="jc-msg">No batches for this centre.</p>
      ) : (
        <>
          <div className="jc-chips" style={{ marginBottom: 16 }}>
            <span className="jc-chip"><b>{batches.length}</b> batches</span>
            <span className="jc-chip"><b>{done}</b> complete</span>
            <span className="jc-chip"><b>{batches.reduce((n, x) => n + x.total_students, 0).toLocaleString('en-IN')}</b> students</span>
          </div>
          <div className="jb-grid">
            {batches.map((b, i) => {
              const pct = Math.round((Math.min(b.photos_uploaded, 7) / 7) * 100)
              const status = b.all_photos_uploaded
                ? { text: 'Complete', cls: 'jb-status-done' }
                : b.photos_uploaded > 0
                  ? { text: 'In progress', cls: 'jb-status-prog' }
                  : { text: 'Pending', cls: 'jb-status-pend' }
              return (
                <div key={`${b.exam_date}|${b.batch_name}|${b.start_time}`} className="jb-item">
                <button
                  type="button"
                  className="jb-card"
                  style={{ animationDelay: `${Math.min(i, 20) * 30}ms` }}
                  onClick={() => onPickBatch(b)}
                >
                  <div className="jb-top">
                    <div className="jb-no">
                      <span className="jb-no-label">Batch</span>
                      <span className="jb-no-value">{b.batch_name}</span>
                    </div>
                    <span className={`jb-status ${status.cls}`}>{status.text}</span>
                  </div>
                  <div className="jb-meta">
                    <div>
                      <div className="jb-meta-label">Date</div>
                      <div className="jb-meta-value">{formatDate(b.exam_date)}</div>
                    </div>
                    <div>
                      <div className="jb-meta-label">Time</div>
                      <div className="jb-meta-value">{formatTime(b.start_time ?? '')}</div>
                    </div>
                    <div>
                      <div className="jb-meta-label">Students</div>
                      <div className="jb-meta-value">{b.total_students}</div>
                    </div>
                  </div>
                  <div className="jb-flags">
                    <span className={`jb-flag ${b.button_active ? 'jb-flag-on' : 'jb-flag-off'}`}>
                      Button {b.button_active ? 'ON' : 'OFF'}
                    </span>
                    <span className={`jb-flag ${b.attendance_button_active ? 'jb-flag-on' : 'jb-flag-off'}`}>
                      Attendance {b.attendance_button_active ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <div className="jb-progress">
                    <div className="jb-progress-head">
                      <span>Seating photos</span>
                      <b>{Math.min(b.photos_uploaded, 7)} / 7</b>
                    </div>
                    <div className="jb-bar"><span style={{ width: `${pct}%` }} /></div>
                  </div>
                </button>
                <div className="jb-toggles">
                  {([
                    ['button_active', 'Button'],
                    ['attendance_button_active', 'Attendance'],
                  ] as const).map(([field, label]) => {
                    const on = b[field]
                    const busy = savingKey === `${b.exam_date}|${b.batch_name}|${field}`
                    return (
                      <button
                        key={field}
                        type="button"
                        className={`jb-toggle ${on ? 'jb-toggle-on' : 'jb-toggle-off'}`}
                        disabled={busy}
                        onClick={() => toggleFlag(b, field)}
                      >
                        {busy ? 'Saving…' : `${label}: ${on ? 'ON' : 'OFF'} → ${on ? 'OFF' : 'ON'}`}
                      </button>
                    )
                  })}
                </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  );
}

function BatchPhotosView({
  centre,
  batch,
  onBack,
}: {
  centre: JanCentre;
  batch: JanBatch;
  onBack: () => void;
}) {
  const [photos, setPhotos] = useState<JanPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchJanBatchPhotos(centre.centre_code, batch.batch_name)
      .then(setPhotos)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load photos'))
      .finally(() => setLoading(false));
  }, [centre.centre_code, batch.batch_name]);

  return (
    <div style={{ padding: 0 }}>
      <Header
        title={`📷 Batch ${batch.batch_name} — ${formatDate(batch.exam_date)} ${formatTime(batch.start_time ?? '')}`}
        onBack={onBack}
      />
      <div style={{ padding: '12px 20px', color: '#555', fontSize: '14px' }}>
        Centre {centre.centre_code} · {batch.total_students} students
      </div>
      {loading ? (
        <p style={{ padding: '20px' }}>Loading photos…</p>
      ) : error ? (
        <p style={{ padding: '20px', color: '#c0392b' }}>Error: {error}</p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: '16px',
            padding: '0 20px 20px',
          }}
        >
          {photos.map((p) => (
            <div key={p.no} style={{ background: 'white', borderRadius: '10px', padding: '12px', border: '1px solid #eee' }}>
              <div style={{ fontWeight: 600, marginBottom: '8px' }}>
                Photo {p.no} {p.optional ? '(Optional)' : ''}
              </div>
              {p.url ? (
                <a href={p.url} target="_blank" rel="noreferrer">
                  <img src={p.url} alt={`Photo ${p.no}`} style={{ width: '100%', borderRadius: '6px', display: 'block' }} />
                </a>
              ) : (
                <div style={{ height: '160px', background: '#f5f5f5', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
                  Not uploaded
                </div>
              )}
              <div style={{ marginTop: '8px', fontSize: '13px', color: '#555' }}>
                Taken: {formatDateTime(p.uploaded_at)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Step 1 of Centres: two summary cards (Typewriting / Shorthand). Clicking one opens its list page.
function CentreTypeSummary({ onBack, onPick }: { onBack: () => void; onPick: (t: ExamType) => void }) {
  const [centres, setCentres] = useState<JanCentre[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchJanCentres('')
      .then(setCentres)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load centres'))
      .finally(() => setLoading(false));
  }, []);

  const summaryStats = (x: { centres: number; batches: number; students: number }) => [
    { label: 'Centres', value: x.centres },
    { label: 'Batches', value: x.batches },
    { label: 'Students', value: x.students },
  ];

  const summary = useMemo(() => {
    const out = {
      typewriting: { centres: 0, batches: 0, students: 0 },
      shorthand: { centres: 0, batches: 0, students: 0 },
    };
    for (const c of centres) {
      const b = out[c.exam_type ?? 'typewriting'];
      b.centres += 1;
      b.batches += c.batch_count;
      b.students += c.student_count;
    }
    return out;
  }, [centres]);

  return (
    <div style={{ padding: 0 }}>
      <Header title="📅 January 2027 — Centres" onBack={onBack} />
      {loading ? (
        <p style={{ padding: '20px' }}>Loading centres…</p>
      ) : error ? (
        <p style={{ padding: '20px', color: '#c0392b' }}>Error: {error}</p>
      ) : null}
      {!loading && !error && (
        <div className="jan-types">
          {(
            [
              { key: 'typewriting', label: 'Typewriting', sub: 'Typewriting centres & batches', icon: '⌨️', accent: '#2563eb', soft: '#eff6ff', ink: '#1e3a8a' },
              { key: 'shorthand', label: 'Shorthand', sub: 'Shorthand centres & batches', icon: '✍️', accent: '#7c3aed', soft: '#f5f3ff', ink: '#4c1d95' },
            ] as const
          ).map((t) => {
            const s = summary[t.key];
            return (
              <button
                key={t.key}
                type="button"
                className="jan-type-card"
                style={{ '--accent': t.accent, '--ink': t.ink, '--soft': t.soft } as CSSProperties}
                onClick={() => onPick(t.key)}
              >
                <span className="jan-type-glow" aria-hidden />
                <div className="jan-type-head">
                  <span className="jan-type-icon" aria-hidden>{t.icon}</span>
                  <div className="jan-type-title-wrap">
                    <div className="jan-type-title">{t.label}</div>
                    <div className="jan-type-sub">{t.sub}</div>
                  </div>
                  <span className="jan-type-cta">View centres →</span>
                </div>
                <div className="jan-type-stats">
                  {summaryStats(s).map((st) => (
                    <div key={st.label} className="jan-type-stat">
                      <div className="jan-type-num">{st.value.toLocaleString('en-IN')}</div>
                      <div className="jan-type-label">{st.label}</div>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BatchesFlow({ onBack, mode = 'photos' }: { onBack: () => void; mode?: 'photos' | 'students' }) {
  const [type, setType] = useState<ExamType | null>(null);
  const [centre, setCentre] = useState<JanCentre | null>(null);
  const [batch, setBatch] = useState<JanBatch | null>(null);

  if (centre && batch) {
    if (mode === 'students') {
      return <BatchStudentsView centre={centre} batch={batch} onBack={() => setBatch(null)} />;
    }
    return <BatchPhotosView centre={centre} batch={batch} onBack={() => setBatch(null)} />;
  }
  if (centre) {
    return (
      <CentreBatchesView
        centre={centre}
        onBack={() => setCentre(null)}
        onPickBatch={(b) => setBatch(b)}
      />
    );
  }
  if (!type) return <CentreTypeSummary onBack={onBack} onPick={(t) => setType(t)} />;
  return <CentresView examType={type} onBack={() => setType(null)} onPick={(c) => setCentre(c)} />;
}

// ---------- Batch students (present / absent, entry photo and time) ----------
type StudentFilter = 'all' | 'present' | 'absent';

// Entry photos are stored sideways. Default display turn (degrees); each photo can be turned further with its button.
const DEFAULT_PHOTO_TURN = -90;

type PreviewPhoto = { url: string; title: string; turn?: number };

// Full-size photo preview. Click outside, ✕ or Esc to close.
function PhotoPreview({ photo, onClose }: { photo: PreviewPhoto; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(2,6,23,0.88)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close preview"
        style={{
          position: 'absolute',
          top: '14px',
          right: '14px',
          width: '40px',
          height: '40px',
          borderRadius: '50%',
          border: 'none',
          background: 'rgba(255,255,255,0.15)',
          color: 'white',
          fontSize: '20px',
          cursor: 'pointer',
        }}
      >
        ✕
      </button>
      <div style={{ color: 'white', fontWeight: 700, fontSize: '14px', marginBottom: '10px', textAlign: 'center' }}>{photo.title}</div>
      <img
        src={photo.url}
        alt={photo.title}
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '90vw',
          maxHeight: '80vh',
          objectFit: 'contain',
          borderRadius: '8px',
          background: '#0f172a',
          transform: `rotate(${photo.turn ?? 0}deg)`,
        }}
      />
    </div>
  );
}

function photoStyle(turn: number): CSSProperties {
  const sideways = turn % 180 !== 0;
  if (!sideways) {
    return { width: '100%', height: '100%', objectFit: 'cover', transform: `rotate(${turn}deg)` };
  }
  // A 90/270 turn swaps width and height, so keep the image centred and sized to fit the 3:4 box.
  return {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: '75%',
    height: 'auto',
    maxWidth: 'none',
    transform: `translate(-50%, -50%) rotate(${turn}deg)`,
  };
}

function BatchStudentsView({
  centre,
  batch,
  onBack,
}: {
  centre: JanCentre;
  batch: JanBatch;
  onBack: () => void;
}) {
  const [data, setData] = useState<JanBatchStudents | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StudentFilter>('all');
  const [turns, setTurns] = useState<Record<string, number>>({});
  const [seating, setSeating] = useState<JanPhoto[]>([]);
  const [preview, setPreview] = useState<PreviewPhoto | null>(null);

  useEffect(() => {
    let alive = true;
    fetchJanBatchPhotos(centre.centre_code, batch.batch_name)
      .then((p) => {
        if (alive) setSeating(p);
      })
      .catch(() => {});
    (async () => {
      try {
        const res = await fetchJanBatchStudents(
          centre.centre_code,
          batch.exam_date,
          batch.batch_name,
          batch.start_time ?? '',
        );
        if (alive) setData(res);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Load nahi hua');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [centre.centre_code, batch.exam_date, batch.batch_name, batch.start_time]);

  const list = (data?.students ?? []).filter((s) =>
    filter === 'all' ? true : filter === 'present' ? s.present : !s.present,
  );

  const chip = (key: StudentFilter, label: string, count: number, color: string) => (
    <button
      type="button"
      onClick={() => setFilter(key)}
      style={{
        padding: '8px 14px',
        borderRadius: '999px',
        border: `1px solid ${color}`,
        background: filter === key ? color : 'white',
        color: filter === key ? 'white' : color,
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      {label}: {count}
    </button>
  );

  return (
    <div style={{ padding: 0 }}>
      <Header
        title={`👥 Batch ${batch.batch_name} — ${formatDate(batch.exam_date)} ${formatTime(batch.start_time ?? '')}`}
        onBack={onBack}
      />
      <div style={{ padding: '16px 20px' }}>
        <div style={{ color: '#555', marginBottom: '10px' }}>
          Centre {centre.centre_code}
          {centre.centre_name ? ` · ${centre.centre_name}` : ''}
        </div>
        {loading && <div>Loading…</div>}
        {error && <div style={{ color: '#b91c1c' }}>{error}</div>}
        {seating.length > 0 && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ fontWeight: 700, marginBottom: '8px' }}>Seating photos</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '8px' }}>
              {seating.map((p) => (
                <div key={p.no} style={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '6px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>
                    Photo {p.no}{p.optional ? ' (Optional)' : ''}
                  </div>
                  {p.url ? (
                    <a
                      href={p.url}
                      onClick={(e) => {
                        e.preventDefault();
                        setPreview({ url: p.url ?? '', title: `Seating photo ${p.no}` });
                      }}
                    >
                      <img src={p.url} alt={`Seating photo ${p.no}`} loading="lazy" style={{ cursor: 'zoom-in', width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: '6px', background: '#f3f4f6', display: 'block' }} />
                    </a>
                  ) : (
                    <div style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: '6px', background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999', fontSize: '11px' }}>Not uploaded</div>
                  )}
                  {p.uploaded_at && <div style={{ fontSize: '10px', color: '#555', marginTop: '4px' }}>{formatDateTime(p.uploaded_at)}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
        {preview && <PhotoPreview photo={preview} onClose={() => setPreview(null)} />}
        {data && (
          <>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
              {chip('all', 'Total', data.summary.total, '#1d4ed8')}
              {chip('present', 'Present', data.summary.present, '#15803d')}
              {chip('absent', 'Absent', data.summary.absent, '#b91c1c')}
            </div>
            {list.length === 0 ? (
              <div style={{ color: '#777' }}>Koi student nahi.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '12px' }}>
                {list.map((s) => (
                  <div
                    key={`${s.seat_no}|${s.student_name}`}
                    style={{ background: 'white', borderRadius: '10px', border: '1px solid #e5e7eb', padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: '#555', marginBottom: '3px' }}>ORIGINAL</div>
                        {s.photo_url ? (
                          <img
                            src={s.photo_url}
                            alt={`${s.student_name} original`}
                            title="Click to preview"
                            onClick={() => setPreview({ url: s.photo_url ?? '', title: `${s.student_name} — Original` })}
                            loading="lazy"
                            style={{ cursor: 'zoom-in', width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: '6px', background: '#f3f4f6', display: 'block' }} />
                        ) : (
                          <div style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: '6px', background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999', fontSize: '11px' }}>No photo</div>
                        )}
                      </div>
                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: '#555', marginBottom: '3px' }}>ATTENDANCE</div>
                        {s.entry_photo_url ? (
                          <div style={{ position: 'relative', width: '100%', aspectRatio: '3 / 4', overflow: 'hidden', borderRadius: '6px', background: '#f3f4f6' }}>
                            <div style={{ display: 'block', width: '100%', height: '100%' }}>
                              <img
                                src={s.entry_photo_url}
                                alt={`${s.student_name} attendance`}
                                title="Click to preview"
                                loading="lazy"
                                onClick={() =>
                                  setPreview({
                                    url: s.entry_photo_url ?? '',
                                    title: `${s.student_name} — Attendance ${formatDateTime(s.entry_at)}`,
                                    turn: turns[s.seat_no] ?? DEFAULT_PHOTO_TURN,
                                  })
                                }
                                style={{ ...photoStyle(turns[s.seat_no] ?? DEFAULT_PHOTO_TURN), cursor: 'zoom-in' }}
                              />
                            </div>
                            <button
                              type="button"
                              title="Photo ghumayein"
                              onClick={() =>
                                setTurns((prev) => ({
                                  ...prev,
                                  [s.seat_no]: ((prev[s.seat_no] ?? DEFAULT_PHOTO_TURN) + 90) % 360,
                                }))
                              }
                              style={{ position: 'absolute', top: '4px', right: '4px', width: '26px', height: '26px', borderRadius: '50%', border: 'none', background: 'rgba(15,23,42,0.75)', color: 'white', fontSize: '14px', cursor: 'pointer' }}
                            >
                              ↻
                            </button>
                          </div>
                        ) : (
                          <div style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: '6px', background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999', fontSize: '11px' }}>Not marked</div>
                        )}
                      </div>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '13px' }}>{s.student_name}</div>
                    <div style={{ fontSize: '12px', color: '#555' }}>Seat {s.seat_no}</div>
                    {s.subject_name && <div style={{ fontSize: '12px', color: '#555' }}>{s.subject_name}</div>}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '4px 8px',
                          borderRadius: '999px',
                          background: s.present ? '#dcfce7' : '#fee2e2',
                          color: s.present ? '#166534' : '#991b1b',
                        }}
                      >
                        {s.present ? 'PRESENT' : 'ABSENT'}
                      </span>
                      <span style={{ fontSize: '11px', color: '#555' }}>{formatDateTime(s.entry_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------- January 2027 screen: two buttons ----------
function MenuButton({
  icon,
  label,
  hint,
  color,
  soft,
  onClick,
}: {
  icon: string
  label: string
  hint: string
  color: string
  soft: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        position: 'relative',
        textAlign: 'left',
        cursor: 'pointer',
        padding: 0,
        borderRadius: '18px',
        overflow: 'hidden',
        background: '#ffffff',
        border: '1px solid rgba(15,23,42,0.08)',
        boxShadow: '0 14px 30px -18px rgba(15,23,42,0.35), 0 2px 6px rgba(15,23,42,0.05)',
        transition: 'transform 0.18s, box-shadow 0.18s',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-3px)'
        e.currentTarget.style.boxShadow = `0 22px 40px -18px ${color}`
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'none'
        e.currentTarget.style.boxShadow = '0 14px 30px -18px rgba(15,23,42,0.35), 0 2px 6px rgba(15,23,42,0.05)'
      }}
    >
      <div style={{ height: '5px', background: color }} />
      <div style={{ padding: '26px 24px 24px', display: 'flex', alignItems: 'center', gap: '18px' }}>
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '30px',
            background: soft,
            boxShadow: `inset 0 0 0 1px ${color}22`,
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#0f172a' }}>{label}</div>
          <div style={{ fontSize: '13px', color: '#64748b', marginTop: '4px' }}>{hint}</div>
        </div>
        <span style={{ fontSize: '22px', fontWeight: 700, color }}>→</span>
      </div>
    </button>
  )
}

export default function January2027ExamPage({ onBack, initialView = 'menu' }: Props) {
  const [view, setView] = useState<View>(initialView);

  if (view === 'batches') return <BatchesFlow onBack={() => setView('menu')} />;
  if (view === 'students') return <BatchesFlow mode="students" onBack={() => setView('menu')} />;

  return (
    <div style={{ padding: 0 }}>
      <Header title="📅 January 2027 Exam" onBack={onBack} />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '20px',
          padding: '8px 0 24px',
        }}
      >
        <MenuButton
          icon="🧑‍🎓"
          label="Student Attendance"
          hint="Typewriting / Shorthand → centre → batch → students, with photos and entry time"
          color="#2563eb"
          soft="#eff6ff"
          onClick={() => setView('students')}
        />
      </div>
    </div>
  );
}
