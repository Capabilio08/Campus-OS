import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Ring, STATE, type LiveClass, type Summary } from '../../../../components/attendance';
import { LiveRefresh } from '../../../../components/LiveRefresh';
import { Chip, Flash, hue, isPage, load } from '../../../../components/ops';
import { TableSearch } from '../../../../components/TableSearch';

interface Detail { cls: LiveClass; roster: { id: string; admission_no: string; full_name: string; present: boolean | null }[]; board: Summary }

export default async function ClassPage({ searchParams }: { searchParams: Promise<{ offeringId?: string; period?: string; date?: string; ok?: string }> }) {
  const f = await searchParams;
  if (!f.offeringId) redirect('/app/attendance'); // a class has to be picked from the live board
  const r = await load<Detail>('Class attendance', `/v1/attendance/class?offeringId=${f.offeringId ?? ''}&period=${f.period ?? 0}&date=${f.date ?? ''}`);
  if (isPage(r)) return r.page;
  const { cls: c, roster } = r.data; const st = STATE[c.state];
  const gone = new Set(c.compare?.droppedOut.map((p) => p.id));
  const absent = roster.filter((x) => x.present === false);
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/attendance">Live board</Link> / {c.course_code}</p>
      <div className="page-head"><h1>{c.title}</h1><div className="page-actions"><LiveRefresh enabled={c.state !== 'taken' && f.date !== undefined} /></div></div>
      <p className="page-lede">{c.section} · {c.startsAt}–{c.endsAt}{c.room ? ` · ${c.room}` : ''} · {f.date}</p>
      <Flash ok={f.ok} />
      <div className="gcards wide">
        <div className="gcard" style={hue(st.color)}><span className="stack"><span className="gmeta">Attendance</span><span className="gt">{st.label}</span>
          {c.session ? <span className="gmeta">Taken at <b>{c.session.takenAtLabel}</b> by {c.session.takenBy}<br />{c.session.minutesAfterStart <= 0 ? 'On time.' : `${c.session.minutesAfterStart} minutes after the class started.`}</span> : <span className="gmeta">Scheduled for {c.startsAt}. Nothing recorded yet.</span>}
          {!c.session && c.mine && c.state !== 'upcoming' && <Link className="btn small" href={`/app/attendance/take?offeringId=${c.offeringId}&period=${c.period}&date=${f.date}`}>Take attendance</Link>}</span></div>
        {c.session && <div className="gcard" style={hue(st.color)}><span className="stack" style={{ gridAutoFlow: 'column', alignItems: 'center', justifyContent: 'start', gap: '1rem' }}><Ring percent={c.session.percent} color={st.color} /><span><span className="gt">{c.session.present} of {c.session.present + c.session.absent} present</span><br /><span className="gmeta">{c.session.absent} absent</span></span></span></div>}
        <div className="gcard" style={hue('#4361ee')}><span className="stack"><span className="gmeta">Chain of command</span><span className="gt">{c.faculty_name}</span><span className="gmeta">Teacher{c.department ? ` · ${c.department}` : ''}</span><span className="gmeta">{c.hod ? `Reports to ${c.hod} (head of department)` : 'No head of department set'}</span></span></div>
      </div>
      {c.compare && (
        <section className="gcard" style={hue(c.compare.droppedCount ? '#f5a524' : '#19b394')} aria-label="Compared with the previous class">
          <div className="stack"><h3 className="gt">Compared with {c.compare.previous.title} (period {c.compare.previous.period})</h3>
            <p className="gmeta">The previous class of this section had {c.compare.previous.percent}% present, taken at {c.compare.previous.takenAtLabel}.</p>
            {c.compare.droppedCount === 0 ? <Chip tone="good">Nobody who was in the previous class is missing now</Chip> : (
              <><Chip tone="warn">{c.compare.droppedCount} students were in the previous class but are absent now</Chip>
                <div className="chips">{c.compare.droppedOut.map((p) => <Link key={p.id} className="chip chip-warn" href={`/app/students/${p.id}?tab=attendance`}>{p.full_name} · {p.admission_no}</Link>)}</div></>)}
            {c.compare.returnedCount > 0 && <p className="gmeta">{c.compare.returnedCount} students who missed the previous class are here.</p>}</div>
        </section>
      )}
      <h2 className="gsection">Roll <small>{c.session ? `${absent.length} absent` : 'not recorded yet'}</small></h2>
      <TableSearch target="roll-grid" placeholder="Find a student in this class" />
      <div className="tiles-roll" id="roll-grid" data-grid>
        {roster.map((x) => (
          <div key={x.id} className={x.present === false ? (gone.has(x.id) ? 'tile-s out row-gone' : 'tile-s out') : 'tile-s'} style={{ cursor: 'default' }}>
            <span className="tile-av" aria-hidden="true">{x.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
            <span><Link href={`/app/students/${x.id}?tab=attendance`}><strong>{x.full_name}</strong></Link><small>{x.admission_no}</small></span>
            <em>{x.present === null ? '-' : x.present ? 'Present' : gone.has(x.id) ? 'Left' : 'Absent'}</em>
          </div>
        ))}
      </div>
    </div>
  );
}
