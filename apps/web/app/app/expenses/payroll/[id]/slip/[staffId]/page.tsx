import { notFound } from 'next/navigation';
import { PrintButton } from '../../../../../../../components/PrintButton';
import { api } from '../../../../../../../lib/api';
import { getCollege } from '../../../../../../../lib/context';
import { METHOD_LABEL, monthName } from '../../../../../../../lib/expenses';
import { date, inr } from '../../../../../../../lib/format';

interface Slip { name: string; employeeNo: string; designation: string; department: string | null; basic: number; hra: number; otherAllowance: number; gross: number; pf: number; esi: number; professionalTax: number; tds: number; otherDeduction: number; lopDays: number; lopAmount: number; deductions: number; net: number; note: string | null }
interface Data { month: string; paidOn: string | null; method: string | null; ref: string | null; slip: Slip }

/** A payslip to print or save as PDF. */
export default async function PaySlip({ params }: { params: Promise<{ id: string; staffId: string }> }) {
  const { id, staffId } = await params; const college = await getCollege(); if (!college) notFound();
  const res = await api<Data>(`/v1/finance/payroll/runs/${id}/slip/${staffId}`, { collegeId: college.collegeId }); if (!res.data) notFound();
  const { slip: s, month } = res.data;
  const earn: [string, number][] = [['Basic', s.basic], ['House rent allowance', s.hra], ['Other allowances', s.otherAllowance]];
  const ded: [string, number][] = [['Provident fund', s.pf], ['ESI', s.esi], ['Professional tax', s.professionalTax], ['Income tax (TDS)', s.tds], ['Other deductions', s.otherDeduction], [`Loss of pay (${s.lopDays} days)`, s.lopAmount]].filter(([, v]) => (v as number) > 0) as [string, number][];
  return (
    <article className="rp-print ex-slip">
      <div className="rp-noprint"><PrintButton label="Print or save as PDF" /></div>
      <header><p>{college.collegeName}</p><h1>Payslip for {monthName(month)}</h1></header>
      <dl className="ex-who"><div><dt>Name</dt><dd>{s.name}</dd></div><div><dt>Employee no.</dt><dd>{s.employeeNo}</dd></div><div><dt>Designation</dt><dd>{s.designation}</dd></div><div><dt>Department</dt><dd>{s.department ?? '-'}</dd></div>
        <div><dt>Paid on</dt><dd>{res.data.paidOn ? date(res.data.paidOn) : '-'}</dd></div><div><dt>Paid by</dt><dd>{res.data.method ? METHOD_LABEL[res.data.method] : '-'}{res.data.ref ? ` · ${res.data.ref}` : ''}</dd></div></dl>
      <div className="ex-cols">
        <table><thead><tr><th>Earnings</th><th className="num">₹</th></tr></thead><tbody>{earn.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{inr(v)}</td></tr>)}<tr className="tot"><td>Gross pay</td><td className="num">{inr(s.gross)}</td></tr></tbody></table>
        <table><thead><tr><th>Deductions</th><th className="num">₹</th></tr></thead><tbody>{ded.length ? ded.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{inr(v)}</td></tr>) : <tr><td>None</td><td className="num">-</td></tr>}<tr className="tot"><td>Total deductions</td><td className="num">{inr(s.deductions + s.lopAmount)}</td></tr></tbody></table></div>
      <p className="ex-net">Net pay <b>{inr(s.net)}</b></p>{s.note && <p>Note: {s.note}</p>}
      <p className="ex-fine">This is a computer-generated payslip and needs no signature.</p>
    </article>
  );
}
