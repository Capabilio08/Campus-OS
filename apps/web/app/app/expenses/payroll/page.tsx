import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { RUN_STATUS, monthName } from '../../../../lib/expenses';
import { date, inr } from '../../../../lib/format';

interface Run { id: string; month: string; status: string; staff: number; gross: number; net: number; createdBy: string; paidOn: string | null }

async function start(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ id: string }>('/v1/finance/payroll/runs', { method: 'POST', collegeId: String(f.get('college')), body: { month: String(f.get('month') ?? '') } });
  redirect(r.ok && r.data ? `/app/expenses/payroll/${r.data.id}?ok=${encodeURIComponent('Payroll prepared. Check each person, then send it for approval.')}` : `/app/expenses/payroll?error=${encodeURIComponent(r.message ?? 'Could not start payroll')}`);
}

export default async function Payroll({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Run[]>('Payroll', '/v1/finance/payroll/runs');
  if (isPage(r)) return r.page;
  const now = new Date(); const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><h1>Payroll</h1><p className="page-lede">Monthly salaries from each person’s salary structure, with loss of pay taken from staff attendance. The Principal approves, Accounts releases, and paid salaries appear in the expense reports.</p></div>
        <div className="page-actions"><Link className="btn small ghost" href="/app/expenses/payroll/structures">Salary structures</Link></div></div>
      <Flash ok={f.ok} error={f.error} />
      <details className="gcard gform" open={r.data.length === 0}><summary>Start payroll for a month</summary><div className="gbody">
        <form action={start} className="ex-row"><input type="hidden" name="college" value={r.college} /><label>Month<input name="month" type="month" required defaultValue={thisMonth} /></label><button className="btn small" type="submit">Prepare payslips</button></form>
        <p className="ex-hint">Everyone with a salary structure who has joined by the end of that month is included. Set structures first.</p></div></details>
      {r.data.length === 0 ? <p className="notice" role="status">No payroll has been run yet.</p> : (
        <div className="table-wrap"><table className="table ex-table"><thead><tr><th>Month</th><th>Status</th><th className="num">Staff</th><th className="num">Gross</th><th className="num">Net pay</th><th>Prepared by</th><th>Paid on</th><th /></tr></thead>
          <tbody>{r.data.map((x) => (
            <tr key={x.id}><td><b>{monthName(x.month)}</b></td><td><span className={`ex-chip ${RUN_STATUS[x.status]?.tone ?? 'idle'}`}>{RUN_STATUS[x.status]?.label ?? x.status}</span></td><td className="num">{x.staff}</td>
              <td className="num">{inr(x.gross)}</td><td className="num"><b>{inr(x.net)}</b></td><td>{x.createdBy}</td><td>{x.paidOn ? date(x.paidOn) : '-'}</td><td><Link className="btn small ghost" href={`/app/expenses/payroll/${x.id}`}>Open</Link></td></tr>))}</tbody></table></div>)}
    </div>
  );
}
