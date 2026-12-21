import { z } from 'zod';
import { normalisePhone, type PiiCrypto } from '../../platform/pii';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { notFound } from './common';

export interface RouteCard {
  id: string; name: string; vehicle_no: string | null; driver_name: string | null; driver_phone: string | null; driver_staff_id: string | null; capacity: number; riders: number; stops: number;
  insurance_expiry: string | null; fitness_expiry: string | null; insurance_days: number | null; fitness_days: number | null;
}

const ROUTES = `select r.id, r.name, r.vehicle_no, coalesce(du.full_name, r.driver_name) as driver_name, coalesce(du.phone, r.driver_phone) as driver_phone, r.driver_staff_id, r.capacity,
  (select count(*)::int from campus.student_services ss where ss.bus_route = r.name and ss.transport = 'college_bus') as riders,
  (select count(*)::int from transport.stops s where s.route_id = r.id) as stops,
  r.insurance_expiry::text, r.fitness_expiry::text, (r.insurance_expiry - current_date)::int as insurance_days, (r.fitness_expiry - current_date)::int as fitness_days
  from transport.routes r left join hr.staff ds on ds.id = r.driver_staff_id left join platform.users du on du.id = ds.user_id`;

export interface PaperRow { id: string | null; name: string; expires_on: string; days: number; reference: string | null; builtin: 'insurance' | 'fitness' | null }
export interface DuePaper { routeId: string; route: string; name: string; days: number }

// Insurance and fitness are columns on the route; every other paper is a row. Read together, they are the vehicle's papers.
const PAPERS = `
  select null::uuid as id, 'Insurance'::text as name, r.insurance_expiry as expires_on, r.insurance_ref as reference, 'insurance'::text as builtin, r.id as route_id, r.name as route
    from transport.routes r where r.insurance_expiry is not null
  union all select null::uuid, 'Fitness certificate'::text, r.fitness_expiry, r.fitness_ref, 'fitness'::text, r.id, r.name from transport.routes r where r.fitness_expiry is not null
  union all select p.id, p.name, p.expires_on, p.reference, null::text, r.id, r.name from transport.route_papers p join transport.routes r on r.id = p.route_id`;

/** Every paper expiring within `days` days (or already expired), nearest first. */
export async function dueSoon(tx: Tx, days: number): Promise<DuePaper[]> {
  return (await tx.query<DuePaper>(
    `select route_id as "routeId", route, name, (expires_on - current_date)::int as days from (${PAPERS}) x
      where (expires_on - current_date) <= $1 order by days, route, name`, [days])).rows;
}

async function papersOf(tx: Tx, routeId: string): Promise<PaperRow[]> {
  return (await tx.query<PaperRow>(
    `select id, name, expires_on::text, (expires_on - current_date)::int as days, reference, builtin from (${PAPERS}) x where route_id = $1 order by days, name`, [routeId])).rows;
}

export async function listRoutes(tx: Tx): Promise<RouteCard[]> { return (await tx.query<RouteCard>(`${ROUTES} order by r.name`)).rows; }

export interface TransportDashboard { routes: number; riders: number; capacity: number; ownVehicle: number; alerts: { routeId: string; route: string; what: string; days: number }[]; list: RouteCard[] }

export async function transportDashboard(tx: Tx): Promise<TransportDashboard> {
  const list = await listRoutes(tx);
  const own = (await tx.query<{ n: number }>(`select count(*)::int as n from campus.student_services where transport = 'own_vehicle'`)).rows[0]!.n;
  const alerts = (await dueSoon(tx, 60)).map((p) => ({ routeId: p.routeId, route: p.route, what: p.name, days: p.days }));
  return { routes: list.length, riders: list.reduce((n, r) => n + r.riders, 0), capacity: list.reduce((n, r) => n + r.capacity, 0), ownVehicle: own, alerts, list };
}

export interface RouteDetail extends RouteCard { papers: PaperRow[]; stopList: { id: string; name: string; seq: number; pickup_time: string | null; riders: number }[]; riderList: { id: string; admission_no: string; roll_no: string | null; full_name: string; bus_stop: string | null }[]; riderTotal: number }

export async function routeDetail(tx: Tx, id: string, f: { q?: string; stop?: string } = {}): Promise<RouteDetail> {
  const r = (await tx.query<RouteCard>(`${ROUTES} where r.id = $1`, [id])).rows[0] ?? notFound('Route');
  const stopList = (await tx.query<RouteDetail['stopList'][number]>(
    `select s.id, s.name, s.seq, to_char(s.pickup_time, 'HH24:MI') as pickup_time,
            (select count(*)::int from campus.student_services ss where ss.bus_route = $2 and ss.bus_stop = s.name and ss.transport = 'college_bus') as riders
       from transport.stops s where s.route_id = $1 order by s.seq`, [id, r.name])).rows;
  const where = ['ss.bus_route = $1', `ss.transport = 'college_bus'`]; const params: unknown[] = [r.name];
  if (f.stop) { params.push(f.stop); where.push(`ss.bus_stop = $${params.length}`); }
  if (f.q?.trim()) { params.push(`%${f.q.trim().replace(/[%_\\]/g, '\\$&')}%`); where.push(`(st.full_name ilike $${params.length} or st.admission_no ilike $${params.length} or st.roll_no ilike $${params.length})`); }
  const from = `from campus.student_services ss join sis.students st on st.id = ss.student_id where ${where.join(' and ')}`;
  const riderTotal = (await tx.query<{ n: number }>(`select count(*)::int as n ${from}`, params)).rows[0]!.n;
  const riderList = (await tx.query<RouteDetail['riderList'][number]>(`select st.id, st.admission_no, st.roll_no, st.full_name, ss.bus_stop ${from} order by ss.bus_stop, st.admission_no limit 300`, params)).rows;
  return { ...r, papers: await papersOf(tx, id), stopList, riderList, riderTotal };
}

export const routeSchema = z.object({
  name: z.string().trim().min(2).max(80), vehicleNo: z.string().trim().max(20).optional(), driverName: z.string().trim().max(80).optional(),
  driverPhone: z.string().trim().max(20).optional(), driverStaffId: z.string().uuid().optional(), capacity: z.number().int().min(1).max(120),
  insuranceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'That date does not exist').optional(), fitnessExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'That date does not exist').optional(),
});

/** A member of the non-teaching staff who may be a route's driver, with their current name and number. */
async function driverStaff(tx: Tx, staffId: string): Promise<{ id: string; user_id: string; full_name: string; phone: string | null; designation: string }> {
  const st = (await tx.query<{ id: string; user_id: string; full_name: string; phone: string | null; designation: string; kind: string; status: string }>(
    'select s.id, s.user_id, u.full_name, u.phone, s.designation, s.kind, s.status from hr.staff s join platform.users u on u.id = s.user_id where s.id = $1', [staffId])).rows[0];
  if (!st) throw new AcademicsError('Staff member not found', 'not_found');
  if (st.kind !== 'non_teaching' || st.status === 'resigned') throw new AcademicsError('A driver must be a current member of the non-teaching staff', 'invalid');
  return st;
}

export async function addRoute(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const r = routeSchema.parse(raw);
  const staff = r.driverStaffId ? await driverStaff(tx, r.driverStaffId) : null;
  try {
    return (await tx.query<{ id: string }>(
      `insert into transport.routes(college_id, name, vehicle_no, driver_name, driver_phone, driver_staff_id, capacity, insurance_expiry, fitness_expiry) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [collegeId, r.name, r.vehicleNo || null, staff?.full_name ?? (r.driverName || null), staff?.phone ?? (r.driverPhone || null), staff?.id ?? null, r.capacity, r.insuranceExpiry || null, r.fitnessExpiry || null])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(`A route named ${r.name} already exists`, 'conflict');
    throw e;
  }
}

const mobile = (raw: string): string => { try { return normalisePhone(raw); } catch (e) { throw new AcademicsError((e as Error).message, 'invalid'); } };
const isDriver = (designation: string | null): boolean => /^driver/i.test(designation ?? '');

/** Changes the number on a person's own record, refusing someone who also belongs to another college. */
async function changePersonPhone(tx: Tx, userId: string, phone: string): Promise<void> {
  try { await tx.query('select platform.set_person_phone($1, $2)', [userId, phone]); }
  catch (e) { if (e instanceof Error && /also belongs to another college/.test(e.message)) throw new AcademicsError(e.message, 'forbidden'); throw e; }
}

const driverSchema = z.object({ staffId: z.string().uuid().optional(), driverName: z.string().trim().min(2).max(80).optional(), phone: z.string().trim().max(20).optional() });

/** Chooses the route's driver: a member of staff (the route then follows their record), or a name and number typed in for someone not on the staff list. */
export async function setDriver(tx: Tx, collegeId: string, actorId: string, routeId: string, raw: unknown): Promise<{ driverName: string; linked: boolean }> {
  const d = driverSchema.parse(raw);
  if (!(await tx.query('select 1 from transport.routes where id = $1', [routeId])).rows[0]) notFound('Route');
  let name: string; let phone: string | null; let staffId: string | null;
  if (d.staffId) {
    const st = await driverStaff(tx, d.staffId); name = st.full_name; staffId = st.id; phone = st.phone;
    if (!phone && d.phone) {
      // the staff member has no number on record: keep the one typed in; on a Driver's own record too, so everyone sees it
      phone = mobile(d.phone);
      if (isDriver(st.designation)) await changePersonPhone(tx, st.user_id, phone);
    }
  }
  else if (d.driverName) { name = d.driverName; phone = d.phone ? mobile(d.phone) : null; staffId = null; }
  else throw new AcademicsError('Choose a driver from the staff list, or type the driver’s name', 'invalid');
  await tx.query('update transport.routes set driver_staff_id = $2, driver_name = $3, driver_phone = $4 where id = $1', [routeId, staffId, name, phone]);
  await tx.query(`insert into platform.audit_log(college_id, actor_id, action, entity, entity_id, data) values ($1,$2,'transport.driver_changed','transport_route',$3,$4)`,
    [collegeId, actorId, routeId, JSON.stringify({ driver: name, staffId })]);
  return { driverName: name, linked: staffId !== null };
}

/**
 * Updates the driver's mobile number. For a driver who is on the staff list the number is changed on their staff record, so People and every route
 * show the same one; for a driver typed in by name, it is kept on the route.
 */
export async function setDriverPhone(tx: Tx, pii: PiiCrypto, collegeId: string, actorId: string, routeId: string, raw: unknown): Promise<{ phone: string }> {
  const phone = mobile(z.object({ phone: z.string().trim().max(20) }).parse(raw).phone);
  const cur = (await tx.query<{ staff_id: string | null; user_id: string | null; designation: string | null; phone_enc: string | null; driver_name: string | null; was: string | null }>(
    `select r.driver_staff_id as staff_id, ds.user_id, ds.designation, ds.phone_enc, coalesce(du.full_name, r.driver_name) as driver_name, coalesce(du.phone, r.driver_phone) as was
       from transport.routes r left join hr.staff ds on ds.id = r.driver_staff_id left join platform.users du on du.id = ds.user_id where r.id = $1`, [routeId])).rows[0] ?? notFound('Route');
  if (!cur.driver_name) throw new AcademicsError('This route has no driver yet. Choose one first', 'invalid');
  if (cur.user_id && !isDriver(cur.designation)) throw new AcademicsError('This person is not listed as a Driver, so their number is kept in People. Change it there', 'invalid');
  if (cur.user_id) {
    await changePersonPhone(tx, cur.user_id, phone);
    if (cur.phone_enc) await tx.query('update hr.staff set phone_enc = $2 where id = $1', [cur.staff_id, pii.encrypt(phone)]);
  }
  await tx.query('update transport.routes set driver_phone = $2 where id = $1', [routeId, phone]);
  await tx.query(`insert into platform.audit_log(college_id, actor_id, action, entity, entity_id, data) values ($1,$2,'transport.driver_phone_changed','transport_route',$3,$4)`,
    [collegeId, actorId, routeId, JSON.stringify({ driver: cur.driver_name, from: cur.was, to: phone, onStaffRecord: cur.user_id !== null })]);
  return { phone };
}


const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date').refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'That date does not exist');
const paperSchema = z.object({ name: z.string().trim().min(2).max(60), expiresOn: day, reference: z.string().trim().max(60).optional() });
const BUILT_IN = new Set(['insurance', 'fitness', 'fitness certificate']);

/** Starts tracking another paper (pollution certificate, permit, road tax, service...) on a vehicle. */
export async function addPaper(tx: Tx, collegeId: string, routeId: string, raw: unknown): Promise<string> {
  const p = paperSchema.parse(raw);
  if (!(await tx.query('select 1 from transport.routes where id = $1', [routeId])).rows[0]) notFound('Route');
  if (BUILT_IN.has(p.name.toLowerCase())) throw new AcademicsError(`${p.name} is already tracked for every vehicle: use Renew`, 'conflict');
  try {
    return (await tx.query<{ id: string }>('insert into transport.route_papers(college_id, route_id, name, expires_on, reference) values ($1,$2,$3,$4,$5) returning id',
      [collegeId, routeId, p.name, p.expiresOn, p.reference || null])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(`${p.name} is already tracked for this vehicle: use Renew`, 'conflict');
    throw e;
  }
}

const renewSchema = z.object({ paper: z.union([z.enum(['insurance', 'fitness']), z.string().uuid()]), expiresOn: day, reference: z.string().trim().max(60).optional() });

/** Records a renewal: the new expiry date (which must be later than the current one) and, if given, the new policy or certificate number. */
export async function renewPaper(tx: Tx, collegeId: string, actorId: string, routeId: string, raw: unknown): Promise<{ name: string; expiresOn: string }> {
  const r = renewSchema.parse(raw);
  if (!(await tx.query('select 1 from transport.routes where id = $1', [routeId])).rows[0]) notFound('Route');
  const cur = (await papersOf(tx, routeId)).find((p) => (r.paper === 'insurance' || r.paper === 'fitness' ? p.builtin === r.paper : p.id === r.paper)) ?? notFound('Paper');
  if (r.expiresOn <= cur.expires_on) throw new AcademicsError(`The new date must be later than the current one (${cur.expires_on})`, 'invalid');
  if (cur.builtin === 'insurance') await tx.query('update transport.routes set insurance_expiry = $2, insurance_ref = coalesce($3, insurance_ref) where id = $1', [routeId, r.expiresOn, r.reference || null]);
  else if (cur.builtin === 'fitness') await tx.query('update transport.routes set fitness_expiry = $2, fitness_ref = coalesce($3, fitness_ref) where id = $1', [routeId, r.expiresOn, r.reference || null]);
  else await tx.query('update transport.route_papers set expires_on = $2, reference = coalesce($3, reference), updated_at = now() where id = $1', [cur.id, r.expiresOn, r.reference || null]);
  await tx.query(`insert into platform.audit_log(college_id, actor_id, action, entity, entity_id, data) values ($1,$2,'transport.paper_renewed','transport_route',$3,$4)`,
    [collegeId, actorId, routeId, JSON.stringify({ paper: cur.name, from: cur.expires_on, to: r.expiresOn, reference: r.reference ?? null })]);
  return { name: cur.name, expiresOn: r.expiresOn };
}

export interface DriverChoice { id: string; full_name: string; designation: string; employee_no: string; phone: string | null; phone_tail: string | null }

/** Staff matching what is typed in the Driver box, drivers first, with their mobile number so the form can fill it in. */
export async function transportPeople(tx: Tx, pii: PiiCrypto, q: string): Promise<DriverChoice[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_\\]/g, '\\$&')}%`;
  const rows = (await tx.query<Omit<DriverChoice, 'phone'> & { phone_enc: string | null; phone: string | null }>(
    `select s.id, u.full_name, s.designation, s.employee_no, s.phone_enc, u.phone
       from hr.staff s join platform.users u on u.id = s.user_id
      where s.status <> 'resigned' and s.kind = 'non_teaching' and (u.full_name ilike $1 or s.employee_no ilike $1 or s.designation ilike $1)
      order by (s.designation ilike 'driver%') desc, u.full_name limit 8`, [like])).rows;
  // the number on the person's own record is the one routes show; a full number is offered only for someone listed as a Driver
  return rows.map(({ phone_enc, phone, ...r }) => {
    const full = phone ?? (phone_enc ? pii.decrypt(phone_enc) : null);
    return { ...r, phone: isDriver(r.designation) ? full : null, phone_tail: full ? full.replace(/\D/g, '').slice(-4) : null };
  });
}

// ---------------------------------------------------------------- stops, and changing or removing a route
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 07:30');
const stopSchema = z.object({ name: z.string().trim().min(2).max(80), pickupTime: clock.nullish().or(z.literal('').transform(() => null)) });

async function routeNamed(tx: Tx, routeId: string): Promise<{ id: string; name: string }> {
  return (await tx.query<{ id: string; name: string }>('select id, name from transport.routes where id = $1', [routeId])).rows[0] ?? notFound('Route');
}
async function stopOf(tx: Tx, routeId: string, stopId: string): Promise<{ id: string; name: string; seq: number }> {
  return (await tx.query<{ id: string; name: string; seq: number }>('select id, name, seq from transport.stops where id = $1 and route_id = $2', [stopId, routeId])).rows[0] ?? notFound('Stop');
}
const ridersAt = async (tx: Tx, route: string, stop: string): Promise<number> =>
  (await tx.query<{ n: number }>(`select count(*)::int as n from campus.student_services where bus_route = $1 and bus_stop = $2 and transport = 'college_bus'`, [route, stop])).rows[0]!.n;

/** Adds a stop at the end of the route. */
export async function addStop(tx: Tx, collegeId: string, routeId: string, raw: unknown): Promise<string> {
  const s = stopSchema.parse(raw);
  await routeNamed(tx, routeId);
  if ((await tx.query('select 1 from transport.stops where route_id = $1 and lower(name) = lower($2)', [routeId, s.name])).rows[0]) throw new AcademicsError(`${s.name} is already a stop on this route`, 'conflict');
  const next = (await tx.query<{ n: number }>('select coalesce(max(seq), 0) + 1 as n from transport.stops where route_id = $1', [routeId])).rows[0]!.n;
  return (await tx.query<{ id: string }>('insert into transport.stops(college_id, route_id, name, seq, pickup_time) values ($1,$2,$3,$4,$5) returning id', [collegeId, routeId, s.name, next, s.pickupTime ?? null])).rows[0]!.id;
}

/** Renames a stop or changes its pickup time. Riders at the stop follow the new name. */
export async function editStop(tx: Tx, routeId: string, stopId: string, raw: unknown): Promise<void> {
  const s = stopSchema.partial().parse(raw);
  const route = await routeNamed(tx, routeId); const cur = await stopOf(tx, routeId, stopId);
  const name = s.name ?? cur.name;
  if (name.toLowerCase() !== cur.name.toLowerCase() && (await tx.query('select 1 from transport.stops where route_id = $1 and lower(name) = lower($2)', [routeId, name])).rows[0]) throw new AcademicsError(`${name} is already a stop on this route`, 'conflict');
  await tx.query('update transport.stops set name = $2, pickup_time = case when $3::boolean then $4::time else pickup_time end where id = $1', [stopId, name, s.pickupTime !== undefined, s.pickupTime ?? null]);
  if (name !== cur.name) await tx.query('update campus.student_services set bus_stop = $3 where bus_route = $1 and bus_stop = $2', [route.name, cur.name, name]);
}

export async function moveStop(tx: Tx, routeId: string, stopId: string, dir: 'up' | 'down'): Promise<void> {
  const cur = await stopOf(tx, routeId, stopId);
  const other = (await tx.query<{ id: string; seq: number }>(
    `select id, seq from transport.stops where route_id = $1 and seq ${dir === 'up' ? '<' : '>'} $2 order by seq ${dir === 'up' ? 'desc' : 'asc'} limit 1`, [routeId, cur.seq])).rows[0];
  if (!other) return;
  await tx.query('update transport.stops set seq = case when id = $1::uuid then $3::int else $4::int end where id in ($1::uuid, $2::uuid)', [cur.id, other.id, other.seq, cur.seq]);
}

export async function deleteStop(tx: Tx, routeId: string, stopId: string): Promise<void> {
  const route = await routeNamed(tx, routeId); const cur = await stopOf(tx, routeId, stopId);
  const n = await ridersAt(tx, route.name, cur.name);
  if (n > 0) throw new AcademicsError(`${n} ${n === 1 ? 'rider uses' : 'riders use'} ${cur.name}. Move them to another stop first`, 'conflict');
  await tx.query('delete from transport.stops where id = $1', [stopId]);
  await tx.query(`update transport.stops s set seq = r.n from (select id, row_number() over (order by seq) as n from transport.stops where route_id = $1) r where s.id = r.id`, [routeId]);
}

const routeEditSchema = z.object({ name: z.string().trim().min(2).max(80), vehicleNo: z.string().trim().max(20).nullish().or(z.literal('').transform(() => null)), capacity: z.number().int().min(1).max(120) }).partial();

/** Renames a route (its riders and its fee plans follow), or changes the vehicle number or seats. */
export async function editRoute(tx: Tx, routeId: string, raw: unknown): Promise<void> {
  const r = routeEditSchema.parse(raw);
  const cur = await routeNamed(tx, routeId);
  const name = r.name ?? cur.name;
  if (name.toLowerCase() !== cur.name.toLowerCase() && (await tx.query('select 1 from transport.routes where lower(name) = lower($1)', [name])).rows[0]) throw new AcademicsError(`A route named ${name} already exists`, 'conflict');
  await tx.query('update transport.routes set name = $2, vehicle_no = case when $3::boolean then $4 else vehicle_no end, capacity = coalesce($5, capacity) where id = $1',
    [routeId, name, r.vehicleNo !== undefined, r.vehicleNo ?? null, r.capacity ?? null]);
  if (name !== cur.name) {
    await tx.query('update campus.student_services set bus_route = $2 where bus_route = $1', [cur.name, name]);
    await tx.query('update fin.fee_plans set bus_route = $2 where bus_route = $1', [cur.name, name]);
  }
}

/** Removes a route that nobody rides and no fee plan names. Its stops and papers go with it. */
export async function deleteRoute(tx: Tx, routeId: string): Promise<void> {
  const cur = await routeNamed(tx, routeId);
  const riders = (await tx.query<{ n: number }>(`select count(*)::int as n from campus.student_services where bus_route = $1 and transport = 'college_bus'`, [cur.name])).rows[0]!.n;
  if (riders > 0) throw new AcademicsError(`${riders} ${riders === 1 ? 'rider uses' : 'riders use'} ${cur.name}. Move them to another route first`, 'conflict');
  if ((await tx.query('select 1 from fin.fee_plans where bus_route = $1', [cur.name])).rows[0]) throw new AcademicsError(`A fee plan is set for ${cur.name}. Remove or change that fee plan first`, 'conflict');
  await tx.query('delete from transport.route_papers where route_id = $1', [routeId]);
  await tx.query('delete from transport.stops where route_id = $1', [routeId]);
  await tx.query('delete from transport.routes where id = $1', [routeId]);
}
