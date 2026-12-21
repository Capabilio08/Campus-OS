import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bar, Chip, Flash, Stats, hue, isPage, load } from '../../../components/ops';
import { api } from '../../../lib/api';
import { getAccess } from '../../../lib/access';
import { date } from '../../../lib/format';
import { TableSearch } from '../../../components/TableSearch';

interface Data {
  blocks: { id: string; name: string; kind: string; rooms: number; capacity: number; occupied: number }[]; residents: number; vacancies: number; openComplaints: number;
  recentComplaints: { id: string; category: string; body: string; created_at: string; full_name: string | null }[];
}

async function addBlock(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ id: string }>('/v1/hostel/blocks', { method: 'POST', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? ''), kind: String(f.get('kind')) } });
  redirect(r.ok && r.data ? `/app/hostel/blocks/${r.data.id}?ok=${encodeURIComponent('Block added. Now add its rooms.')}` : `/app/hostel?error=${encodeURIComponent(r.message ?? 'Could not add the block')}`);
}

export default async function Hostel({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Data>('Hostel and mess', '/v1/hostel/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data; const canManage = (await getAccess(r.college)).has('hostel.manage');
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Hostel and mess</h1><div className="page-actions"><Link className="btn small" href="/app/hostel/mess">Mess menu</Link><Link className="btn small ghost" href="/app/hostel/complaints">Complaints</Link></div></div>
      <p className="page-lede">Who lives where, how full each block is, and what needs attention.</p>
      <Flash ok={f.ok} error={f.error} />
      {canManage && (
        <details className="gcard gform" open={d.blocks.length === 0}><summary>Add a hostel block</summary>
          <div className="gbody"><form action={addBlock}><input type="hidden" name="college" value={r.college} />
            <label>Block name<input name="name" required maxLength={60} placeholder="Block A" /></label>
            <label>For<select name="kind" defaultValue="boys"><option value="boys">Boys</option><option value="girls">Girls</option><option value="mixed">Mixed</option></select></label>
            <button className="btn small" type="submit">Add block</button></form></div></details>
      )}
      <Stats items={[
        { label: 'Residents', value: d.residents.toLocaleString('en-IN'), hue: '#4361ee' }, { label: 'Blocks', value: d.blocks.length, hue: '#8a6cff' },
        { label: 'Free beds', value: d.vacancies.toLocaleString('en-IN'), hue: '#19b394' }, { label: 'Open complaints', value: d.openComplaints, hue: d.openComplaints ? '#d93a00' : '#19b394' },
      ]} />
      <h2 className="gsection">Blocks</h2>
      <TableSearch target="blocks-grid" />
      <div className="gcards wide" id="blocks-grid" data-grid>
        {d.blocks.map((b) => {
          const pct = b.capacity ? Math.round((b.occupied / b.capacity) * 100) : 0;
          return (
            <Link key={b.id} href={`/app/hostel/blocks/${b.id}`} className="gcard" style={hue(b.kind === 'girls' ? '#e0457b' : b.kind === 'boys' ? '#4361ee' : '#8a6cff')}>
              <span className="stack"><span className="gcode">{b.kind} · {b.rooms} rooms</span><span className="gt">Block {b.name}</span>
                <Bar value={b.occupied} max={b.capacity} color="var(--h)" /><span className="gmeta">{b.occupied} of {b.capacity} beds filled · {pct}%</span></span>
            </Link>
          );
        })}
      </div>
      {d.recentComplaints.length > 0 && (<>
        <h2 className="gsection">Waiting for a fix</h2>
        <div className="gcards wide">{d.recentComplaints.map((c) => (
          <div key={c.id} className="gcard" style={hue('#d93a00')}><span className="stack"><span className="chips"><Chip tone="warn">{c.category}</Chip></span><span className="gt">{c.body}</span><span className="gmeta">{c.full_name ?? 'Anonymous'} · {date(c.created_at)}</span></span></div>
        ))}</div>
      </>)}
    </div>
  );
}
