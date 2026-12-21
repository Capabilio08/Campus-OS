import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear } from '../src/modules/academics/service';
import { createDepartment } from '../src/modules/academics/catalog';
import { listStaff, staffInsights } from '../src/modules/hr/service';
import { listStudents } from '../src/modules/students/service';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
let db: PGlite; let A = ''; let B = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const inB = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: B, userId: OTHER }, fn);

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-a'`)).rows[0]!.id;
  B = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-b'`)).rows[0]!.id;
  const dept = await inA((tx) => createDepartment(tx, A, { code: 'CSE', name: 'Computer Science' }));
  const year = await inA((tx) => createYear(tx, A, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' }));
  const prog = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech CSE', durationYears: 4 }));
  // 120 staff (90 teaching in CSE, 30 non-teaching with no department) and 120 students
  await db.exec(`
    insert into platform.users(id, email, full_name)
      select gen_random_uuid(), 'staff' || g || '@capabilio.test', 'Staff Member ' || lpad(g::text, 3, '0') from generate_series(1,120) g;
    insert into hr.staff(college_id, user_id, employee_no, kind, department_id, designation)
      select '${A}', u.id, 'E' || lpad(row_number() over (order by u.email)::text, 4, '0'),
             case when row_number() over (order by u.email) <= 90 then 'teaching' else 'non_teaching' end,
             case when row_number() over (order by u.email) <= 90 then '${dept}'::uuid else null end,
             case when row_number() over (order by u.email) <= 90 then 'Assistant Professor' else 'Clerk' end
        from platform.users u where u.email like 'staff%@capabilio.test';
    insert into sis.students(college_id, admission_no, full_name, program_id, academic_year_id)
      select '${A}', '26CSE' || lpad(g::text, 4, '0'), 'Student ' || lpad(g::text, 3, '0'), '${prog}', '${year}' from generate_series(1,120) g;`);
});

describe('staff directory', () => {
  it('pages through staff 50 at a time and reports the total', async () => {
    const p1 = await inA((tx) => listStaff(tx, { page: 1 })); const p3 = await inA((tx) => listStaff(tx, { page: 3 }));
    expect(p1).toMatchObject({ total: 120, page: 1, pageSize: 50 }); expect(p1.rows).toHaveLength(50); expect(p3.rows).toHaveLength(20);
    expect(p1.rows[0]!.employee_no).toBe('E0001');
  });
  it('filters by kind and searches', async () => {
    expect((await inA((tx) => listStaff(tx, { kind: 'non_teaching' }))).total).toBe(30);
    expect((await inA((tx) => listStaff(tx, { q: 'member 007' }))).rows.map((r) => r.full_name)).toEqual(['Staff Member 007']);
  });
  it('summarises by department and designation', async () => {
    const i = await inA(staffInsights);
    expect(i).toMatchObject({ total: 120, teaching: 90, nonTeaching: 30, onLeave: 0 });
    expect(i.byDepartment).toEqual([{ department: 'Administration', teaching: 0, nonTeaching: 30 }, { department: 'CSE', teaching: 90, nonTeaching: 0 }]);
  });
  it('another college sees no staff', async () => {
    expect((await inB((tx) => listStaff(tx))).total).toBe(0);
  });
  it('the database refuses duplicate employee numbers within a college', async () => {
    await expect(db.exec(`insert into hr.staff(college_id,user_id,employee_no,kind,designation) select '${A}', id, 'E0001', 'teaching', 'Clerk' from platform.users where email='o@x.in'`)).rejects.toThrow(/duplicate|unique/);
  });
});

describe('student pagination', () => {
  it('pages 50 at a time with a total', async () => {
    const p1 = await inA((tx) => listStudents(tx, pii, { page: 1 })); const p3 = await inA((tx) => listStudents(tx, pii, { page: 3 }));
    expect(p1).toMatchObject({ total: 120, page: 1, pageSize: 50 }); expect(p1.rows).toHaveLength(50); expect(p3.rows).toHaveLength(20);
    expect(p3.rows.at(-1)!.admission_no).toBe('26CSE0120');
  });
  it('keeps the total correct under a search, and treats page 0 or junk as page 1', async () => {
    const r = await inA((tx) => listStudents(tx, pii, { q: 'Student 01', page: 0 }));
    expect(r.page).toBe(1); expect(r.total).toBe(10); // Student 010..019
    for (const junk of [Number('abc'), Infinity, -5, 1e12]) {
      const p = (await inA((tx) => listStudents(tx, pii, { page: junk }))).page;
      expect(p).toBeGreaterThanOrEqual(1); expect(p).toBeLessThanOrEqual(100_000);
    }
    expect((await inA((tx) => listStaff(tx, { page: Number('abc') }))).page).toBe(1);
  });
});
