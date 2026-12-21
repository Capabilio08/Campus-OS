import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flash, isPage, load } from '../../../../../components/ops';
import { Pager } from '../../../../../components/Pager';
import { api } from '../../../../../lib/api';
import { inr } from '../../../../../lib/format';

interface S { staffId: string; employeeNo: string; name: string; designation: string; department: string | null; isSet: boolean; basic: number; hra: number; otherAllowance: number; pf: number; esi: number; professionalTax: number; tds: number; otherDeduction: number }
interface Page { rows: S[]; total: number; page: number; pageSize: number }
const FIELDS: [keyof S, string][] = [['basic', 'Basic'], ['hra', 'HRA'], ['otherAllowance', 'Other allowances'], ['pf', 'PF'], ['esi', 'ESI'], ['professionalTax', 'Professional tax'], ['tds', 'TDS'], ['otherDeduction', 'Other deductions']];

async function save(f: FormData): Promise<void> {
  'use server';
  const body = Object.fromEntries(FIELDS.map(([k]) => [k, String(f.get(k) ?? '0') || '0']));
  const r = await api(`/v1/finance/payroll/structures/${String(f.get('staffId'))}`, { method: 'PUT', collegeId: String(f.get('college')), body });
  const q = new URLSearchParams({ q: String(f.get('q') ?? ''), page: String(f.get('page') ?? '1') });
  redirect(`/app/expenses/payroll/structures?${q}&${r.ok ? `ok=${encodeURIComponent(`Saved for ${String(f.get('name'))}.`)}` : `error=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
}

export default async function Structures({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries({ q: f.q, page: f.page }).filter(([, v]) => v) as [string, string][]);
  const r = await load<Page>('Salary structures', `/v1/finance/payroll/structures?${qs}`);
  if (isPage(r)) return r.page;
  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><p className="rp-auth"><Link href="/app/expenses/payroll">Payroll</Link></p><h1>Salary structures</h1><p className="page-lede">The fixed monthly amounts for each person. Enter the figures your college actually pays and deducts. Staff without a structure are listed first and are left out of payroll.</p></div></div>
      <Flash ok={f.ok} error={f.error} />
      <form method="get" className="ex-filters"><label className="ex-q">Find a person<input name="q" type="search" defaultValue={f.q} placeholder="Name or employee number" /></label><button className="btn small" type="submit">Search</button></form>
      <div className="ex-structs">{r.data.rows.map((s) => (
        <form key={s.staffId} action={save} className={`ex-struct ${s.isSet ? '' : 'unset'}`}>
          <input type="hidden" name="college" value={r.college} /><input type="hidden" name="staffId" value={s.staffId} /><input type="hidden" name="name" value={s.name} /><input type="hidden" name="q" value={f.q ?? ''} /><input type="hidden" name="page" value={f.page ?? '1'} />
          <header><div><b>{s.name}</b><span>{s.employeeNo} · {s.designation}{s.department ? ` · ${s.department}` : ''}</span></div>
            <span className="gmeta">{s.isSet ? `Gross ${inr(s.basic + s.hra + s.otherAllowance)} · Deductions ${inr(s.pf + s.esi + s.professionalTax + s.tds + s.otherDeduction)}` : 'No structure yet'}</span></header>
          <div className="ex-sgrid">{FIELDS.map(([k, label]) => <label key={k}>{label}<input name={k} type="number" min={0} step="0.01" defaultValue={s[k] as number || ''} placeholder="0" inputMode="decimal" /></label>)}</div>
          <button className="btn small" type="submit">{s.isSet ? 'Save' : 'Set structure'}</button>
        </form>))}</div>
      <Pager basePath="/app/expenses/payroll/structures" params={{ ...f }} page={r.data.page} total={r.data.total} pageSize={r.data.pageSize} noun="staff" />
    </div>
  );
}
