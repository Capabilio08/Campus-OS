import Link from 'next/link';
import { BarCard, Stats, hue, isPage, load } from '../../../components/ops';
import { date, inr, inrShort } from '../../../lib/format';

interface Data {
  totals: { due: number; paid: number; outstanding: number; overdueAmount: number; overdueStudents: number };
  byType: { fee_type: string; due: number; paid: number; outstanding: number }[];
  byProgram: { program: string; outstanding: number }[];
  recent: { receipt_no: string | null; full_name: string; admission_no: string; amount_paid: number; paid_on: string | null; fee_type: string }[];
}

export default async function Fees() {
  const r = await load<Data>('Fees', '/v1/fees/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data; const t = d.totals;
  const rate = t.due ? Math.round((t.paid / t.due) * 100) : 0;
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Fees</h1><div className="page-actions"><Link className="btn small" href="/app/fees/collect">Collect a fee</Link><Link className="btn small ghost" href="/app/fees/defaulters">Defaulters</Link></div></div>
      <p className="page-lede">What the college has billed, what has come in, and who still owes. {rate}% of everything billed has been collected.</p>
      <Stats items={[
        { label: 'Billed', value: inrShort(t.due), hue: '#4361ee' }, { label: 'Collected', value: inrShort(t.paid), hint: `${rate}% of billed`, hue: '#19b394' },
        { label: 'Outstanding', value: inrShort(t.outstanding), hue: '#f5a524' }, { label: 'Overdue', value: inrShort(t.overdueAmount), hint: `${t.overdueStudents.toLocaleString('en-IN')} students`, hue: '#d93a00' },
      ]} />
      <div className="panels2">
        <BarCard title="Outstanding by fee type" color="#f5a524" rows={d.byType.filter((x) => x.outstanding > 0).map((x) => ({ label: x.fee_type, value: Math.round(x.outstanding) }))} unit="" empty="Nothing outstanding." />
        <BarCard title="Outstanding by program" color="#d93a00" rows={d.byProgram.map((x) => ({ label: x.program, value: Math.round(x.outstanding) }))} />
      </div>
      <h2 className="gsection">Latest receipts</h2>
      <div className="gcards wide">
        {d.recent.map((x, i) => (
          <div key={i} className="gcard" style={hue('#19b394')}><span className="stack"><span className="gcode">{x.receipt_no ?? 'No receipt'} · {date(x.paid_on)}</span><span className="gt">{x.full_name}</span><span className="gmeta">{x.admission_no} · {x.fee_type} · {inr(x.amount_paid)}</span></span></div>
        ))}
      </div>
    </div>
  );
}
