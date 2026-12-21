import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Chip, Flash, hue, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { date } from '../../../../lib/format';
import { TableSearch } from '../../../../components/TableSearch';

interface C { id: string; category: string; body: string; status: string; created_at: string; resolved_at: string | null; full_name: string | null; admission_no: string | null }

async function add(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/hostel/complaints', { method: 'POST', collegeId: String(f.get('college')), body: { category: String(f.get('category')), body: String(f.get('body')).trim(), admissionNo: String(f.get('admissionNo') ?? '').trim() || undefined } });
  redirect(`/app/hostel/complaints?${r.ok ? 'ok=Complaint logged.' : `error=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
}
async function resolve(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/hostel/complaints/${String(f.get('id'))}/resolve`, { method: 'POST', collegeId: String(f.get('college')) });
  redirect(`/app/hostel/complaints?${r.ok ? 'ok=Marked as resolved.' : `error=${encodeURIComponent(r.message ?? 'Failed')}`}`);
}

export default async function Complaints({ searchParams }: { searchParams: Promise<{ status?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<C[]>('Complaints', `/v1/hostel/complaints${f.status ? `?status=${f.status}` : ''}`);
  if (isPage(r)) return r.page;
  return (
    <div className="page wide-page">
      <h1>Complaints</h1>
      <p className="page-lede">Mess, room and maintenance complaints from residents. Open ones come first.</p>
      <Flash ok={f.ok} error={f.error} />
      <div className="pickrow">{[['', 'All'], ['open', 'Open'], ['resolved', 'Resolved']].map(([v, l]) => <Link key={l} className={(f.status ?? '') === v ? 'pill-opt on' : 'pill-opt'} href={v ? `/app/hostel/complaints?status=${v}` : '/app/hostel/complaints'}>{l}</Link>)}</div>
      <details className="gcard gform"><summary>Log a complaint</summary>
        <div className="gbody"><form action={add}><input type="hidden" name="college" value={r.college} />
          <label>About<select name="category" defaultValue="mess"><option value="mess">Mess</option><option value="room">Room</option><option value="maintenance">Maintenance</option><option value="other">Other</option></select></label>
          <label>Admission no. (optional)<input name="admissionNo" maxLength={30} /></label>
          <label className="grow">What happened<input name="body" required minLength={3} maxLength={500} /></label>
          <button className="btn small" type="submit">Log it</button></form></div></details>
      {r.data.length === 0 ? <p className="notice" role="status">No complaints.</p> : (
        <>
        <TableSearch target="complaints-grid" />
        <div className="gcards wide" id="complaints-grid" data-grid>{r.data.map((c) => (
          <div key={c.id} className="gcard" style={hue(c.status === 'open' ? '#d93a00' : '#19b394')}>
            <span className="stack"><span className="chips"><Chip tone={c.status === 'open' ? 'warn' : 'good'}>{c.status}</Chip><Chip>{c.category}</Chip></span><span className="gt">{c.body}</span>
              <span className="gmeta">{c.full_name ? `${c.full_name} (${c.admission_no})` : 'Anonymous'} · {date(c.created_at)}</span>
              {c.status === 'open' && <form action={resolve}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="id" value={c.id} /><button className="btn small ghost" type="submit">Mark resolved</button></form>}</span>
          </div>))}</div>
        </>
      )}
    </div>
  );
}
