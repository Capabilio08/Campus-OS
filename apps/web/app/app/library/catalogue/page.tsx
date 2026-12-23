import { redirect } from 'next/navigation';
import { Pager } from '../../../../components/Pager';
import { Chip, Flash, hue, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';

interface Page { rows: { id: string; isbn: string; title: string; author: string; category: string; copies: number; available: number; shelf: string | null }[]; total: number; page: number; pageSize: number }

async function add(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/library/books', { method: 'POST', collegeId: String(f.get('college')), body: {
    isbn: String(f.get('isbn')).trim(), title: String(f.get('title')).trim(), author: String(f.get('author')).trim(), category: String(f.get('category')).trim() || 'General', copies: Number(f.get('copies')), shelf: String(f.get('shelf') ?? '').trim() || undefined } });
  redirect(`/app/library/catalogue?${r.ok ? 'ok=Book added.' : `error=${encodeURIComponent(r.message ?? 'Could not add the book')}`}`);
}

async function save(f: FormData): Promise<void> {
  'use server';
  const v = (k: string) => String(f.get(k) ?? '').trim();
  const r = await api(`/v1/library/books/${v('id')}`, { method: 'PUT', collegeId: v('college'), body: { isbn: v('isbn'), title: v('title'), author: v('author'), category: v('category'), copies: Number(f.get('copies')), shelf: v('shelf') } });
  redirect(`/app/library/catalogue?${r.ok ? 'ok=Book updated.' : `error=${encodeURIComponent(r.message ?? 'Could not update the book')}`}`);
}
async function remove(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/library/books/${String(f.get('id'))}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  redirect(`/app/library/catalogue?${r.ok ? 'ok=Book removed.' : `error=${encodeURIComponent(r.message ?? 'Could not remove the book')}`}`);
}

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries({ q: f.q, page: f.page }).filter(([, v]) => v) as [string, string][]).toString();
  const r = await load<Page>('Catalogue', `/v1/library/books${qs ? `?${qs}` : ''}`);
  if (isPage(r)) return r.page;
  const d = r.data; const canManage = (await getAccess(r.college)).has('library.manage');
  return (
    <div className="page wide-page">
      <h1>Catalogue</h1>
      <p className="page-lede">Every title in the library and how many copies are free to lend.</p>
      <details className="gcard gform"><summary>Add a book</summary>
        <div className="gbody"><form action={add}><input type="hidden" name="college" value={r.college} />
          <label>ISBN<input name="isbn" required minLength={5} maxLength={20} /></label><label className="grow">Title<input name="title" required maxLength={200} /></label>
          <label>Author<input name="author" required maxLength={160} /></label><label>Subject<input name="category" placeholder="Computer Science" maxLength={60} /></label>
          <label>Copies<input name="copies" type="number" min={1} max={500} defaultValue={1} required /></label><label>Shelf<input name="shelf" maxLength={30} /></label>
          <button className="btn small" type="submit">Add book</button></form></div></details>
      <Flash ok={f.ok} error={f.error} />
      <form method="get" className="filters"><label>Search<input name="q" defaultValue={f.q} placeholder="Title, author or ISBN" /></label><button className="btn small" type="submit">Search</button></form>
      <div className="gcards wide">
        {d.rows.map((b) => (
          <div key={b.id} className="gcard" style={hue(b.available > 0 ? '#19b394' : '#d93a00')}>
            <span className="stack"><span className="gcode">{b.category}{b.shelf ? ` · ${b.shelf}` : ''}</span><span className="gt">{b.title}</span><span className="gmeta">{b.author}</span>
              <span className="chips"><Chip tone={b.available > 0 ? 'good' : 'bad'}>{b.available > 0 ? `${b.available} of ${b.copies} free` : 'All out'}</Chip><Chip>{b.isbn}</Chip></span>
              {canManage && (
                <details><summary>Edit or remove</summary>
                  <form action={save}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="id" value={b.id} />
                    <label>Title<input name="title" defaultValue={b.title} required maxLength={200} /></label><label>Author<input name="author" defaultValue={b.author} required maxLength={160} /></label>
                    <label>ISBN<input name="isbn" defaultValue={b.isbn} required maxLength={20} /></label><label>Category<input name="category" defaultValue={b.category} maxLength={60} /></label>
                    <label>Copies<input name="copies" type="number" min={1} max={500} defaultValue={b.copies} required /></label><label>Shelf<input name="shelf" defaultValue={b.shelf ?? ''} maxLength={30} /></label>
                    <button className="btn small" type="submit">Save</button></form>
                  <form action={remove}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="id" value={b.id} /><button className="btn small ghost" type="submit" aria-label={`Remove ${b.title}`}>Remove this book</button></form>
                  <small>A book that has been lent before cannot be removed; change its copies instead.</small>
                </details>)}</span>
          </div>))}
      </div>
      {d.rows.length === 0 && <p className="notice" role="status">No book matches.</p>}
      <Pager basePath="/app/library/catalogue" params={{ q: f.q }} page={d.page} total={d.total} pageSize={d.pageSize} noun="titles" />
    </div>
  );
}
