import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Pager } from '../../../../components/Pager';
import { Chip, Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { date } from '../../../../lib/format';

interface Page { rows: { id: string; title: string; full_name: string; admission_no: string; issued_on: string; due_on: string; returned_on: string | null; fine: number; days_late: number }[]; total: number; page: number; pageSize: number }
interface Books { rows: { id: string; title: string; available: number }[] }

async function issue(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ dueOn: string }>('/v1/library/issue', { method: 'POST', collegeId: String(f.get('college')), body: { bookId: String(f.get('bookId')), admissionNo: String(f.get('admissionNo')).trim() } });
  redirect(`/app/library/issues?${r.ok ? `ok=${encodeURIComponent(`Issued. Due back on ${date(r.data?.dueOn ?? null)}.`)}` : `error=${encodeURIComponent(r.message ?? 'Could not issue')}`}`);
}
async function giveBack(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ fine: number }>(`/v1/library/return/${String(f.get('id'))}`, { method: 'POST', collegeId: String(f.get('college')) });
  redirect(`/app/library/issues?${r.ok ? `ok=${encodeURIComponent(r.data?.fine ? `Returned late. Fine ₹${r.data.fine}.` : 'Returned.')}` : `error=${encodeURIComponent(r.message ?? 'Failed')}`}`);
}

export default async function Issues({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; page?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries({ view: f.view, q: f.q, page: f.page }).filter(([, v]) => v) as [string, string][]).toString();
  const r = await load<Page>('Issue and return', `/v1/library/issues${qs ? `?${qs}` : ''}`);
  if (isPage(r)) return r.page;
  const books = await api<Books>('/v1/library/books?page=1', { collegeId: r.college });
  const d = r.data; const view = f.view ?? 'out';
  return (
    <div className="page wide-page">
      <h1>Issue and return</h1>
      <p className="page-lede">Lend a book by admission number, and take it back when it returns. A student can hold four books.</p>
      <Flash ok={f.ok} error={f.error} />
      <details className="gcard gform" open><summary>Issue a book</summary>
        <div className="gbody"><form action={issue}><input type="hidden" name="college" value={r.college} />
          <label className="grow">Book<select name="bookId" required defaultValue=""><option value="" disabled>Choose a book</option>{books.data?.rows.filter((b) => b.available > 0).map((b) => <option key={b.id} value={b.id}>{b.title} ({b.available} free)</option>)}</select></label>
          <label>Admission number<input name="admissionNo" required placeholder="23BAIDS0001" maxLength={30} /></label>
          <button className="btn small" type="submit">Issue for 14 days</button></form>
          <p className="gmeta" style={{ marginTop: '.6rem' }}>The list shows the first page of the catalogue. To find another title, search the <Link className="link" href="/app/library/catalogue">catalogue</Link>.</p></div></details>
      <div className="pickrow">{[['out', 'Out now'], ['overdue', 'Overdue'], ['returned', 'Returned']].map(([v, l]) => <Link key={v} className={view === v ? 'pill-opt on' : 'pill-opt'} href={`/app/library/issues?view=${v}`}>{l}</Link>)}</div>
      <form method="get" className="filters"><input type="hidden" name="view" value={view} /><label>Search<input name="q" defaultValue={f.q} placeholder="Student or book" /></label><button className="btn small" type="submit">Search</button></form>
      {d.rows.length === 0 ? <p className="notice" role="status">Nothing here.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Book</th><th>Student</th><th>Issued</th><th>Due</th><th>Status</th><th /></tr></thead>
          <tbody>{d.rows.map((i) => (
            <tr key={i.id}><td>{i.title}</td><td>{i.full_name}<br /><small>{i.admission_no}</small></td><td>{date(i.issued_on)}</td><td>{date(i.due_on)}</td>
              <td>{i.returned_on ? <Chip tone={i.fine ? 'warn' : 'good'}>returned {date(i.returned_on)}{i.fine ? ` · fine ₹${i.fine}` : ''}</Chip> : i.days_late > 0 ? <Chip tone="bad">{i.days_late} days late</Chip> : <Chip tone="info">on loan</Chip>}</td>
              <td>{!i.returned_on && <form action={giveBack} className="rowform"><input type="hidden" name="college" value={r.college} /><input type="hidden" name="id" value={i.id} /><button className="btn small ghost" type="submit">Return</button></form>}</td></tr>
          ))}</tbody></table></div>
      )}
      <Pager basePath="/app/library/issues" params={{ view: f.view, q: f.q }} page={d.page} total={d.total} pageSize={d.pageSize} noun="loans" />
    </div>
  );
}
