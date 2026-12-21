import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { addRoute, routeDetail, setDriver, setDriverPhone, transportDashboard, transportPeople } from '../src/modules/ops/transport';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
let db: PGlite; let A = ''; let B = ''; let ramesh = ''; let rameshUser = ''; let suresh = ''; let teacher = ''; let route = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const driver = async () => { const d = await inA((tx) => routeDetail(tx, route)); return { name: d.driver_name, phone: d.driver_phone, staff: d.driver_staff_id }; };

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  await inA(async (tx) => {
    await tx.query(`select platform.register_person('Ramesh Babu', '9550339379', null, 'office_staff', 'non_teaching', 'Driver', null, null, null)`);
    await tx.query(`select platform.register_person('Suresh Rao', '9000000001', null, 'office_staff', 'non_teaching', 'Driver', null, null, null)`);
    await tx.query(`select platform.register_person('Ramesh Teacher', '9000000002', null, 'faculty', 'teaching', 'Assistant Professor', null, null, null)`);
  });
  const id = (name: string) => one<{ id: string; user_id: string }>(`select s.id, s.user_id from hr.staff s join platform.users u on u.id = s.user_id where u.full_name = '${name}'`);
  ({ id: ramesh, user_id: rameshUser } = await id('Ramesh Babu')); suresh = (await id('Suresh Rao')).id; teacher = (await id('Ramesh Teacher')).id;
  route = await inA((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 40, driverStaffId: ramesh }));
});

describe('choosing a driver from the staff list', () => {
  it('only offers non-teaching staff', async () => {
    expect((await inA((tx) => transportPeople(tx, pii, 'ramesh'))).map((p) => p.full_name)).toEqual(['Ramesh Babu']);
  });
  it('shows the driver’s name and phone from the staff record', async () => {
    expect(await driver()).toEqual({ name: 'Ramesh Babu', phone: '9550339379', staff: ramesh });
  });
  it('a route cannot name a teacher or an unknown person as driver', async () => {
    await expect(inA((tx) => setDriver(tx, A, ADMIN, route, { staffId: teacher }))).rejects.toThrow(/driver|staff/i);
    await expect(inA((tx) => setDriver(tx, A, ADMIN, route, { staffId: '00000000-0000-4000-8000-000000000999' }))).rejects.toThrow(/not found|staff/i);
  });
});

describe('the phone number has one home', () => {
  it('a change to the person’s own record shows on the route straight away', async () => {
    await db.exec(`update platform.users set phone = '9111111111' where id = '${rameshUser}'`);
    expect((await driver()).phone).toBe('9111111111');
    expect((await inA((tx) => transportDashboard(tx))).list[0]!.driver_phone).toBe('9111111111');
  });
  it('the transport admin can update it from the route, and it updates the staff record too', async () => {
    await inA((tx) => setDriverPhone(tx, pii, A, ADMIN, route, { phone: '98765 43210' }));
    expect((await driver()).phone).toBe('9876543210');
    expect((await one<{ phone: string }>(`select phone from platform.users where id = '${rameshUser}'`)).phone).toBe('9876543210');
    const log = (await db.query<{ data: { from: string; to: string } }>(`select data from platform.audit_log where action = 'transport.driver_phone_changed'`)).rows[0]!;
    expect(log.data).toMatchObject({ from: '9111111111', to: '9876543210' });
  });
  it('rejects a number that is not a phone number', async () => {
    await expect(inA((tx) => setDriverPhone(tx, pii, A, ADMIN, route, { phone: 'call me' }))).rejects.toThrow();
  });
  it('will not change the number of someone who also belongs to another college', async () => {
    await db.exec(`select platform.bootstrap_college('T2','col-b','College B','00000000-0000-0000-0000-0000000000b9','b@x.in','B Admin');`);
    B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
    await db.exec(`insert into platform.memberships(college_id,user_id,role_id) select '${B}','${rameshUser}',id from platform.roles where college_id='${B}' and code='office_staff'`);
    await expect(inA((tx) => setDriverPhone(tx, pii, A, ADMIN, route, { phone: '9222222222' }))).rejects.toThrow(/another college/i);
    await db.exec(`delete from platform.memberships where college_id='${B}' and user_id='${rameshUser}'`);
  });
});

describe('changing the driver', () => {
  it('links another staff member, and the route follows their record', async () => {
    await inA((tx) => setDriver(tx, A, ADMIN, route, { staffId: suresh }));
    expect(await driver()).toEqual({ name: 'Suresh Rao', phone: '9000000001', staff: suresh });
  });
  it('can name a driver who is not on the staff list, with their own number', async () => {
    await inA((tx) => setDriver(tx, A, ADMIN, route, { driverName: 'Visiting Driver', phone: '9333333333' }));
    expect(await driver()).toEqual({ name: 'Visiting Driver', phone: '9333333333', staff: null });
    await inA((tx) => setDriverPhone(tx, pii, A, ADMIN, route, { phone: '9444444444' }));
    expect((await driver()).phone).toBe('9444444444'); // no staff record to update, so the route holds it
  });
});

describe('review fixes: a driver with no mobile, and impossible dates', () => {
  it('keeps the number typed in for a staff driver who has none, on the staff record too', async () => {
    await inA((tx) => tx.query(`select platform.register_person('No Phone Driver', null, null, 'office_staff', 'non_teaching', 'Driver', null, null, null)`));
    const st = await one<{ id: string; user_id: string }>(`select s.id, s.user_id from hr.staff s join platform.users u on u.id = s.user_id where u.full_name = 'No Phone Driver'`);
    await inA((tx) => setDriver(tx, A, ADMIN, route, { staffId: st.id, phone: '98765 11111' }));
    expect((await driver()).phone).toBe('9876511111');
    expect((await one<{ phone: string }>(`select phone from platform.users where id = '${st.user_id}'`)).phone).toBe('9876511111');
  });
  it('refuses a date that does not exist', async () => {
    await expect(inA((tx) => addRoute(tx, A, { name: 'Bad date', capacity: 10, insuranceExpiry: '2026-02-31' }))).rejects.toThrow(/date/i);
  });
});

describe('security fixes: staff phone numbers', () => {
  it('shows a full number in the driver search only for someone whose designation is Driver', async () => {
    await inA((tx) => tx.query(`select platform.register_person('Rani Clerk', '9000011111', null, 'office_staff', 'non_teaching', 'Clerk', null, null, null)`));
    const r = await inA((tx) => transportPeople(tx, pii, 'rani'));
    expect(r[0]).toMatchObject({ full_name: 'Rani Clerk', phone: null, phone_tail: '1111' });
    expect((await inA((tx) => transportPeople(tx, pii, 'suresh')))[0]).toMatchObject({ phone: '9000000001' });
  });
  it('will not rewrite the number of a staff member who is not a driver', async () => {
    const clerk = (await one<{ id: string }>(`select s.id from hr.staff s join platform.users u on u.id = s.user_id where u.full_name = 'Rani Clerk'`)).id;
    await inA((tx) => setDriver(tx, A, ADMIN, route, { staffId: clerk }));
    await expect(inA((tx) => setDriverPhone(tx, pii, A, ADMIN, route, { phone: '9555555555' }))).rejects.toThrow(/People/);
    expect((await one<{ phone: string }>(`select u.phone from hr.staff s join platform.users u on u.id = s.user_id where s.id = '${clerk}'`)).phone).toBe('9000011111');
  });
});

describe('when a driver leaves the college', () => {
  it('their routes no longer list them as the driver, and the staff record stays', async () => {
    await inA((tx) => setDriver(tx, A, ADMIN, route, { staffId: ramesh }));
    expect((await driver()).name).toBe('Ramesh Babu');
    await inA((tx) => tx.query(`select platform.offboard_person($1, null, 'Left the college', false)`, [rameshUser]));
    expect(await driver()).toEqual({ name: null, phone: null, staff: null });
    expect((await one<{ status: string }>(`select status from hr.staff where id = '${ramesh}'`)).status).toBe('resigned');
    expect((await inA((tx) => transportPeople(tx, pii, 'ramesh'))).map((p) => p.full_name)).not.toContain('Ramesh Babu');
  });
});
