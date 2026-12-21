import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear, setSeats } from '../src/modules/academics/service';
import { createApplication, enrol, runAllotment, setStatus } from '../src/modules/admissions/service';
import { setStay, setTravel } from '../src/modules/ops/campus';
import { applyPlan, createPlan, listPlans, setPlanActive, syncStudentFees } from '../src/modules/ops/feeplans';
import { addRoute } from '../src/modules/ops/transport';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
const NEXT_YEAR = '2099-04-01';

let db: PGlite; let A = ''; let Y = ''; let cse = ''; let ece = ''; let s1 = ''; let s2 = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const rows = (student: string) => db.query<{ description: string; amount_due: string; status: string; amount_paid: string }>(`select description, amount_due, status, amount_paid from fin.fee_ledger where student_id='${student}' order by description`).then((r) => r.rows);
const names = async (student: string, status?: string) => (await rows(student)).filter((r) => !status || r.status === status).map((r) => r.description);

let phone = 9300000000;
async function enrolled(name: string, program: string): Promise<string> {
  const a = await inA((tx) => createApplication(tx, pii, A, ADMIN, { academicYearId: Y, programId: program, applicantName: name, phone: String(phone++), score: 80 }));
  await inA((tx) => setStatus(tx, A, ADMIN, a.id, 'verified'));
  await inA((tx) => runAllotment(tx, A, ADMIN, program, Y));
  await inA((tx) => setStatus(tx, A, ADMIN, a.id, 'accepted'));
  return (await inA((tx) => enrol(tx, A, ADMIN, a.id))).studentId;
}

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  // a bare college (no seeded document requirements), so enrolment needs no uploaded papers
  A = '00000000-0000-0000-0000-0000000000a1';
  await db.exec(`
    insert into platform.tenants(id,name) values ('00000000-0000-0000-0000-0000000000f1','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','00000000-0000-0000-0000-0000000000f1','col-a','A');
    insert into platform.users(id,email,full_name) values ('${ADMIN}','a@x.in','Principal');`);
  // a year that contains today, so "the current year" is unambiguous
  const y = new Date().getUTCFullYear();
  Y = await inA((tx) => createYear(tx, A, { label: `${y}-${String(y + 1).slice(2)}`, startsOn: `${y - 1}-06-01`, endsOn: `${y + 1}-05-31` }));
  cse = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech CSE', durationYears: 4 }));
  ece = await inA((tx) => createProgram(tx, A, { code: 'ECE', name: 'B.Tech ECE', durationYears: 4 }));
  await inA((tx) => setSeats(tx, A, { programId: cse, academicYearId: Y, seats: 20 }));
  await inA((tx) => setSeats(tx, A, { programId: ece, academicYearId: Y, seats: 20 }));
  await inA((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 40 }));
  await inA((tx) => addRoute(tx, A, { name: 'Route 2', capacity: 40 }));
  await db.exec(`
    insert into hostel.blocks(college_id,name,kind) values ('${A}','Block M','mixed');
    insert into hostel.rooms(college_id,block_id,room_no,capacity) select '${A}', id, '101', 4 from hostel.blocks;
    insert into transport.stops(college_id,route_id,name,seq) select '${A}', id, 'Main Gate', 1 from transport.routes;`);
  s1 = await enrolled('Cse Student', cse); s2 = await enrolled('Ece Student', ece);
});

const plan = (over: Record<string, unknown>) => inA((tx) => createPlan(tx, A, { name: 'Plan', feeType: 'tuition', academicYearId: Y, amount: 1000, dueOn: NEXT_YEAR, ...over }));

describe('defining fee plans', () => {
  it('rejects nonsense: no name, a negative amount, a bus plan for an unknown route, an unknown year or program', async () => {
    await expect(plan({ name: '' })).rejects.toThrow();
    await expect(plan({ name: 'Neg', amount: -5 })).rejects.toThrow();
    await expect(plan({ name: 'Ghost bus', feeType: 'transport', appliesTo: 'bus', busRoute: 'Route 99' })).rejects.toThrow(/route/i);
    await expect(plan({ name: 'Ghost year', academicYearId: '00000000-0000-4000-8000-000000000999' })).rejects.toThrow(/year/i);
    await expect(plan({ name: 'Ghost program', programId: '00000000-0000-4000-8000-000000000999' })).rejects.toThrow(/program/i);
  });
  it('refuses the same plan name twice in a year', async () => {
    await plan({ name: 'Dup plan' });
    await expect(plan({ name: 'dup PLAN' })).rejects.toThrow(/already/i);
  });
});

describe('applying a plan to existing students', () => {
  it('bills only the students it is for, and only once', async () => {
    const id = await plan({ name: 'CSE tuition', programId: cse, amount: 45000 });
    expect(await inA((tx) => applyPlan(tx, A, id))).toEqual({ added: 1 });
    expect(await names(s1)).toContain('CSE tuition');
    expect(await names(s2)).not.toContain('CSE tuition');
    expect(await inA((tx) => applyPlan(tx, A, id))).toEqual({ added: 0 });
    const r = (await rows(s1)).find((x) => x.description === 'CSE tuition')!;
    expect([Number(r.amount_due), r.status, Number(r.amount_paid)]).toEqual([45000, 'due', 0]);
  });
  it('a plan for every program reaches every student', async () => {
    const id = await plan({ name: 'Library fee', feeType: 'library', amount: 500 });
    expect((await inA((tx) => applyPlan(tx, A, id))).added).toBe(2);
  });
  it('lists plans with how many students are billed, and can be searched', async () => {
    const all = await inA((tx) => listPlans(tx, {}));
    expect(all.find((p) => p.name === 'CSE tuition')).toMatchObject({ students: 1, amount: 45000, program_code: 'CSE', applies_to: 'all' });
    expect((await inA((tx) => listPlans(tx, { q: 'library' }))).map((p) => p.name)).toEqual(['Library fee']);
  });
  it('an inactive plan is not applied', async () => {
    const id = await plan({ name: 'Old fee', feeType: 'other', amount: 100 });
    await inA((tx) => setPlanActive(tx, id, false));
    expect(await inA((tx) => applyPlan(tx, A, id))).toEqual({ added: 0 });
  });
});

describe('enrolment bills the new student automatically', () => {
  it('raises every plan that applies to their program this year', async () => {
    const t = await plan({ name: 'ECE tuition', programId: ece, amount: 52000 });
    void t;
    const s = await enrolled('Fresh Ece', ece);
    expect(await names(s)).toEqual(expect.arrayContaining(['ECE tuition', 'Library fee']));
    expect(await names(s)).not.toContain('CSE tuition');
  });
});

describe('hostel and bus fees follow the student', () => {
  let hostelPlan = ''; let bus1 = ''; let bus2 = '';
  beforeAll(async () => {
    hostelPlan = await plan({ name: 'Hostel fee', feeType: 'hostel', appliesTo: 'hostel', amount: 30000 });
    bus1 = await plan({ name: 'Bus Route 1', feeType: 'transport', appliesTo: 'bus', busRoute: 'Route 1', amount: 12000 });
    bus2 = await plan({ name: 'Bus Route 2', feeType: 'transport', appliesTo: 'bus', busRoute: 'Route 2', amount: 15000 });
  });
  it('placing a student in a hostel room raises the hostel fee', async () => {
    const r = await inA((tx) => setStay(tx, A, ADMIN, s1, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
    expect(r).toMatchObject({ feesAdded: 1 });
    expect(await names(s1, 'due')).toContain('Hostel fee');
  });
  it('moving out waives an unpaid hostel fee, and moving back in reopens it', async () => {
    await inA((tx) => setStay(tx, A, ADMIN, s1, { residence: 'day_scholar' }));
    expect(await names(s1, 'waived')).toContain('Hostel fee');
    await inA((tx) => setStay(tx, A, ADMIN, s1, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
    expect(await names(s1, 'due')).toContain('Hostel fee');
  });
  it('never waives a fee that has been paid', async () => {
    await db.exec(`update fin.fee_ledger set amount_paid = 30000, status = 'paid' where student_id = '${s1}' and description = 'Hostel fee'`);
    await inA((tx) => setStay(tx, A, ADMIN, s1, { residence: 'day_scholar' }));
    expect(await names(s1, 'paid')).toContain('Hostel fee');
  });
  it('a bus rider is billed that route’s fee; changing route swaps it; own vehicle waives it', async () => {
    expect(await inA((tx) => setTravel(tx, A, ADMIN, s2, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Main Gate' }))).toMatchObject({ feesAdded: 1 });
    expect(await names(s2, 'due')).toContain('Bus Route 1');
    await inA((tx) => setTravel(tx, A, ADMIN, s2, { transport: 'college_bus', busRoute: 'Route 2', busStop: 'Main Gate' }));
    expect(await names(s2, 'waived')).toContain('Bus Route 1');
    expect(await names(s2, 'due')).toContain('Bus Route 2');
    await inA((tx) => setTravel(tx, A, ADMIN, s2, { transport: 'own_vehicle' }));
    expect(await names(s2, 'waived')).toEqual(expect.arrayContaining(['Bus Route 1', 'Bus Route 2']));
  });
  it('syncing again changes nothing', async () => {
    expect(await inA((tx) => syncStudentFees(tx, A, ADMIN, s2))).toEqual({ added: 0, waived: 0 });
    void hostelPlan; void bus1; void bus2;
  });
});

describe('review fixes: the right year, paused plans, and earlier-year plans', () => {
  it('bills a new student for the year they join, even if that year has not started', async () => {
    const y = new Date().getUTCFullYear();
    const next = await inA((tx) => createYear(tx, A, { label: `${y + 1}-${String((y + 2) % 100).padStart(2, '0')}`, startsOn: `${y + 1}-06-01`, endsOn: `${y + 2}-05-31` }));
    await inA((tx) => setSeats(tx, A, { programId: cse, academicYearId: next, seats: 5 }));
    await inA((tx) => createPlan(tx, A, { name: 'Next year tuition', feeType: 'tuition', academicYearId: next, programId: cse, amount: 60000, dueOn: '2099-01-01' }));
    const a = await inA((tx) => createApplication(tx, pii, A, ADMIN, { academicYearId: next, programId: cse, applicantName: 'Future Student', phone: String(phone++), score: 90 }));
    await inA((tx) => setStatus(tx, A, ADMIN, a.id, 'verified'));
    await inA((tx) => runAllotment(tx, A, ADMIN, cse, next));
    await inA((tx) => setStatus(tx, A, ADMIN, a.id, 'accepted'));
    const s = (await inA((tx) => enrol(tx, A, ADMIN, a.id))).studentId;
    expect(await names(s)).toContain('Next year tuition');
    expect(await names(s)).not.toContain('Library fee'); // that plan is for the year already running
    // and a plan for an earlier year does not bill someone who joined later
    const old = await plan({ name: 'Old year lab fee', feeType: 'lab', amount: 700 });
    await db.exec(`update fin.fee_plans set academic_year_id = '${Y}' where id = '${old}'`);
    await inA((tx) => applyPlan(tx, A, old));
    expect(await names(s)).not.toContain('Old year lab fee');
  });
  it('pausing a plan never waives anyone’s unpaid fee', async () => {
    const id = await plan({ name: 'Paused hostel', feeType: 'hostel', appliesTo: 'hostel', amount: 9000 });
    const student = await enrolled('Paused Student', cse);
    await inA((tx) => setStay(tx, A, ADMIN, student, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
    expect(await names(student, 'due')).toContain('Paused hostel');
    await inA((tx) => setPlanActive(tx, id, false));
    await inA((tx) => setTravel(tx, A, ADMIN, student, { transport: 'own_vehicle' })); // an unrelated edit triggers a sync
    expect(await names(student, 'due')).toContain('Paused hostel');
  });
});

describe('security fixes: campus changes only touch their own kind of fee, and say so', () => {
  it('a hostel change leaves bus fees alone, and a manual waiver is never reopened by it', async () => {
    const student = await enrolled('Scoped Student', cse);
    await plan({ name: 'Scoped hostel', feeType: 'hostel', appliesTo: 'hostel', amount: 1000 });
    await plan({ name: 'Scoped bus', feeType: 'transport', appliesTo: 'bus', busRoute: 'Route 1', amount: 500 });
    await inA((tx) => setTravel(tx, A, ADMIN, student, { transport: 'college_bus', busRoute: 'Route 1', busStop: 'Main Gate' }));
    await inA((tx) => setStay(tx, A, ADMIN, student, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
    // finance grants a concession by hand
    await db.exec(`update fin.fee_ledger set status = 'waived' where student_id = '${student}' and description = 'Scoped bus'`);
    await inA((tx) => setStay(tx, A, ADMIN, student, { residence: 'day_scholar' })); // a hostel change
    expect(await names(student, 'waived')).toEqual(expect.arrayContaining(['Scoped bus', 'Scoped hostel']));
    await inA((tx) => setStay(tx, A, ADMIN, student, { residence: 'hostel', hostelBlock: 'Block M', roomNo: '101' }));
    expect(await names(student, 'due')).toContain('Scoped hostel'); // the system's own waiver is reopened
    expect(await names(student, 'waived')).toContain('Scoped bus'); // the manual concession is not
    const log = (await db.query<{ data: { added: number; waived: number; raised: string[] } }>(`select data from platform.audit_log where action = 'fees.campus_sync' and entity_id = '${student}' order by id desc limit 1`)).rows[0]!;
    expect(log.data).toMatchObject({ waived: 0 });
    expect(log.data.raised).toContain('Scoped hostel');
    expect(log.data.raised).not.toContain('Scoped bus');
  });
});
