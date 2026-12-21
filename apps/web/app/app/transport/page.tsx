import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bar, Chip, Flash, Stats, hue, isPage, load } from '../../../components/ops';
import { DriverPicker } from '../../../components/DriverPicker';
import { api } from '../../../lib/api';
import { TableSearch } from '../../../components/TableSearch';

interface Route { id: string; name: string; vehicle_no: string | null; driver_name: string | null; driver_phone: string | null; capacity: number; riders: number; stops: number; insurance_days: number | null; fitness_days: number | null }
interface Data { routes: number; riders: number; capacity: number; ownVehicle: number; alerts: { routeId: string; route: string; what: string; days: number }[]; list: Route[] }

async function add(f: FormData): Promise<void> {
  'use server';
  const v = (k: string) => String(f.get(k) ?? '').trim() || undefined;
  const r = await api<{ id: string }>('/v1/transport/routes', { method: 'POST', collegeId: String(f.get('college')), body: { name: v('name'), vehicleNo: v('vehicleNo'), driverName: v('driverName'), driverPhone: v('driverPhone'), driverStaffId: v('driverStaffId'), capacity: Number(f.get('capacity')), insuranceExpiry: v('insuranceExpiry'), fitnessExpiry: v('fitnessExpiry') } });
  if (r.ok && r.data) redirect(`/app/transport/routes/${r.data.id}?ok=${encodeURIComponent('Route added. Now add its stops, so students can be put on it.')}#stops`);
  redirect(`/app/transport?${r.ok ? 'ok=Route added.' : `error=${encodeURIComponent(r.message ?? 'Could not add the route')}`}`);
}

const dueTone = (d: number | null) => (d === null ? undefined : d < 0 ? 'bad' : d <= 30 ? 'warn' : 'good');
const dueText = (d: number | null) => (d === null ? 'not set' : d < 0 ? `expired ${-d} days ago` : `${d} days left`);

export default async function Transport({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Data>('Transport', '/v1/transport/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <h1>Transport</h1>
      <p className="page-lede">Routes, the buses on them, and the students who ride. Insurance and fitness dates are watched so nothing expires on the road.</p>
      <details className="gcard gform"><summary>Add a route</summary>
        <div className="gbody"><form action={add}><input type="hidden" name="college" value={r.college} />
          <label>Route name<input name="name" placeholder="Route 7 - Pendurthi" required maxLength={80} /></label>
          <label>Vehicle number<input name="vehicleNo" placeholder="AP 31 TX 4107" maxLength={20} /></label>
          <label>Seats<input name="capacity" type="number" min={1} max={120} defaultValue={50} required /></label>
          <DriverPicker />
          <label>Insurance valid till<input name="insuranceExpiry" type="date" /></label>
          <label>Fitness valid till<input name="fitnessExpiry" type="date" /></label>
          <button className="btn small" type="submit">Add route</button></form></div></details>
      <Flash ok={f.ok} error={f.error} />
      <Stats items={[
        { label: 'Routes', value: d.routes, hue: '#4361ee' }, { label: 'Students on college buses', value: d.riders.toLocaleString('en-IN'), hint: `${d.capacity} seats in total`, hue: '#19b394' },
        { label: 'Own vehicle', value: d.ownVehicle.toLocaleString('en-IN'), hue: '#8a6cff' }, { label: 'Papers to renew', value: d.alerts.length, hint: 'within 60 days', hue: d.alerts.length ? '#d93a00' : '#19b394' },
      ]} />
      {d.alerts.length > 0 && (
        <section id="renew" className="gcard" style={hue('#d93a00')} aria-label="Renewals"><div className="stack"><h3 className="gt">Renew soon <small>open one to enter the new date once renewed</small></h3>
          <div className="chips">{d.alerts.map((a, i) => <Link key={i} href={`/app/transport/routes/${a.routeId}#papers`}><Chip tone={a.days < 0 ? 'bad' : 'warn'}>{a.route} · {a.what} · {dueText(a.days)}</Chip></Link>)}</div></div></section>
      )}
      <h2 className="gsection">Routes <small>open one to see its stops and riders</small></h2>
      <TableSearch target="routes-grid" />
      <div className="gcards wide" id="routes-grid" data-grid>
        {d.list.map((x) => {
          const pct = Math.round((x.riders / x.capacity) * 100);
          return (
            <Link key={x.id} href={`/app/transport/routes/${x.id}`} className="gcard" style={hue(pct > 100 ? '#d93a00' : '#4361ee')}>
              <span className="stack">
                <span className="gcode">{x.vehicle_no ?? 'No vehicle'} · {x.stops} stops</span><span className="gt">{x.name}</span>
                <Bar value={x.riders} max={x.capacity} color={pct > 100 ? '#d93a00' : '#4361ee'} />
                <span className="gmeta">{x.riders} riders on {x.capacity} seats{pct > 100 ? ' — over capacity' : ''}</span>
                <span className="gmeta">{x.driver_name ?? 'No driver'}{x.driver_phone ? ` · ${x.driver_phone}` : ''}</span>
                <span className="chips"><Chip tone={dueTone(x.insurance_days)}>Insurance {dueText(x.insurance_days)}</Chip><Chip tone={dueTone(x.fitness_days)}>Fitness {dueText(x.fitness_days)}</Chip></span>
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
