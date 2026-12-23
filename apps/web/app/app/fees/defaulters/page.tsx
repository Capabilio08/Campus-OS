import Link from 'next/link';
import { Pager } from '../../../../components/Pager';
import { isPage, load } from '../../../../components/ops';
import { date, inr } from '../../../../lib/format';

interface Page { rows: { id: string; admission_no: string; full_name: string; program_name: string; outstanding: number; overdue_items: number; oldest_due: string }[]; total: number; page: number; pageSize: number }

export default async function Defaulters({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const r = await load<Page>('Defaulters', `/v1/fees/defaulters${qs ? `?${qs}` : ''}`);
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <h1>Defaulters</h1>
      <p className="page-lede">Students with a fee past its due date, largest balance first.</p>
      <form method="get" className="filters"><label>Search<input name="q" defaultValue={f.q} placeholder="Name or admission number" /></label><button className="btn small" type="submit">Search</button></form>
      {d.rows.length === 0 ? <p className="notice" role="status">No overdue fees match.</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Student</th><th>Program</th><th className="num">Overdue</th><th>Items</th><th>Oldest due</th><th /></tr></thead>
          <tbody>{d.rows.map((x) => (
            <tr key={x.id}><td><Link href={`/app/students/${x.id}?tab=fees`} className="link">{x.full_name}</Link><br /><small>{x.admission_no}</small></td><td>{x.program_name}</td>
              <td className="num"><strong>{inr(x.outstanding)}</strong></td><td>{x.overdue_items}</td><td>{date(x.oldest_due)}</td>
              <td><Link className="btn small ghost" href={`/app/fees/collect?studentId=${x.id}`}>Collect</Link></td></tr>
          ))}</tbody></table></div>
      )}
      <Pager basePath="/app/fees/defaulters" params={f} page={d.page} total={d.total} pageSize={d.pageSize} noun="students" />
    </div>
  );
}
