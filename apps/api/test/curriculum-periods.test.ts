import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { curriculumFor, curriculumOverview, importCurriculumAll, listRegulations } from '../src/modules/academics/catalog';
import { listPeriods, savePeriods } from '../src/modules/academics/classes';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
let db: PGlite; let A = ''; let B = ''; let cse = ''; let ece = '';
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
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
  await db.exec(`
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees;
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BECE','B.Tech ECE',4,id,'ECE' from acad.degrees;`);
  cse = (await one<{ id: string }>(`select id from acad.programs where code='BCSE'`)).id;
  ece = (await one<{ id: string }>(`select id from acad.programs where code='BECE'`)).id;
});

describe('one curriculum upload for every branch', () => {
  const rows = [
    { branch: 'bcse', semester: 1, code: 'MA101', title: 'Mathematics I', credits: 4 },
    { branch: 'BCSE', semester: 1, code: 'CS101', title: 'Programming', credits: 3 },
    { branch: 'BECE', semester: 1, code: 'MA101', credits: undefined }, // shared course: the title comes from the first branch
    { branch: 'BECE', semester: 2, code: 'EC201', title: 'Circuits', credits: 3, courseType: 'core' },
  ];
  it('puts each row in its own branch and reuses shared courses', async () => {
    const r = await inA((tx) => importCurriculumAll(tx, A, { regulation: 'R26', rows }));
    expect(r).toMatchObject({ placed: 4, newCourses: 3 });
    expect(r.branches).toEqual(expect.arrayContaining([{ code: 'BCSE', name: 'B.Tech CSE', courses: 2 }, { code: 'BECE', name: 'B.Tech ECE', courses: 2 }]));
    expect((await inA((tx) => curriculumFor(tx, cse, 'R26'))).totalCredits).toBe(7);
    expect((await inA((tx) => curriculumFor(tx, ece, 'R26'))).semesters.map((s) => s.courses.map((c) => c.code))).toEqual([['MA101'], ['EC201']]);
    expect(await inA((tx) => listRegulations(tx, ece))).toEqual(['R26']);
  });
  it('shows what is loaded for every branch', async () => {
    const o = await inA(curriculumOverview);
    expect(o.map((x) => [x.code, x.regulation, x.courses, x.credits])).toEqual([['BCSE', 'R26', 2, 7], ['BECE', 'R26', 2, 7]]);
  });
  it('saves nothing when one row names an unknown branch, and says where', async () => {
    await expect(inA((tx) => importCurriculumAll(tx, A, { regulation: 'R27', rows: [{ branch: 'BCSE', semester: 1, code: 'CS999', title: 'Xx', credits: 1 }, { branch: 'NOPE', semester: 1, code: 'CS998', title: 'Yy', credits: 1 }] })))
      .rejects.toThrow(/Line 3: there is no branch with code NOPE\. Branch codes are: BCSE, BECE/);
    expect(await inA((tx) => listRegulations(tx, cse))).toEqual(['R26']); // R27 was not half-saved
    expect((await db.query(`select 1 from acad.courses where code in ('CS999','CS998')`)).rows).toHaveLength(0);
  });
  it('rejects a course listed twice for one branch, a new course without a title, and a missing branch', async () => {
    await expect(inA((tx) => importCurriculumAll(tx, A, { regulation: 'R27', rows: [{ branch: 'BCSE', semester: 1, code: 'CS101' }, { branch: 'BCSE', semester: 2, code: 'CS101' }] }))).rejects.toThrow(/Line 3: CS101 appears twice/);
    await expect(inA((tx) => importCurriculumAll(tx, A, { regulation: 'R27', rows: [{ branch: 'BCSE', semester: 1, code: 'ZZ100' }] }))).rejects.toThrow(/needs a title and credits/);
    await expect(inA((tx) => importCurriculumAll(tx, A, { regulation: 'R27', rows: [{ semester: 1, code: 'CS101' }] }))).rejects.toThrow();
  });
  it('keeps colleges apart', async () => {
    expect(await inB(curriculumOverview)).toEqual([]);
  });
});

describe('editing the bell schedule', () => {
  it('starts from the defaults and lets the timings be changed', async () => {
    const before = await inA((tx) => listPeriods(tx, A)); expect(before).toHaveLength(8);
    const next = await inA((tx) => savePeriods(tx, A, { periods: before.map((p) => ({ period: p.period, label: p.label, startsAt: p.starts_at.slice(0, 5), endsAt: p.ends_at.slice(0, 5) })).map((p) => (p.period === 1 ? { ...p, startsAt: '08:30', endsAt: '09:20' } : p)) }));
    expect(next[0]).toMatchObject({ period: 1, starts_at: '08:30:00', ends_at: '09:20:00' });
    expect((await inA((tx) => listPeriods(tx, A)))[0]!.starts_at).toBe('08:30:00');
  });
  it('adds and renames periods', async () => {
    const cur = await inA((tx) => listPeriods(tx, A));
    const out = await inA((tx) => savePeriods(tx, A, { periods: [...cur.map((p) => ({ period: p.period, label: p.period === 2 ? 'Period 2 (long)' : p.label, startsAt: p.starts_at.slice(0, 5), endsAt: p.ends_at.slice(0, 5) })), { period: 9, label: 'Period 9', startsAt: '17:00', endsAt: '17:50' }] }));
    expect(out).toHaveLength(9); expect(out[1]!.label).toBe('Period 2 (long)');
  });
  it('refuses overlaps, backwards times and bad input', async () => {
    const bad = (periods: object[]) => inA((tx) => savePeriods(tx, A, { periods }));
    await expect(bad([{ period: 1, label: 'A', startsAt: '09:00', endsAt: '10:00' }, { period: 2, label: 'B', startsAt: '09:50', endsAt: '10:40' }])).rejects.toThrow(/Periods cannot overlap/);
    await expect(bad([{ period: 1, label: 'A', startsAt: '10:00', endsAt: '09:00' }])).rejects.toThrow(/must end after it starts/);
    await expect(bad([{ period: 1, label: 'A', startsAt: '9:00', endsAt: '10:00' }])).rejects.toThrow();
    await expect(bad([{ period: 1, label: 'A', startsAt: '09:00', endsAt: '10:00' }, { period: 1, label: 'B', startsAt: '11:00', endsAt: '12:00' }])).rejects.toThrow(/once/);
    await expect(bad([])).rejects.toThrow();
  });
  it('will not delete a period that has classes in it, and does delete an empty one', async () => {
    await db.exec(`
      insert into platform.users(id,email,full_name) values ('11111111-1111-4111-8111-1111111111f1','f@x.in','Fac');
      insert into hr.staff(college_id,user_id,employee_no,kind,designation) values ('${A}','11111111-1111-4111-8111-1111111111f1','T9001','teaching','Lecturer');
      insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2026-27','2026-06-01','2027-05-31');
      insert into acad.sections(college_id,program_id,academic_year_id,semester,name) select '${A}','${cse}',id,1,'A' from acad.academic_years;
      insert into acad.offerings(college_id,section_id,course_id,faculty_id) select '${A}',s.id,c.id,'11111111-1111-4111-8111-1111111111f1' from acad.sections s, acad.courses c where c.code='CS101';
      insert into acad.timetable_slots(college_id,offering_id,section_id,faculty_id,academic_year_id,weekday,period) select '${A}',o.id,o.section_id,o.faculty_id,s.academic_year_id,1,9 from acad.offerings o join acad.sections s on s.id=o.section_id;`);
    const cur = (await inA((tx) => listPeriods(tx, A))).filter((p) => p.period !== 9).map((p) => ({ period: p.period, label: p.label, startsAt: p.starts_at.slice(0, 5), endsAt: p.ends_at.slice(0, 5) }));
    await expect(inA((tx) => savePeriods(tx, A, { periods: cur }))).rejects.toThrow(/Period 9 has 1 scheduled class/);
    await db.exec('delete from acad.timetable_slots');
    expect(await inA((tx) => savePeriods(tx, A, { periods: cur }))).toHaveLength(8);
  });
});
