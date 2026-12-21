import Link from 'next/link';
import { Chip } from './ops';

export interface Person { id: string; full_name: string; admission_no: string }
export interface LiveClass {
  slotId: string; offeringId: string; period: number; label: string; startsAt: string; endsAt: string; room: string | null; course_code: string; title: string; section: string; students: number;
  faculty_name: string; department: string | null; hod: string | null; mine: boolean; state: 'taken' | 'running' | 'overdue' | 'upcoming' | 'missed';
  session: null | { takenAtLabel: string; takenBy: string | null; present: number; absent: number; percent: number; minutesAfterStart: number };
  compare: null | { previous: { course_code: string; title: string; period: number; percent: number; takenAtLabel: string }; droppedOut: Person[]; droppedCount: number; returnedCount: number };
}
export interface Summary { scheduled: number; taken: number; waiting: number; missed: number; upcoming: number; averagePercent: number | null; withMissing: number }

export const STATE: Record<LiveClass['state'], { label: string; color: string }> = {
  taken: { label: 'Taken', color: '#19b394' }, running: { label: 'In progress', color: '#ff5701' }, overdue: { label: 'Not taken yet', color: '#d93a00' },
  upcoming: { label: 'Later today', color: '#9aa0b4' }, missed: { label: 'Not taken', color: '#a32d00' },
};

export function Ring({ percent, color }: { percent: number; color: string }) {
  return <div className="ring" style={{ '--p': percent, '--h': color } as React.CSSProperties} role="img" aria-label={`${percent}% present`}><b>{percent}%</b></div>;
}

const when = (m: number) => (m <= 0 ? 'on time' : `${m} min after start`);

/** One timetable slot: who teaches it, whether attendance was taken, when, and how it compares with the class before. */
export function ClassCard({ c, date }: { c: LiveClass; date: string }) {
  const st = STATE[c.state];
  const take = `/app/attendance/take?offeringId=${c.offeringId}&period=${c.period}&date=${date}`;
  const detail = `/app/attendance/class?offeringId=${c.offeringId}&period=${c.period}&date=${date}`;
  return (
    <article className={`cls cls-${c.state}`} style={{ '--h': st.color } as React.CSSProperties}>
      <header>
        <span className="gcode">{c.startsAt}–{c.endsAt}{c.room ? ` · ${c.room}` : ''}</span>
        <span className="chips"><Chip tone={c.state === 'taken' ? 'good' : c.state === 'upcoming' ? undefined : c.state === 'running' ? 'warn' : 'bad'}>{st.label}</Chip></span>
      </header>
      <div className="cls-main">
        <div>
          <h3 className="gt">{c.title}</h3>
          <p className="gmeta">{c.course_code} · {c.section} · {c.students} students</p>
          <p className="cls-who"><b>{c.faculty_name}</b>{c.department ? ` · ${c.department}` : ''}{c.hod && c.hod !== c.faculty_name ? <span> → HOD {c.hod}</span> : null}</p>
        </div>
        {c.session && <Ring percent={c.session.percent} color={st.color} />}
      </div>
      {c.session ? (
        <p className="cls-line">Taken at <b>{c.session.takenAtLabel}</b> by {c.session.takenBy} · {c.session.present} present, {c.session.absent} absent · <span className={c.session.minutesAfterStart > 10 ? 'bad' : ''}>{when(c.session.minutesAfterStart)}</span></p>
      ) : (
        <p className="cls-line">{!c.mine && c.state !== 'upcoming' ? `Waiting for ${c.faculty_name}. Only the assigned teacher can take this.` : c.state === 'upcoming' ? `Starts at ${c.startsAt}.` : c.state === 'running' ? 'Class is on. Attendance is not taken yet.' : c.state === 'overdue' ? 'Class started and attendance is still not taken.' : 'This class ended without attendance.'}</p>
      )}
      {c.compare && (
        <div className={c.compare.droppedCount ? 'cmp cmp-warn' : 'cmp'}>
          <b>{c.compare.droppedCount ? `${c.compare.droppedCount} left since ${c.compare.previous.course_code}` : `Same students as ${c.compare.previous.course_code}`}</b>
          <span> · previous class {c.compare.previous.percent}% at {c.compare.previous.takenAtLabel}{c.compare.returnedCount ? ` · ${c.compare.returnedCount} came back` : ''}</span>
          {c.compare.droppedCount > 0 && <p>{c.compare.droppedOut.map((p) => p.full_name).join(', ')}{c.compare.droppedCount > c.compare.droppedOut.length ? ` and ${c.compare.droppedCount - c.compare.droppedOut.length} more` : ''}</p>}
        </div>
      )}
      <footer>
        <Link className="btn small ghost" href={detail}>Details</Link>
        {!c.session && c.mine && c.state !== 'upcoming' && <Link className="btn small" href={take}>Take attendance</Link>}
      </footer>
    </article>
  );
}
