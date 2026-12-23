import { redirect } from 'next/navigation';
import { Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { date, inr } from '../../../../lib/format';

interface Vendor { id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null; gstin: string | null; address: string | null; notes: string | null; active: boolean; expenses: number; spent: number; lastPaid: string | null }
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const body = (f: FormData) => ({ name: str(f, 'name'), contactPerson: str(f, 'contactPerson'), phone: str(f, 'phone'), email: str(f, 'email'), gstin: str(f, 'gstin'), address: str(f, 'address'), notes: str(f, 'notes') });
const back = (q: string): never => redirect(`/app/expenses/vendors?${q}`);

async function add(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/finance/vendors', { method: 'POST', collegeId: str(f, 'college'), body: body(f) });
  back(r.ok ? 'ok=Vendor added.' : `error=${encodeURIComponent(r.message ?? 'Could not add the vendor')}`);
}
async function edit(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/finance/vendors/${str(f, 'id')}`, { method: 'PUT', collegeId: str(f, 'college'), body: body(f) });
  back(r.ok ? 'ok=Saved.' : `error=${encodeURIComponent(r.message ?? 'Could not save')}`);
}
async function toggle(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/finance/vendors/${str(f, 'id')}/active`, { method: 'POST', collegeId: str(f, 'college'), body: { active: str(f, 'active') === '1' } });
  back(r.ok ? 'ok=Saved.' : `error=${encodeURIComponent(r.message ?? 'Could not save')}`);
}

function Fields({ v }: { v?: Vendor }) {
  return (
    <div className="ex-fields">
      <label className="wide">Name<input name="name" required minLength={2} maxLength={160} defaultValue={v?.name} /></label>
      <label>GSTIN<input name="gstin" maxLength={15} defaultValue={v?.gstin ?? ''} placeholder="37ABCDE1234F1Z5" style={{ textTransform: 'uppercase' }} /></label>
      <label>Contact person<input name="contactPerson" maxLength={120} defaultValue={v?.contactPerson ?? ''} /></label>
      <label>Phone<input name="phone" maxLength={20} defaultValue={v?.phone ?? ''} inputMode="tel" /></label>
      <label>Email<input name="email" type="email" maxLength={160} defaultValue={v?.email ?? ''} /></label>
      <label className="wide">Address<input name="address" maxLength={400} defaultValue={v?.address ?? ''} /></label>
      <label className="wide">Notes<input name="notes" maxLength={400} defaultValue={v?.notes ?? ''} placeholder="Payment terms, bank details held elsewhere, and so on" /></label>
    </div>
  );
}

export default async function Vendors({ searchParams }: { searchParams: Promise<{ q?: string; active?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries({ q: f.q, active: f.active }).filter(([, v]) => v) as [string, string][]);
  const r = await load<Vendor[]>('Vendors', `/v1/finance/vendors?${qs}`);
  if (isPage(r)) return r.page;
  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><h1>Vendors</h1><p className="page-lede">Shops, contractors and suppliers the college pays. Pick them from here when raising an expense so reports add up per vendor.</p></div></div>
      <Flash ok={f.ok} error={f.error} />
      <details className="gcard gform"><summary>Add a vendor</summary><div className="gbody"><form action={add}><input type="hidden" name="college" value={r.college} /><Fields /><div className="ex-actions"><button className="btn small" type="submit">Add vendor</button></div></form></div></details>
      <form method="get" className="ex-filters"><label className="ex-q">Search<input name="q" type="search" defaultValue={f.q} placeholder="Name, GSTIN or contact" /></label>
        <label>Show<select name="active" defaultValue={f.active ?? ''}><option value="">All</option><option value="1">Active</option><option value="0">Inactive</option></select></label><button className="btn small" type="submit">Apply</button></form>
      {r.data.length === 0 ? <p className="notice" role="status">No vendors yet.</p> : (
        <div className="table-wrap"><table className="table ex-table"><thead><tr><th>Vendor</th><th>GSTIN</th><th>Contact</th><th className="num">Expenses</th><th className="num">Total</th><th>Last paid</th><th /></tr></thead>
          <tbody>{r.data.map((v) => (
            <tr key={v.id}><td><b>{v.name}</b>{!v.active && <> <span className="ex-chip idle">Inactive</span></>}</td><td>{v.gstin ?? '-'}</td><td>{[v.contactPerson, v.phone].filter(Boolean).join(' · ') || '-'}</td>
              <td className="num">{v.expenses}</td><td className="num">{inr(v.spent)}</td><td>{v.lastPaid ? date(v.lastPaid) : '-'}</td>
              <td className="ex-vact">
                <details className="ex-edit"><summary className="btn small ghost">Edit</summary><form action={edit}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="id" value={v.id} /><Fields v={v} /><div className="ex-actions"><button className="btn small" type="submit">Save</button></div></form></details>
                <form action={toggle}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="id" value={v.id} /><input type="hidden" name="active" value={v.active ? '0' : '1'} /><button className="btn small ghost" type="submit">{v.active ? 'Deactivate' : 'Activate'}</button></form></td></tr>
          ))}</tbody></table></div>)}
    </div>
  );
}
