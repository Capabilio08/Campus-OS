import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { searchMembers } from '../src/platform/members';
import { createRole, deleteRole, renameRole, roleMatrix, setRolePermission, slugOf } from '../src/modules/ops/roles';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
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
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const uid = (n: number) => `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
  await db.exec(`insert into acad.departments(college_id,code,name) values ('${A}','CSE','Computer Science')`);
  // 120 faculty with staff records, 3 librarians
  for (let i = 1; i <= 123; i++) {
    const faculty = i <= 120;
    await db.exec(`
      insert into platform.users(id,email,full_name) values ('${uid(i)}','p${i}@x.in','${faculty ? 'Faculty' : 'Librarian'} ${String(i).padStart(3, '0')}');
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${uid(i)}',id from platform.roles where college_id='${A}' and code='${faculty ? 'faculty' : 'librarian'}';
      ${faculty ? `insert into hr.staff(college_id,user_id,employee_no,kind,department_id,designation) select '${A}','${uid(i)}','T${String(i).padStart(4, '0')}','teaching',id,'Assistant Professor' from acad.departments;` : ''}`);
  }
});

describe('finding people by role', () => {
  it('shows only the people in the chosen role, a page at a time', async () => {
    const p1 = await inA((tx) => searchMembers(tx, { role: 'faculty', page: 1 }));
    expect(p1.total).toBe(120); expect(p1.rows).toHaveLength(48); expect(p1.pageSize).toBe(48);
    expect(p1.rows.every((r) => r.role_code === 'faculty')).toBe(true);
    expect(p1.rows[0]).toMatchObject({ full_name: 'Faculty 001', role_name: 'Faculty', employee_no: 'T0001', designation: 'Assistant Professor', department: 'Computer Science' });
    expect((await inA((tx) => searchMembers(tx, { role: 'faculty', page: 3 }))).rows).toHaveLength(24);
  });
  it('searches inside a role by name, email or employee number', async () => {
    const by = (q: string) => inA((tx) => searchMembers(tx, { role: 'faculty', q })).then((r) => r.rows.map((x) => x.full_name));
    expect(await by('Faculty 042')).toEqual(['Faculty 042']);
    expect(await by('p77@')).toEqual(['Faculty 077']);
    expect(await by('T0099')).toEqual(['Faculty 099']);
    expect(await by('Librarian')).toEqual([]); // a librarian is not in the faculty role
    expect((await inA((tx) => searchMembers(tx, { q: 'Librarian' }))).total).toBe(3);
  });
  it('finds people by mobile number, too', async () => {
    await db.exec(`update platform.users set phone = '98480 12345' where id = '${uid(5)}'`);
    expect((await inA((tx) => searchMembers(tx, { q: '98480' }))).rows.map((r) => r.full_name)).toEqual(['Faculty 005']);
    expect((await inA((tx) => searchMembers(tx, { q: '984 80 123' }))).total).toBe(1);
  });
  it('ignores a malformed role and keeps colleges apart', async () => {
    expect((await inA((tx) => searchMembers(tx, { role: "x'; drop table platform.users;--" }))).total).toBe(124);
    expect((await inB((tx) => searchMembers(tx, {}))).total).toBe(1);
  });
});

describe('roles the college adds', () => {
  it('makes a code from the name', () => { expect(slugOf('Hostel Warden')).toBe('hostel_warden'); expect(slugOf('  Exam-Cell  Head 2 ')).toBe('exam_cell_head'); });
  it('creates a role, optionally copying another role’s permissions', async () => {
    const code = await inA((tx) => createRole(tx, A, { name: 'Night Warden', copyFrom: 'librarian' }));
    expect(code).toBe('night_warden');
    const m = await inA(roleMatrix); const warden = m.roles.find((r) => r.code === 'night_warden')!; const lib = m.roles.find((r) => r.code === 'librarian')!;
    expect(warden).toMatchObject({ name: 'Night Warden', custom: true, members: 0 }); expect(warden.permissions).toEqual(lib.permissions); expect(warden.permissions.length).toBeGreaterThan(0);
    expect(m.roles.find((r) => r.code === 'faculty')!.custom).toBe(false);
    await inA((tx) => setRolePermission(tx, A, 'night_warden', { permission: 'hostel.read', granted: true }));
    expect((await inA(roleMatrix)).roles.find((r) => r.code === 'night_warden')!.permissions).toContain('hostel.read');
  });
  it('can start empty, and refuses duplicates and nonsense', async () => {
    expect(await inA((tx) => createRole(tx, A, { name: 'Visiting Faculty' }))).toBe('visiting_faculty');
    expect((await inA(roleMatrix)).roles.find((r) => r.code === 'visiting_faculty')!.permissions).toEqual([]);
    await expect(inA((tx) => createRole(tx, A, { name: 'visiting faculty' }))).rejects.toThrow(/already exists/);
    await expect(inA((tx) => createRole(tx, A, { name: 'Faculty' }))).rejects.toThrow(/already exists/);
    await expect(inA((tx) => createRole(tx, A, { name: '123' }))).rejects.toThrow(/letters/);
    await expect(inA((tx) => createRole(tx, A, { name: 'Ghost', copyFrom: 'nobody' }))).rejects.toThrow(/not found/);
    expect((await inB(roleMatrix)).roles.some((r) => r.code === 'night_warden')).toBe(false); // roles belong to one college
  });
  it('renames and deletes only the roles the college made, and only when nobody holds them', async () => {
    await inA((tx) => renameRole(tx, 'night_warden', { name: 'Warden' }));
    expect((await inA(roleMatrix)).roles.find((r) => r.code === 'night_warden')!.name).toBe('Warden');
    await expect(inA((tx) => renameRole(tx, 'faculty', { name: 'Teachers' }))).rejects.toThrow(/Built-in/);
    await expect(inA((tx) => deleteRole(tx, 'faculty'))).rejects.toThrow(/Built-in/);
    await db.exec(`insert into platform.memberships(college_id,user_id,role_id) select '${A}','${uid(1)}',id from platform.roles where code='night_warden'`);
    await expect(inA((tx) => deleteRole(tx, 'night_warden'))).rejects.toThrow(/1 person has this role/);
    await db.exec(`delete from platform.memberships where role_id in (select id from platform.roles where code='night_warden')`);
    await inA((tx) => deleteRole(tx, 'night_warden'));
    expect((await inA(roleMatrix)).roles.some((r) => r.code === 'night_warden')).toBe(false);
    await expect(inA((tx) => deleteRole(tx, 'night_warden'))).rejects.toThrow(/not found/);
  });
});
