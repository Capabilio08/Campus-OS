import Link from 'next/link';
import { BarCard, Stats, isPage, load } from '../../../../components/ops';

interface Data { students: number; overall: number | null; shortage: number; sessionsToday: number; byProgram: { program: string; percent: number; shortage: number }[]; weakCourses: { course_code: string; title: string; percent: number }[] }

export default async function AttendanceInsights() {
  const r = await load<Data>('Attendance', '/v1/attendance/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Attendance insights</h1><div className="page-actions"><Link className="btn small" href="/app/attendance">Live board</Link><Link className="btn small ghost" href="/app/attendance/shortage">Shortage list</Link></div></div>
      <p className="page-lede">How present students are, and who is below the attendance minimum a student needs to sit exams. The minimum is set under Academics, Rules and formulas.</p>
      <Stats items={[
        { label: 'Students tracked', value: d.students.toLocaleString('en-IN'), hue: '#4361ee' },
        { label: 'Average attendance', value: d.overall === null ? '-' : `${d.overall}%`, hue: '#19b394' },
        { label: 'Below 75%', value: d.shortage.toLocaleString('en-IN'), hint: d.students ? `${Math.round((d.shortage / d.students) * 100)}% of students` : undefined, hue: '#d93a00' },
        { label: 'Classes marked today', value: d.sessionsToday, hue: '#f5a524' },
      ]} />
      <div className="panels2">
        <BarCard title="Average attendance by program" unit="%" max={100} color="#19b394" rows={d.byProgram.map((p) => ({ label: p.program, value: p.percent, note: `${p.shortage} short` }))} />
        <BarCard title="Courses with the lowest attendance" unit="%" max={100} color="#d93a00" rows={d.weakCourses.map((c) => ({ label: c.course_code, value: c.percent, note: c.title }))} />
      </div>
    </div>
  );
}
