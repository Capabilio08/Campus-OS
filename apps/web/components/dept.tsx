import Link from 'next/link';
import { Ring } from './attendance';

export interface Lane { period: number; label: string; code: string; section: string; state: 'taken' | 'running' | 'missed' | 'upcoming' }
export interface Staff {
  userId: string; staffId: string; name: string; designation: string; score: number | null; classes: number; todayScheduled: number; todayTaken: number; sessions30: number;
  attendancePercent: number | null; today: Lane[]; sheets: { total: number; submitted: number; approved: number; returned: number; open: number };
}

export const tone = (v: number | null): 'good' | 'warn' | 'bad' | 'none' => (v === null ? 'none' : v >= 90 ? 'good' : v >= 75 ? 'warn' : 'bad');
const TONE_HEX = { good: '#19b394', warn: '#f5a524', bad: '#d93a00', none: '#9aa0b4' } as const;
export const marksProgress = (s: Staff): number | null => (s.sheets.total ? Math.round((100 * (s.sheets.approved + s.sheets.submitted)) / s.sheets.total) : null);
export const takenPercent = (s: Staff): number | null => (s.todayScheduled ? Math.round((100 * s.todayTaken) / s.todayScheduled) : null);
export const needsAttention = (s: Staff): string[] => [
  ...(s.today.some((l) => l.state === 'missed') ? ['Attendance missed today'] : []),
  ...(s.attendancePercent !== null && s.attendancePercent < 75 ? ['Low staff attendance'] : []),
  ...(s.sheets.returned ? ['Marks sent back'] : []),
];
const initials = (n: string) => n.replace(/^(Dr|Prof|Mr|Mrs|Ms)\.?\s+/i, '').split(' ').map((w) => w[0]).slice(0, 2).join('');
const STATE_LABEL: Record<Lane['state'], string> = { taken: 'Attendance taken', running: 'In progress', missed: 'Attendance not taken', upcoming: 'Later today' };

/** One lane per teacher; each pill is a period today. Green is taken, orange is on now, red was missed, grey is still to come. */
export function Lanes({ staff, periods }: { staff: Staff[]; periods: { period: number; label: string }[] }) {
  const cols = periods.length;
  if (!cols) return <p className="gmeta">No timetable is set for today, so there are no lanes to show.</p>;
  return (
    <div className="dp-lanes" role="table" aria-label="Today's periods by teacher" style={{ '--cols': cols } as React.CSSProperties}>
      <div className="dp-lane dp-lane-h" role="row"><span role="columnheader">Teacher</span>{periods.map((p) => <span key={p.period} role="columnheader" className="dp-ph">{p.label.replace('Period ', 'P')}</span>)}</div>
      {staff.map((s) => (
        <div key={s.userId} className="dp-lane" role="row">
          <Link href={`/app/hr/faculty/${s.staffId}`} className="dp-who" role="rowheader"><i>{initials(s.name)}</i>{s.name.replace(/^(Dr|Prof)\.?\s+/i, '')}</Link>
          {periods.map((p) => {
            const l = s.today.find((x) => x.period === p.period);
            return l ? <span key={p.period} role="cell" className={`dp-pill ${l.state}`} title={`${l.code} · ${l.section} · ${STATE_LABEL[l.state]}`}><b>{l.code}</b><small>{l.section}</small></span> : <span key={p.period} role="cell" className="dp-pill free" aria-label="Free period" />;
          })}
        </div>
      ))}
      <ul className="dp-key" aria-label="Key"><li className="taken">Taken</li><li className="running">On now</li><li className="missed">Missed</li><li className="upcoming">Later</li></ul>
    </div>
  );
}

const Cell = ({ v, unit = '%' }: { v: number | null; unit?: string }) => <td className={`dp-cell ${tone(v)}`}>{v === null ? '—' : `${v}${unit}`}</td>;

/** Every teacher against every measure, coloured by how healthy it is, so the weak spots show without opening anyone. */
export function Heat({ staff }: { staff: Staff[] }) {
  const max = Math.max(1, ...staff.map((s) => s.classes));
  const rows = [...staff].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return (
    <div className="dp-heatwrap"><table className="dp-heat">
      <thead><tr><th>Teacher</th><th>Load</th><th>Attendance taken today</th><th>Own attendance, 30 days</th><th>Marks submitted</th><th>Performance</th></tr></thead>
      <tbody>{rows.map((s) => (
        <tr key={s.userId}>
          <th scope="row"><Link href={`/app/hr/faculty/${s.staffId}`}>{s.name}</Link><small>{s.designation}</small></th>
          <td><span className="dp-load" title={`${s.classes} classes`}><i style={{ width: `${(s.classes / max) * 100}%` }} /></span><small>{s.classes} classes</small></td>
          <Cell v={takenPercent(s)} /><Cell v={s.attendancePercent} /><Cell v={marksProgress(s)} /><Cell v={s.score} unit="" />
        </tr>))}</tbody>
    </table></div>
  );
}

/** A teacher on one card: score ring, three vital signs and anything that needs the head's attention. */
export function StaffCard({ s }: { s: Staff }) {
  const flags = needsAttention(s); const hex = TONE_HEX[tone(s.score)];
  return (
    <Link href={`/app/hr/faculty/${s.staffId}`} className={`dp-card${flags.length ? ' flagged' : ''}`}>
      <header><i className="dp-av">{initials(s.name)}</i><span><strong>{s.name}</strong><small>{s.designation}</small></span>{s.score !== null ? <Ring percent={s.score} color={hex} /> : <em className="dp-noscore">No score yet</em>}</header>
      <dl>
        <div><dt>Classes</dt><dd>{s.classes}</dd></div>
        <div><dt>Today</dt><dd>{s.todayScheduled ? `${s.todayTaken}/${s.todayScheduled}` : 'Free'}</dd></div>
        <div><dt>Own attendance</dt><dd>{s.attendancePercent === null ? '—' : `${s.attendancePercent}%`}</dd></div>
      </dl>
      <div className="dp-marks" aria-label="Mark sheets"><i className="a" style={{ flex: s.sheets.approved }} /><i className="s" style={{ flex: s.sheets.submitted }} /><i className="r" style={{ flex: s.sheets.returned }} /><i className="o" style={{ flex: s.sheets.open }} /></div>
      <small className="gmeta">{s.sheets.total ? `${s.sheets.approved} approved · ${s.sheets.submitted} waiting · ${s.sheets.returned} sent back · ${s.sheets.open} to do` : 'No mark sheets yet'}</small>
      {flags.length > 0 && <ul className="dp-flags">{flags.map((f) => <li key={f}>{f}</li>)}</ul>}
    </Link>
  );
}
