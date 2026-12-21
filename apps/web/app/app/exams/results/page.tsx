import Link from 'next/link';
import { Pager } from '../../../../components/Pager';
import { Chip, isPage, load } from '../../../../components/ops';

interface Page { rows: { id: string; admission_no: string; full_name: string; program_name: string; semester: number; sgpa: number; credits_earned: number; result: string }[]; total: number; page: number; pageSize: number }
const TONE = { pass: 'good', pass_with_backlog: 'warn', fail: 'bad' } as const;

export default async function Results({ searchParams }: { searchParams: Promise<{ q?: string; semester?: string; result?: string; page?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const r = await load<Page>('Results', `/v1/exams/results${qs ? `?${qs}` : ''}`);
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <h1>Results</h1>
      <p className="page-lede">Semester results, highest SGPA first. Open a student for the course-wise marks.</p>
      <form method="get" className="filters">
        <label>Search<input name="q" defaultValue={f.q} placeholder="Name or admission number" /></label>
        <label>Semester<select name="semester" defaultValue={f.semester ?? ''}><option value="">All</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label>Result<select name="result" defaultValue={f.result ?? ''}><option value="">All</option><option value="pass">Pass</option><option value="pass_with_backlog">Pass with backlog</option><option value="fail">Fail</option></select></label>
        <button className="btn small" type="submit">Filter</button>
      </form>
      {d.rows.length === 0 ? <p className="notice" role="status">No results match.</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Student</th><th>Program</th><th>Semester</th><th className="num">SGPA</th><th className="num">Credits earned</th><th>Result</th></tr></thead>
          <tbody>{d.rows.map((x) => (
            <tr key={`${x.id}${x.semester}`}><td><Link className="link" href={`/app/students/${x.id}?tab=academics`}>{x.full_name}</Link><br /><small>{x.admission_no}</small></td><td>{x.program_name}</td><td>{x.semester}</td>
              <td className="num"><strong>{x.sgpa.toFixed(2)}</strong></td><td className="num">{x.credits_earned}</td><td><Chip tone={TONE[x.result as keyof typeof TONE]}>{x.result.replaceAll('_', ' ')}</Chip></td></tr>
          ))}</tbody></table></div>
      )}
      <Pager basePath="/app/exams/results" params={f} page={d.page} total={d.total} pageSize={d.pageSize} noun="results" />
    </div>
  );
}
