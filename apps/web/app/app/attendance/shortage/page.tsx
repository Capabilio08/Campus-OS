import Link from 'next/link';
import { Pager } from '../../../../components/Pager';
import { Bar, isPage, load } from '../../../../components/ops';

interface Page { rows: { id: string; admission_no: string; full_name: string; program_name: string; percent: number; classes_held: number }[]; total: number; page: number; pageSize: number }

export default async function Shortage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const r = await load<Page>('Shortage list', `/v1/attendance/shortage${qs ? `?${qs}` : ''}`);
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <h1>Shortage list</h1>
      <p className="page-lede">Students whose overall attendance is below the minimum for their program (75% unless your rules say otherwise), lowest first. Open a student to see the course-wise figures.</p>
      <form method="get" className="filters"><label>Search<input name="q" defaultValue={f.q} placeholder="Name or admission number" /></label><button className="btn small" type="submit">Search</button></form>
      {d.rows.length === 0 ? <p className="notice" role="status">Nobody is below the attendance minimum.</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Student</th><th>Program</th><th>Attendance</th><th className="num">Classes held</th></tr></thead>
          <tbody>{d.rows.map((s) => (
            <tr key={s.id}><td><Link className="link" href={`/app/students/${s.id}?tab=attendance`}>{s.full_name}</Link><br /><small>{s.admission_no}</small></td><td>{s.program_name}</td>
              <td><span className="pctcell"><strong>{s.percent}%</strong><Bar value={s.percent} color="#d93a00" /></span></td><td className="num">{s.classes_held}</td></tr>
          ))}</tbody></table></div>
      )}
      <Pager basePath="/app/attendance/shortage" params={f} page={d.page} total={d.total} pageSize={d.pageSize} noun="students" />
    </div>
  );
}
