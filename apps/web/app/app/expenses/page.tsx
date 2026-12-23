import Link from 'next/link';
import { Download, FileCheck2, FileQuestion, Plus } from 'lucide-react';
import { Pager } from '../../../components/Pager';
import { isPage, load } from '../../../components/ops';
import { getAccess } from '../../../lib/access';
import { getCollege } from '../../../lib/context';
import { CATEGORY_LABEL, STATUS_LABEL, amountOf, type Row } from '../../../lib/expenses';
import { api } from '../../../lib/api';
import { date, inr, inrShort } from '../../../lib/format';

interface Page { rows: Row[]; total: number; page: number; pageSize: number }
interface Sum { waitingForApproval: { count: number; amount: number }; toPay: { count: number; amount: number }; paid: { count: number; amount: number }; total: { count: number; amount: number };
  byCategory: { category: string; count: number; amount: number }[]; byMonth: { month: string; amount: number }[]; byDepartment: { department: string; amount: number }[]; byVendor: { vendor: string; count: number; amount: number }[] }
type Q = { q?: string; status?: string; category?: string; departmentId?: string; from?: string; to?: string; mine?: string; page?: string };

function Bars({ rows, empty }: { rows: { label: string; value: number; note?: string }[]; empty: string }) {
  if (rows.length === 0) return <p className="ex-empty">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <ul className="ex-bars">{rows.map((r) => <li key={r.label}><span className="ex-bl" title={r.label}>{r.label}</span><span className="ex-bt"><i style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} /></span><b>{inrShort(r.value)}</b></li>)}</ul>;
}

export default async function Expenses({ searchParams }: { searchParams: Promise<Q> }) {
  const f = await searchParams; const college = await getCollege();
  const qs = new URLSearchParams(Object.entries({ q: f.q, status: f.status, category: f.category, departmentId: f.departmentId, from: f.from, to: f.to, mine: f.mine }).filter(([, v]) => v) as [string, string][]);
  const list = await load<Page>('Expenses', `/v1/expenses?${new URLSearchParams([...qs, ...(f.page ? [['page', f.page]] : [])] as [string, string][])}`);
  if (isPage(list)) return list.page;
  const [sum, depts, perms] = await Promise.all([api<Sum>(`/v1/expenses/summary?${qs}`, { collegeId: list.college }), api<{ id: string; name: string }[]>('/v1/expenses/departments', { collegeId: list.college }), college ? getAccess(college.collegeId) : Promise.resolve(new Set<string>())]);
  const s = sum.data; const d = list.data; const finance = perms.has('expenses.read') || perms.has('expenses.approve') || perms.has('expenses.pay');
  const filtered = qs.size > 0;
  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><h1>Expenses and bills</h1><p className="page-lede">{finance ? 'Everything the college spends: raised with a quotation or bill, approved by Finance, then paid.' : 'The expenses you have raised, and where each one stands.'}</p></div>
        <div className="page-actions">{finance && <a className="btn small ghost" href={`/app/expenses/export?${qs}`}><Download size={16} aria-hidden="true" /> Download spreadsheet</a>}{perms.has('expenses.request') && <Link className="btn small" href="/app/expenses/new"><Plus size={16} aria-hidden="true" /> Raise an expense</Link>}</div></div>

      {s && finance && (
        <section className="ex-stats" aria-label="Summary">
          <Link href="/app/expenses?status=submitted" className="ex-stat warn"><p>Waiting for approval</p><b>{s.waitingForApproval.count}</b><span>{inr(s.waitingForApproval.amount)}</span></Link>
          <Link href="/app/expenses?status=approved" className="ex-stat info"><p>Approved, to pay</p><b>{s.toPay.count}</b><span>{inr(s.toPay.amount)}</span></Link>
          <Link href="/app/expenses?status=paid" className="ex-stat good"><p>Paid</p><b>{s.paid.count}</b><span>{inr(s.paid.amount)}</span></Link>
          <div className="ex-stat"><p>Total {filtered ? 'in this view' : 'committed'}</p><b>{inrShort(s.total.amount)}</b><span>{s.total.count} expenses</span></div>
        </section>)}

      <form method="get" className="ex-filters" aria-label="Filter expenses">
        <label className="ex-q">Search<input name="q" type="search" defaultValue={f.q} placeholder="Title, vendor or number (EX26-0001)" /></label>
        <label>Status<select name="status" defaultValue={f.status ?? ''}><option value="">Any</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label>Category<select name="category" defaultValue={f.category ?? ''}><option value="">All</option>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {finance && <label>Department<select name="departmentId" defaultValue={f.departmentId ?? ''}><option value="">All</option>{depts.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
        <label>From<input name="from" type="date" defaultValue={f.from} /></label><label>To<input name="to" type="date" defaultValue={f.to} /></label>
        {f.mine === '1' && <input type="hidden" name="mine" value="1" />}
        <button className="btn small" type="submit">Apply</button>{filtered && <Link className="btn small ghost" href="/app/expenses">Clear</Link>}
      </form>

      {s && finance && (
        <section className="ex-charts" aria-label="Where the money goes">
          <article className="ex-card"><h2>By category</h2><Bars rows={s.byCategory.map((c) => ({ label: CATEGORY_LABEL[c.category] ?? c.category, value: c.amount }))} empty="Nothing to show yet." /></article>
          <article className="ex-card"><h2>By department</h2><Bars rows={s.byDepartment.map((c) => ({ label: c.department, value: c.amount }))} empty="Nothing to show yet." /></article>
          <article className="ex-card"><h2>Paid, by month</h2><Bars rows={s.byMonth.map((c) => ({ label: c.month, value: c.amount }))} empty="No payments in this view." /></article>
          <article className="ex-card"><h2>Top vendors</h2><Bars rows={s.byVendor.map((c) => ({ label: c.vendor, value: c.amount }))} empty="No vendors named yet." /></article>
        </section>)}

      {d.rows.length === 0 ? <p className="notice" role="status">{filtered ? 'No expenses match these filters.' : 'No expenses yet.'}</p> : (
        <div className="table-wrap"><table className="table ex-table"><thead><tr><th>Expense</th><th>Category</th><th>Department</th><th className="num">Amount</th><th>Status</th><th>Files</th><th>Raised by</th></tr></thead>
          <tbody>{d.rows.map((r) => { const st = STATUS_LABEL[r.status] ?? { label: r.status, tone: 'idle' };
            return (
              <tr key={r.id}><td><Link href={`/app/expenses/${r.id}`} className="ex-title">{r.title}</Link><br /><span className="gmeta">{r.expenseNo}{r.vendor ? ` · ${r.vendor}` : ''} · {date(r.paidOn ?? r.createdAt)}</span></td>
                <td>{CATEGORY_LABEL[r.category] ?? r.category}</td><td>{r.department ?? '-'}</td>
                <td className="num"><b>{inr(amountOf(r))}</b>{r.approved !== null && r.approved !== r.estimated && <><br /><span className="gmeta">asked {inr(r.estimated)}</span></>}</td>
                <td><span className={`ex-chip ${st.tone}`}>{st.label}</span></td>
                <td><span className={`ex-file ${r.quotations ? 'yes' : ''}`} title="Quotation">{r.quotations ? <FileCheck2 size={15} aria-hidden="true" /> : <FileQuestion size={15} aria-hidden="true" />} Quote</span> <span className={`ex-file ${r.bills ? 'yes' : ''}`} title="Bill">{r.bills ? <FileCheck2 size={15} aria-hidden="true" /> : <FileQuestion size={15} aria-hidden="true" />} Bill</span></td>
                <td>{r.requestedBy}</td></tr>); })}</tbody></table></div>)}
      <Pager basePath="/app/expenses" params={{ ...f }} page={d.page} total={d.total} pageSize={d.pageSize} noun="expenses" />
    </div>
  );
}
