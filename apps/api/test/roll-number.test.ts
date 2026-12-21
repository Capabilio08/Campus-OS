import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear, setSeats } from '../src/modules/academics/service';
import { createApplication, enrol, runAllotment, setStatus, type ApplicationInput } from '../src/modules/admissions/service';
import { searchPeople } from '../src/modules/students/profile';
import { setRollNo } from '../src/modules/students/roll';
import { getStudent, listStudents } from '../src/modules/students/service';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const T = '00000000-0000-0000-0000-0000000000f1';
const A = '00000000-0000-0000-0000-0000000000a1';
const U = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));

let db: PGlite; let yearId = ''; let progId = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: U }, fn);

let phone = 9100000000;
/** Applies, verifies, allots, accepts and enrols one student, returning the student id. */
async function enrolled(over: Partial<ApplicationInput> & { name: string }): Promise<string> {
  const { name, ...rest } = over;
  const a = await inA((tx) => createApplication(tx, pii, A, U, { academicYearId: yearId, programId: progId, applicantName: name, phone: String(phone++), score: 80, ...rest }));
  await inA((tx) => setStatus(tx, A, U, a.id, 'verified'));
  await inA((tx) => runAllotment(tx, A, U, progId, yearId));
  await inA((tx) => setStatus(tx, A, U, a.id, 'accepted'));
  return (await inA((tx) => enrol(tx, A, U, a.id))).studentId;
}

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.tenants(id,name) values ('${T}','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','${T}','col-a','A');
    insert into platform.users(id,email,full_name) values ('${U}','u@x.in','Registrar One');`);
  yearId = await inA((tx) => createYear(tx, A, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' }));
  progId = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech Computer Science', durationYears: 4 }));
  await inA((tx) => setSeats(tx, A, { programId: progId, academicYearId: yearId, seats: 10 }));
});

describe('roll number at admission', () => {
  it('is optional on the application and carried onto the student when given', async () => {
    const withRoll = await enrolled({ name: 'Has Roll', rollNo: '26K91A0501' });
    const without = await enrolled({ name: 'No Roll Yet' });
    expect((await inA((tx) => getStudent(tx, pii, withRoll)))?.roll_no).toBe('26K91A0501');
    expect((await inA((tx) => getStudent(tx, pii, without)))?.roll_no).toBeNull();
  });
});

describe('setting the roll number after joining', () => {
  it('updates the one record every screen reads: profile, list, search', async () => {
    const id = await enrolled({ name: 'Later Roll' });
    await inA((tx) => setRollNo(tx, A, U, id, { rollNo: ' 26k91a0502 ' }));
    expect((await inA((tx) => getStudent(tx, pii, id)))?.roll_no).toBe('26K91A0502');
    expect((await inA((tx) => listStudents(tx, pii, { q: '26k91a0502' }))).rows.map((r) => r.full_name)).toEqual(['Later Roll']);
    const found = (await inA((tx) => searchPeople(tx, pii, '91A0502', { students: true, staff: false }))).students;
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ full_name: 'Later Roll', roll_no: '26K91A0502' });
  });
  it('records who changed it, from what, in the student history', async () => {
    const id = await enrolled({ name: 'Changed Roll' });
    await inA((tx) => setRollNo(tx, A, U, id, { rollNo: 'R-100' }));
    await inA((tx) => setRollNo(tx, A, U, id, { rollNo: 'R-101' }));
    const ev = (await db.query<{ note: string }>(`select note from sis.student_events where student_id='${id}' and kind='roll_no' order by id`)).rows.map((r) => r.note);
    expect(ev).toEqual(['Roll number set to R-100', 'Roll number changed from R-100 to R-101']);
  });
  it('can be cleared, and setting the same value changes nothing', async () => {
    const id = await enrolled({ name: 'Cleared Roll' });
    await inA((tx) => setRollNo(tx, A, U, id, { rollNo: 'R-200' }));
    await inA((tx) => setRollNo(tx, A, U, id, { rollNo: 'R-200' }));
    expect((await db.query(`select 1 from sis.student_events where student_id='${id}' and kind='roll_no'`)).rows).toHaveLength(1);
    await inA((tx) => setRollNo(tx, A, U, id, { rollNo: '' }));
    expect((await inA((tx) => getStudent(tx, pii, id)))?.roll_no).toBeNull();
  });
  it('refuses a roll number already used in the college, whatever the letter case', async () => {
    const a = await enrolled({ name: 'First Holder', rollNo: 'DUP-1' });
    const b = await enrolled({ name: 'Second Student' });
    await expect(inA((tx) => setRollNo(tx, A, U, b, { rollNo: 'dup-1' }))).rejects.toThrow(/already (used|belongs)/i);
    expect((await inA((tx) => getStudent(tx, pii, b)))?.roll_no).toBeNull();
    expect((await inA((tx) => getStudent(tx, pii, a)))?.roll_no).toBe('DUP-1');
  });
  it('rejects an over-long value and an unknown student', async () => {
    const id = await enrolled({ name: 'Long Roll' });
    await expect(inA((tx) => setRollNo(tx, A, U, id, { rollNo: 'X'.repeat(31) }))).rejects.toThrow();
    await expect(inA((tx) => setRollNo(tx, A, U, '00000000-0000-4000-8000-000000000999', { rollNo: 'R-1' }))).rejects.toThrow(/not found/i);
  });
});

describe('who may set it', () => {
  it('admin and office roles hold students.roll_no; teachers and students do not', async () => {
    await db.exec(`select platform.bootstrap_college('T2','col-b','College B','${U}','u@x.in','Registrar One');`);
    const rows = (await db.query<{ code: string }>(
      `select distinct r.code from platform.role_permissions rp join platform.roles r on r.id = rp.role_id where rp.permission_code = 'students.roll_no' order by 1`)).rows.map((r) => r.code);
    expect(rows).toEqual(['clerk', 'office_staff', 'principal_admin', 'registrar']);
  });
});
