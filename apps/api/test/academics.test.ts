import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear } from '../src/modules/academics/service';
import { addToCurriculum, createCourse, createDepartment, curriculumFor, importCurriculum, listCourses, listDepartments, listRegulations, removeFromCurriculum } from '../src/modules/academics/catalog';
import {
  assignStudents, createOffering, createSection, listFaculty, listOfferings, listPeriods, listSections, removeSlot, sectionStudents, setSlot, timetable,
} from '../src/modules/academics/classes';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const F1 = '11111111-1111-4111-8111-1111111111f1';
const F2 = '11111111-1111-4111-8111-1111111111f2';
const NOT_FACULTY = '11111111-1111-4111-8111-1111111111f3';
const OTHER = '00000000-0000-0000-0000-0000000000c9';

let db: PGlite; let A = ''; let B = '';
let year = ''; let prog = ''; let prog2 = ''; let dept = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try {
      const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) });
      await db.exec('commit'); return out;
    } catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const inB = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: B, userId: OTHER }, fn);

const course = (code: string, over: Record<string, unknown> = {}) =>
  inA((tx) => createCourse(tx, A, { code, title: `Course ${code}`, credits: 3, lectureHours: 3, courseType: 'core', ...over }));

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other'),('${F1}','f1@x.in','Dr Rao'),('${F2}','f2@x.in','Dr Iyer'),('${NOT_FACULTY}','n@x.in','Clerk');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-a'`)).rows[0]!.id;
  B = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-b'`)).rows[0]!.id;
  await db.exec(`
    insert into platform.memberships(college_id,user_id,role_id) select '${A}','${F1}',id from platform.roles where college_id='${A}' and code='faculty';
    insert into platform.memberships(college_id,user_id,role_id) select '${A}','${F2}',id from platform.roles where college_id='${A}' and code='hod';
    insert into platform.memberships(college_id,user_id,role_id) select '${A}','${NOT_FACULTY}',id from platform.roles where college_id='${A}' and code='registrar';`);
  year = await inA((tx) => createYear(tx, A, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' }));
  prog = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech CSE', durationYears: 4 }));
  prog2 = await inA((tx) => createProgram(tx, A, { code: 'ECE', name: 'B.Tech ECE', durationYears: 4 }));
  dept = await inA((tx) => createDepartment(tx, A, { code: 'CSE', name: 'Computer Science and Engineering' }));
});

describe('departments and courses', () => {
  it('creates and lists departments, and rejects a duplicate code', async () => {
    expect((await inA(listDepartments)).map((d) => d.code)).toEqual(['CSE']);
    await expect(inA((tx) => createDepartment(tx, A, { code: 'CSE', name: 'Again' }))).rejects.toMatchObject({ code: 'conflict' });
  });
  it('validates course fields', async () => {
    await expect(course('lower')).rejects.toThrow();
    await expect(course('CS900', { credits: 31 })).rejects.toThrow();
    await expect(course('CS901', { credits: 2.3 })).rejects.toThrow(); // half-credit steps only
    await expect(course('CS902', { departmentId: '11111111-1111-4111-8111-111111111111' })).rejects.toMatchObject({ code: 'invalid' });
  });
  it('rejects a duplicate course code and finds courses by text', async () => {
    await course('CS301', { title: 'Operating Systems', departmentId: dept });
    await expect(course('CS301')).rejects.toMatchObject({ code: 'conflict' });
    expect((await inA((tx) => listCourses(tx, { q: 'operating' }))).map((c) => c.code)).toEqual(['CS301']);
  });
});

describe('curriculum', () => {
  it('totals credits per semester and overall', async () => {
    const [a, b, c] = [await course('MA101', { credits: 4 }), await course('PH101', { credits: 3.5 }), await course('CS102', { credits: 2, courseType: 'lab', lectureHours: 0, practicalHours: 3 })];
    for (const [sem, id] of [[1, a], [1, b], [2, c]] as const) await inA((tx) => addToCurriculum(tx, A, { programId: prog, regulation: 'R26', semester: sem, courseId: id }));
    const plan = await inA((tx) => curriculumFor(tx, prog, 'R26'));
    expect(plan.semesters.map((s) => [s.semester, s.credits])).toEqual([[1, 7.5], [2, 2]]);
    expect(plan.totalCredits).toBe(9.5);
    expect(await inA((tx) => listRegulations(tx, prog))).toEqual(['R26']);
  });
  it('refuses the same course twice in one regulation and unknown ids', async () => {
    const id = (await inA((tx) => listCourses(tx, { q: 'MA101' })))[0]!.id;
    await expect(inA((tx) => addToCurriculum(tx, A, { programId: prog, regulation: 'R26', semester: 3, courseId: id }))).rejects.toMatchObject({ code: 'conflict' });
    await expect(inA((tx) => addToCurriculum(tx, A, { programId: prog, regulation: 'R26', semester: 3, courseId: '11111111-1111-4111-8111-111111111111' }))).rejects.toMatchObject({ code: 'invalid' });
  });
  it('can remove an entry', async () => {
    const plan = await inA((tx) => curriculumFor(tx, prog, 'R26'));
    await inA((tx) => removeFromCurriculum(tx, plan.semesters[1]!.courses[0]!.entry_id));
    expect((await inA((tx) => curriculumFor(tx, prog, 'R26'))).totalCredits).toBe(7.5);
  });
});

describe('sections and students', () => {
  let sec = ''; let sec2 = ''; let s1 = ''; let s2 = ''; let other = '';
  const student = async (no: string, program: string) => (await db.query<{ id: string }>(
    `insert into sis.students(college_id, admission_no, full_name, program_id, academic_year_id) values ('${A}','${no}','Student ${no}','${program}','${year}') returning id`)).rows[0]!.id;
  beforeAll(async () => {
    sec = await inA((tx) => createSection(tx, A, { programId: prog, academicYearId: year, semester: 3, name: 'A' }));
    sec2 = await inA((tx) => createSection(tx, A, { programId: prog, academicYearId: year, semester: 3, name: 'B' }));
    s1 = await student('26CSE0001', prog); s2 = await student('26CSE0002', prog); other = await student('26ECE0001', prog2);
  });
  it('rejects a duplicate section', async () => {
    await expect(inA((tx) => createSection(tx, A, { programId: prog, academicYearId: year, semester: 3, name: 'A' }))).rejects.toMatchObject({ code: 'conflict' });
  });
  it('assigns students of the program and counts them', async () => {
    expect(await inA((tx) => assignStudents(tx, A, sec, [s1, s2]))).toEqual({ added: 2 });
    expect(await inA((tx) => assignStudents(tx, A, sec, [s1]))).toEqual({ added: 0 }); // repeating is harmless
    expect((await inA((tx) => sectionStudents(tx, sec))).map((s) => s.admission_no)).toEqual(['26CSE0001', '26CSE0002']);
    expect((await inA((tx) => listSections(tx))).find((s) => s.id === sec)).toMatchObject({ program_code: 'CSE', semester: 3, students: 2 });
  });
  it('refuses a student of another program, or one already in a different section that semester', async () => {
    await expect(inA((tx) => assignStudents(tx, A, sec, [other]))).rejects.toMatchObject({ code: 'invalid' });
    await expect(inA((tx) => assignStudents(tx, A, sec2, [s1]))).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('already in another section') });
  });
});

describe('offerings and the timetable', () => {
  let secA = ''; let secB = ''; let c1 = ''; let c2 = ''; let o1 = ''; let o2 = ''; let o3 = '';
  beforeAll(async () => {
    secA = await inA((tx) => createSection(tx, A, { programId: prog, academicYearId: year, semester: 5, name: 'A' }));
    secB = await inA((tx) => createSection(tx, A, { programId: prog, academicYearId: year, semester: 5, name: 'B' }));
    c1 = await course('CS501', { lectureHours: 3 }); c2 = await course('CS502', { lectureHours: 2, practicalHours: 2 });
  });
  it('lists only active faculty and heads of department as teachers', async () => {
    expect((await inA(listFaculty)).map((f) => f.full_name)).toEqual(['Dr Iyer', 'Dr Rao']);
  });
  it('rejects a teacher who is not faculty', async () => {
    await expect(inA((tx) => createOffering(tx, A, { sectionId: secA, courseId: c1, facultyId: NOT_FACULTY }))).rejects.toMatchObject({ code: 'invalid' });
  });
  it('creates offerings once per section and course', async () => {
    o1 = await inA((tx) => createOffering(tx, A, { sectionId: secA, courseId: c1, facultyId: F1 }));
    o2 = await inA((tx) => createOffering(tx, A, { sectionId: secA, courseId: c2, facultyId: F2 }));
    o3 = await inA((tx) => createOffering(tx, A, { sectionId: secB, courseId: c1, facultyId: F1 })); // same teacher, other section
    await expect(inA((tx) => createOffering(tx, A, { sectionId: secA, courseId: c1, facultyId: F2 }))).rejects.toMatchObject({ code: 'conflict' });
    const list = await inA((tx) => listOfferings(tx, secA));
    expect(list.map((o) => [o.course_code, o.required_periods, o.scheduled_periods])).toEqual([['CS501', 3, 0], ['CS502', 4, 0]]);
  });
  it('seeds a default bell schedule once', async () => {
    const p = await inA((tx) => listPeriods(tx, A));
    expect(p).toHaveLength(8); expect(p[0]).toMatchObject({ period: 1, starts_at: '09:00:00' });
    expect(await inA((tx) => listPeriods(tx, A))).toHaveLength(8);
  });
  it('places periods and shows the section week', async () => {
    await inA((tx) => setSlot(tx, A, { offeringId: o1, weekday: 1, period: 1, room: 'R-101' }));
    await inA((tx) => setSlot(tx, A, { offeringId: o2, weekday: 1, period: 2, room: 'LAB-1' }));
    const week = await inA((tx) => timetable(tx, { sectionId: secA }));
    expect(week.map((w) => [w.weekday, w.period, w.course_code, w.room])).toEqual([[1, 1, 'CS501', 'R-101'], [1, 2, 'CS502', 'LAB-1']]);
    expect((await inA((tx) => listOfferings(tx, secA))).find((o) => o.course_code === 'CS501')?.scheduled_periods).toBe(1);
  });
  it('blocks a second class for the same section in the same period', async () => {
    await expect(inA((tx) => setSlot(tx, A, { offeringId: o2, weekday: 1, period: 1 }))).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('already has CS501') });
  });
  it('blocks a teacher who would be in two places at once', async () => {
    await expect(inA((tx) => setSlot(tx, A, { offeringId: o3, weekday: 1, period: 1 }))).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('Dr Rao is already teaching CSE A') });
  });
  it('blocks a room used twice, ignoring letter case', async () => {
    await expect(inA((tx) => setSlot(tx, A, { offeringId: o3, weekday: 1, period: 3, room: 'r-101' }))).resolves.toBeTruthy();
    await expect(inA((tx) => setSlot(tx, A, { offeringId: o2, weekday: 1, period: 3, room: 'R-101' }))).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('Room R-101 is already used') });
  });
  it('shows a teacher their own week across sections, and frees a slot when removed', async () => {
    const week = await inA((tx) => timetable(tx, { facultyId: F1 }));
    expect(week.map((w) => w.period)).toEqual([1, 3]);
    await inA((tx) => removeSlot(tx, week[0]!.id));
    await expect(inA((tx) => setSlot(tx, A, { offeringId: o3, weekday: 1, period: 1 }))).resolves.toBeTruthy();
    await expect(inA((tx) => removeSlot(tx, '11111111-1111-4111-8111-111111111111'))).rejects.toMatchObject({ code: 'not_found' });
  });
  it('the database itself refuses a clash that slips past the checks', async () => {
    const dup = db.exec(`set role erp_app; select set_config('app.college_id','${A}',false);
      insert into acad.timetable_slots(college_id, offering_id, section_id, faculty_id, academic_year_id, weekday, period)
      select '${A}', o.id, o.section_id, o.faculty_id, '${year}', 1, 2 from acad.offerings o where o.id = '${o2}'; reset role;`);
    await expect(dup).rejects.toThrow(/duplicate key|unique/);
    await db.exec('reset role');
  });
});

describe('tenant isolation', () => {
  it('another college sees none of it, and cannot book against these offerings', async () => {
    const seen = await inB(async (tx) => ({
      courses: (await tx.query('select 1 from acad.courses')).rows.length, sections: (await tx.query('select 1 from acad.sections')).rows.length,
      slots: (await tx.query('select 1 from acad.timetable_slots')).rows.length,
    }));
    expect(seen).toEqual({ courses: 0, sections: 0, slots: 0 });
    const off = (await db.query<{ id: string }>('select id from acad.offerings limit 1')).rows[0]!.id;
    await expect(inB((tx) => setSlot(tx, B, { offeringId: off, weekday: 2, period: 1 }))).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('degrees and streams', () => {
  it('adds a degree, then streams that become programs', async () => {
    const { createDegree, createStream, listDegrees } = await import('../src/modules/academics/degrees');
    const btech = await inA((tx) => createDegree(tx, A, { code: 'BTECH', name: 'B.Tech', level: 'undergraduate', durationYears: 4 }));
    const dept2 = await inA((tx) => createDepartment(tx, A, { code: 'AIML', name: 'AI and Machine Learning' }));
    const stream = await inA((tx) => createStream(tx, A, { degreeId: btech, code: 'BAIML', stream: 'AI/ML', departmentId: dept2 }));
    const list = await inA(listDegrees);
    const d = list.find((x) => x.code === 'BTECH')!;
    expect(d.streams).toEqual([{ id: stream, code: 'BAIML', stream: 'AI/ML', department_code: 'AIML', students: 0 }]);
    // the new stream is an ordinary program: classes and admissions can use it
    const progs = await inA((tx) => import('../src/modules/academics/service').then((m) => m.listPrograms(tx)));
    expect(progs.find((p) => p.code === 'BAIML')).toMatchObject({ name: 'B.Tech AI/ML', duration_years: 4, degree_code: 'BTECH', stream: 'AI/ML' });
  });
  it('rejects duplicates, unknown degrees and bad codes', async () => {
    const { createDegree, createStream } = await import('../src/modules/academics/degrees');
    await expect(inA((tx) => createDegree(tx, A, { code: 'BTECH', name: 'Again', level: 'undergraduate', durationYears: 4 }))).rejects.toMatchObject({ code: 'conflict' });
    await expect(inA((tx) => createStream(tx, A, { degreeId: '11111111-1111-4111-8111-111111111111', code: 'XX1', stream: 'Nope' }))).rejects.toMatchObject({ code: 'not_found' });
    await expect(inA((tx) => createDegree(tx, A, { code: 'bad', name: 'x y', level: 'diploma', durationYears: 3 }))).rejects.toThrow();
  });

  describe('curriculum upload', () => {
    it('reuses catalogue courses, creates new ones, and replaces the semester on re-upload', async () => {
      await course('UP101', { title: 'Existing' });
      const out = await inA((tx) => importCurriculum(tx, A, { programId: prog, regulation: 'R77', rows: [
        { semester: 1, code: 'UP101' }, { semester: 1, code: 'UP102', title: 'Fresh course', credits: 4, courseType: 'lab' }] }));
      expect(out).toEqual({ placed: 2, newCourses: 1 });
      await inA((tx) => importCurriculum(tx, A, { programId: prog, regulation: 'R77', rows: [{ semester: 2, code: 'UP101' }] }));
      const plan = await inA((tx) => curriculumFor(tx, prog, 'R77'));
      expect(plan.semesters.map((s) => [s.semester, s.courses.map((c) => c.code)])).toEqual([[1, ['UP102']], [2, ['UP101']]]);
    });
    it('rejects the whole upload when a new course has no title, leaving nothing behind', async () => {
      await expect(inA((tx) => importCurriculum(tx, A, { programId: prog, regulation: 'R78', rows: [
        { semester: 1, code: 'UP201', title: 'Ok', credits: 3 }, { semester: 1, code: 'UP202' }] }))).rejects.toThrow(/Line 3/);
      expect((await inA((tx) => curriculumFor(tx, prog, 'R78'))).semesters).toEqual([]);
    });
  });
});
