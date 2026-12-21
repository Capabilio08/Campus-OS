import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { editCourse, editDegree, editDepartment, editProgram, editYear } from '../src/modules/academics/edit';
import { addBook, deleteBook, editBook, listBooks } from '../src/modules/ops/library';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
let db: PGlite; let A = ''; let student = ''; let book = ''; let other = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  await db.exec(`
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.departments(college_id,code,name) values ('${A}','CSE','Computer Science'),('${A}','ECE','Electronics');
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees;
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2026-27','2026-06-01','2027-05-31');
    insert into acad.courses(college_id,code,title,credits) values ('${A}','CS101','Programing',3);`);
  student = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) select '${A}','S1','S',p.id,y.id from acad.programs p, acad.academic_years y returning id`)).id;
  book = await inA((tx) => addBook(tx, A, { isbn: '9780000001', title: 'Algoritms', author: 'Cormen', copies: 3 }));
  other = await inA((tx) => addBook(tx, A, { isbn: '9780000002', title: 'Networks', author: 'Tanenbaum', copies: 1 }));
});

describe('library books', () => {
  it('corrects a title, author, category, shelf and number of copies', async () => {
    await inA((tx) => editBook(tx, book, { title: 'Algorithms', author: 'T. Cormen', category: 'CS', shelf: 'A-2', copies: 5 }));
    expect((await inA((tx) => listBooks(tx, {}))).rows.find((b) => b.id === book)).toMatchObject({ title: 'Algorithms', author: 'T. Cormen', category: 'CS', copies: 5 });
  });
  it('will not reduce copies below the ones lent out, or reuse another book’s ISBN', async () => {
    await db.exec(`insert into library.issues(college_id,book_id,student_id,due_on) values ('${A}','${book}','${student}',current_date + 7),('${A}','${book}','${student}',current_date + 7)`);
    await expect(inA((tx) => editBook(tx, book, { copies: 1 }))).rejects.toThrow(/lent|out|issued/i);
    await inA((tx) => editBook(tx, book, { copies: 2 }));
    await expect(inA((tx) => editBook(tx, book, { isbn: '9780000002' }))).rejects.toThrow(/already/i);
  });
  it('removes a book that was never lent, but keeps one with a lending history', async () => {
    await expect(inA((tx) => deleteBook(tx, book))).rejects.toThrow(/history|lent|issued/i);
    await inA((tx) => deleteBook(tx, other));
    expect((await inA((tx) => listBooks(tx, {}))).rows.map((b) => b.id)).toEqual([book]);
  });
});

describe('academic records', () => {
  it('corrects a course title, credits and type, but not its code', async () => {
    const id = (await one<{ id: string }>(`select id from acad.courses where code='CS101'`)).id;
    await inA((tx) => editCourse(tx, id, { title: 'Programming in C', credits: 4, courseType: 'lab' }));
    expect(await one(`select title, credits::float8 credits, course_type, code from acad.courses where id='${id}'`)).toEqual({ title: 'Programming in C', credits: 4, course_type: 'lab', code: 'CS101' });
    await expect(inA((tx) => editCourse(tx, id, { credits: 0 }))).rejects.toThrow();
  });
  it('renames a program and its stream, and moves it to a department', async () => {
    const id = (await one<{ id: string }>(`select id from acad.programs where code='BCSE'`)).id; const ece = (await one<{ id: string }>(`select id from acad.departments where code='ECE'`)).id;
    await inA((tx) => editProgram(tx, id, { name: 'B.Tech Computer Science', stream: 'Computer Science', departmentId: ece }));
    expect(await one(`select name, stream, department_id = '${ece}' as moved from acad.programs where id='${id}'`)).toEqual({ name: 'B.Tech Computer Science', stream: 'Computer Science', moved: true });
  });
  it('renames a department and a degree', async () => {
    const dep = (await one<{ id: string }>(`select id from acad.departments where code='CSE'`)).id; const deg = (await one<{ id: string }>(`select id from acad.degrees`)).id;
    await inA((tx) => editDepartment(tx, dep, { name: 'Computer Science and Engineering' }));
    await inA((tx) => editDegree(tx, deg, { name: 'Bachelor of Technology' }));
    expect((await one<{ name: string }>(`select name from acad.departments where id='${dep}'`)).name).toBe('Computer Science and Engineering');
    expect((await one<{ name: string }>(`select name from acad.degrees where id='${deg}'`)).name).toBe('Bachelor of Technology');
    // programs named "<degree> <stream>" follow the degree's new name
    expect((await one<{ name: string }>(`select name from acad.programs where code='BCSE'`)).name).toBe('Bachelor of Technology Computer Science');
  });
  it('changes the dates of an academic year, which must still make sense', async () => {
    const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
    await inA((tx) => editYear(tx, y, { startsOn: '2026-07-01', endsOn: '2027-06-30' }));
    expect(await one(`select starts_on::text s, ends_on::text e, label from acad.academic_years where id='${y}'`)).toEqual({ s: '2026-07-01', e: '2027-06-30', label: '2026-27' });
    await expect(inA((tx) => editYear(tx, y, { startsOn: '2027-01-01', endsOn: '2026-01-01' }))).rejects.toThrow(/after|before|end/i);
  });
  it('says so when the record does not exist', async () => {
    await expect(inA((tx) => editCourse(tx, '00000000-0000-4000-8000-000000000999', { title: 'Ghost' }))).rejects.toThrow(/not found/i);
  });
});
