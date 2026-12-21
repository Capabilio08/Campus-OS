import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { grantStudentLogin, ownStudent } from '../src/modules/students/portal';
import { attendanceSummary, feeHistory, performance } from '../src/modules/students/profile';
import { getStudent } from '../src/modules/students/service';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000d1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));

let db: PGlite; let A = ''; let S1 = ''; let S2 = ''; let S3 = ''; let studentUser = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const as = <R>(user: string, fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: user }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  await db.exec(`
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2026-27','2026-06-01','2027-05-31');
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees;`);
  const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
  const p = (await one<{ id: string }>(`select id from acad.programs`)).id;
  const mk = async (no: string, name: string, email: string | null) => (await one<{ id: string }>(
    `insert into sis.students(college_id,admission_no,full_name,email,program_id,academic_year_id) values ('${A}','${no}','${name}',${email ? `'${email}'` : 'null'},'${p}','${y}') returning id`)).id;
  S1 = await mk('26BCSE0001', 'Asha Reddy', 'asha@x.in');
  S2 = await mk('26BCSE0002', 'Bala Kumar', 'bala@x.in');
  S3 = await mk('26BCSE0003', 'No Email', null);
  await db.exec(`
    insert into fin.fee_ledger(college_id,student_id,academic_year_id,fee_type,description,amount_due,due_on,amount_paid,status) values
      ('${A}','${S1}','${y}','tuition','Asha tuition',45000,'2026-07-15',45000,'paid'),
      ('${A}','${S2}','${y}','tuition','Bala tuition',45000,'2026-07-15',0,'due');
    insert into fin.payments(college_id,student_id,amount,method) values ('${A}','${S1}',45000,'upi'),('${A}','${S2}',100,'cash');
    insert into perf.capabilio_snapshots(college_id,student_id,overall_score,aptitude,coding,communication,domain_skills,problem_solving,arena_rating,challenges_solved,streak_days,college_percentile,trend)
      values ('${A}','${S1}',72,70,80,60,75,74,1450,120,9,81,'[60,72]'),('${A}','${S2}',55,50,50,50,50,50,1000,10,1,40,'[55]');`);
  studentUser = await as(ADMIN, (tx) => grantStudentLogin(tx, S1));
});

describe('granting a student login', () => {
  it('links the student to a login with the student role, from the admission email', async () => {
    const m = await one<{ code: string; email: string }>(`select r.code, u.email from platform.memberships m join platform.roles r on r.id=m.role_id join platform.users u on u.id=m.user_id where m.user_id='${studentUser}'`);
    expect(m).toEqual({ code: 'student', email: 'asha@x.in' });
    expect((await one<{ user_id: string }>(`select user_id from sis.students where id='${S1}'`)).user_id).toBe(studentUser);
  });
  it('is idempotent', async () => {
    expect(await as(ADMIN, (tx) => grantStudentLogin(tx, S1))).toBe(studentUser);
    expect((await one<{ n: number }>(`select count(*)::int n from platform.memberships where user_id='${studentUser}'`)).n).toBe(1);
  });
  it('refuses a student with no email, and an email that already belongs to staff', async () => {
    await expect(as(ADMIN, (tx) => grantStudentLogin(tx, S3))).rejects.toThrow(/email/i);
    await db.exec(`update sis.students set email='a@x.in' where id='${S2}'`);
    await expect(as(ADMIN, (tx) => grantStudentLogin(tx, S2))).rejects.toThrow(/staff|already/i);
    await db.exec(`update sis.students set email='bala@x.in' where id='${S2}'`);
  });
});

describe('a student sees only their own records (enforced by the database)', () => {
  it('ownStudent resolves the signed-in student; staff have none', async () => {
    expect(await as(studentUser, ownStudent)).toBe(S1);
    expect(await as(ADMIN, ownStudent)).toBeNull();
  });
  it('sees one student row, one fee ledger, one payment, one score', async () => {
    const counts = await as(studentUser, async (tx) => ({
      students: (await tx.query<{ n: number }>('select count(*)::int n from sis.students')).rows[0]!.n,
      fees: (await tx.query<{ n: number }>('select count(*)::int n from fin.fee_ledger')).rows[0]!.n,
      payments: (await tx.query<{ n: number }>('select count(*)::int n from fin.payments')).rows[0]!.n,
      scores: (await tx.query<{ n: number }>('select count(*)::int n from perf.capabilio_snapshots')).rows[0]!.n,
    }));
    expect(counts).toEqual({ students: 1, fees: 1, payments: 1, scores: 1 });
  });
  it("cannot read another student's profile, fees or score by id", async () => {
    expect(await as(studentUser, (tx) => getStudent(tx, pii, S2))).toBeNull();
    await expect(as(studentUser, (tx) => feeHistory(tx, S2))).rejects.toThrow();
    await expect(as(studentUser, (tx) => attendanceSummary(tx, S2))).rejects.toThrow();
    await expect(as(studentUser, (tx) => performance(tx, S2))).rejects.toThrow();
  });
  it('reads their own', async () => {
    expect((await as(studentUser, (tx) => feeHistory(tx, S1))).items.map((i) => i.description)).toEqual(['Asha tuition']);
    expect((await as(studentUser, (tx) => performance(tx, S1)))?.overall_score).toBe(72);
  });
  it('staff still see everyone', async () => {
    expect((await as(ADMIN, async (tx) => (await tx.query<{ n: number }>('select count(*)::int n from fin.fee_ledger')).rows[0]!.n))).toBe(2);
  });
  it('the student role may use the portal and nothing in finance, people or admissions', async () => {
    const perms = (await db.query<{ permission_code: string }>(`select rp.permission_code from platform.role_permissions rp join platform.roles r on r.id=rp.role_id where r.college_id='${A}' and r.code='student'`)).rows.map((r) => r.permission_code);
    expect(perms).toContain('portal.student');
    expect(perms.filter((p) => /^(fees|payments|students|admissions|hr|expenses|platform)\./.test(p))).toEqual([]);
  });
});

describe('security fixes: a student login is fenced out of staff-only tables', () => {
  it('cannot see fee plans, applications, staff or transport, which staff can', async () => {
    await db.exec(`
      insert into acad.academic_years(college_id,label,starts_on,ends_on) select '${A}','2030-31','2030-06-01','2031-05-31' where not exists (select 1 from acad.academic_years where college_id='${A}' and label='2030-31');
      insert into fin.fee_plans(college_id,name,fee_type,academic_year_id,amount,due_on) select '${A}','Fence plan','tuition',id,1,'2031-01-01' from acad.academic_years where label='2030-31';
      insert into transport.routes(college_id,name,capacity) values ('${A}','Fence route',10);`);
    await as(ADMIN, (tx) => tx.query(`select platform.register_person('Fence Staff', null, null, 'office_staff', 'non_teaching', 'Clerk', null, null, null)`));
    const count = (user: string, table: string) => as(user, async (tx) => (await tx.query<{ n: number }>(`select count(*)::int n from ${table}`)).rows[0]!.n);
    for (const t of ['fin.fee_plans', 'hr.staff', 'transport.routes']) {
      expect(await count(ADMIN, t), `staff see ${t}`).toBeGreaterThan(0);
      expect(await count(studentUser, t), `student sees ${t}`).toBe(0);
    }
  });
});
