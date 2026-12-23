import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DriverPicker } from '../../../../../components/DriverPicker';
import { StudentPicker } from '../../../../../components/StudentPicker';
import { getAccess } from '../../../../../lib/access';
import { Bar, Chip, Flash, Stats, hue, isPage, load } from '../../../../../components/ops';
import { api } from '../../../../../lib/api';
import { date } from '../../../../../lib/format';

interface Paper { id: string | null; name: string; expires_on: string; days: number; reference: string | null; builtin: 'insurance' | 'fitness' | null }
interface Detail {
  papers: Paper[];
  id: string; name: string; vehicle_no: string | null; driver_name: string | null; driver_phone: string | null; driver_staff_id: string | null; capacity: number; riders: number; insurance_expiry: string | null; fitness_expiry: string | null;
  stopList: { id: string; name: string; seq: number; pickup_time: string | null; riders: number }[];
  riderList: { id: string; admission_no: string; roll_no: string | null; full_name: string; bus_stop: string | null }[]; riderTotal: number;
}

const dueTone = (d: number) => (d < 0 ? 'bad' : d <= 30 ? 'warn' : 'good');
const dueText = (d: number) => (d < 0 ? `expired ${-d} ${-d === 1 ? 'day' : 'days'} ago` : d === 0 ? 'expires today' : `${d} days left`);

async function renew(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  const r = await api(`/v1/transport/routes/${route}/renew`, { method: 'POST', collegeId: String(f.get('college')), body: { paper: String(f.get('paper')), expiresOn: String(f.get('expiresOn')), reference: String(f.get('reference') ?? '').trim() || undefined } });
  redirect(`/app/transport/routes/${route}?${r.ok ? 'ok=Renewal recorded. The reminder is gone until the new date comes near.' : `error=${encodeURIComponent(r.message ?? 'Could not record the renewal')}`}#papers`);
}

const stay = (route: string, anchor: string, r: { ok: boolean; message: string | null }, done: string): never =>
  redirect(`/app/transport/routes/${route}?${r.ok ? `ok=${encodeURIComponent(done)}` : `error=${encodeURIComponent(r.message ?? 'That did not work')}`}#${anchor}`);

async function newStop(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  stay(route, 'stops', await api(`/v1/transport/routes/${route}/stops`, { method: 'POST', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? ''), pickupTime: String(f.get('pickupTime') ?? '') } }), 'Stop added.');
}
async function saveStop(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  stay(route, 'stops', await api(`/v1/transport/routes/${route}/stops/${String(f.get('stopId'))}`, { method: 'PUT', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? ''), pickupTime: String(f.get('pickupTime') ?? '') } }), 'Stop updated.');
}
async function shiftStop(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  stay(route, 'stops', await api(`/v1/transport/routes/${route}/stops/${String(f.get('stopId'))}/move`, { method: 'POST', collegeId: String(f.get('college')), body: { dir: String(f.get('dir')) } }), 'Stop moved.');
}
async function dropStop(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  stay(route, 'stops', await api(`/v1/transport/routes/${route}/stops/${String(f.get('stopId'))}`, { method: 'DELETE', collegeId: String(f.get('college')) }), 'Stop removed.');
}
async function saveRoute(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  stay(route, 'settings', await api(`/v1/transport/routes/${route}`, { method: 'PUT', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? ''), vehicleNo: String(f.get('vehicleNo') ?? ''), capacity: Number(f.get('capacity')) } }), 'Route updated.');
}
async function dropRoute(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  const r = await api(`/v1/transport/routes/${route}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  if (r.ok) redirect('/app/transport?ok=Route removed.');
  stay(route, 'settings', r, '');
}

async function changeDriver(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route')); const v = (k: string) => String(f.get(k) ?? '').trim() || undefined;
  const r = await api(`/v1/transport/routes/${route}/driver`, { method: 'PUT', collegeId: String(f.get('college')), body: { staffId: v('driverStaffId'), driverName: v('driverName'), phone: v('driverPhone') } });
  redirect(`/app/transport/routes/${route}?${r.ok ? 'ok=Driver updated.' : `error=${encodeURIComponent(r.message ?? 'Could not change the driver')}`}#driver`);
}

async function driverPhone(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  const r = await api(`/v1/transport/routes/${route}/driver-phone`, { method: 'PUT', collegeId: String(f.get('college')), body: { phone: String(f.get('phone') ?? '') } });
  redirect(`/app/transport/routes/${route}?${r.ok ? 'ok=Driver’s number updated everywhere.' : `error=${encodeURIComponent(r.message ?? 'Could not update the number')}`}#driver`);
}

async function addRider(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route')); const student = String(f.get('studentId') ?? '');
  const back = (kind: 'ok' | 'error', msg: string) => redirect(`/app/transport/routes/${route}?${kind}=${encodeURIComponent(msg)}#riders`);
  if (!student) return back('error', 'Pick a student from the list first.');
  const r = await api<{ overCapacity: boolean; riders: number; capacity: number }>(`/v1/students/${student}/travel`, { method: 'PUT', collegeId: String(f.get('college')), body: { transport: 'college_bus', busRoute: String(f.get('routeName')), busStop: String(f.get('stop')) } });
  if (!r.ok || !r.data) return back('error', r.message ?? 'Could not add the rider');
  return back('ok', r.data.overCapacity ? `Rider added. This bus now has ${r.data.riders} riders on ${r.data.capacity} seats.` : 'Rider added.');
}

async function removeRider(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  const r = await api(`/v1/students/${String(f.get('studentId'))}/travel`, { method: 'PUT', collegeId: String(f.get('college')), body: { transport: 'none', expectRoute: String(f.get('routeName')) } });
  redirect(`/app/transport/routes/${route}?${r.ok ? 'ok=Rider removed from this bus.' : `error=${encodeURIComponent(r.message ?? 'Could not remove the rider')}`}#riders`);
}

async function addPaper(f: FormData): Promise<void> {
  'use server';
  const route = String(f.get('route'));
  const r = await api(`/v1/transport/routes/${route}/papers`, { method: 'POST', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? ''), expiresOn: String(f.get('expiresOn')), reference: String(f.get('reference') ?? '').trim() || undefined } });
  redirect(`/app/transport/routes/${route}?${r.ok ? 'ok=Paper added. You will be reminded a month before it expires.' : `error=${encodeURIComponent(r.message ?? 'Could not add the paper')}`}#papers`);
}

export default async function RoutePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; q?: string; stop?: string }> }) {
  const { id } = await params; const f = await searchParams;
  const r = await load<Detail>('Route', `/v1/transport/routes/${id}?q=${encodeURIComponent(f.q ?? '')}&stop=${encodeURIComponent(f.stop ?? '')}`);
  if (isPage(r)) return r.page;
  const d = r.data; const canManage = (await getAccess(r.college)).has('transport.manage'); const searching = !!(f.q || f.stop);
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/transport">Transport</Link> / {d.name}</p>
      <h1>{d.name}</h1>
      <p className="page-lede">{d.vehicle_no ?? 'No vehicle'} · {d.driver_name ?? 'No driver'}{d.driver_phone ? ` · ${d.driver_phone}` : ''}</p>
      <Stats items={[{ label: 'Riders', value: d.riders, hint: `of ${d.capacity} seats`, hue: '#4361ee' }, { label: 'Stops', value: d.stopList.length, hue: '#19b394' }, { label: 'Insurance valid till', value: d.insurance_expiry ?? '-', hue: '#f5a524' }, { label: 'Fitness valid till', value: d.fitness_expiry ?? '-', hue: '#8a6cff' }]} />
      <Flash ok={f.ok} error={f.error} />
      <h2 className="gsection" id="driver">Driver</h2>
      <section className="gcard"><span className="stack">
        <span className="gt">{d.driver_name ?? 'No driver yet'}</span>
        <span className="gmeta">{d.driver_phone ?? 'No number on file'}{d.driver_staff_id ? ' · linked to the staff record, so a number changed in People shows here too' : d.driver_name ? ' · not on the staff list: the number is kept on this route' : ''}</span>
        {canManage && d.driver_name && (
          <form action={driverPhone} className="inline-form"><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} />
            <label>New mobile number<input name="phone" inputMode="tel" required maxLength={20} placeholder="98765 43210" /></label>
            <button className="btn small" type="submit">Update number</button></form>
        )}
      </span></section>
      {canManage && (
        <details className="gcard gform"><summary>{d.driver_name ? 'Change the driver' : 'Choose a driver'}</summary>
          <div className="gbody"><form action={changeDriver}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} /><DriverPicker />
            <button className="btn small" type="submit">Save driver</button></form></div></details>
      )}
      <h2 className="gsection" id="papers">Papers and renewals <small>you are reminded a month before any of these expires</small></h2>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Paper</th><th>Valid till</th><th>Status</th><th>Number</th><th>Renewed? Enter the new date</th></tr></thead>
        <tbody>{d.papers.map((p) => (
          <tr key={p.id ?? p.builtin}><td>{p.name}</td><td>{date(p.expires_on)}</td><td><Chip tone={dueTone(p.days)}>{dueText(p.days)}</Chip></td><td>{p.reference ?? '-'}</td>
            <td><form action={renew} className="inline-form"><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} /><input type="hidden" name="paper" value={p.id ?? p.builtin ?? ''} />
              <label className="sr-only" htmlFor={`d-${p.id ?? p.builtin}`}>New valid-till date for {p.name}</label>
              <input id={`d-${p.id ?? p.builtin}`} name="expiresOn" type="date" min={p.expires_on} required />{' '}
              <input name="reference" placeholder="New number (optional)" maxLength={60} aria-label={`New number for ${p.name}`} />{' '}
              <button className="btn small" type="submit">Save renewal</button></form></td></tr>
        ))}</tbody></table></div>
      <details className="gcard gform"><summary>Track another paper (pollution certificate, permit, road tax, service…)</summary>
        <div className="gbody"><form action={addPaper}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} />
          <label>Paper<input name="name" list="paper-names" placeholder="Pollution certificate" required maxLength={60} /></label>
          <datalist id="paper-names"><option value="Pollution certificate" /><option value="Permit" /><option value="Road tax" /><option value="Service due" /><option value="GPS subscription" /></datalist>
          <label>Valid till<input name="expiresOn" type="date" required /></label>
          <label>Number<input name="reference" maxLength={60} /></label>
          <button className="btn small" type="submit">Add paper</button></form></div></details>
      <h2 className="gsection" id="stops">Stops in order <small>riders are assigned to a stop</small></h2>
      {d.stopList.length === 0 && <p className="notice" role="status">This route has no stops yet. Add its stops below, then students can be put on it.</p>}
      <div className="table-wrap"><table className="table"><thead><tr><th>#</th><th>Stop</th><th>Pickup</th><th>Riders</th>{canManage && <th />}</tr></thead>
        <tbody>{d.stopList.map((s, i) => (
          <tr key={s.id}><td>{s.seq}</td><td>{s.name}</td><td>{s.pickup_time ?? '-'}</td><td>{s.riders}</td>
            {canManage && <td className="inline-form">
              <form action={shiftStop}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} /><input type="hidden" name="stopId" value={s.id} />
                <button className="btn small ghost" name="dir" value="up" type="submit" disabled={i === 0} aria-label={`Move ${s.name} up`}>↑</button><button className="btn small ghost" name="dir" value="down" type="submit" disabled={i === d.stopList.length - 1} aria-label={`Move ${s.name} down`}>↓</button></form>
              <details><summary>Edit</summary><form action={saveStop}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} /><input type="hidden" name="stopId" value={s.id} />
                <label>Name<input name="name" defaultValue={s.name} required maxLength={80} /></label><label>Pickup time<input name="pickupTime" type="time" defaultValue={s.pickup_time ?? ''} /></label><button className="btn small" type="submit">Save</button></form></details>
              <form action={dropStop}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} /><input type="hidden" name="stopId" value={s.id} /><button className="btn small ghost" type="submit" aria-label={`Remove stop ${s.name}`}>Remove</button></form></td>}</tr>
        ))}</tbody></table></div>
      {canManage && (
        <>
          <details className="gcard gform" open={d.stopList.length === 0}><summary>Add a stop</summary>
            <div className="gbody"><form action={newStop}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} />
              <label>Stop name<input name="name" required minLength={2} maxLength={80} placeholder="Beach Road" /></label>
              <label>Pickup time <small>(optional)</small><input name="pickupTime" type="time" /></label>
              <button className="btn small" type="submit">Add stop</button></form>
              <p className="gmeta">New stops go at the end. Use the arrows to put them in the order the bus visits them.</p></div></details>
          <details className="gcard gform" id="settings"><summary>Route settings</summary>
            <div className="gbody"><form action={saveRoute}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} />
              <label>Route name<input name="name" required defaultValue={d.name} maxLength={80} /></label>
              <label>Vehicle number<input name="vehicleNo" defaultValue={d.vehicle_no ?? ''} maxLength={20} /></label>
              <label>Seats<input name="capacity" type="number" min={1} max={120} defaultValue={d.capacity} required /></label>
              <button className="btn small" type="submit">Save</button></form>
              <details style={{ marginTop: '.75rem' }}><summary>Remove this route</summary>
                <form action={dropRoute}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} />
                  <p className="gmeta">Only possible when nobody rides it and no fee plan names it. Its stops and papers are removed with it.</p><button className="btn small ghost" type="submit">Yes, remove {d.name}</button></form></details></div></details>
        </>
      )}
      <h2 className="gsection" id="riders">Riders <small>{searching ? `${d.riderList.length} found of ${d.riders}` : `${d.riderList.length}${d.riders > d.riderList.length ? ` of ${d.riders} shown` : ''}`}</small></h2>
      <form method="get" className="filters" role="search" aria-label="Find a rider on this route">
        <label>Find a rider<input name="q" defaultValue={f.q ?? ''} placeholder="Name, admission or roll number" type="search" /></label>
        <label>Stop<select name="stop" defaultValue={f.stop ?? ''}><option value="">All stops</option>{d.stopList.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}</select></label>
        <button className="btn small" type="submit">Search</button>{searching && <Link className="link" href={`/app/transport/routes/${d.id}#riders`}>Clear</Link>}
      </form>
      {canManage && (
        <details className="gcard gform"><summary>Add a rider to this bus</summary>
          <div className="gbody"><form action={addRider}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} /><input type="hidden" name="routeName" value={d.name} />
            <StudentPicker />
            <label>Stop<select name="stop" required defaultValue=""><option value="" disabled>Choose</option>{d.stopList.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}</select></label>
            <button className="btn small" type="submit">Add rider</button></form></div></details>
      )}
      <div className="table-wrap"><table className="table"><thead><tr><th>Student</th><th>Admission no.</th><th>Roll no.</th><th>Stop</th>{canManage && <th />}</tr></thead>
        <tbody>{d.riderList.map((s) => (
          <tr key={s.id}><td><Link className="link" href={`/app/students/${s.id}?tab=campus`}>{s.full_name}</Link></td><td>{s.admission_no}</td><td>{s.roll_no ?? '-'}</td><td>{s.bus_stop ? <Chip>{s.bus_stop}</Chip> : '-'}</td>
            {canManage && <td><form action={removeRider}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="route" value={d.id} /><input type="hidden" name="routeName" value={d.name} /><input type="hidden" name="studentId" value={s.id} /><button className="btn small ghost" type="submit" aria-label={`Remove ${s.full_name} from this bus`}>Remove</button></form></td>}</tr>
        ))}{d.riderList.length === 0 && <tr><td colSpan={5}>{searching ? 'No rider matches that search.' : 'No riders on this route yet.'}</td></tr>}</tbody></table></div>
    </div>
  );
}
