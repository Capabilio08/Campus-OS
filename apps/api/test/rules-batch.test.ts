import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { attendanceSummary } from '../src/modules/students/profile';
import { DEFAULT_RULES, type Rules } from '../src/modules/rules/engine';
import { createRuleSet, effectiveRules, listRuleSets, publish, recalculate, ruleSetDetail, saveDraft } from '../src/modules/rules/service';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const PUBLISHER = new Set(['rules.manage', 'rules.publish']);
let db: PGlite; let A = ''; let prog = ''; let prog2 = ''; let Y24 = ''; let Y25 = ''; let Y26 = ''; let Y27 = ''; let s24 = ''; let s26 = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const tweak = (fn: (r: Rules) => Rules): Rules => fn(structuredClone(DEFAULT_RULES));
const minAttendance = (programId: string, batch?: string) => inA((tx) => effectiveRules(tx, programId, batch)).then((e) => e.rules.attendance.minimumPercent);
/** Creates a rule set, gives it these rules and puts it in force. */
async function inForce(name: string, scope: Record<string, string | undefined>, rules: Rules): Promise<string> {
  const id = await inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name, ...scope }));
  await inA((tx) => saveDraft(tx, A, ADMIN, PUBLISHER, id, rules));
  await inA((tx) => publish(tx, ADMIN, PUBLISHER, id, {}));
  return id;
}

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  await db.exec(`
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees;
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BECE','B.Tech ECE',4,id,'ECE' from acad.degrees;
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values
      ('${A}','2024-25','2024-06-01','2025-05-31'),('${A}','2025-26','2025-06-01','2026-05-31'),('${A}','2026-27','2026-06-01','2027-05-31'),('${A}','2027-28','2027-06-01','2028-05-31');
    insert into acad.courses(college_id,code,title,credits,course_type) values ('${A}','CS101','Programming',3,'core');`);
  prog = (await one<{ id: string }>(`select id from acad.programs where code='BCSE'`)).id; prog2 = (await one<{ id: string }>(`select id from acad.programs where code='BECE'`)).id;
  const y = async (l: string) => (await one<{ id: string }>(`select id from acad.academic_years where label='${l}'`)).id;
  [Y24, Y25, Y26, Y27] = [await y('2024-25'), await y('2025-26'), await y('2026-27'), await y('2027-28')];
  const course = (await one<{ id: string }>(`select id from acad.courses`)).id;
  s24 = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) values ('${A}','24BCSE0001','Old Batch','${prog}','${Y24}') returning id`)).id;
  s26 = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) values ('${A}','26BCSE0001','New Batch','${prog}','${Y26}') returning id`)).id;
  await db.exec(`
    insert into att.course_attendance(college_id,student_id,course_id,academic_year_id,semester,classes_held,classes_attended) values
      ('${A}','${s24}','${course}','${Y26}',1,100,75),('${A}','${s26}','${course}','${Y26}',1,100,75);
    insert into exam.course_results(college_id,student_id,course_id,academic_year_id,semester,internal_total,external_marks,total_marks,credits,grade,grade_points,status) values
      ('${A}','${s24}','${course}','${Y26}',1,15,30,45,3,'C',5,'pass'),('${A}','${s26}','${course}','${Y26}',1,15,30,45,3,'C',5,'pass');`);
});

describe('rules by admission batch', () => {
  it('ignores batch-specific rule sets when no batch is given, and uses the defaults when none applies', async () => {
    expect((await inA((tx) => effectiveRules(tx, prog, Y26))).fromSet).toBe(false);
    await inForce('R24', { fromYearId: Y24 }, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 80 } })));
    expect((await inA((tx) => effectiveRules(tx, prog))).fromSet).toBe(false); // no batch given: batch rules do not apply
  });
  it('applies a rule set to its batch and every later batch, until a newer one starts', async () => {
    expect(await minAttendance(prog, Y24)).toBe(80);
    expect(await minAttendance(prog, Y25)).toBe(80); // 2025-26 inherits R24: nothing was set for it
    await inForce('R26', { fromYearId: Y26 }, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 70 }, pass: { ...r.pass, minTotalPercent: 50 } })));
    expect(await minAttendance(prog, Y24)).toBe(80);
    expect(await minAttendance(prog, Y25)).toBe(80);
    expect(await minAttendance(prog, Y26)).toBe(70);
    expect(await minAttendance(prog, Y27)).toBe(70); // a brand-new year inherits the latest rules
  });
  it('falls back to a rule set for all batches when no batch rule reaches back that far', async () => {
    await inForce('Any batch', {}, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 60, condonationFloor: 50 } })));
    expect(await minAttendance(prog, Y24)).toBe(80); // a batch rule applies, so it beats the all-batches set
    await db.exec(`insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2023-24','2023-06-01','2024-05-31')`);
    const Y23 = (await one<{ id: string }>(`select id from acad.academic_years where label='2023-24'`)).id;
    expect(await minAttendance(prog, Y23)).toBe(60); // earlier than every batch rule
  });
  it('lets a program-specific rule beat a batch rule for a wider scope', async () => {
    await inForce('ECE all batches', { programId: prog2 }, tweak((r) => ({ ...r, attendance: { ...r.attendance, minimumPercent: 65, condonationFloor: 55 } })));
    expect(await minAttendance(prog2, Y26)).toBe(65);
    expect(await minAttendance(prog, Y26)).toBe(70);
  });
  it('shows the batch on rule set cards and details', async () => {
    const { sets } = await inA((tx) => listRuleSets(tx, PUBLISHER));
    expect(sets.find((s) => s.name === 'R26')).toMatchObject({ scope: 'college', batch: '2026-27' });
    expect(sets.find((s) => s.name === 'Any batch')?.batch).toBeNull();
    const id = sets.find((s) => s.name === 'R24')!.id;
    expect(await inA((tx) => ruleSetDetail(tx, id, PUBLISHER))).toMatchObject({ batch: '2024-25', fromYearId: Y24 });
  });
  it('refuses a second rule set for the same scope and batch, and an unknown year', async () => {
    await expect(inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'R26 again', fromYearId: Y26 }))).rejects.toThrow(/already has a rule set/);
    await expect(inA((tx) => createRuleSet(tx, A, ADMIN, PUBLISHER, { name: 'Ghost year', fromYearId: '00000000-0000-4000-8000-000000000999' }))).rejects.toThrow(/year/i);
  });
});

describe('the rest of the application follows the student’s batch', () => {
  it('judges attendance by the rules of the batch the student joined in', async () => {
    const old = await inA((tx) => attendanceSummary(tx, s24)); const fresh = await inA((tx) => attendanceSummary(tx, s26));
    expect([old.minimum, old.short]).toEqual([80, true]); // 75% is below R24's 80%
    expect([fresh.minimum, fresh.short]).toEqual([70, false]); // and above R26's 70%
  });
  it('the SQL attendance minimum takes the batch', async () => {
    expect((await one<{ m: string }>(`select acad.attendance_min('${prog}', '${Y24}')::text as m`)).m).toBe('80');
    expect((await one<{ m: string }>(`select acad.attendance_min('${prog}', '${Y26}')::text as m`)).m).toBe('70');
  });
  it('recalculates each student’s results under their own batch’s rules', async () => {
    // both have 45/100: a pass under R24 (40% overall), a fail under R26 (50% overall)
    const r = await inA((tx) => recalculate(tx, A, ADMIN, PUBLISHER, { programId: prog, academicYearId: Y26 }));
    expect(r).toMatchObject({ students: 2, coursesChanged: 1, applied: false });
  });
});

describe('security fixes: a head of department drafts rules only for their own programs', () => {
  it('is refused for another department’s program', async () => {
    const HOD = '00000000-0000-0000-0000-0000000000d7';
    await db.exec(`
      insert into platform.users(id,email,full_name) values ('${HOD}','hod@x.in','Head One');
      insert into acad.departments(college_id,code,name) values ('${A}','CSE','Computer Science'),('${A}','ECE','Electronics');
      update acad.programs set department_id = (select id from acad.departments where code='CSE') where id='${prog}';
      update acad.programs set department_id = (select id from acad.departments where code='ECE') where id='${prog2}';
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${HOD}',id from platform.roles where college_id='${A}' and code='hod';
      insert into hr.staff(college_id,user_id,employee_no,kind,department_id,designation) select '${A}','${HOD}','T9001','teaching',id,'HOD' from acad.departments where code='CSE';`);
    const asHod = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: HOD }, fn);
    await expect(asHod((tx) => createRuleSet(tx, A, HOD, new Set(['rules.manage']), { name: 'ECE by the CSE head', programId: prog2 }))).rejects.toThrow(/own programs/i);
    await expect(asHod((tx) => createRuleSet(tx, A, HOD, new Set(['rules.manage']), { name: 'CSE by its own head', programId: prog }))).resolves.toBeDefined();
  });
});
