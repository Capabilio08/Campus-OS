import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDepartment } from '../src/modules/academics/catalog';
import { createProgram, createYear } from '../src/modules/academics/service';
import {
  facultyAttendance, facultyCollegePerformance, facultyDashboard, facultyDepartments, facultyTeaching, getFaculty, listFaculty,
} from '../src/modules/hr/faculty';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000d1';
const OTHER = '00000000-0000-0000-0000-0000000000d9';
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
const id = (sql: string) => db.query<{ id: string }>(sql).then((r) => r.rows[0]!.id);
const TODAY = `(now() at time zone 'Asia/Kolkata')::date`;
let hod = ''; let anita = ''; let ravi = ''; let anitaUser = ''; let raviUser = ''; let deptId = '';

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = await id(`select id from platform.colleges where code='col-a'`);
  B = await id(`select id from platform.colleges where code='col-b'`);
  deptId = await inA((tx) => createDepartment(tx, A, { code: 'CSE', name: 'Computer Science' }));
  const year = await inA((tx) => createYear(tx, A, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' }));
  const prog = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech CSE', durationYears: 4 }));
  await db.exec(`
    insert into platform.users(id, email, full_name) values
      (gen_random_uuid(), 'hod@x.test', 'Dr Hari Head'), (gen_random_uuid(), 'anita@x.test', 'Anita Rao'),
      (gen_random_uuid(), 'ravi@x.test', 'Ravi Kumar'), (gen_random_uuid(), 'clerk@x.test', 'Chitra Clerk');
    insert into hr.staff(college_id, user_id, employee_no, kind, department_id, designation)
      select '${A}', u.id, v.no, v.kind, '${deptId}', v.des from platform.users u join (values
        ('hod@x.test','T0001','teaching','Professor and Head of Department'), ('anita@x.test','T0002','teaching','Assistant Professor'),
        ('ravi@x.test','T0003','teaching','Assistant Professor'), ('clerk@x.test','N0001','non_teaching','Clerk')) v(email,no,kind,des) on v.email = u.email;`);
  hod = await id(`select id from hr.staff where employee_no='T0001'`);
  anita = await id(`select id from hr.staff where employee_no='T0002'`);
  ravi = await id(`select id from hr.staff where employee_no='T0003'`);
  anitaUser = await id(`select user_id as id from hr.staff where id='${anita}'`);
  raviUser = await id(`select user_id as id from hr.staff where id='${ravi}'`);

  // Anita teaches Monday periods 1 and 2 of one course, in one section. Periods are an hour each, period 3 is free.
  await db.exec(`
    insert into acad.periods(college_id, period, label, starts_at, ends_at) values
      ('${A}',1,'P1','09:00','10:00'), ('${A}',2,'P2','10:00','11:00'), ('${A}',3,'P3','11:15','12:15');
    insert into acad.courses(id, college_id, code, title, department_id, credits) values ('00000000-0000-4000-8000-0000000000c1','${A}','CS101','Programming','${deptId}',3);
    insert into acad.sections(id, college_id, program_id, academic_year_id, semester, name) values ('00000000-0000-4000-8000-0000000000e1','${A}','${prog}','${year}',1,'A');
    insert into acad.offerings(id, college_id, section_id, course_id, faculty_id) values ('00000000-0000-4000-8000-0000000000f1','${A}','00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-0000000000c1','${anitaUser}');
    insert into acad.timetable_slots(college_id, offering_id, section_id, faculty_id, academic_year_id, weekday, period, room) values
      ('${A}','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000e1','${anitaUser}','${year}',1,1,'R1'),
      ('${A}','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000e1','${anitaUser}','${year}',1,2,'R1');
    insert into hr.staff_attendance(college_id, staff_id, day, status) values
      ('${A}','${hod}',${TODAY},'present'), ('${A}','${anita}',${TODAY},'on_leave'),
      ('${A}','${anita}',${TODAY} - 1,'present'), ('${A}','${anita}',${TODAY} - 2,'present'), ('${A}','${anita}',${TODAY} - 3,'absent');
    insert into acad.substitutions(college_id, on_date, period, offering_id, section_id, original_faculty_id, substitute_faculty_id, reason)
      values ('${A}', ${TODAY}, 1, '00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000e1', '${anitaUser}', '${raviUser}', 'Faculty on approved leave');`);
  await inA((tx) => tx.query('update hr.staff set phone_enc = $2 where id = $1', [anita, pii.encrypt('9876500001')]));
}, 60000);

describe('faculty dashboard and departments', () => {
  it('counts only teaching staff, and tells present, on leave and not marked apart', async () => {
    const d = await inA(facultyDashboard);
    expect(d).toMatchObject({ total: 3, present: 1, onLeave: 1, absent: 0, notMarked: 1 });
  });
  it('gives each department a card with its head and counts', async () => {
    const cards = await inA(facultyDepartments);
    expect(cards).toEqual([{ id: deptId, code: 'CSE', name: 'Computer Science', total: 3, present: 1, on_leave: 1, hod: 'Dr Hari Head' }]);
  });
  it('lists the head first, then by name, and filters by search', async () => {
    const all = await inA((tx) => listFaculty(tx, { departmentId: deptId }));
    expect(all.map((f) => f.employee_no)).toEqual(['T0001', 'T0002', 'T0003']);
    expect(all.map((f) => f.today)).toEqual(['present', 'on_leave', null]);
    expect((await inA((tx) => listFaculty(tx, { q: 'ravi' }))).map((f) => f.employee_no)).toEqual(['T0003']);
  });
});

describe('a faculty profile', () => {
  it('shows the contact number decrypted, and hides non-teaching staff and other colleges', async () => {
    expect(await inA((tx) => getFaculty(tx, pii, anita))).toMatchObject({ full_name: 'Anita Rao', employee_no: 'T0002', phone: '9876500001', email: 'anita@x.test', today: 'on_leave' });
    expect(await inA(async (tx) => getFaculty(tx, pii, await id(`select id from hr.staff where employee_no='N0001'`)))).toBeNull();
    expect(await inB((tx) => getFaculty(tx, pii, anita))).toBeNull();
    expect(await inB((tx) => listFaculty(tx, {}))).toEqual([]);
  });
  it('works out subjects, weekly and daily hours, and free hours', async () => {
    const t = await inA((tx) => facultyTeaching(tx, anitaUser));
    expect(t.subjects).toMatchObject([{ course_code: 'CS101', section: 'A', semester: 1, periods_per_week: 2 }]);
    expect(t.workload.weekly_hours).toBe(2);
    expect(t.workload.average_daily_hours).toBe(2);
    const monday = t.workload.days[0]!;
    expect(monday).toMatchObject({ weekday: 1, classes: 2, hours: 2, free_periods: 1, free_hours: 1 });
    expect(t.workload.days[1]).toMatchObject({ classes: 0, hours: 0, free_periods: 3, free_hours: 3 });
  });
  it('shows substitutions from both sides', async () => {
    const away = await inA((tx) => facultyTeaching(tx, anitaUser));
    expect(away.covers).toMatchObject([{ direction: 'covered_by', other: 'Ravi Kumar', course_code: 'CS101' }]);
    const cover = await inA((tx) => facultyTeaching(tx, raviUser));
    expect(cover.covers).toMatchObject([{ direction: 'covering', other: 'Anita Rao' }]);
  });
  it('counts approved leave outside attendance, but absence against it', async () => {
    const a = await inA((tx) => facultyAttendance(tx, anita));
    expect(a.summary).toMatchObject({ present: 2, on_leave: 1, absent: 1, attendance_percent: 66.7 });
    expect(a.days).toHaveLength(4);
  });
  it('rejects a second substitute for the same class period', async () => {
    await expect(db.exec(`insert into acad.substitutions(college_id, on_date, period, offering_id, section_id, original_faculty_id, substitute_faculty_id)
      values ('${A}', ${TODAY}, 1, '00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000e1', '${anitaUser}', '${raviUser}')`)).rejects.toThrow();
  });
  it('reports a class with no students or marks without failing, and none for a teacher with no classes', async () => {
    const p = await inA((tx) => facultyCollegePerformance(tx, anitaUser));
    expect(p.classes).toMatchObject([{ course_code: 'CS101', students: 0, attendance_percent: null, mid1_percent: null }]);
    expect(p.overall).toMatchObject({ students: 0, attendance_percent: null });
    expect((await inA((tx) => facultyCollegePerformance(tx, raviUser))).classes).toEqual([]);
  });
  it('averages attendance and mid marks over the students taught', async () => {
    const year = await id(`select id from acad.academic_years limit 1`); const prog = await id(`select id from acad.programs limit 1`);
    const s1 = await id(`insert into sis.students(college_id, admission_no, full_name, program_id, academic_year_id) values ('${A}','26CSE0001','Student One','${prog}','${year}') returning id`);
    const s2 = await id(`insert into sis.students(college_id, admission_no, full_name, program_id, academic_year_id) values ('${A}','26CSE0002','Student Two','${prog}','${year}') returning id`);
    const course = '00000000-0000-4000-8000-0000000000c1';
    await db.exec(`
      insert into acad.section_students(college_id, section_id, student_id, academic_year_id, semester) values
        ('${A}','00000000-0000-4000-8000-0000000000e1','${s1}','${year}',1), ('${A}','00000000-0000-4000-8000-0000000000e1','${s2}','${year}',1);
      insert into exam.course_results(college_id, student_id, course_id, academic_year_id, semester, mid1, mid2, credits, status) values
        ('${A}','${s1}','${course}','${year}',1,20,22,3,'in_progress'), ('${A}','${s2}','${course}','${year}',1,10,12,3,'in_progress'); -- mid-term tests are out of 25
      insert into att.course_attendance(college_id, student_id, course_id, academic_year_id, semester, classes_held, classes_attended) values
        ('${A}','${s1}','${course}','${year}',1,40,38), ('${A}','${s2}','${course}','${year}',1,40,20);`);
    const p = await inA((tx) => facultyCollegePerformance(tx, anitaUser));
    expect(p.classes[0]).toMatchObject({ students: 2, attendance_percent: 72.5, below_75: 1, mid1_percent: 60, mid2_percent: 68 });
    expect(p.overall).toMatchObject({ students: 2, attendance_percent: 72.5, below_75: 1 });
  });
});
