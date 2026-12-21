import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { shortageList } from '../src/modules/ops/attendance';
import { attendanceSummary } from '../src/modules/students/profile';
import { DEFAULT_RULES, type Rules } from '../src/modules/rules/engine';
import { createRuleSet, discardDraft, effectiveRules, listRuleSets, publish, recalculate, ruleSetDetail, saveDraft, trySample } from '../src/modules/rules/service';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
const PUBLISHER = new Set(['rules.manage', 'rules.publish']);
const DRAFTER = new Set(['rules.manage']);
let db: PGlite; let A = ''; let B = ''; let prog = ''; let prog2 = ''; let degree = ''; let year = ''; let s1 = ''; let s2 = ''; let course = ''; let course2 = '';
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
const tweak = (fn: (r: Rules) => Rules): Rules => fn(structuredClone(DEFAULT_RULES));

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
  await db.exec(`
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees;
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BECE','B.Tech ECE',4,id,'ECE' from acad.degrees;
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2025-26','2025-06-01','2026-05-31');
    insert into acad.courses(college_id,code,title,credits,course_type) values ('${A}','CS101','Programming',3,'core'),('${A}','CS102','Lab',1.5,'lab');`);
  prog = (await one<{ id: string }>(`select id from acad.programs where code='BCSE'`)).id; prog2 = (await one<{ id: string }>(`select id from acad.programs where code='BECE'`)).id;
  degree = (await one<{ id: string }>(`select id from acad.degrees`)).id; year = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
  course = (await one<{ id: string }>(`select id from acad.courses where code='CS101'`)).id; course2 = (await one<{ id: string }>(`select id from acad.courses where code='CS102'`)).id;
  await db.exec(`
    insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id,gender) values ('${A}','25BCSE0001','Asha','${prog}','${year}','female'),('${A}','25BCSE0002','Bala','${prog}','${year}','male');`);
  s1 = (await one<{ id: string }>(`select id from sis.students where admission_no='25BCSE0001'`)).id; s2 = (await one<{ id: string }>(`select id from sis.students where admission_no='25BCSE0002'`)).id;
});

describe('before any rules are published', () => {
  it('uses the built-in defaults', async () => {
    const e = await inA((tx) => effectiveRules(tx, prog)); expect(e.fromSet).toBe(false); expect(e.rules).toEqual(DEFAULT_RULES);
    expect((await inA((tx) => listRuleSets(tx, PUBLISHER))).sets).toEqual([]);
  });
});

describe('drafting and publishing', () => {
  let college = '';
  it('starts a rule set as a draft that changes nothing until published', async () => {
    college = await inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'University regulations' }));
    const d = await inA((tx) => ruleSetDetail(tx, college, PUBLISHER));
    expect(d).toMatchObject({ scope: 'Whole college', published: null, canEdit: true, canPublish: true }); expect(d.draft).toMatchObject({ version: 1 }); expect(d.editing).toEqual(DEFAULT_RULES);
    expect((await inA((tx) => effectiveRules(tx, prog))).fromSet).toBe(false);
    await expect(inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'university REGULATIONS' }))).rejects.toThrow(/already has a rule set/);
  });
  it('validates what is saved, and keeps one working draft', async () => {
    await expect(inA((tx) => saveDraft(tx, A, ADMIN, PUBLISHER, college, { ...DEFAULT_RULES, grades: [{ min: 50, grade: 'A', points: 9 }] }))).rejects.toThrow();
    expect(await inA((tx) => saveDraft(tx, A, ADMIN, PUBLISHER, college, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 80 } }))))).toBe(1);
    expect((await inA((tx) => ruleSetDetail(tx, college, PUBLISHER))).draft!.config.attendance.minimumPercent).toBe(80);
  });
  it('lets only a publisher put rules in force', async () => {
    await expect(inA((tx) => publish(tx, ADMIN, DRAFTER, college, {}))).rejects.toThrow(/Only the Principal or Registrar/);
    expect(await inA((tx) => publish(tx, ADMIN, PUBLISHER, college, { note: 'R26 regulations' }))).toBe(1);
    const e = await inA((tx) => effectiveRules(tx, prog)); expect(e.fromSet).toBe(true); expect(e.rules.attendance.minimumPercent).toBe(80);
    await expect(inA((tx) => publish(tx, ADMIN, PUBLISHER, college, {}))).rejects.toThrow(/no draft/);
    expect((await inA((tx) => ruleSetDetail(tx, college, PUBLISHER))).published).toMatchObject({ version: 1, note: 'R26 regulations' });
  });
  it('never edits published rules in place: a change is a new version, and the old one is kept', async () => {
    expect(await inA((tx) => saveDraft(tx, A, ADMIN, PUBLISHER, college, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 85 } }))))).toBe(2);
    expect((await inA((tx) => effectiveRules(tx, prog))).rules.attendance.minimumPercent).toBe(80); // still the published one
    await inA((tx) => publish(tx, ADMIN, PUBLISHER, college, {}));
    expect((await inA((tx) => effectiveRules(tx, prog))).rules.attendance.minimumPercent).toBe(85);
    expect((await inA((tx) => ruleSetDetail(tx, college, PUBLISHER))).history.map((h) => [h.version, h.status])).toEqual([[2, 'published'], [1, 'retired']]);
  });
  it('lets the most specific rule set win: program over degree over college', async () => {
    const deg = await inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'B.Tech', degreeId: degree }));
    await inA((tx) => saveDraft(tx, A, ADMIN, PUBLISHER, deg, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 70 } })))); await inA((tx) => publish(tx, ADMIN, PUBLISHER, deg, {}));
    expect((await inA((tx) => effectiveRules(tx, prog))).rules.attendance.minimumPercent).toBe(70);
    const pr = await inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'ECE only', programId: prog2 }));
    await inA((tx) => saveDraft(tx, A, ADMIN, PUBLISHER, pr, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 65, condonationFloor: 55 } })))); await inA((tx) => publish(tx, ADMIN, PUBLISHER, pr, {}));
    expect([await inA((tx) => effectiveRules(tx, prog)), await inA((tx) => effectiveRules(tx, prog2))].map((e) => e.rules.attendance.minimumPercent)).toEqual([70, 65]);
    expect((await one<{ m: string }>(`select acad.attendance_min('${prog2}')::text as m`)).m).toBe('65');
    await expect(inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'Another for B.Tech', degreeId: degree }))).rejects.toThrow(/already has a rule set/);
    await expect(inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'Both', degreeId: degree, programId: prog }))).rejects.toThrow(/not both/);
  });
  it('lets a head of department draft for a program but not for the whole college, and discards drafts', async () => {
    await expect(inA((tx) => createRuleSet(tx, A, ADMIN, DRAFTER, { name: 'College wide by HOD' }))).rejects.toThrow(/own programs only/);
    await expect(inA((tx) => createRuleSet(tx, A, ADMIN, new Set(['acad.read']), { name: 'Nobody' }))).rejects.toThrow(/not allowed/);
    const mine = await inA((tx) => createRuleSet(tx, A, ADMIN, DRAFTER, { name: 'CSE trial', programId: prog }));
    expect((await inA((tx) => listRuleSets(tx, DRAFTER))).sets.find((s) => s.id === mine)).toMatchObject({ scope: 'program', scopeName: 'B.Tech CSE', hasDraft: true, publishedVersion: null, canEdit: true });
    await inA((tx) => discardDraft(tx, DRAFTER, mine)); // never went live, so the whole set goes
    expect((await inA((tx) => listRuleSets(tx, DRAFTER))).sets.some((s) => s.id === mine)).toBe(false);
  });
  it('keeps colleges apart', async () => {
    expect((await inB((tx) => listRuleSets(tx, PUBLISHER))).sets).toEqual([]);
    await expect(inB((tx) => ruleSetDetail(tx, college, PUBLISHER))).rejects.toThrow(/not found/);
  });
});

describe('checking a formula before it goes live', () => {
  it('runs sample marks through the draft', async () => {
    const set = (await inA((tx) => listRuleSets(tx, PUBLISHER))).sets.find((s) => s.scope === 'program')!.id;
    await inA((tx) => saveDraft(tx, A, ADMIN, PUBLISHER, set, tweak((r) => ({ ...r, internal: { ...r.internal, theoryMethod: 'best_of_two' } }))));
    const s = await inA((tx) => trySample(tx, set, PUBLISHER, { mid1: 20, mid2: 10, external: 50, credits: 3, attended: 30, held: 40 }));
    expect(s).toMatchObject({ internal: 24, outcome: { total: 74, grade: 'A', points: 8, passed: true }, attendance: { percent: 75, standing: 'ok' }, sgpaIfOnlyThis: 8, cgpaPercent: 72.5 });
    expect((await inA((tx) => trySample(tx, set, PUBLISHER, { mid1: 20, external: 50 }))).outcome).toBeNull(); // the second mid-term is missing
  });
});

describe('applying the published rules to the college', () => {
  it('uses the program minimum in shortage lists and in a student’s attendance summary', async () => {
    await db.exec(`insert into att.course_attendance(college_id,student_id,course_id,academic_year_id,semester,classes_held,classes_attended) values
      ('${A}','${s1}','${course}','${year}',1,100,68),('${A}','${s2}','${course}','${year}',1,100,90)`);
    expect((await inA((tx) => shortageList(tx, {}))).rows.map((r) => r.full_name)).toEqual(['Asha']); // 68% is under the B.Tech minimum of 70
    const sum = await inA((tx) => attendanceSummary(tx, s1));
    expect(sum).toMatchObject({ minimum: 70, short: true, standing: 'condonable', condonationFloor: 65 });
  });
  it('shows what recalculating would change, then does it, with a record', async () => {
    await db.exec(`
      insert into exam.course_results(college_id,student_id,course_id,academic_year_id,semester,mid1,mid2,internal_total,external_marks,total_marks,credits,grade,grade_points,status) values
        ('${A}','${s1}','${course}','${year}',1,20,22,25.2,50,75.2,3,'B',6,'pass'),
        ('${A}','${s2}','${course}','${year}',1,25,25,30,24,54,3,'B',6,'pass'),
        ('${A}','${s2}','${course2}','${year}',1,null,null,20,60,80,1.5,'A+',9,'pass');
      insert into exam.semester_results(college_id,student_id,semester,academic_year_id,sgpa,credits_registered,credits_earned,result) values
        ('${A}','${s1}',1,'${year}',6,3,3,'pass'), ('${A}','${s2}',1,'${year}',6.5,4.5,4.5,'pass');`);
    await expect(inA((tx) => recalculate(tx, A, ADMIN, DRAFTER, { programId: prog, academicYearId: year, apply: true }))).rejects.toThrow(/Only the Principal or Registrar/);
    const dry = await inA((tx) => recalculate(tx, A, ADMIN, DRAFTER, { programId: prog, academicYearId: year }));
    expect(dry).toEqual({ students: 2, coursesChanged: 2, semestersChanged: 2, applied: false }); // the lab grade A+ stays A+, so only two courses change
    expect((await one<{ grade: string }>(`select grade from exam.course_results where student_id='${s1}'`)).grade).toBe('B'); // a dry run changes nothing
    const done = await inA((tx) => recalculate(tx, A, ADMIN, PUBLISHER, { programId: prog, academicYearId: year, apply: true }));
    expect(done).toMatchObject({ coursesChanged: 2, semestersChanged: 2, applied: true });
    // Asha: CSE follows the B.Tech rules (average of the two mids): (20+22)/50*30 = 25.2; 25.2 + 50 = 75.2 => A (8), where the old figure was B
    expect(await one(`select internal_total::float8 as i, total_marks::float8 as t, grade, grade_points::float8 as gp, status from exam.course_results where student_id='${s1}'`)).toEqual({ i: 25.2, t: 75.2, grade: 'A', gp: 8, status: 'pass' });
    // Bala: 24 in the end-semester paper is under 35% of 70, so the course fails whatever the total
    expect(await one(`select grade, grade_points::float8 as gp, status from exam.course_results where student_id='${s2}' and course_id='${course}'`)).toEqual({ grade: 'F', gp: 0, status: 'fail' });
    expect(await one(`select sgpa::float8 as s, credits_registered::float8 as r, credits_earned::float8 as e, result from exam.semester_results where student_id='${s2}'`)).toEqual({ s: 3, r: 4.5, e: 1.5, result: 'pass_with_backlog' }); // (3 credits x 0 + 1.5 credits x 9) / 4.5 registered credits
    expect((await one<{ n: number }>(`select count(*)::int as n from acad.rule_recalcs`)).n).toBe(1);
    expect(await inA((tx) => recalculate(tx, A, ADMIN, PUBLISHER, { programId: prog, academicYearId: year }))).toMatchObject({ coursesChanged: 0, semestersChanged: 0 }); // nothing left to change
  });
});
