import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { addBlock, addRooms, blockDetail, deleteBlock, deleteRoom, editBlock, hostelDashboard, setRoomCapacity } from '../src/modules/ops/hostel';
import { setStay, setTravel } from '../src/modules/ops/campus';
import { createPlan } from '../src/modules/ops/feeplans';
import { addRoute, addStop, deleteRoute, deleteStop, editRoute, editStop, moveStop, routeDetail } from '../src/modules/ops/transport';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
let db: PGlite; let A = ''; let boy = ''; let girl = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const rooms = async (blockId: string) => (await inA((tx) => blockDetail(tx, blockId))).roomList.map((r) => `${r.room_no}:${r.capacity}`);
const stops = async (route: string) => (await inA((tx) => routeDetail(tx, route))).stopList.map((s) => s.name);

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  const y = new Date().getUTCFullYear();
  await db.exec(`
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','${y}-${String((y + 1) % 100).padStart(2, '0')}','${y - 1}-06-01','${y + 1}-05-31');
    insert into acad.programs(college_id,code,name,duration_years) values ('${A}','CSE','CSE',4);`);
  const mk = async (no: string, g: string) => (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,gender,program_id,academic_year_id) select '${A}','${no}','${no}','${g}',p.id,y.id from acad.programs p, acad.academic_years y returning id`)).id;
  boy = await mk('B1', 'male'); girl = await mk('G1', 'female');
});

describe('hostel: blocks and rooms can be created, changed and removed', () => {
  let block = '';
  it('creates a block, refusing a duplicate name', async () => {
    block = await inA((tx) => addBlock(tx, A, { name: 'Block A', kind: 'boys' }));
    await expect(inA((tx) => addBlock(tx, A, { name: 'block a', kind: 'girls' }))).rejects.toThrow(/already/i);
    expect((await inA((tx) => hostelDashboard(tx))).blocks.map((b) => b.name)).toEqual(['Block A']);
  });
  it('adds rooms from a range and a list, skipping any that exist', async () => {
    expect(await inA((tx) => addRooms(tx, A, block, { rooms: '101-103, 201', capacity: 3 }))).toEqual({ added: 4, skipped: 0 });
    expect(await inA((tx) => addRooms(tx, A, block, { rooms: '103-104', capacity: 2 }))).toEqual({ added: 1, skipped: 1 });
    expect(await rooms(block)).toEqual(['101:3', '102:3', '103:3', '104:2', '201:3']);
    await expect(inA((tx) => addRooms(tx, A, block, { rooms: '1-500', capacity: 2 }))).rejects.toThrow(/too many|at most/i);
    await expect(inA((tx) => addRooms(tx, A, block, { rooms: '', capacity: 2 }))).rejects.toThrow();
  });
  it('changes a room’s beds, but never below the people in it', async () => {
    await inA((tx) => setStay(tx, A, ADMIN, boy, { residence: 'hostel', hostelBlock: 'Block A', roomNo: '104' }));
    await expect(inA((tx) => setRoomCapacity(tx, block, '104', { capacity: 0 }))).rejects.toThrow();
    await inA((tx) => setRoomCapacity(tx, block, '104', { capacity: 4 }));
    expect((await rooms(block))).toContain('104:4');
  });
  it('renames a block and the residents follow it; a block of the other gender cannot take it over', async () => {
    await inA((tx) => editBlock(tx, block, { name: 'Boys Block' }));
    expect((await one<{ hostel_block: string }>(`select hostel_block from campus.student_services where student_id='${boy}'`)).hostel_block).toBe('Boys Block');
    await expect(inA((tx) => editBlock(tx, block, { kind: 'girls' }))).rejects.toThrow(/boys|residents/i);
    await inA((tx) => editBlock(tx, block, { kind: 'mixed' }));
  });
  it('removes an empty room and an empty block, but not one with people in it', async () => {
    await expect(inA((tx) => deleteRoom(tx, block, '104'))).rejects.toThrow(/live|resident|empty/i);
    await inA((tx) => deleteRoom(tx, block, '201'));
    expect(await rooms(block)).not.toContain('201:3');
    await expect(inA((tx) => deleteBlock(tx, block))).rejects.toThrow(/resident|empty|live/i);
    await inA((tx) => setStay(tx, A, ADMIN, boy, { residence: 'day_scholar' }));
    await inA((tx) => deleteBlock(tx, block));
    expect((await inA((tx) => hostelDashboard(tx))).blocks).toEqual([]);
  });
});

describe('transport: stops, route changes and removal', () => {
  let route = '';
  it('a new route gets its stops, in order, with pickup times', async () => {
    route = await inA((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 40 }));
    await inA((tx) => addStop(tx, A, route, { name: 'Beach Road', pickupTime: '07:15' }));
    await inA((tx) => addStop(tx, A, route, { name: 'Station' }));
    await inA((tx) => addStop(tx, A, route, { name: 'College Gate', pickupTime: '08:30' }));
    expect(await stops(route)).toEqual(['Beach Road', 'Station', 'College Gate']);
    await expect(inA((tx) => addStop(tx, A, route, { name: 'station' }))).rejects.toThrow(/already/i);
    expect((await inA((tx) => routeDetail(tx, route))).stopList[0]!.pickup_time).toBe('07:15');
  });
  it('stops can be moved, and riders can then be assigned to them', async () => {
    const st = (await inA((tx) => routeDetail(tx, route))).stopList;
    await inA((tx) => moveStop(tx, route, st[2]!.id, 'up'));
    expect(await stops(route)).toEqual(['Beach Road', 'College Gate', 'Station']);
    await inA((tx) => setTravel(tx, A, ADMIN, girl, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Station' }));
  });
  it('renaming a stop or the route carries the riders and the route’s fee plan with it', async () => {
    const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
    await inA((tx) => createPlan(tx, A, { name: 'Bus Route 1', feeType: 'transport', appliesTo: 'bus', busRoute: 'Route 1', academicYearId: y, amount: 100, dueOn: '2099-01-01' }));
    const station = (await inA((tx) => routeDetail(tx, route))).stopList.find((s) => s.name === 'Station')!;
    await inA((tx) => editStop(tx, route, station.id, { name: 'Railway Station' }));
    await inA((tx) => editRoute(tx, route, { name: 'Route 1A', vehicleNo: 'AP 31 TX 1', capacity: 45 }));
    expect(await one(`select bus_route, bus_stop from campus.student_services where student_id='${girl}'`)).toEqual({ bus_route: 'Route 1A', bus_stop: 'Railway Station' });
    expect((await one<{ bus_route: string }>(`select bus_route from fin.fee_plans where name='Bus Route 1'`)).bus_route).toBe('Route 1A');
    expect((await inA((tx) => routeDetail(tx, route)))).toMatchObject({ name: 'Route 1A', vehicle_no: 'AP 31 TX 1', capacity: 45 });
    await expect(inA((tx) => editRoute(tx, route, { name: 'Route 1A', capacity: 0 }))).rejects.toThrow();
  });
  it('a stop or route with riders cannot be deleted; an empty one can', async () => {
    const st = (await inA((tx) => routeDetail(tx, route))).stopList;
    await expect(inA((tx) => deleteStop(tx, route, st.find((s) => s.name === 'Railway Station')!.id))).rejects.toThrow(/rider/i);
    await expect(inA((tx) => deleteRoute(tx, route))).rejects.toThrow(/rider/i);
    await inA((tx) => deleteStop(tx, route, st.find((s) => s.name === 'Beach Road')!.id));
    expect(await stops(route)).toEqual(['College Gate', 'Railway Station']);
    await inA((tx) => setTravel(tx, A, ADMIN, girl, { transport: 'none' }));
    await db.exec(`delete from fin.fee_plans`);
    await inA((tx) => deleteRoute(tx, route));
    await expect(inA((tx) => routeDetail(tx, route))).rejects.toThrow(/not found/i);
  });
  it('a route tied to a fee plan cannot be deleted', async () => {
    const r2 = await inA((tx) => addRoute(tx, A, { name: 'Route 2', capacity: 30 }));
    const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
    await inA((tx) => createPlan(tx, A, { name: 'Bus Route 2', feeType: 'transport', appliesTo: 'bus', busRoute: 'Route 2', academicYearId: y, amount: 100, dueOn: '2099-01-01' }));
    await expect(inA((tx) => deleteRoute(tx, r2))).rejects.toThrow(/fee plan/i);
  });
});
