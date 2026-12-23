import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LiveRefresh } from '../../../components/LiveRefresh';
import { Flash, isPage, load } from '../../../components/ops';
import { Heat, Lanes, StaffCard, type Staff } from '../../../components/dept';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';

interface Slot { sectionId: string; section: string; courseId: string; code: string; title: string; offeringId: string | null; facultyId: string | null; faculty: string | null }
interface Data { department: { code: string; name: string } | null; staff: Staff[]; workload: Slot[]; totals: { staff: number; classes: number; todayScheduled: number; todayTaken: number; pendingMarks: number; pendingLeave: number; unstaffed: number } }
interface Card { offeringId: string; course_code: string; title: string; section: string; faculty_name: string }

async function assign(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app');
  const r = await api<{ action: string }>('/v1/department/assign', { method: 'POST', collegeId: college.collegeId, body: { sectionId: String(f.get('sectionId')), courseId: String(f.get('courseId')), facultyId: String(f.get('facultyId')) } });
  redirect(r.ok ? `/app/department?ok=${encodeURIComponent(r.data?.action === 'unchanged' ? 'No change.' : 'Subject assigned.')}#assign` : `/app/department?error=${encodeURIComponent(r.message ?? 'Could not assign')}#assign`);
}
async function decide(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app');
  const r = await api('/v1/exams/marks/review', { method: 'POST', collegeId: college.collegeId, body: { offeringId: String(f.get('offeringId')), decision: 'approve' } });
  redirect(r.ok ? '/app/department?ok=Marks approved and locked.' : `/app/department?error=${encodeURIComponent(r.message ?? 'Could not approve')}`);
}

export default async function Department({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const [r, rev] = await Promise.all([load<Data>('Department', '/v1/department'), load<Card[]>('Department', '/v1/exams/marks/reviews')]);
  if (isPage(r)) return r.page;
  const d = r.data; const t = d.totals; const reviews = isPage(rev) ? [] : rev.data;
  if (!d.department) return <div className="page"><h1>Department</h1><p className="notice">Your staff record has no department yet. Ask the administrator to set it.</p></div>;
  const periods = [...new Map(d.staff.flatMap((x) => x.today).map((l) => [l.period, { period: l.period, label: l.label }])).values()].sort((x, y) => x.period - y.period);
  const busy = d.staff.filter((x) => x.today.length > 0);
  const tile = (label: string, value: string | number, note: string, hue: string, pct?: number) => (
    <div className="dp-tile" style={{ '--h': hue } as React.CSSProperties}><span>{label}</span><b>{value}</b><small>{note}</small>{pct !== undefined && <i style={{ width: `${pct}%` }} />}</div>);
  return (
    <div className="home hh dp">
      <header className="dp-head"><div><h1>{d.department.name}</h1><p className="page-lede">Every teacher, every class and every approval in one view.</p></div><LiveRefresh seconds={10} /></header>
      <nav className="chips" aria-label="Department tools" style={{ margin: '0 0 1.2rem' }}>
        <a className="btn small ghost" href="#lanes">Today</a><a className="btn small ghost" href="#heat">Performance</a><a className="btn small ghost" href="#team">Team</a><a className="btn small ghost" href="#assign">Assign subjects</a>
        <Link className="btn small ghost" href="/app/attendance">Live attendance</Link><Link className="btn small ghost" href="/app/attendance/leave?status=pending">Leave</Link><Link className="btn small ghost" href="/app/attendance/shortage">Students below 75%</Link><Link className="btn small ghost" href="/app/academics/timetable">Timetable</Link>
      </nav>
      <Flash ok={f.ok} error={f.error} />
      <div className="dp-tiles">
        {tile('Classes taken today', `${t.todayTaken}/${t.todayScheduled}`, t.todayScheduled ? `${t.todayScheduled - t.todayTaken} still without attendance` : 'No classes today', '#19b394', t.todayScheduled ? (100 * t.todayTaken) / t.todayScheduled : 0)}
        {tile('Marks to approve', t.pendingMarks, t.pendingMarks ? 'Teachers are waiting on you' : 'All clear', '#f5a524')}
        {tile('Leave to decide', t.pendingLeave, t.pendingLeave ? 'Students are waiting' : 'All clear', '#ff5701')}
        {tile('Teachers', t.staff, `${t.classes} classes allotted`, '#4361ee')}
        {tile('Subjects without a teacher', t.unstaffed, t.unstaffed ? 'Assign them below' : 'Everything is staffed', '#d93a00')}
      </div>
      <section className="dp-panel" id="ap" aria-labelledby="ap-h"><h2 id="ap-h">Waiting for your approval <small><Link href="/app/exams/review">Open all</Link></small></h2>
          {reviews.length === 0 ? <p className="hh-clear">No mark sheets are waiting.</p> : <ul className="dp-inbox">{reviews.slice(0, 6).map((c) => (
            <li key={c.offeringId}><span><b>{c.course_code}</b> {c.title}<small>{c.faculty_name} · {c.section}</small></span>
              <Link className="btn small ghost" href={`/app/exams/marks/sheet?offeringId=${c.offeringId}`}>Review</Link>
              <form action={decide}><input type="hidden" name="offeringId" value={c.offeringId} /><button className="btn small" type="submit">Approve</button></form></li>))}</ul>}
        </section>
      <section className="dp-panel dp-wide" id="lanes" aria-labelledby="ln"><h2 id="ln">Today, period by period</h2><Lanes staff={busy} periods={periods} /><p className="gmeta" style={{ marginTop: '.6rem' }}>{d.staff.length - busy.length === 0 ? 'Everyone has a class today.' : `${d.staff.length - busy.length} teachers have no class today and are not listed.`}</p></section>
      <section className="dp-panel" id="heat" aria-labelledby="ht"><h2 id="ht">Team performance <small>green is healthy, amber needs a look, red needs action</small></h2><Heat staff={d.staff} /></section>
      <section id="team" aria-labelledby="tm"><h2 className="hh-h" id="tm">Your team <small>click a card for the full profile</small></h2><div className="dp-cards">{d.staff.map((s) => <StaffCard key={s.userId} s={s} />)}</div></section>
      <section className="dp-panel" id="assign" style={{ marginTop: '1.2rem' }} aria-labelledby="as"><h2 id="as">Assign subjects <small>subjects without a teacher are listed first</small></h2>
        <table><thead><tr><th>Class</th><th>Subject</th><th>Teacher</th></tr></thead><tbody>{d.workload.map((w) => (
          <tr key={`${w.sectionId}${w.courseId}`}><td>{w.section}</td><td>{w.code} · {w.title}</td>
            <td><form action={assign} style={{ display: 'flex', gap: '.5rem' }}><input type="hidden" name="sectionId" value={w.sectionId} /><input type="hidden" name="courseId" value={w.courseId} />
              <select name="facultyId" defaultValue={w.facultyId ?? ''} required aria-label={`Teacher for ${w.code}`}>{!w.facultyId && <option value="" disabled>Choose a teacher</option>}{d.staff.map((s) => <option key={s.userId} value={s.userId}>{s.name}</option>)}</select>
              <button className="btn small" type="submit">{w.facultyId ? 'Change' : 'Assign'}</button></form></td></tr>))}</tbody></table>
      </section>
    </div>
  );
}
