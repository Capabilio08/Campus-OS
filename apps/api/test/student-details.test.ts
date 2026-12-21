import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear } from '../src/modules/academics/service';
import { grantStudentLogin } from '../src/modules/students/portal';
import { updateStudentDetails } from '../src/modules/students/details';
import { getStudent, listStudents } from '../src/modules/students/service';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
let db: PGlite; let A = ''; let s1 = ''; let s2 = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const profile = (id: string) => inA((tx) => getStudent(tx, pii, id)).then((p) => p!);

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  const y = await inA((tx) => createYear(tx, A, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' }));
  const p = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'CSE', durationYears: 4 }));
  const mk = async (no: string, name: string, email: string) => (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,email,phone_enc,phone_bidx,program_id,academic_year_id) values ('${A}','${no}','${name}','${email}','${pii.encrypt('9876500001')}','${pii.blindIndex('9876500001')}','${p}','${y}') returning id`)).id;
  s1 = await mk('S1', 'Asha Redy', 'asha@x.in'); s2 = await mk('S2', 'Bala Kumar', 'bala@x.in');
  await db.exec(`insert into sis.guardians(college_id,student_id,name,relation,phone_enc) values ('${A}','${s1}','Ravi Redy','father','${pii.encrypt('9000000001')}')`);
});

describe('correcting a student’s details', () => {
  it('fixes a name, contact details, date of birth and gender', async () => {
    await inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s1, { fullName: ' Asha Reddy ', phone: '98765 00099', email: 'ASHA.R@x.in', dob: '2007-03-04', gender: 'female' }));
    expect(await profile(s1)).toMatchObject({ full_name: 'Asha Reddy', student_phone: '9876500099', email: 'asha.r@x.in', dob: '2007-03-04', gender: 'female' });
    expect((await inA((tx) => listStudents(tx, pii, { q: '9876500099' }))).rows.map((r) => r.full_name)).toEqual(['Asha Reddy']); // searchable by the new number
  });
  it('updates the parents, creating a record when there was none', async () => {
    await inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s1, { fatherName: 'Ravi Reddy', motherName: 'Sita Reddy', parentPhone: '90000 00002' }));
    expect(await profile(s1)).toMatchObject({ father_name: 'Ravi Reddy', mother_name: 'Sita Reddy', parent_phone: '9000000002' });
  });
  it('leaves untouched whatever is not sent', async () => {
    await inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s1, { fullName: 'Asha R Reddy' }));
    expect(await profile(s1)).toMatchObject({ full_name: 'Asha R Reddy', student_phone: '9876500099', mother_name: 'Sita Reddy' });
  });
  it('records the change in the student’s history', async () => {
    const notes = (await db.query<{ note: string }>(`select note from sis.student_events where student_id='${s1}' and kind='details' order by id`)).rows.map((r) => r.note);
    expect(notes.length).toBe(3);
    expect(notes[0]).toMatch(/name.*phone.*email/i);
  });
  it('refuses a bad phone, a bad email, and an email that belongs to another student', async () => {
    await expect(inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s1, { phone: 'abc' }))).rejects.toThrow(/10-digit|phone/i);
    await expect(inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s1, { email: 'not-an-email' }))).rejects.toThrow();
    await expect(inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s1, { email: 'bala@x.in' }))).rejects.toThrow(/already/i);
    await expect(inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, '00000000-0000-4000-8000-000000000999', { fullName: 'Nobody' }))).rejects.toThrow(/not found/i);
  });
  it('will not change the email of a student who already has a login, since that is how they sign in', async () => {
    await inA((tx) => grantStudentLogin(tx, s2));
    await expect(inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s2, { email: 'new@x.in' }))).rejects.toThrow(/login/i);
    await inA((tx) => updateStudentDetails(tx, pii, A, ADMIN, s2, { fullName: 'Bala K Kumar' })); // other details are fine
  });
});
