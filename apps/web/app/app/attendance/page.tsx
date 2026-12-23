import Link from 'next/link';
import { ClassCard, STATE, type LiveClass, type Summary } from '../../../components/attendance';
import { LiveRefresh } from '../../../components/LiveRefresh';
import { Stats, isPage, load } from '../../../components/ops';

interface Board {
  date: string; time: string; weekday: number; currentPeriod: number | null; summary: Summary;
  rail: { period: number; label: string; startsAt: string; endsAt: string; total: number; taken: number; state: 'done' | 'now' | 'later' }[];
  classes: LiveClass[]; recent: { takenAtLabel: string; faculty_name: string; course_code: string; section: string; percent: number }[];
}
const SHOW = [['attention', 'Needs attention'], ['running', 'Running now'], ['taken', 'Taken'], ['missing', 'Students missing'], ['all', 'All classes']] as const;
const DAY = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default async function LiveBoard({ searchParams }: { searchParams: Promise<{ date?: string; show?: string; q?: string }> }) {
  const f = await searchParams;
  const r = await load<Board>('Attendance', `/v1/attendance/board${f.date ? `?date=${encodeURIComponent(f.date)}` : ''}`);
  if (isPage(r)) return r.page;
  const b = r.data; const s = b.summary; const show = f.show ?? 'attention';
  const isToday = !f.date || f.date === b.date && b.time !== '';
  const q = f.q?.trim().toLowerCase();
  const visible = b.classes.filter((c) => {
    if (q && !`${c.title} ${c.course_code} ${c.faculty_name} ${c.section}`.toLowerCase().includes(q)) return false;
    return show === 'all' ? true : show === 'taken' ? c.state === 'taken' : show === 'running' ? c.state === 'running' || c.state === 'overdue'
      : show === 'missing' ? (c.compare?.droppedCount ?? 0) > 0 : c.state === 'overdue' || c.state === 'missed' || c.state === 'running';
  });
  const periods = [...new Set(visible.map((c) => c.period))];
  const href = (over: Record<string, string>) => `/app/attendance?${new URLSearchParams({ ...(f.date ? { date: f.date } : {}), show, ...(f.q ? { q: f.q } : {}), ...over })}`;
  const live = b.rail.find((p) => p.state === 'now');
  return (
    <div className="page wide-page">
      <div className="clock">
        <div className="clock-time"><small>{DAY[b.weekday]}, {b.date}</small>{b.time.slice(0, 5)}</div>
        <div className="page-actions"><LiveRefresh enabled={isToday} /><Link className="btn small ghost" href="/app/attendance/mine">My classes</Link></div>
      </div>
      <p className="page-lede">{live ? `${live.label} is running (${live.startsAt}–${live.endsAt}). ${live.taken} of ${live.total} classes have taken attendance.` : s.scheduled === 0 ? 'No classes are scheduled on this day.' : 'No class is running right now.'}</p>

      <div className="rail" aria-label="Periods today">
        {b.rail.map((p) => (
          <div key={p.period} className={`rail-p ${p.state}`}><b>{p.label}</b><small>{p.startsAt}–{p.endsAt}</small><span className="gbar" aria-hidden="true"><span style={{ width: `${p.total ? (p.taken / p.total) * 100 : 0}%` }} /></span><small>{p.taken} of {p.total} taken</small></div>
        ))}
      </div>

      <Stats items={[
        { label: 'Attendance taken', value: `${s.taken}/${s.scheduled}`, hint: 'classes today', hue: '#19b394' },
        { label: 'Waiting for teacher', value: s.waiting, hint: 'class on, nothing recorded', hue: s.waiting ? '#ff5701' : '#19b394' },
        { label: 'Never taken', value: s.missed, hint: 'class ended, no attendance', hue: s.missed ? '#d93a00' : '#19b394' },
        { label: 'Present on average', value: s.averagePercent === null ? '-' : `${s.averagePercent}%`, hint: `${s.withMissing} classes lost students`, hue: '#4361ee' },
      ]} />

      <div className="pickrow">{SHOW.map(([k, l]) => <Link key={k} className={show === k ? 'pill-opt on' : 'pill-opt'} href={href({ show: k })}>{l}</Link>)}</div>
      <form method="get" className="filters"><input type="hidden" name="show" value={show} />{f.date && <input type="hidden" name="date" value={f.date} />}
        <label>Find a class or teacher<input name="q" defaultValue={f.q} placeholder="Course, teacher or section" /></label>
        <label>Day<input name="date" type="date" defaultValue={f.date ?? b.date} /></label><button className="btn small ghost" type="submit">Go</button></form>

      {visible.length === 0 ? <p className="notice" role="status">{show === 'attention' ? 'Nothing needs attention right now.' : 'No classes match.'}</p> : periods.map((p) => {
        const row = b.rail.find((x) => x.period === p);
        return (
          <section key={p} aria-label={row?.label}>
            <h2 className="period-h">{row?.label} <small>{row?.startsAt}–{row?.endsAt}</small></h2>
            <div className="cls-grid">{visible.filter((c) => c.period === p).map((c) => <ClassCard key={c.slotId} c={c} date={b.date} />)}</div>
          </section>
        );
      })}

      {b.recent.length > 0 && (
        <>
          <h2 className="gsection">Just taken</h2>
          <div className="gcards wide">{b.recent.map((x, i) => (
            <div key={i} className="gcard" style={{ '--h': STATE.taken.color } as React.CSSProperties}><span className="stack"><span className="gcode">{x.takenAtLabel}</span><span className="gt">{x.course_code} · {x.section}</span><span className="gmeta">{x.faculty_name} · {x.percent}% present</span></span></div>
          ))}</div>
        </>
      )}
    </div>
  );
}
