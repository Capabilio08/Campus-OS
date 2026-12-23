import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Flash } from '../../../../../components/ops';
import { api } from '../../../../../lib/api';
import { getAccess } from '../../../../../lib/access';
import { getCollege } from '../../../../../lib/context';
import { METHOD_LABEL, RUN_STATUS, monthName } from '../../../../../lib/expenses';
import { date, inr } from '../../../../../lib/format';
import { TableSearch } from '../../../../../components/TableSearch';

interface Slip { staffId: string; employeeNo: string; name: string; designation: string; department: string | null; gross: number; deductions: number; lopDays: number; lopAmount: number; otherDeduction: number; net: number; note: string | null }
interface Run { id: string; month: string; status: string; createdBy: string; approvedBy: string | null; paidBy: string | null; paidOn: string | null; paymentMethod: string | null; paymentRef: string | null; slips: Slip[];
  totals: { gross: number; lop: number; deductions: number; net: number }; events: { action: string; note: string | null; actor: string; at: string }[]; byDepartment: { department: string; net: number }[] }
const EVENTS: Record<string, string> = { created: 'Prepared', edited: 'Corrected', sent_for_review: 'Sent for approval', approved: 'Approved', returned: 'Returned for changes', paid: 'Paid' };
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

async function work(f: FormData): Promise<void> {
  'use server';
  const id = str(f, 'id'); const college = str(f, 'college'); const intent = str(f, 'intent'); const go = (q: string) => redirect(`/app/expenses/payroll/${id}?${q}`);
  if (intent === 'save' || intent === 'send') {
    const n = Number(str(f, 'count')); const entries = Array.from({ length: n }, (_, i) => ({ staffId: str(f, `s${i}`), lopDays: str(f, `lop${i}`) || '0', otherDeduction: str(f, `od${i}`) || undefined, note: str(f, `note${i}`) }));
    const s = await api(`/v1/finance/payroll/runs/${id}/slips`, { method: 'PUT', collegeId: college, body: { entries } });
    if (!s.ok) go(`error=${encodeURIComponent(s.message ?? 'Could not save')}`);
    if (intent === 'save') go('ok=Saved.');
  }
  const r = await api(`/v1/finance/payroll/runs/${id}/move`, { method: 'POST', collegeId: college, body: { action: intent, note: str(f, 'note') || undefined, method: str(f, 'method') || undefined, reference: str(f, 'reference') || undefined, paidOn: str(f, 'paidOn') || undefined } });
  go(r.ok ? 'ok=Done.' : `error=${encodeURIComponent(r.message ?? 'Could not do that')}`);
}

export default async function PayrollRun({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params; const q = await searchParams; const college = await getCollege(); if (!college) notFound();
  const [res, perms] = await Promise.all([api<Run>(`/v1/finance/payroll/runs/${id}`, { collegeId: college.collegeId }), getAccess(college.collegeId)]);
  if (res.status === 404) notFound();
  if (!res.data) return <div className="page"><h1>Payroll</h1><p className="notice" role="alert">{res.message ?? 'Could not load this payroll.'}</p></div>;
  const d = res.data; const st = RUN_STATUS[d.status] ?? { label: d.status, tone: 'idle' }; const editable = d.status === 'draft' && perms.has('payroll.manage');
  const hid = <><input type="hidden" name="id" value={d.id} /><input type="hidden" name="college" value={college.collegeId} /></>;
  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><p className="rp-auth"><Link href="/app/expenses/payroll">Payroll</Link></p><h1>Salaries for {monthName(d.month)}</h1><p className="page-lede">Prepared by {d.createdBy}{d.approvedBy ? `, approved by ${d.approvedBy}` : ''}{d.paidBy ? `, paid by ${d.paidBy} on ${d.paidOn ? date(d.paidOn) : ''}` : ''}.</p></div>
        <div className="page-actions"><span className={`ex-chip ${st.tone}`}>{st.label}</span></div></div>
      <Flash ok={q.ok} error={q.error} />
      <section className="ex-stats" aria-label="Totals"><div className="ex-stat"><p>Gross pay</p><b>{inr(d.totals.gross)}</b><span>{d.slips.length} people</span></div><div className="ex-stat warn"><p>Loss of pay</p><b>{inr(d.totals.lop)}</b><span>taken off for absence</span></div>
        <div className="ex-stat info"><p>Deductions</p><b>{inr(d.totals.deductions)}</b><span>PF, tax and others, remitted separately</span></div><div className="ex-stat good"><p>Net pay to staff</p><b>{inr(d.totals.net)}</b><span>{d.paymentMethod ? `${METHOD_LABEL[d.paymentMethod]}${d.paymentRef ? ` · ${d.paymentRef}` : ''}` : 'to be released'}</span></div></section>

      <form action={work}>{hid}<input type="hidden" name="count" value={d.slips.length} />
        <TableSearch target="slips-table" />
        <div className="table-wrap" id="slips-table"><table className="table ex-table"><thead><tr><th>Staff</th><th className="num">Gross</th><th className="num">Loss-of-pay days</th><th className="num">Loss of pay</th><th className="num">Other deduction</th><th className="num">Deductions</th><th className="num">Net pay</th><th>Note</th>{d.status === 'paid' && <th />}</tr></thead>
          <tbody>{d.slips.map((s, i) => (
            <tr key={s.staffId} className={s.net < 0 ? 'neg' : undefined}><td><input type="hidden" name={`s${i}`} value={s.staffId} /><b>{s.name}</b><br /><span className="gmeta">{s.employeeNo} · {s.department ?? s.designation}</span></td>
              <td className="num">{inr(s.gross)}</td>
              <td className="num">{editable ? <input name={`lop${i}`} type="number" min={0} max={31} step="0.5" defaultValue={s.lopDays} aria-label={`Loss-of-pay days for ${s.name}`} className="ex-mini" /> : s.lopDays}</td>
              <td className="num">{inr(s.lopAmount)}</td>
              <td className="num">{editable ? <input name={`od${i}`} type="number" min={0} step="0.01" defaultValue={s.otherDeduction} aria-label={`Other deduction for ${s.name}`} className="ex-mini wide" /> : inr(s.otherDeduction)}</td>
              <td className="num">{inr(s.deductions)}</td><td className="num"><b>{inr(s.net)}</b></td>
              <td>{editable ? <input name={`note${i}`} defaultValue={s.note ?? ''} maxLength={200} aria-label={`Note for ${s.name}`} /> : (s.note ?? '')}</td>
              {d.status === 'paid' && <td><Link className="btn small ghost" href={`/app/expenses/payroll/${d.id}/slip/${s.staffId}`}>Payslip</Link></td>}</tr>))}</tbody></table></div>
        {editable && <div className="ex-actions"><button className="btn small ghost" name="intent" value="save" type="submit">Save corrections</button><button className="btn small" name="intent" value="send" type="submit">Save and send for approval</button></div>}
      </form>

      {d.status === 'in_review' && perms.has('expenses.final') && (
        <section className="ex-card"><h2>Decision</h2><form action={work} className="ex-row">{hid}<label className="grow">Note<input name="note" maxLength={300} placeholder="Needed to send it back" /></label>
          <button className="btn small ghost" name="intent" value="return" type="submit">Send back</button><button className="btn small" name="intent" value="approve" type="submit">Approve payroll</button></form></section>)}
      {d.status === 'approved' && perms.has('expenses.pay') && (
        <section className="ex-card"><h2>Release salaries</h2><form action={work} className="ex-row">{hid}
          <label>How<select name="method" required defaultValue=""><option value="" disabled>Choose</option>{Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Transaction or batch no.<input name="reference" maxLength={80} /></label><label>Date<input name="paidOn" type="date" /></label>
          <button className="btn small" name="intent" value="pay" type="submit">Mark as paid</button></form>
          <p className="ex-hint">On payment, the net pay is added to the expense reports as salary expenses, one per department.</p></section>)}
      {d.byDepartment.length > 1 && <section className="ex-card"><h2>Net pay by department</h2><ul className="ex-bars">{d.byDepartment.map((x) => <li key={x.department}><span className="ex-bl">{x.department}</span><span className="ex-bt"><i style={{ width: `${Math.max(3, (x.net / Math.max(1, d.totals.net)) * 100)}%` }} /></span><b>{inr(x.net)}</b></li>)}</ul></section>}
      <section className="ex-card" aria-label="History"><h2>History</h2><ol className="rp-hist">{d.events.map((e, i) => <li key={i}><b>{EVENTS[e.action] ?? e.action}</b> by {e.actor}{e.note ? ` · “${e.note}”` : ''}<span>{new Date(e.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></li>)}</ol></section>
    </div>
  );
}
