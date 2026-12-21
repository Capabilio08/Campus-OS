import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Moon, Sparkles, Sun, Sunrise } from 'lucide-react';
import { Ring, type LiveClass, type Summary } from '../../components/attendance';
import { LiveClock } from '../../components/LiveClock';
import { BarGauge, Empty, GF, GOOD_HIGH, Gauge, Panel, Stat, TimeSeries } from '../../components/grafana';
import { LiveRefresh } from '../../components/LiveRefresh';
import { Bar } from '../../components/ops';
import { api } from '../../lib/api';
import { getAccess } from '../../lib/access';
import { getCollege } from '../../lib/context';
import { inrShort } from '../../lib/format';

interface Profile { fullName: string; designation: string | null; department: string | null; departmentCode: string | null; students: number; staff: number; paymentsToday: number; openComplaints: number }
interface Board { time: string; summary: Summary; classes: LiveClass[]; rail?: { label: string; startsAt: string; endsAt: string }[] }
interface Feed { at: string; kind: 'attendance' | 'marks' | 'payment' | 'complaint'; title: string; detail: string; href: string }
interface Sheet { status: string }
interface Watch { rows: { id: string; full_name: string; admission_no: string; percent: number }[]; total: number }
interface Pt { day: string; value: number }
interface Dash { attendance?: { board: Summary; rail: { label: string; total: number; taken: number }[]; overview: { students: number; overall: number | null; shortage: number; byProgram: { program: string; percent: number }[] } }; fees?: { collected: Pt[]; collectedTotal: number }; exams?: { passPercent: number | null } }
interface Overview { admissions?: { applications: number; awaitingVerification: number }; students?: { total: number }; people?: { total: number }; documents?: { pending: number }; academics?: { sections: number; unscheduled: number }; hr?: { teaching: number; nonTeaching: number } }

const MANAGEMENT = ['principal_admin', 'chairman', 'ceo', 'director'];
const THOUGHTS = [
  'Good teaching is mostly showing up on time, with your full attention.', 'A class that starts on time tells students their time matters.',
  'Every name on the roll is a person. Learn it, then use it.', 'The student who is quiet today may be the one who needs you most.',
  'Small habits, kept daily, build a great college.', 'Record it once, and the whole college knows. That is the point.',
  'A good record today saves an argument next month.', 'Notice who is missing. Then ask why.',
  'Results come from many ordinary days done well.', 'Clear is kind. Say what you expect and what you will do.',
  'Leave the register better than you found it.', 'Teach the student in front of you, not the syllabus in your head.',
  'The best reports are the ones nobody has to chase.', 'Be the colleague you would like to rely on.',
];

const IST = 'Asia/Kolkata';
function moment(now: Date) {
  const hour = Number(now.toLocaleString('en-GB', { timeZone: IST, hour: '2-digit', hour12: false }));
  const date = now.toLocaleDateString('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' });
  const dayOfYear = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 86_400_000);
  return hour < 12 ? { hello: 'Good morning', Icon: Sunrise, date, dayOfYear } : hour < 17 ? { hello: 'Good afternoon', Icon: Sun, date, dayOfYear } : { hello: 'Good evening', Icon: Moon, date, dayOfYear };
}
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function Home() {
  const college = await getCollege();
  if (!college) {
    return <div className="home"><h1>Your account is not linked to a college yet</h1><p className="page-lede">Ask your college administrator to add you. If they already have, the college service may just be slow or restarting: wait a few seconds and reload, or sign out and sign in again.</p></div>;
  }
  if (college.roleCode === 'student') redirect('/app/portal');
  const c = college.collegeId; const role = college.roleCode;
  const perms = await getAccess(c);
  const isMgmt = MANAGEMENT.includes(role); const isHod = role === 'hod'; const teaches = perms.has('attendance.manage');
  const [profile, mine, dept, board, overview, me, feed, sheets, reviews, watch, dash] = await Promise.all([
    api<Profile>('/v1/home', { collegeId: c }),
    teaches ? api<Board>('/v1/attendance/mine', { collegeId: c }) : Promise.resolve(null),
    isHod && perms.has('attendance.read') ? api<Board>('/v1/attendance/board?scope=department', { collegeId: c }) : Promise.resolve(null),
    isMgmt && perms.has('attendance.read') ? api<Board>('/v1/attendance/board', { collegeId: c }) : Promise.resolve(null),
    perms.has('platform.members_read') ? api<Overview>('/v1/insights/overview', { collegeId: c }) : Promise.resolve(null),
    api<{ staffId: string | null; completeness: { percent: number; missing: string[] } }>('/v1/me/profile', { collegeId: c }),
    api<Feed[]>('/v1/home/feed', { collegeId: c }),
    perms.has('exams.enter') ? api<Sheet[]>('/v1/exams/marks/mine', { collegeId: c }) : Promise.resolve(null),
    perms.has('exams.approve') ? api<Sheet[]>('/v1/exams/marks/reviews', { collegeId: c }) : Promise.resolve(null),
    perms.has('attendance.read') ? api<Watch>('/v1/attendance/shortage?page=1', { collegeId: c }) : Promise.resolve(null),
    perms.has('attendance.read') ? api<Dash>('/v1/dashboard?days=14', { collegeId: c }) : Promise.resolve(null),
  ]);
  const p = profile.data; const first = (p?.fullName ?? '').replace(/^(Dr|Prof|Mr|Mrs|Ms)\.?\s+/i, '').split(' ')[0] || 'there';
  const m = moment(new Date()); const thought = THOUGHTS[m.dayOfYear % THOUGHTS.length]!;
  const roleName = role.replaceAll('_', ' ').replace('principal admin', 'principal');
  const who = [p?.designation ?? roleName, p?.department].filter(Boolean).join(' · ');

  const q: { n: number; label: string; sub?: string; href: string; warn?: boolean }[] = [];
  const todo = (sheets?.data ?? []).filter((x) => ['not_started', 'draft', 'returned'].includes(x.status)).length;
  const back = (sheets?.data ?? []).filter((x) => x.status === 'returned').length;
  const pendingRev = reviews?.data?.length ?? 0;
  if (mine?.data && !isMgmt) { const left = mine.data.classes.filter((x) => x.state === 'running' || x.state === 'overdue' || x.state === 'missed').length; if (left) q.push({ n: left, label: 'classes need attendance', sub: 'Open My classes and take them', href: '/app/attendance/mine', warn: true }); }
  if (back) q.push({ n: back, label: 'mark sheets sent back to you', sub: 'Your head of department asked for corrections', href: '/app/exams/marks', warn: true });
  if (todo - back > 0) q.push({ n: todo - back, label: 'mark sheets to enter', href: '/app/exams/marks' });
  if (pendingRev) q.push({ n: pendingRev, label: 'mark sheets waiting for your approval', href: '/app/exams/review', warn: true });
  if (isHod && dept?.data && dept.data.summary.missed + dept.data.summary.waiting) q.push({ n: dept.data.summary.missed + dept.data.summary.waiting, label: 'department classes without attendance', href: '/app/attendance?show=attention', warn: true });
  if (isMgmt && board?.data && board.data.summary.waiting + board.data.summary.missed) q.push({ n: board.data.summary.waiting + board.data.summary.missed, label: 'classes without attendance', href: '/app/attendance?show=attention', warn: true });
  if (isMgmt && p?.openComplaints) q.push({ n: p.openComplaints, label: 'open hostel complaints', href: '/app/hostel/complaints' });
  if (isMgmt && overview?.data?.admissions?.awaitingVerification) q.push({ n: overview.data.admissions.awaitingVerification, label: 'applications waiting for verification', href: '/app/admissions/applications' });
  const queue = q;
  const scopedNote = isMgmt ? 'Students' : teaches ? 'Your students' : 'Students';
  const actions = [
    ...(teaches && !isMgmt ? [{ href: '/app/attendance/mine', label: 'Take attendance', primary: true }] : []),
    ...(perms.has('exams.enter') ? [{ href: '/app/exams/marks', label: 'Enter marks', primary: !teaches }] : []),
    ...(perms.has('exams.approve') ? [{ href: '/app/exams/review', label: 'Review marks' }] : []),
    ...(perms.has('attendance.read') ? [{ href: '/app/attendance', label: 'Live board' }] : []),
    ...(perms.has('students.read') ? [{ href: '/app/students/list', label: 'Find a student' }] : []),
    ...(isMgmt || isHod ? [{ href: '/app/dashboard', label: 'Open dashboard' }] : []),
    { href: '/app/me', label: 'Edit my profile' },
  ];

  const a = dash?.data?.attendance; const fe = dash?.data?.fees; const ex = dash?.data?.exams;
  const late = (dept?.data ?? board?.data ?? mine?.data)?.classes.filter((x) => x.state === 'overdue' || x.state === 'missed' || x.state === 'running').slice(0, 6) ?? [];
  const pts = (x: Pt[]) => x.map((q) => ({ x: q.day, y: q.value }));
  return (
    <div className="home hh hg">
      <header className="hg-bar">
        <div>
          <span className="hh-date"><m.Icon size={16} aria-hidden="true" />{m.date}<LiveRefresh seconds={8} /></span>
          <h1>{m.hello}, {first}.</h1>
          <p className="hh-who"><b>{college.collegeName}</b> · {who}</p>
        </div>
        <LiveClock periods={(mine?.data ?? dept?.data ?? board?.data)?.rail ?? []} />
      </header>
      {me.data?.staffId && me.data.completeness.percent < 100 && (
        <Link href="/app/me" className="hh-nudge hg-nudge"><Ring percent={me.data.completeness.percent} color="#f5a524" /><span><b>Finish your profile</b><small>Still to add: {me.data.completeness.missing.slice(0, 3).join(', ')}.</small></span><ArrowRight size={18} aria-hidden="true" /></Link>
      )}
      <div className="gf"><div className="gf-grid12">
        {a && <Stat label="Classes with attendance" value={`${a.board.taken}/${a.board.scheduled}`} color={a.board.missed ? GF.orange : GF.green} sub={`${a.board.waiting} waiting · ${a.board.missed} not taken`} />}
        {a && <Stat label="Present on average today" value={a.board.averagePercent ?? '-'} unit={a.board.averagePercent === null ? '' : '%'} color={a.board.averagePercent === null ? GF.blue : a.board.averagePercent >= 90 ? GF.green : a.board.averagePercent >= 75 ? GF.yellow : GF.red} sub="across classes marked so far" />}
        {a && <Stat label={`${scopedNote} below the minimum`} value={a.overview.shortage.toLocaleString('en-IN')} color={a.overview.shortage ? GF.red : GF.green} sub={`of ${a.overview.students.toLocaleString('en-IN')} tracked`} />}
        <Stat label="Needs you" value={queue.length} color={queue.length ? GF.orange : GF.green} sub={queue.length ? `${queue.reduce((n, x) => n + x.n, 0)} items waiting` : 'all clear'} />

        <Panel title="Needs you" span={4}>
          {queue.length === 0 ? <p className="hh-clear">Nothing needs you right now. Well done.</p> : <div className="hx-queue">{queue.map((x) => <Link key={x.label} href={x.href} className={x.warn ? 'warn' : undefined}><b>{x.n}</b><span>{x.label}{x.sub && <small>{x.sub}</small>}</span><ArrowRight size={16} aria-hidden="true" /></Link>)}</div>}
        </Panel>
        {a ? <Panel title="Attendance taken by period, today" span={4} hint="Share of each period's classes that have attendance"><BarGauge rows={a.rail.map((x) => ({ label: x.label, value: x.total ? Math.round((x.taken / x.total) * 100) : 0 }))} /></Panel> : <Panel title="Today" span={4}><Empty>No class data for your role.</Empty></Panel>}
        <Panel title="Happening now" span={4} hint="Updates by itself">
          {feed.data && feed.data.length > 0 ? <div className="hx-feed">{feed.data.slice(0, 5).map((e, i) => <Link key={i} href={e.href}><span className={`hx-dot ${e.kind}`} aria-hidden="true">{e.kind === 'attendance' ? '✓' : e.kind === 'marks' ? '✎' : e.kind === 'payment' ? '₹' : '!'}</span><span><strong>{e.title}</strong><small>{e.detail}</small></span><time dateTime={e.at}>{ago(e.at)}</time></Link>)}</div> : <Empty>Nothing has happened yet today.</Empty>}
        </Panel>

        {fe && <Panel title="Fees collected per day" span={8}><TimeSeries unit="" series={[{ name: 'Collected (₹)', color: GF.blue, points: pts(fe.collected) }]} /></Panel>}
        {(a?.overview.overall != null || ex?.passPercent != null) && <Panel title="Health" span={fe ? 4 : 6}><div className="gf-gauges">{a?.overview.overall != null && <Gauge value={a.overview.overall} label="Attendance" />}{ex?.passPercent != null && <Gauge value={ex.passPercent} label="Pass rate" />}</div></Panel>}
        {mine?.data && !isMgmt && mine.data.classes.length > 0 && <section className="gfp gfp-6"><Timeline board={mine.data} /></section>}
        <Panel title={isHod ? `Needs attention in ${p?.departmentCode ?? 'your department'}` : 'Classes needing attention'} span={6}>
          {late.length === 0 ? <p className="hh-clear">No class needs attention.</p> : <ul className="hh-attn">{late.map((c) => <li key={c.slotId}><Link href="/app/attendance?show=attention"><span>{c.faculty_name} · {c.course_code} {c.section}</span><small>{c.state === 'running' ? 'on now, not taken' : c.state === 'overdue' ? 'late, not taken' : 'ended without attendance'}</small><ArrowRight size={16} aria-hidden="true" /></Link></li>)}</ul>}
        </Panel>
        {watch?.data && watch.data.rows.length > 0 && <Panel title={`${scopedNote} below the minimum`} span={6} hint={`${watch.data.total.toLocaleString('en-IN')} in total`}>
          <div className="hx-watch">{watch.data.rows.slice(0, 5).map((x) => <Link key={x.id} href={`/app/students/${x.id}?tab=attendance`}><span><b style={{ color: 'inherit' }}>{x.full_name}</b> <small className="gmeta">{x.admission_no}</small></span><b>{x.percent}%</b><Bar value={x.percent} color="#d93a00" /></Link>)}</div></Panel>}
        {a && a.overview.byProgram.length > 0 && <Panel title="Average attendance by program" span={6} hint="Lowest first"><BarGauge rows={a.overview.byProgram.slice(0, 8).map((x) => ({ label: x.program, value: x.percent }))} /></Panel>}
        <Panel title="Quick actions" span={12}><div className="hx-actions" style={{ marginTop: 0 }}>{actions.map((x) => <Link key={x.href} className={x.primary ? 'btn small' : 'btn small ghost'} href={x.href}>{x.label}</Link>)}</div></Panel>
      </div></div>
    </div>
  );
}

function Timeline({ board }: { board: Board }) {
  return (
    <>
      <header><h3>Your day</h3><span>{plural(board.classes.length, 'class', 'classes')}</span></header>
      <ol className="hh-line">{board.classes.map((c) => (
        <li key={c.slotId} className={`hh-step hh-${c.state}`}><i aria-hidden="true" />
          <div><b>{c.startsAt}</b><span>{c.title}</span><small>{c.section}{c.room ? ` · ${c.room}` : ''} · {c.session ? `taken ${c.session.takenAtLabel} · ${c.session.percent}% present` : c.state === 'upcoming' ? 'later' : c.state === 'missed' ? 'not taken' : 'attendance pending'}</small></div></li>
      ))}</ol>
    </>
  );
}
