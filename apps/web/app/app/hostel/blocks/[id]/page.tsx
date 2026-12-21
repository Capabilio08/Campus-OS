import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flash, Stats, hue, isPage, load } from '../../../../../components/ops';
import { StudentPicker } from '../../../../../components/StudentPicker';
import { api } from '../../../../../lib/api';
import { getAccess } from '../../../../../lib/access';

interface Detail { id: string; name: string; kind: string; rooms: number; capacity: number; occupied: number; roomList: { id: string; room_no: string; capacity: number; occupants: { id: string; full_name: string; admission_no: string; roll_no: string | null }[] }[] }

async function place(f: FormData): Promise<void> {
  'use server';
  const block = String(f.get('block')); const student = String(f.get('studentId') ?? '');
  const back = (kind: 'ok' | 'error', msg: string) => redirect(`/app/hostel/blocks/${block}?${kind}=${encodeURIComponent(msg)}`);
  if (!student) return back('error', 'Pick a student from the list first.');
  const r = await api(`/v1/students/${student}/stay`, { method: 'PUT', collegeId: String(f.get('college')), body: { residence: 'hostel', hostelBlock: String(f.get('blockName')), roomNo: String(f.get('roomNo')) } });
  return back(r.ok ? 'ok' : 'error', r.ok ? 'Resident placed in the room.' : r.message ?? 'Could not place the resident');
}

const here = (block: string, kind: 'ok' | 'error', msg: string) => redirect(`/app/hostel/blocks/${block}?${kind}=${encodeURIComponent(msg)}`);

async function saveBlock(f: FormData): Promise<void> {
  'use server';
  const block = String(f.get('block'));
  const r = await api(`/v1/hostel/blocks/${block}`, { method: 'PUT', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? ''), kind: String(f.get('kind')) } });
  return here(block, r.ok ? 'ok' : 'error', r.ok ? 'Block updated.' : r.message ?? 'Could not update the block');
}
async function removeBlock(f: FormData): Promise<void> {
  'use server';
  const block = String(f.get('block'));
  const r = await api(`/v1/hostel/blocks/${block}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  if (r.ok) redirect('/app/hostel?ok=Block removed.');
  return here(block, 'error', r.message ?? 'Could not remove the block');
}
async function newRooms(f: FormData): Promise<void> {
  'use server';
  const block = String(f.get('block'));
  const r = await api<{ added: number; skipped: number }>(`/v1/hostel/blocks/${block}/rooms`, { method: 'POST', collegeId: String(f.get('college')), body: { rooms: String(f.get('rooms') ?? ''), capacity: Number(f.get('capacity')) } });
  return here(block, r.ok ? 'ok' : 'error', r.ok && r.data ? `${r.data.added} rooms added${r.data.skipped ? `, ${r.data.skipped} already existed` : ''}.` : r.message ?? 'Could not add the rooms');
}
async function roomBeds(f: FormData): Promise<void> {
  'use server';
  const block = String(f.get('block'));
  const r = await api(`/v1/hostel/blocks/${block}/rooms/${encodeURIComponent(String(f.get('roomNo')))}`, { method: 'PUT', collegeId: String(f.get('college')), body: { capacity: Number(f.get('capacity')) } });
  return here(block, r.ok ? 'ok' : 'error', r.ok ? 'Beds updated.' : r.message ?? 'Could not change the beds');
}
async function removeRoom(f: FormData): Promise<void> {
  'use server';
  const block = String(f.get('block'));
  const r = await api(`/v1/hostel/blocks/${block}/rooms/${encodeURIComponent(String(f.get('roomNo')))}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  return here(block, r.ok ? 'ok' : 'error', r.ok ? 'Room removed.' : r.message ?? 'Could not remove the room');
}

async function vacate(f: FormData): Promise<void> {
  'use server';
  const block = String(f.get('block'));
  const r = await api(`/v1/students/${String(f.get('studentId'))}/stay`, { method: 'PUT', collegeId: String(f.get('college')), body: { residence: 'day_scholar' } });
  redirect(`/app/hostel/blocks/${block}?${r.ok ? 'ok=Moved out of the hostel (now a day scholar).' : `error=${encodeURIComponent(r.message ?? 'Could not update the student')}`}`);
}

export default async function Block({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string; ok?: string; error?: string }> }) {
  const { id } = await params; const f = await searchParams;
  const r = await load<Detail>('Hostel block', `/v1/hostel/blocks/${id}?q=${encodeURIComponent(f.q ?? '')}`);
  if (isPage(r)) return r.page;
  const d = r.data; const canManage = (await getAccess(r.college)).has('hostel.manage');
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/hostel">Hostel</Link> / Block {d.name}</p>
      <h1>Block {d.name}</h1>
      <p className="page-lede">A {d.kind} block. Rooms with free beds are marked green.</p>
      <Flash ok={f.ok} error={f.error} />
      <Stats items={[{ label: 'Rooms', value: d.rooms, hue: '#4361ee' }, { label: 'Beds', value: d.capacity, hue: '#8a6cff' }, { label: 'Filled', value: d.occupied, hue: '#f5a524' }, { label: 'Free', value: Math.max(0, d.capacity - d.occupied), hue: '#19b394' }]} />
      {canManage && (
        <div className="gcards">
          <details className="gcard gform"><summary>Add rooms</summary>
            <div className="gbody"><form action={newRooms}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="block" value={d.id} />
              <label>Room numbers<input name="rooms" required maxLength={2000} placeholder="101-120, 201-210" /></label>
              <label>Beds in each<input name="capacity" type="number" min={1} max={12} defaultValue={3} required /></label>
              <button className="btn small" type="submit">Add rooms</button></form>
              <p className="gmeta">Type a range (101-120), single rooms (201, 202) or both, separated by commas. Rooms that already exist are skipped.</p></div></details>
          <details className="gcard gform"><summary>Block settings</summary>
            <div className="gbody"><form action={saveBlock}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="block" value={d.id} />
              <label>Name<input name="name" required defaultValue={d.name} maxLength={60} /></label>
              <label>For<select name="kind" defaultValue={d.kind}><option value="boys">Boys</option><option value="girls">Girls</option><option value="mixed">Mixed</option></select></label>
              <button className="btn small" type="submit">Save</button></form>
              <details style={{ marginTop: '.75rem' }}><summary>Remove this block</summary>
                <form action={removeBlock}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="block" value={d.id} />
                  <p className="gmeta">Only possible when nobody lives here. Its rooms are removed with it.</p><button className="btn small ghost" type="submit">Yes, remove {d.name}</button></form></details></div></details>
        </div>
      )}
      <form method="get" className="filters" role="search" aria-label="Find a resident or room">
        <label>Find a resident or room<input name="q" defaultValue={f.q ?? ''} type="search" placeholder="Name, admission, roll number or room" /></label>
        <button className="btn small" type="submit">Search</button>{f.q && <Link className="link" href={`/app/hostel/blocks/${d.id}`}>Clear</Link>}
      </form>
      {canManage && (
        <details className="gcard gform"><summary>Place a student in a room</summary>
          <div className="gbody"><form action={place}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="block" value={d.id} /><input type="hidden" name="blockName" value={d.name} />
            <StudentPicker />
            <label>Room<select name="roomNo" required defaultValue=""><option value="" disabled>Choose</option>
              {d.roomList.map((room) => <option key={room.id} value={room.room_no} disabled={room.occupants.length >= room.capacity}>{room.room_no} · {Math.max(0, room.capacity - room.occupants.length)} free</option>)}</select></label>
            <button className="btn small" type="submit">Place student</button></form>
            {f.q && <p className="gmeta">Clear the search to choose from every room.</p>}</div></details>
      )}
      <div className="gcards">
        {d.roomList.map((room) => {
          const free = room.capacity - room.occupants.length;
          return (
            <div key={room.id} className="gcard" style={hue(free > 0 ? '#19b394' : '#4361ee')}>
              <span className="stack"><span className="gcode">{free > 0 ? `${free} free` : 'Full'}</span><span className="gt">Room {room.room_no}</span>
                {room.occupants.map((o) => (
                  <span key={o.id} className="gmeta"><Link className="link" href={`/app/students/${o.id}?tab=campus`}>{o.full_name}</Link>{o.roll_no ? ` · ${o.roll_no}` : ''}
                    {canManage && <form action={vacate} style={{ display: 'inline' }}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="block" value={d.id} /><input type="hidden" name="studentId" value={o.id} /> <button className="link" type="submit" aria-label={`Move ${o.full_name} out of room ${room.room_no}`}>Move out</button></form>}</span>
                ))}
                {canManage && (
                  <span className="gmeta">
                    <form action={roomBeds} style={{ display: 'inline' }}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="block" value={d.id} /><input type="hidden" name="roomNo" value={room.room_no} />
                      <label>Beds <input name="capacity" type="number" min={1} max={12} defaultValue={room.capacity} style={{ width: '4rem' }} aria-label={`Beds in room ${room.room_no}`} /></label> <button className="link" type="submit">Save</button></form>
                    {room.occupants.length === 0 && <form action={removeRoom} style={{ display: 'inline' }}> · <input type="hidden" name="college" value={r.college} /><input type="hidden" name="block" value={d.id} /><input type="hidden" name="roomNo" value={room.room_no} /><button className="link" type="submit" aria-label={`Remove room ${room.room_no}`}>Remove room</button></form>}
                  </span>
                )}</span>
            </div>
          );
        })}
        {d.roomList.length === 0 && <p className="notice" role="status">{f.q ? 'No resident or room matches that search.' : 'This block has no rooms yet.'}</p>}
      </div>
    </div>
  );
}
