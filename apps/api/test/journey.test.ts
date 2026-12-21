import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear, setSeats } from '../src/modules/academics/service';
import { createApplication, enrol, runAllotment, setStatus } from '../src/modules/admissions/service';
import { setStay, setTravel } from '../src/modules/ops/campus';
import { notices } from '../src/modules/ops/department';
import { collectFee } from '../src/modules/ops/fees';
import { createPlan } from '../src/modules/ops/feeplans';
import { blockDetail } from '../src/modules/ops/hostel';
import { addRoute, renewPaper, routeDetail } from '../src/modules/ops/transport';
import { campusInfo, feeHistory, searchPeople } from '../src/modules/students/profile';
import { grantStudentLogin, ownPayments, ownStudent } from '../src/modules/students/portal';
import { setRollNo } from '../src/modules/students/roll';
import { getStudent } from '../src/modules/students/service';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

// One student's whole life in the college, across every module, in the order a real office would do it.
const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
const D = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

let db: PGlite; let A = ''; let Y = ''; let cse = ''; let route = ''; let blockId = ''; let asha = ''; let other = ''; let ashaLogin = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const as = <R>(user: string, fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: user }, fn);
const office = <R>(fn: (tx: Tx) => Promise<R>) => as(ADMIN, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const ledger = async (student: string) => (await db.query<{ description: string; status: string; amount_due: string; amount_paid: string }>(`select description, status, amount_due, amount_paid from fin.fee_ledger where student_id='${student}' order by description`)).rows;
let phone = 9400000000;

async function admit(name: string, email: string, extra: Record<string, unknown> = {}): Promise<{ studentId: string; feesRaised: number }> {
  const a = await office((tx) => createApplication(tx, pii, A, ADMIN, { academicYearId: Y, programId: cse, applicantName: name, email, phone: String(phone++), score: 85, ...extra }));
  await office((tx) => setStatus(tx, A, ADMIN, a.id, 'verified'));
  await office((tx) => runAllotment(tx, A, ADMIN, cse, Y));
  await office((tx) => setStatus(tx, A, ADMIN, a.id, 'accepted'));
  return office((tx) => enrol(tx, A, ADMIN, a.id));
}

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  await db.exec(`delete from docs.document_types where college_id = '${A}'`); // this college asks for no papers at admission
  const y = new Date().getUTCFullYear();
  Y = await office((tx) => createYear(tx, A, { label: `${y}-${String(y + 1).slice(2)}`, startsOn: `${y - 1}-06-01`, endsOn: `${y + 1}-05-31` }));
  cse = await office((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech Computer Science', durationYears: 4 }));
  await office((tx) => setSeats(tx, A, { programId: cse, academicYearId: Y, seats: 10 }));
  route = await office((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 40, insuranceExpiry: D(12), fitnessExpiry: D(200) }));
  await db.exec(`
    insert into transport.stops(college_id,route_id,name,seq) values ('${A}','${route}','Beach Road',1);
    insert into hostel.blocks(college_id,name,kind) values ('${A}','Block M','mixed');
    insert into hostel.rooms(college_id,block_id,room_no,capacity) select '${A}', id, '204', 3 from hostel.blocks;`);
  blockId = (await one<{ id: string }>(`select id from hostel.blocks`)).id;
  const plan = (o: Record<string, unknown>) => office((tx) => createPlan(tx, A, { academicYearId: Y, dueOn: D(60), ...o }));
  await plan({ name: 'Tuition', feeType: 'tuition', amount: 40000 });
  await plan({ name: 'Hostel fee', feeType: 'hostel', appliesTo: 'hostel', amount: 20000 });
  await plan({ name: 'Bus Route 1', feeType: 'transport', appliesTo: 'bus', busRoute: 'Route 1', amount: 8000 });
});

describe('admission to enrolment', () => {
  it('enrols a student into a branch, with the tuition fee raised and no roll number yet', async () => {
    const r = await admit('Asha Reddy', 'asha@x.in'); asha = r.studentId;
    expect(r.feesRaised).toBe(1);
    const s = (await office((tx) => getStudent(tx, pii, asha)))!;
    expect(s).toMatchObject({ full_name: 'Asha Reddy', program_name: 'B.Tech Computer Science', roll_no: null, email: 'asha@x.in' });
    expect((await ledger(asha)).map((l) => [l.description, l.status])).toEqual([['Tuition', 'due']]);
    other = (await admit('Other Student', 'other@x.in')).studentId;
  });
});

describe('after joining', () => {
  it('the roll number issued weeks later shows in search, profile and the ID card data', async () => {
    await office((tx) => setRollNo(tx, A, ADMIN, asha, { rollNo: 'r-001' }));
    expect((await office((tx) => getStudent(tx, pii, asha)))!.roll_no).toBe('R-001');
    expect((await office((tx) => searchPeople(tx, pii, 'R-00', { students: true, staff: false }))).students.map((s) => s.full_name)).toEqual(['Asha Reddy']);
  });
  it('hostel placement bills the hostel fee, and the student appears in the block', async () => {
    expect(await office((tx) => setStay(tx, A, ADMIN, asha, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '204' }))).toMatchObject({ feesAdded: 1 });
    expect((await office((tx) => blockDetail(tx, blockId, { q: 'R-001' }))).roomList[0]!.occupants.map((o) => o.full_name)).toEqual(['Asha Reddy']);
  });
  it('a bus assignment bills the route fee, and the student appears among the route riders', async () => {
    expect(await office((tx) => setTravel(tx, A, ADMIN, asha, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Beach Road' }))).toMatchObject({ feesAdded: 1, overCapacity: false });
    expect((await office((tx) => routeDetail(tx, route, { q: 'asha' }))).riderList.map((r) => r.full_name)).toEqual(['Asha Reddy']);
    const campus = await office((tx) => campusInfo(tx, asha, true));
    expect(campus).toMatchObject({ residence: 'hostel', hostel_block: 'Block M', room_no: '204', transport: 'college_bus', bus_route: 'Route 1', total_outstanding: 28000 });
  });
});

describe('the student’s own login', () => {
  it('is created from the admission email', async () => {
    ashaLogin = await office((tx) => grantStudentLogin(tx, asha));
    expect(await as(ashaLogin, ownStudent)).toBe(asha);
  });
  it('a payment at the counter shows in the student’s own fees and transactions', async () => {
    const tuition = (await db.query<{ id: string }>(`select id from fin.fee_ledger where student_id='${asha}' and description='Tuition'`)).rows[0]!.id;
    await office((tx) => collectFee(tx, A, asha, { ledgerId: tuition, amount: 10000, method: 'upi' }));
    const fees = await as(ashaLogin, (tx) => feeHistory(tx, asha));
    expect(fees.summary).toMatchObject({ total_due: 68000, total_paid: 10000, outstanding: 58000 });
    expect((await as(ashaLogin, ownPayments)).map((p) => [p.amount, p.method, p.fee])).toEqual([[10000, 'upi', 'Tuition']]);
  });
  it('the student sees only themselves, never a classmate', async () => {
    expect(await as(ashaLogin, (tx) => getStudent(tx, pii, other))).toBeNull();
    await expect(as(ashaLogin, (tx) => feeHistory(tx, other))).rejects.toThrow();
    expect((await as(ashaLogin, async (tx) => (await tx.query<{ n: number }>('select count(*)::int n from sis.students')).rows[0]!.n))).toBe(1);
  });
});

describe('when things change', () => {
  it('moving out of the hostel waives the unpaid hostel fee but not what was paid', async () => {
    await office((tx) => setStay(tx, A, ADMIN, asha, { residence: 'day_scholar' }));
    const l = await ledger(asha);
    expect(l.find((x) => x.description === 'Hostel fee')!.status).toBe('waived');
    expect(l.find((x) => x.description === 'Tuition')).toMatchObject({ status: 'partial', amount_paid: '10000.00' });
    expect((await as(ashaLogin, (tx) => feeHistory(tx, asha))).summary.outstanding).toBe(38000);
  });
  it('the transport department is warned a month before insurance expires, and the warning clears when renewed', async () => {
    const warn = () => office((tx) => notices(tx, ADMIN, new Set(['transport.manage']))).then((n) => n.filter((x) => x.key === 'transport-renewals'));
    expect((await warn())[0]!.detail).toMatch(/Route 1 · Insurance/);
    await office((tx) => renewPaper(tx, A, ADMIN, route, { paper: 'insurance', expiresOn: D(380) }));
    expect(await warn()).toEqual([]);
  });
});
