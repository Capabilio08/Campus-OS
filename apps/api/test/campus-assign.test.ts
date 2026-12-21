import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { blockDetail } from '../src/modules/ops/hostel';
import { campusOptions, campusStudents, setStay, setTravel } from '../src/modules/ops/campus';
import { addRoute, routeDetail } from '../src/modules/ops/transport';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
let db: PGlite; let A = ''; let r1 = ''; let blockA = ''; let boy = ''; let boy2 = ''; let girl = ''; let unknown = ''; let fresh = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const row = (id: string) => one<{ residence: string; hostel_block: string | null; room_no: string | null; transport: string; bus_route: string | null; bus_stop: string | null }>(`select * from campus.student_services where student_id='${id}'`);

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  await db.exec(`
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees;
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2026-27','2026-06-01','2027-05-31');
    insert into hostel.blocks(college_id,name,kind) values ('${A}','Block A','boys'),('${A}','Block G','girls'),('${A}','Block M','mixed');`);
  blockA = (await one<{ id: string }>(`select id from hostel.blocks where name='Block A'`)).id;
  await db.exec(`insert into hostel.rooms(college_id,block_id,room_no,capacity) select '${A}', id, r.n, r.c from hostel.blocks b, (values ('101',1),('102',2)) r(n,c)`);
  r1 = await inA((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 2 }));
  await db.exec(`insert into transport.stops(college_id,route_id,name,seq) values ('${A}','${r1}','Beach Road',1),('${A}','${r1}','Station',2)`);
  const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id; const p = (await one<{ id: string }>(`select id from acad.programs`)).id;
  const mk = async (no: string, name: string, gender: string | null) => (await one<{ id: string }>(
    `insert into sis.students(college_id,admission_no,roll_no,full_name,gender,program_id,academic_year_id) values ('${A}','${no}','R${no}','${name}',${gender ? `'${gender}'` : 'null'},'${p}','${y}') returning id`)).id;
  boy = await mk('26B001', 'Ravi Boy', 'male'); boy2 = await mk('26B002', 'Raju Boy', 'male'); girl = await mk('26G001', 'Gita Girl', 'female');
  unknown = await mk('26U001', 'Unknown Gender', null); fresh = await mk('26F001', 'Fresh Student', 'male');
  await db.exec(`insert into campus.student_services(college_id,student_id,residence,transport) select '${A}', id, 'day_scholar', 'none' from sis.students where id in ('${boy}','${boy2}','${girl}','${unknown}')`);
});

describe('where a student stays', () => {
  it('puts a student in a hostel room and moves them to another', async () => {
    await inA((tx) => setStay(tx, A, ADMIN, boy, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '102' }));
    expect(await row(boy)).toMatchObject({ residence: 'hostel', hostel_block: 'Block A', room_no: '102' });
    await inA((tx) => setStay(tx, A, ADMIN, boy, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '101' }));
    expect((await row(boy)).room_no).toBe('101');
  });
  it('clears the room when they become a day scholar', async () => {
    await inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '102' }));
    await inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'day_scholar', hostelBlock: 'Block A', roomNo: '102' }));
    expect(await row(boy2)).toMatchObject({ residence: 'day_scholar', hostel_block: null, room_no: null });
  });
  it('refuses an unknown block or room, and a hostel stay without a room', async () => {
    await expect(inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'hostel', hostelBlock: 'Block Z', roomNo: '1' }))).rejects.toThrow(/block/i);
    await expect(inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '999' }))).rejects.toThrow(/room/i);
    await expect(inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'hostel', hostelBlock: 'Block A' }))).rejects.toThrow();
  });
  it('refuses a full room but lets a resident keep their own bed', async () => {
    await inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '101' })).catch(() => null);
    // room 101 holds 1 bed and boy lives there
    await expect(inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '101' }))).rejects.toThrow(/full/i);
    await expect(inA((tx) => setStay(tx, A, ADMIN, boy, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '101' }))).resolves.toBeDefined();
  });
  it('keeps boys and girls blocks apart, and allows a mixed block or unknown gender', async () => {
    await expect(inA((tx) => setStay(tx, A, ADMIN, girl, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '102' }))).rejects.toThrow(/boys/i);
    await expect(inA((tx) => setStay(tx, A, ADMIN, boy2, { residence: 'hostel', hostelBlock: 'Block G', roomNo: '102' }))).rejects.toThrow(/girls/i);
    await inA((tx) => setStay(tx, A, ADMIN, girl, { residence: 'hostel', hostelBlock: 'Block G', roomNo: '102' }));
    await inA((tx) => setStay(tx, A, ADMIN, unknown, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '102' }));
    expect((await row(unknown)).hostel_block).toBe('Block M');
  });
  it('creates the record for a student who has none yet, and logs the change in their history', async () => {
    await inA((tx) => setStay(tx, A, ADMIN, fresh, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
    expect((await row(fresh)).residence).toBe('hostel');
    const notes = (await db.query<{ note: string }>(`select note from sis.student_events where student_id='${fresh}' and kind='stay'`)).rows.map((r) => r.note);
    expect(notes).toEqual(['Hostel: Block M, room 101']);
  });
});

describe('how a student travels', () => {
  it('puts a student on a bus route and stop', async () => {
    const r = await inA((tx) => setTravel(tx, A, ADMIN, boy2, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Station' }));
    expect(r).toMatchObject({ riders: 1, capacity: 2, overCapacity: false });
    expect(await row(boy2)).toMatchObject({ transport: 'college_bus', bus_route: 'Route 1', bus_stop: 'Station' });
  });
  it('refuses an unknown route, or a stop that is not on that route, or a bus with no stop', async () => {
    await expect(inA((tx) => setTravel(tx, A, ADMIN, boy2, { transport: 'college_bus', busRoute: 'Route 9', busStop: 'Station' }))).rejects.toThrow(/route/i);
    await expect(inA((tx) => setTravel(tx, A, ADMIN, boy2, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Moon' }))).rejects.toThrow(/stop/i);
    await expect(inA((tx) => setTravel(tx, A, ADMIN, boy2, { transport: 'college_bus', busRoute: 'Route 1' }))).rejects.toThrow();
  });
  it('still seats a rider on a full bus, but says so', async () => {
    await inA((tx) => setTravel(tx, A, ADMIN, girl, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Beach Road' }));
    const r = await inA((tx) => setTravel(tx, A, ADMIN, boy, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Beach Road' }));
    expect(r).toMatchObject({ riders: 3, capacity: 2, overCapacity: true });
  });
  it('clears the route when they stop using the bus, for own vehicle or nothing', async () => {
    await inA((tx) => setTravel(tx, A, ADMIN, boy, { transport: 'own_vehicle', busRoute: 'Route 1', busStop: 'Station' }));
    expect(await row(boy)).toMatchObject({ transport: 'own_vehicle', bus_route: null, bus_stop: null });
    await inA((tx) => setTravel(tx, A, ADMIN, girl, { transport: 'none' }));
    expect((await row(girl)).bus_route).toBeNull();
  });
  it('creates a record for a student who has none, and logs it', async () => {
    const s = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) select '${A}','26N001','No Record',program_id,academic_year_id from sis.students limit 1 returning id`)).id;
    await inA((tx) => setTravel(tx, A, ADMIN, s, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Beach Road' }));
    expect((await row(s)).bus_route).toBe('Route 1');
    expect((await db.query<{ note: string }>(`select note from sis.student_events where student_id='${s}' and kind='travel'`)).rows[0]!.note).toBe('Bus: Route 1, stop Beach Road');
  });
  it('refuses an unknown student', async () => {
    await expect(inA((tx) => setTravel(tx, A, ADMIN, '00000000-0000-4000-8000-000000000999', { transport: 'none' }))).rejects.toThrow(/not found/i);
  });
});

describe('finding people on a route or in a block', () => {
  it('searches the riders of a route by name, admission number or roll number, and by stop', async () => {
    const all = await inA((tx) => routeDetail(tx, r1));
    expect(all.riderList.map((s) => s.full_name).sort()).toEqual(['No Record', 'Raju Boy']);
    expect((await inA((tx) => routeDetail(tx, r1, { q: 'raju' }))).riderList.map((s) => s.full_name)).toEqual(['Raju Boy']);
    expect((await inA((tx) => routeDetail(tx, r1, { q: 'r26b002' }))).riderList).toHaveLength(1);
    expect((await inA((tx) => routeDetail(tx, r1, { stop: 'Beach Road' }))).riderList.map((s) => s.full_name)).toEqual(['No Record']);
    expect((await inA((tx) => routeDetail(tx, r1, { q: 'nobody' }))).riderList).toEqual([]);
  });
  it('searches the residents of a hostel block, showing only the rooms that match', async () => {
    const d = await inA((tx) => blockDetail(tx, blockA, { q: 'ravi' }));
    expect(d.roomList.map((r) => r.room_no)).toEqual(['101']);
    expect(d.roomList[0]!.occupants[0]).toMatchObject({ full_name: 'Ravi Boy', roll_no: 'R26B001' });
    expect((await inA((tx) => blockDetail(tx, blockA, {}))).roomList).toHaveLength(2);
  });
  it('lists students for a picker with where they are now, and needs two letters', async () => {
    expect(await inA((tx) => campusStudents(tx, 'r'))).toEqual([]);
    const r = await inA((tx) => campusStudents(tx, 'raju'));
    expect(r[0]).toMatchObject({ full_name: 'Raju Boy', admission_no: '26B002', roll_no: 'R26B002', transport: 'college_bus', bus_route: 'Route 1' });
    expect((await inA((tx) => campusStudents(tx, '26G0')))[0]!.full_name).toBe('Gita Girl');
  });
  it('offers the blocks with free beds and the routes with their stops, for the forms', async () => {
    const o = await inA((tx) => campusOptions(tx));
    const a = o.blocks.find((b) => b.name === 'Block A')!;
    expect(a.rooms.find((r) => r.room_no === '101')).toMatchObject({ capacity: 1, occupied: 1 });
    expect(o.routes.find((r) => r.name === 'Route 1')).toMatchObject({ capacity: 2, stops: ['Beach Road', 'Station'] });
  });
});

describe('who looks after the hostel', () => {
  it('a hostel warden role manages the hostel', async () => {
    const perms = (await db.query<{ p: string }>(`select rp.permission_code p from platform.role_permissions rp join platform.roles r on r.id = rp.role_id where r.college_id = '${A}' and r.code = 'hostel_warden'`)).rows.map((x) => x.p).sort();
    expect(perms).toEqual(['hostel.manage', 'hostel.read']);
  });
});

describe('review fixes: removing a rider from the right bus', () => {
  it('refuses to clear a student who has since moved to another route', async () => {
    await inA((tx) => setTravel(tx, A, ADMIN, boy2, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Station' }));
    await expect(inA((tx) => setTravel(tx, A, ADMIN, boy2, { transport: 'none', expectRoute: 'Route 2' }))).rejects.toThrow(/no longer/i);
    await inA((tx) => setTravel(tx, A, ADMIN, boy2, { transport: 'none', expectRoute: 'Route 1' }));
    expect((await row(boy2)).transport).toBe('none');
  });
});
