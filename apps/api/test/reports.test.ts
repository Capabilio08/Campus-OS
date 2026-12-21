import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { userPermissions } from '../src/modules/insights/service';
import { calendar, createFiling, filingDetail, listFilings, moveFiling, saveEntries } from '../src/modules/reports/service';
import { dueDate, periodFor, periodRange, templateOf, TEMPLATES } from '../src/modules/reports/templates';
import type { TableValue } from '../src/modules/reports/sources';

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

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin One');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
  await db.exec(`
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2025-26','2025-04-01','2026-03-31');
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees where code='BTECH';
    insert into library.books(college_id,isbn,title,author,category,copies) values ('${A}','9780000000001','Algorithms','CLRS','CS',4),('${A}','9780000000002','Networks','Tanenbaum','CS',2);`);
  const prog = (await one<{ id: string }>(`select id from acad.programs where code='BCSE'`)).id;
  const y = (await one<{ id: string }>(`select id from acad.academic_years where label='2025-26'`)).id;
  await db.exec(`
    insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id,gender) values
      ('${A}','25BCSE0001','Asha','${prog}','${y}','female'),('${A}','25BCSE0002','Bala','${prog}','${y}','male'),('${A}','25BCSE0003','Chitra','${prog}','${y}','female');
    insert into exam.semester_results(college_id,student_id,semester,academic_year_id,sgpa,credits_registered,credits_earned,result)
      select '${A}',id,1,'${y}',7,20,20,case when admission_no = '25BCSE0003' then 'fail' else 'pass' end from sis.students;`);
});

describe('report formats', () => {
  it('knows the Indian academic year', () => {
    expect(periodFor(new Date('2026-12-19'))).toBe('2026-27');
    expect(periodFor(new Date('2027-02-01'))).toBe('2026-27');
    expect(periodRange('2025-26')).toEqual({ start: '2025-04-01', end: '2026-03-31' });
    expect(dueDate(templateOf('ku-annual-report')!, '2025-26')).toBe('2026-12-31');
  });
  it('gives every field a unique key within its format', () => {
    for (const t of TEMPLATES) { const keys = t.sections.flatMap((s) => s.fields.map((f) => f.key)); expect(new Set(keys).size, t.code).toBe(keys.length); }
  });
});

describe('a filing from start to finish', () => {
  let id = '';
  it('fills in what CapOS already knows', async () => {
    id = await inA((tx) => createFiling(tx, A, ADMIN, { templateCode: 'ku-annual-report', period: '2025-26' }));
    expect(await inA((tx) => createFiling(tx, A, ADMIN, { templateCode: 'ku-annual-report', period: '2025-26' }))).toBe(id); // one filing per format and year
    const d = await inA((tx) => filingDetail(tx, A, id));
    expect(d.auto['library.copies']).toBe(6); expect(d.auto['library.titles']).toBe(2);
    const gender = d.auto['students.by_program'] as TableValue; expect(gender.rows[0]).toMatchObject({ male: 1, female: 2, total: 3 });
    const results = d.auto['results.by_program'] as TableValue; expect(results.rows[0]).toMatchObject({ appeared: 3, passed: 2, failed: 1, percent: 66.7 });
    expect(d.dueOn).toBe('2026-12-31'); expect(d.progress.filled).toBe(0);
  });
  it('will not go for review until every typed field has an answer', async () => {
    await expect(inA(async (tx) => moveFiling(tx, A, ADMIN, await userPermissions(tx, ADMIN), id, { action: 'send' }))).rejects.toThrow(/still need an answer/);
  });
  it('saves only the fields that belong to the format and cleans them', async () => {
    const d0 = await inA((tx) => filingDetail(tx, A, id));
    const manual = d0.template.sections.flatMap((s) => s.fields).filter((f) => f.kind !== 'auto');
    const values: Record<string, unknown> = { 'not.a.field': 'ignored' };
    for (const f of manual) values[f.key] = f.kind === 'number' ? '3' : f.kind === 'table' ? [Object.fromEntries(f.columns!.map((c) => [c.key, ` ${c.label} `]))] : '  answer  ';
    await inA((tx) => saveEntries(tx, A, ADMIN, id, values));
    const d = await inA((tx) => filingDetail(tx, A, id));
    expect(d.entries['not.a.field']).toBeUndefined(); expect(d.entries['library.journals']).toBe(3); expect(d.entries['principal']).toBe('answer');
    expect(d.progress.filled).toBe(d.progress.total);
    await expect(inA((tx) => saveEntries(tx, A, ADMIN, id, { 'library.journals': 'abc' }))).rejects.toThrow(/must be a number/);
  });
  it('freezes a submitted report so later records cannot change it', async () => {
    const mv = (body: object) => inA(async (tx) => moveFiling(tx, A, ADMIN, await userPermissions(tx, ADMIN), id, body));
    await mv({ action: 'send' });
    await expect(inA((tx) => saveEntries(tx, A, ADMIN, id, { principal: 'x' }))).rejects.toThrow(/Only a draft/);
    await expect(mv({ action: 'return' })).rejects.toThrow(/what needs to change/);
    await mv({ action: 'approve' }); await mv({ action: 'submit', referenceNo: 'KU/2026/118' });
    await db.exec(`insert into library.books(college_id,isbn,title,author,category,copies) values ('${A}','9780000000003','Compilers','Aho','CS',10)`);
    const d = await inA((tx) => filingDetail(tx, A, id));
    expect(d.status).toBe('submitted'); expect(d.referenceNo).toBe('KU/2026/118'); expect(d.frozen).toBe(true); expect(d.auto['library.copies']).toBe(6);
    expect(d.events.map((e) => e.action)).toEqual(expect.arrayContaining(['created', 'saved', 'sent_for_review', 'approved', 'submitted']));
    await mv({ action: 'reopen' });
    expect((await inA((tx) => filingDetail(tx, A, id))).auto['library.copies']).toBe(16); // live again after reopening
  });
  it('keeps one college’s filings away from another', async () => {
    expect(await inB((tx) => listFilings(tx))).toHaveLength(0);
    await expect(inB((tx) => filingDetail(tx, B, id))).rejects.toThrow(/not found/);
    expect((await inA((tx) => calendar(tx, new Date('2026-12-19')))).find((x) => x.templateCode === 'ku-annual-report' && x.period === '2025-26')?.filingId).toBe(id);
  });
  it('lets only an approver move a report past review', async () => {
    await expect(inA((tx) => moveFiling(tx, A, ADMIN, new Set(['reports.read', 'reports.manage']), id, { action: 'approve' }))).rejects.toThrow(/not allowed/);
  });
});
