import { redirect } from 'next/navigation';
import { Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';
import { getCollege } from '../../../../lib/context';
import { CATEGORY_LABEL } from '../../../../lib/expenses';
import { inr } from '../../../../lib/format';

interface Row { id: string; departmentId: string | null; department: string | null; category: string | null; amount: number; note: string | null; committed: number; paid: number }
interface Data { period: string; rows: Row[] }
interface Rules { seniorAbove: number | null; seniorWhenOverBudget: boolean }
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const go = (period: string, q: string): never => redirect(`/app/expenses/budgets?period=${period}&${q}`);

async function saveBudget(f: FormData): Promise<void> {
  'use server';
  const period = str(f, 'period');
  const r = await api('/v1/finance/budgets', { method: 'POST', collegeId: str(f, 'college'), body: { period, departmentId: str(f, 'departmentId'), category: str(f, 'category'), amount: str(f, 'amount'), note: str(f, 'note') } });
  go(period, r.ok ? 'ok=Budget saved.' : `error=${encodeURIComponent(r.message ?? 'Could not save the budget')}`);
}
async function removeBudget(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/finance/budgets/${str(f, 'id')}`, { method: 'DELETE', collegeId: str(f, 'college') });
  go(str(f, 'period'), r.ok ? 'ok=Budget removed.' : `error=${encodeURIComponent(r.message ?? 'Could not remove it')}`);
}
async function saveRules(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/finance/rules', { method: 'POST', collegeId: str(f, 'college'), body: { seniorAbove: str(f, 'seniorAbove'), seniorWhenOverBudget: f.get('seniorWhenOverBudget') === 'on' } });
  go(str(f, 'period'), r.ok ? 'ok=Approval rules saved.' : `error=${encodeURIComponent(r.message ?? 'Could not save the rules')}`);
}

/** Financial years around the current one, as 2026-27 style labels. */
function years(current: string): string[] { const y = Number(current.slice(0, 4)); return [y - 1, y, y + 1].map((n) => `${n}-${String((n + 1) % 100).padStart(2, '0')}`); }

export default async function Budgets({ searchParams }: { searchParams: Promise<{ period?: string; ok?: string; error?: string }> }) {
  const f = await searchParams; const college = await getCollege();
  const r = await load<Data>('Budgets', `/v1/finance/budgets${f.period ? `?period=${f.period}` : ''}`);
  if (isPage(r)) return r.page;
  const [rules, depts, perms] = await Promise.all([api<Rules>('/v1/finance/rules', { collegeId: r.college }), api<{ id: string; name: string }[]>('/v1/expenses/departments', { collegeId: r.college }), college ? getAccess(college.collegeId) : Promise.resolve(new Set<string>())]);
  const canSet = perms.has('expenses.final'); const period = r.data.period;
  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><h1>Budgets and approval rules</h1><p className="page-lede">Set what each department may spend in a financial year (April to March), and when a second approval from the Principal is needed.</p></div>
        <div className="page-actions"><nav className="gf-range" aria-label="Financial year">{years(period).map((y) => <a key={y} href={`/app/expenses/budgets?period=${y}`} className={y === period ? 'on' : undefined}>{y}</a>)}</nav></div></div>
      <Flash ok={f.ok} error={f.error} />

      <section className="ex-card" aria-labelledby="rules-h"><h2 id="rules-h">When the Principal must approve as well</h2>
        {canSet ? (
          <form action={saveRules} className="ex-row"><input type="hidden" name="college" value={r.college} /><input type="hidden" name="period" value={period} />
            <label>Any expense above (₹)<input name="seniorAbove" type="number" min={1} step="0.01" defaultValue={rules.data?.seniorAbove ?? ''} placeholder="No limit" /></label>
            <label className="ex-check"><input type="checkbox" name="seniorWhenOverBudget" defaultChecked={rules.data?.seniorWhenOverBudget ?? true} /> Also when it would take a budget over its limit</label>
            <button className="btn small" type="submit">Save rules</button></form>
        ) : <p>{rules.data?.seniorAbove ? `Expenses above ${inr(rules.data.seniorAbove)}` : 'Expenses of any size'}{rules.data?.seniorWhenOverBudget ? ' and anything that goes over budget' : ''} need the Principal as well as Finance. Only the Principal can change this.</p>}
      </section>

      {canSet && (
        <details className="gcard gform"><summary>Set a budget for {period}</summary><div className="gbody">
          <form action={saveBudget}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="period" value={period} />
            <div className="ex-fields">
              <label>Department<select name="departmentId" defaultValue=""><option value="">Whole college</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
              <label>Category<select name="category" defaultValue=""><option value="">All categories</option>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Budget for the year (₹)<input name="amount" type="number" required min={1} step="0.01" /></label><label>Note<input name="note" maxLength={200} /></label></div>
            <p className="ex-hint">Setting the same department and category again replaces the earlier figure. An expense is checked against the most specific budget that covers it.</p>
            <div className="ex-actions"><button className="btn small" type="submit">Save budget</button></div></form></div></details>)}

      {r.data.rows.length === 0 ? <p className="notice" role="status">No budgets set for {period} yet.</p> : (
        <div className="table-wrap"><table className="table ex-table"><thead><tr><th>Budget</th><th className="num">Amount</th><th className="num">Committed</th><th className="num">Paid</th><th className="num">Left</th><th>Used</th>{canSet && <th />}</tr></thead>
          <tbody>{r.data.rows.map((b) => { const left = b.amount - b.committed; const pct = Math.min(100, Math.round((b.committed / b.amount) * 100)); const over = left < 0;
            return (
              <tr key={b.id}><td><b>{b.department ?? 'Whole college'}</b><br /><span className="gmeta">{b.category ? CATEGORY_LABEL[b.category] : 'All categories'}{b.note ? ` · ${b.note}` : ''}</span></td>
                <td className="num">{inr(b.amount)}</td><td className="num">{inr(b.committed)}</td><td className="num">{inr(b.paid)}</td><td className={`num ${over ? 'bad' : ''}`}>{over ? `-${inr(-left)}` : inr(left)}</td>
                <td><span className="ex-meter" role="img" aria-label={`${pct}% used`}><i className={over ? 'over' : pct >= 80 ? 'near' : undefined} style={{ width: `${pct}%` }} /></span> <span className="gmeta">{Math.round((b.committed / b.amount) * 100)}%</span></td>
                {canSet && <td><form action={removeBudget}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="period" value={period} /><input type="hidden" name="id" value={b.id} /><button className="btn small ghost" type="submit">Remove</button></form></td>}</tr>); })}</tbody></table></div>)}
      <p className="ex-hint">Committed means expenses that are waiting for approval, approved or paid in this year. Draft, rejected and cancelled ones are not counted.</p>
    </div>
  );
}
