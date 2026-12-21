import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear } from '../src/modules/academics/service';
import { listDegrees } from '../src/modules/academics/degrees';
import { studentsInsights } from '../src/modules/insights/service';
import { attendanceDashboard, shortageList } from '../src/modules/ops/attendance';
import { setStay, setTravel } from '../src/modules/ops/campus';
import { createPlan } from '../src/modules/ops/feeplans';
import { addRoute } from '../src/modules/ops/transport';
import { searchPeople } from '../src/modules/students/profile';
import { changeStudentStatus, completedCourse, graduateCompleted } from '../src/modules/students/lifecycle';
import { grantStudentLogin } from '../src/modules/students/portal';
import { listStudents } from '../src/modules/students/service';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
const Y = new Date().getUTCFullYear();
const label = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

let db: PGlite; let A = ''; let cse = ''; let old = ''; let finalYear = ''; let fresh = ''; let oldLogin = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const ledger = async (s: string) => (await db.query<{ description: string; status: string; amount_paid: string }>(`select description, status, amount_paid from fin.fee_ledger where student_id='${s}' order by description`)).rows;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  // the current year contains today; older years are for students admitted earlier
  const cur = await inA((tx) => createYear(tx, A, { label: label(Y), startsOn: `${Y - 1}-06-01`, endsOn: `${Y + 1}-05-31` }));
  await inA((tx) => createYear(tx, A, { label: label(Y - 3), startsOn: `${Y - 3}-06-01`, endsOn: `${Y - 2}-05-31` }));
  await inA((tx) => createYear(tx, A, { label: label(Y - 5), startsOn: `${Y - 5}-06-01`, endsOn: `${Y - 4}-05-31` }));
  const yid = async (l: string) => (await one<{ id: string }>(`select id from acad.academic_years where label='${l}'`)).id;
  cse = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech CSE', durationYears: 4 }));
  await db.exec(`insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    update acad.programs set degree_id = (select id from acad.degrees), stream = 'CSE' where id = '${cse}'`);
  const mk = async (no: string, name: string, year: string, email: string | null) => (await one<{ id: string }>(
    `insert into sis.students(college_id,admission_no,full_name,email,program_id,academic_year_id) values ('${A}','${no}','${name}',${email ? `'${email}'` : 'null'},'${cse}','${year}') returning id`)).id;
  old = await mk('OLD1', 'Completed Course', await yid(label(Y - 5)), 'old@x.in');       // course ran its 4 years: finished
  finalYear = await mk('FIN1', 'In Final Year', await yid(label(Y - 3)), null);           // admitted 4 years ago: still in year 4
  fresh = await mk('NEW1', 'Fresh Student', cur, null);
  await db.exec(`
    insert into hostel.blocks(college_id,name,kind) values ('${A}','Block M','mixed');
    insert into hostel.rooms(college_id,block_id,room_no,capacity) select '${A}', id, '101', 3 from hostel.blocks;`);
  await inA((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 40 }));
  await db.exec(`insert into transport.stops(college_id,route_id,name,seq) select '${A}', id, 'Gate', 1 from transport.routes`);
  await inA((tx) => createPlan(tx, A, { name: 'Hostel fee', feeType: 'hostel', appliesTo: 'hostel', academicYearId: cur, amount: 20000, dueOn: '2099-01-01' }));
  await inA((tx) => createPlan(tx, A, { name: 'Bus fee', feeType: 'transport', appliesTo: 'bus', academicYearId: cur, amount: 8000, dueOn: '2099-01-01' }));
  await db.exec(`insert into fin.fee_ledger(college_id,student_id,academic_year_id,fee_type,description,amount_due,due_on,status) values ('${A}','${old}','${cur}','tuition','Old tuition',50000,'2026-01-01','due')`);
  await inA((tx) => setStay(tx, A, ADMIN, old, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
  await inA((tx) => setTravel(tx, A, ADMIN, old, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Gate' }));
  oldLogin = await inA((tx) => grantStudentLogin(tx, old));
});

describe('before anyone leaves', () => {
  it('everyone is counted', async () => {
    expect((await inA((tx) => studentsInsights(tx))).total).toBe(3);
  });
});

describe('a student who has finished the course', () => {
  it('is found by the preview of who has completed it, but not the final-year student', async () => {
    const p = await inA((tx) => completedCourse(tx));
    expect(p.total).toBe(1);
    expect(p.byProgram).toEqual([{ program: 'CSE', count: 1 }]);
  });
  it('leaves the college: status changes, the bed and bus seat are freed, unpaid hostel and bus fees are waived, the login stops working', async () => {
    const r = await inA((tx) => changeStudentStatus(tx, A, ADMIN, old, { status: 'graduated', note: 'Passed out 2026' }));
    expect(r).toMatchObject({ status: 'graduated', freedBed: true, freedSeat: true });
    expect(await one(`select residence, hostel_block, room_no, transport, bus_route, bus_stop from campus.student_services where student_id='${old}'`)).toEqual({ residence: 'day_scholar', hostel_block: null, room_no: null, transport: 'none', bus_route: null, bus_stop: null });
    const l = await ledger(old);
    expect(l.filter((x) => ['Hostel fee', 'Bus fee'].includes(x.description)).map((x) => x.status)).toEqual(['waived', 'waived']);
    expect(l.find((x) => x.description === 'Old tuition')!.status).toBe('due'); // money still owed stays on the books
    expect((await one<{ status: string }>(`select status from platform.memberships where user_id='${oldLogin}'`)).status).toBe('suspended');
    expect((await db.query<{ note: string }>(`select note from sis.student_events where student_id='${old}' and kind='status'`)).rows.map((x) => x.note)).toEqual(['Status changed from active to graduated: Passed out 2026']);
  });
  it('no longer counts as a student of the college, but is still on record', async () => {
    expect((await inA((tx) => studentsInsights(tx))).total).toBe(2);
    expect((await inA((tx) => studentsInsights(tx))).byStatus).toMatchObject({ active: 2, graduated: 1 });
    expect((await inA((tx) => listStudents(tx, pii, {}))).rows.map((r) => r.full_name).sort()).toEqual(['Fresh Student', 'In Final Year']);
    expect((await inA((tx) => listStudents(tx, pii, { status: 'graduated' }))).rows.map((r) => r.full_name)).toEqual(['Completed Course']);
    const degrees = await inA((tx) => listDegrees(tx));
    expect(degrees.flatMap((d) => d.streams).find((s) => s.code === 'CSE')!.students).toBe(2);
  });
  it('is still found by typing their name, with their status shown', async () => {
    expect((await inA((tx) => listStudents(tx, pii, { q: 'completed' }))).rows.map((r) => r.full_name)).toEqual(['Completed Course']);
    const found = (await inA((tx) => searchPeople(tx, pii, 'completed', { students: true, staff: false }))).students;
    expect(found[0]).toMatchObject({ full_name: 'Completed Course', status: 'graduated' });
  });
  it('does not count in attendance totals or the shortage list', async () => {
    await db.exec(`insert into acad.courses(college_id,code,title,credits) values ('${A}','C1','Course',3);
      insert into att.course_attendance(college_id,student_id,course_id,academic_year_id,semester,classes_held,classes_attended)
        select '${A}', id, (select id from acad.courses limit 1), academic_year_id, 1, 100, 10 from sis.students;`);
    expect((await inA((tx) => attendanceDashboard(tx))).students).toBe(2);
    expect((await inA((tx) => shortageList(tx))).rows.map((r) => r.full_name).sort()).toEqual(['Fresh Student', 'In Final Year']);
  });
  it('can be brought back, and the login works again (the bed is not given back automatically)', async () => {
    await inA((tx) => changeStudentStatus(tx, A, ADMIN, old, { status: 'active' }));
    expect((await one<{ status: string }>(`select status from platform.memberships where user_id='${oldLogin}'`)).status).toBe('active');
    expect((await one<{ residence: string }>(`select residence from campus.student_services where student_id='${old}'`)).residence).toBe('day_scholar');
    await inA((tx) => changeStudentStatus(tx, A, ADMIN, old, { status: 'graduated' }));
  });
});

describe('suspension and withdrawal', () => {
  it('a suspended student keeps their bed but is not counted as studying', async () => {
    await inA((tx) => setStay(tx, A, ADMIN, fresh, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
    const r = await inA((tx) => changeStudentStatus(tx, A, ADMIN, fresh, { status: 'suspended', note: 'Disciplinary' }));
    expect(r).toMatchObject({ status: 'suspended', freedBed: false });
    expect((await inA((tx) => studentsInsights(tx))).total).toBe(1);
    await inA((tx) => changeStudentStatus(tx, A, ADMIN, fresh, { status: 'active' }));
  });
  it('a withdrawn student frees the bed', async () => {
    expect(await inA((tx) => changeStudentStatus(tx, A, ADMIN, fresh, { status: 'withdrawn' }))).toMatchObject({ freedBed: true });
  });
  it('refuses an unknown status or student, and does nothing when the status is unchanged', async () => {
    await expect(inA((tx) => changeStudentStatus(tx, A, ADMIN, fresh, { status: 'retired' }))).rejects.toThrow();
    await expect(inA((tx) => changeStudentStatus(tx, A, ADMIN, '00000000-0000-4000-8000-000000000999', { status: 'active' }))).rejects.toThrow(/not found/i);
    const before = (await db.query(`select 1 from sis.student_events where student_id='${fresh}' and kind='status'`)).rows.length;
    await inA((tx) => changeStudentStatus(tx, A, ADMIN, fresh, { status: 'withdrawn' }));
    expect((await db.query(`select 1 from sis.student_events where student_id='${fresh}' and kind='status'`)).rows.length).toBe(before);
  });
});

describe('graduating everyone who has finished, in one step', () => {
  it('previews first, then graduates only those whose course has run its full length', async () => {
    await db.exec(`update sis.students set status = 'active' where id in ('${old}', '${fresh}')`);
    expect((await inA((tx) => completedCourse(tx))).total).toBe(1);
    expect(await inA((tx) => graduateCompleted(tx, A, ADMIN))).toEqual({ graduated: 1 });
    expect((await one<{ status: string }>(`select status from sis.students where id='${old}'`)).status).toBe('graduated');
    expect((await one<{ status: string }>(`select status from sis.students where id='${finalYear}'`)).status).toBe('active');
    expect(await inA((tx) => graduateCompleted(tx, A, ADMIN))).toEqual({ graduated: 0 });
  });
});
