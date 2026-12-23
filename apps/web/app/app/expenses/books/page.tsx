import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { date, inr } from '../../../../lib/format';

interface Account { id: string; code: string; name: string; groupType: string; subGroup: string | null; openingBalance: number; openingSide: string; system: boolean; entries: number; balance: number }
interface Voucher { id: string; no: string; type: string; date: string; reference: string | null; narration: string; source: string | null; amount: number; debit: string; credit: string }
interface Books { canWrite: boolean; accounts: Account[]; types: { id: string; code: string; label: string; prefix: string; system: boolean }[]; vouchers: { rows: Voucher[]; total: number; page: number; pages: number } }

const GROUPS: [string, string][] = [['asset', 'Assets'], ['liability', 'Liabilities'], ['equity', 'Capital'], ['income', 'Income'], ['expense', 'Expenses']];
const TABS: [string, string][] = [['daybook', 'Daybook'], ['ledgers', 'Ledgers'], ['summary', 'Trial balance']];
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const drcr = (n: number) => (n === 0 ? '-' : `${inr(Math.abs(n))} ${n > 0 ? 'Dr' : 'Cr'}`);

async function send(f: FormData, path: string, method: string, done: string, body?: unknown): Promise<never> {
  const r = await api<{ posted?: number; no?: string }>(path, { method, collegeId: str(f, 'college'), body });
  const ok = r.data?.posted !== undefined ? (r.data.posted === 0 ? 'The books are already up to date.' : `Posted ${r.data.posted} vouchers.`) : r.data?.no ? `Voucher ${r.data.no} posted.` : done;
  redirect(`/app/expenses/books?tab=${str(f, 'tab')}&${r.ok ? `ok=${encodeURIComponent(ok)}` : `error=${encodeURIComponent(r.message ?? 'That did not work')}`}`);
}
async function sync(f: FormData): Promise<void> { 'use server'; await send(f, '/v1/finance/books/sync', 'POST', '', {}); }
async function addVoucher(f: FormData): Promise<void> {
  'use server';
  await send(f, '/v1/finance/books/vouchers', 'POST', 'Voucher posted.', { voucherType: str(f, 'voucherType'), voucherDate: str(f, 'voucherDate'), debitAccountId: str(f, 'debitAccountId'), creditAccountId: str(f, 'creditAccountId'), amount: str(f, 'amount'), reference: str(f, 'reference'), narration: str(f, 'narration') });
}
async function removeVoucher(f: FormData): Promise<void> { 'use server'; await send(f, `/v1/finance/books/vouchers/${str(f, 'id')}`, 'DELETE', 'Voucher deleted.'); }
const accountBody = (f: FormData) => ({ code: str(f, 'code'), name: str(f, 'name'), groupType: str(f, 'groupType'), subGroup: str(f, 'subGroup'), openingBalance: str(f, 'openingBalance') || '0', openingSide: str(f, 'openingSide') });
async function addAccount(f: FormData): Promise<void> { 'use server'; await send(f, '/v1/finance/books/accounts', 'POST', 'Ledger added.', accountBody(f)); }
async function editAccount(f: FormData): Promise<void> { 'use server'; await send(f, `/v1/finance/books/accounts/${str(f, 'id')}`, 'PUT', 'Ledger saved.', accountBody(f)); }
async function removeAccount(f: FormData): Promise<void> { 'use server'; await send(f, `/v1/finance/books/accounts/${str(f, 'id')}`, 'DELETE', 'Ledger deleted.'); }
async function addType(f: FormData): Promise<void> { 'use server'; await send(f, '/v1/finance/books/types', 'POST', 'Voucher type added.', { label: str(f, 'label'), prefix: str(f, 'prefix') }); }

function Hidden({ college, tab }: { college: string; tab: string }) {
  return (<><input type="hidden" name="college" value={college} /><input type="hidden" name="tab" value={tab} /></>);
}
function AccountFields({ a }: { a?: Account }) {
  return (
    <div className="ex-fields">
      <label>Code<input name="code" required maxLength={12} defaultValue={a?.code} readOnly={a?.system} /></label>
      <label className="wide">Name<input name="name" required minLength={2} maxLength={120} defaultValue={a?.name} /></label>
      <label>Group<select name="groupType" defaultValue={a?.groupType ?? 'expense'}>{GROUPS.filter(([k]) => !a?.system || k === a.groupType).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Sub-group<input name="subGroup" maxLength={80} defaultValue={a?.subGroup ?? ''} /></label>
      <label>Opening balance<input name="openingBalance" type="number" min={0} step="0.01" defaultValue={a?.openingBalance ?? 0} /></label>
      <label>Opening side<select name="openingSide" defaultValue={a?.openingSide ?? 'debit'}><option value="debit">Debit</option><option value="credit">Credit</option></select></label>
    </div>
  );
}

export default async function BooksPage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string; page?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const tab = TABS.some(([k]) => k === f.tab) ? f.tab! : 'daybook';
  const qs = new URLSearchParams(Object.entries({ month: f.month, page: f.page }).filter(([, v]) => v) as [string, string][]);
  const r = await load<Books>('Daybook and ledgers', `/v1/finance/books?${qs}`);
  if (isPage(r)) return r.page;
  const { accounts, types, vouchers, canWrite } = r.data;
  const debit = accounts.reduce((s, a) => s + Math.max(0, a.balance), 0);
  const credit = accounts.reduce((s, a) => s + Math.max(0, -a.balance), 0);
  const income = -accounts.filter((a) => a.groupType === 'income').reduce((s, a) => s + a.balance, 0);
  const spent = accounts.filter((a) => a.groupType === 'expense').reduce((s, a) => s + a.balance, 0);
  const options = accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>);

  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><h1>Daybook and ledgers</h1><p className="page-lede">Double-entry books for the college. Settled fee receipts and paid expenses are posted from their records.</p></div></div>
      <Flash ok={f.ok} error={f.error} />
      <nav className="ex-actions" aria-label="Books">
        {TABS.map(([k, l]) => <Link key={k} className={`btn small${k === tab ? '' : ' ghost'}`} href={`/app/expenses/books?tab=${k}`} aria-current={k === tab ? 'page' : undefined}>{l}</Link>)}
        {canWrite && <form action={sync}><Hidden college={r.college} tab={tab} /><button className="btn small ghost" type="submit">Post fees and expenses</button></form>}
      </nav>

      {tab === 'daybook' && (<>
        {canWrite && <details className="gcard gform"><summary>New voucher</summary><div className="gbody"><form action={addVoucher}><Hidden college={r.college} tab={tab} />
          <div className="ex-fields">
            <label>Type<select name="voucherType">{types.map((t) => <option key={t.id} value={t.code}>{t.label}</option>)}</select></label>
            <label>Date<input name="voucherDate" type="date" required /></label>
            <label>Amount<input name="amount" type="number" min="0.01" step="0.01" required /></label>
            <label>Debit ledger<select name="debitAccountId" required defaultValue=""><option value="" disabled>Choose</option>{options}</select></label>
            <label>Credit ledger<select name="creditAccountId" required defaultValue=""><option value="" disabled>Choose</option>{options}</select></label>
            <label>Reference<input name="reference" maxLength={80} /></label>
            <label className="wide">Narration<input name="narration" required minLength={3} maxLength={400} /></label>
          </div>
          <div className="ex-actions"><button className="btn small" type="submit">Post voucher</button></div>
        </form></div></details>}
        {canWrite && <details className="gcard gform"><summary>Add a voucher type</summary><div className="gbody"><form action={addType}><Hidden college={r.college} tab={tab} />
          <div className="ex-fields"><label>Name<input name="label" required minLength={2} maxLength={60} /></label><label>Prefix<input name="prefix" required minLength={2} maxLength={6} /></label></div>
          <div className="ex-actions"><button className="btn small" type="submit">Add type</button></div>
        </form></div></details>}
        <form method="get" className="ex-filters"><input type="hidden" name="tab" value="daybook" /><label>Month<input type="month" name="month" defaultValue={f.month} /></label><button className="btn small" type="submit">Apply</button></form>
        {vouchers.rows.length === 0 ? <p className="notice" role="status">No vouchers{f.month ? ' in this month' : ' yet'}.</p> : (<>
          <div className="table-wrap"><table className="table ex-table"><thead><tr><th>Date</th><th>Voucher</th><th>Narration</th><th>Debit</th><th>Credit</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{vouchers.rows.map((v) => (
              <tr key={v.id}><td>{date(v.date)}</td><td><b>{v.no}</b><br />{v.type}</td><td>{v.narration}</td><td>{v.debit}</td><td>{v.credit}</td><td className="num">{inr(v.amount)}</td>
                <td>{canWrite && v.source === 'manual' && <details className="ex-edit"><summary className="btn small ghost">Delete</summary><form action={removeVoucher}><Hidden college={r.college} tab={tab} /><input type="hidden" name="id" value={v.id} /><button className="btn small" type="submit">Delete this voucher</button></form></details>}</td></tr>
            ))}</tbody></table></div>
          {vouchers.pages > 1 && <p className="ex-actions">{vouchers.page > 1 && <Link className="btn small ghost" href={`/app/expenses/books?tab=daybook&month=${f.month ?? ''}&page=${vouchers.page - 1}`}>Newer</Link>}<span>Page {vouchers.page} of {vouchers.pages}, {vouchers.total} vouchers</span>{vouchers.page < vouchers.pages && <Link className="btn small ghost" href={`/app/expenses/books?tab=daybook&month=${f.month ?? ''}&page=${vouchers.page + 1}`}>Older</Link>}</p>}
        </>)}
      </>)}

      {tab === 'ledgers' && (<>
        {canWrite && <details className="gcard gform"><summary>Add a ledger</summary><div className="gbody"><form action={addAccount}><Hidden college={r.college} tab={tab} /><AccountFields /><div className="ex-actions"><button className="btn small" type="submit">Add ledger</button></div></form></div></details>}
        {accounts.length === 0 ? <p className="notice" role="status">No ledgers yet.</p> : (
          <div className="table-wrap"><table className="table ex-table"><thead><tr><th>Code</th><th>Ledger</th><th>Group</th><th className="num">Entries</th><th className="num">Balance</th><th /></tr></thead>
            <tbody>{accounts.map((a) => (
              <tr key={a.id}><td>{a.code}</td><td><b>{a.name}</b></td><td>{a.subGroup ?? GROUPS.find(([k]) => k === a.groupType)?.[1]}</td><td className="num">{a.entries}</td><td className="num">{drcr(a.balance)}</td>
                <td className="ex-vact">{canWrite && <>
                  <details className="ex-edit"><summary className="btn small ghost">Edit</summary><form action={editAccount}><Hidden college={r.college} tab={tab} /><input type="hidden" name="id" value={a.id} /><AccountFields a={a} /><div className="ex-actions"><button className="btn small" type="submit">Save</button></div></form></details>
                  {!a.system && a.entries === 0 && <form action={removeAccount}><Hidden college={r.college} tab={tab} /><input type="hidden" name="id" value={a.id} /><button className="btn small ghost" type="submit">Delete</button></form>}
                </>}</td></tr>
            ))}</tbody></table></div>)}
      </>)}

      {tab === 'summary' && (<>
        <p className="notice" role="status">{Math.abs(debit - credit) < 0.01 ? 'Debits and credits agree.' : `Debits and credits differ by ${inr(Math.abs(debit - credit))}. Check the opening balances.`} Income {inr(income)}, expenditure {inr(spent)}, {income >= spent ? 'surplus' : 'deficit'} {inr(Math.abs(income - spent))}.</p>
        <div className="table-wrap"><table className="table ex-table"><thead><tr><th>Ledger</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
          <tbody>{accounts.filter((a) => a.balance !== 0).map((a) => <tr key={a.id}><td>{a.code} {a.name}</td><td className="num">{a.balance > 0 ? inr(a.balance) : '-'}</td><td className="num">{a.balance < 0 ? inr(-a.balance) : '-'}</td></tr>)}
            <tr><td><b>Total</b></td><td className="num"><b>{inr(debit)}</b></td><td className="num"><b>{inr(credit)}</b></td></tr></tbody></table></div>
      </>)}
    </div>
  );
}
