import Link from 'next/link';
import { isPage, load } from '../../../../../components/ops';
import { monthName } from '../../../../../lib/expenses';
import { date, inr } from '../../../../../lib/format';

interface Mine { runId: string; month: string; staffId: string; net: number; paidOn: string | null }

export default async function MySlips() {
  const r = await load<Mine[]>('My payslips', '/v1/finance/payroll/mine');
  if (isPage(r)) return r.page;
  return (
    <div className="page ex">
      <div className="page-head"><div><h1>My payslips</h1><p className="page-lede">Your salary slips, once each month’s payroll has been paid.</p></div></div>
      {r.data.length === 0 ? <p className="notice" role="status">No payslips yet. They appear here after the month’s salaries are paid.</p> : (
        <div className="ex-slips">{r.data.map((x) => (
          <Link key={x.runId} href={`/app/expenses/payroll/${x.runId}/slip/${x.staffId}`} className="ex-slipcard"><b>{monthName(x.month)}</b><span>Net pay</span><strong>{inr(x.net)}</strong><small>Paid {x.paidOn ? date(x.paidOn) : ''}</small></Link>))}</div>)}
    </div>
  );
}
