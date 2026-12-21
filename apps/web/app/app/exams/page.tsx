import Link from 'next/link';
import { BarCard, Stats, isPage, load } from '../../../components/ops';

interface Data { students: number; passPercent: number | null; avgSgpa: number | null; withBacklogs: number; upcoming: number; grades: { grade: string; count: number }[]; byProgram: { program: string; avgSgpa: number; passPercent: number }[] }

export default async function Exams() {
  const r = await load<Data>('Examinations and results', '/v1/exams/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Examinations and results</h1><div className="page-actions"><Link className="btn small" href="/app/exams/results">Results</Link><Link className="btn small ghost" href="/app/exams/schedule">Exam schedule</Link></div></div>
      <p className="page-lede">How students are doing across semesters, and what is coming up.</p>
      <Stats items={[
        { label: 'Students with results', value: d.students.toLocaleString('en-IN'), hue: '#4361ee' },
        { label: 'Semester pass rate', value: d.passPercent === null ? '-' : `${d.passPercent}%`, hue: '#19b394' },
        { label: 'Average SGPA', value: d.avgSgpa ?? '-', hue: '#8a6cff' },
        { label: 'With backlogs', value: d.withBacklogs.toLocaleString('en-IN'), hint: 'failed or absent, not cleared', hue: '#d93a00' },
        { label: 'Exams scheduled', value: d.upcoming, hint: 'from today on', hue: '#f5a524' },
      ]} />
      <div className="panels2">
        <BarCard title="Grades awarded" color="#8a6cff" rows={d.grades.map((g) => ({ label: g.grade, value: g.count }))} />
        <BarCard title="Average SGPA by program" max={10} color="#19b394" rows={d.byProgram.map((p) => ({ label: p.program, value: p.avgSgpa, note: `${p.passPercent}% pass` }))} />
      </div>
    </div>
  );
}
