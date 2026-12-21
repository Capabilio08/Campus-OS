import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { getStudent, listStudents } from '../src/modules/students/service';
import { academicHistory, addRemark, attendanceSummary, campusInfo, feeHistory, listRemarks, performance, searchPeople } from '../src/modules/students/profile';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const FAC = '33333333-3333-4333-8333-3333333333a1';
const PE = '33333333-3333-4333-8333-3333333333a2';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));

let db: PGlite; let A = ''; let B = '';
let S1 = ''; let S2 = ''; let Y25 = ''; let Y26 = ''; let c1 = ''; let c2 = ''; let c3 = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>, user = ADMIN) => withTenant(runner, { collegeId: A, userId: user }, fn);
const inB = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: B, userId: OTHER }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other'),('${FAC}','fac@x.in','Dr Faculty'),('${PE}','pe@x.in','Coach Physical');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin One');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
  await db.exec(`
    insert into platform.memberships(college_id,user_id,role_id) select '${A}','${FAC}',id from platform.roles where college_id='${A}' and code='faculty';
    insert into platform.memberships(college_id,user_id,role_id) select '${A}','${PE}',id from platform.roles where college_id='${A}' and code='pe_coordinator';
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2025-26','2025-06-01','2026-05-31'),('${A}','2026-27','2026-06-01','2027-05-31');
    insert into acad.degrees(college_id,code,name,level,duration_years) values ('${A}','BTECH','B.Tech','undergraduate',4);
    insert into acad.programs(college_id,code,name,duration_years,degree_id,stream) select '${A}','BCSE','B.Tech CSE',4,id,'CSE' from acad.degrees where code='BTECH';`);
  Y25 = (await one<{ id: string }>(`select id from acad.academic_years where label='2025-26'`)).id;
  Y26 = (await one<{ id: string }>(`select id from acad.academic_years where label='2026-27'`)).id;
  const prog = (await one<{ id: string }>(`select id from acad.programs where code='BCSE'`)).id;
  // S1 joined 2025-26 (so second year now), S2 joined 2026-27 (first year)
  S1 = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id,phone_enc,phone_bidx) values ('${A}','25BCSE0001','Asha Reddy','${prog}','${Y25}','${pii.encrypt('9876500001')}','${pii.blindIndex('9876500001')}') returning id`)).id;
  S2 = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) values ('${A}','26BCSE0001','Bala 100% Kumar','${prog}','${Y26}') returning id`)).id;
  for (const [code, credits] of [['CS101', 3], ['CS102', 3], ['CS103', 1.5]] as const) {
    await db.exec(`insert into acad.courses(college_id,code,title,credits) values ('${A}','${code}','Course ${code}',${credits})`);
  }
  [c1, c2, c3] = (await db.query<{ id: string }>(`select id from acad.courses order by code`)).rows.map((r) => r.id) as [string, string, string];
  // the teacher teaches S1's class, so S1 is one of their students
  await db.exec(`
    insert into acad.sections(college_id,program_id,academic_year_id,semester,name) values ('${A}','${prog}','${Y25}',1,'A');
    insert into acad.section_students(college_id,section_id,student_id,academic_year_id,semester) select '${A}',id,'${S1}','${Y25}',1 from acad.sections;
    insert into acad.offerings(college_id,section_id,course_id,faculty_id) select '${A}',id,'${c1}','${FAC}' from acad.sections;`);
  await db.exec(`
    insert into exam.semester_results(college_id,student_id,semester,academic_year_id,sgpa,credits_registered,credits_earned,result) values
      ('${A}','${S1}',1,'${Y25}',8.00,6,6,'pass'), ('${A}','${S1}',2,'${Y25}',6.00,4.5,3,'pass_with_backlog');
    insert into exam.course_results(college_id,student_id,course_id,academic_year_id,semester,mid1,mid2,internal_total,external_marks,total_marks,credits,grade,grade_points,status) values
      ('${A}','${S1}','${c1}','${Y25}',1,20,22,25,60,85,3,'A+',9,'pass'),
      ('${A}','${S1}','${c2}','${Y25}',1,18,19,22,50,72,3,'A',8,'pass'),
      ('${A}','${S1}','${c1}','${Y26}',3,15,16,18,null,null,3,null,null,'in_progress');
    insert into exam.course_results(college_id,student_id,course_id,academic_year_id,semester,internal_total,external_marks,total_marks,credits,grade,grade_points,status) values
      ('${A}','${S1}','${c3}','${Y25}',2,10,12,22,1.5,'F',0,'fail');
    insert into fin.fee_ledger(college_id,student_id,academic_year_id,fee_type,description,amount_due,due_on,amount_paid,paid_on,receipt_no,status) values
      ('${A}','${S1}','${Y25}','tuition','Tuition - Term 1',45000,'2025-07-15',45000,'2025-07-10','R1','paid'),
      ('${A}','${S1}','${Y26}','tuition','Tuition - Term 1',45000,'2026-07-15',45000,'2026-07-12','R2','paid'),
      ('${A}','${S1}','${Y26}','tuition','Tuition - Term 2',45000,'2026-12-15',20000,'2026-12-10','R3','partial'),
      ('${A}','${S1}','${Y26}','hostel','Hostel fee',30000,'2027-12-15',0,null,null,'due'),
      ('${A}','${S1}','${Y26}','fine','Library fine',300,'2026-11-01',0,null,null,'due'),
      ('${A}','${S1}','${Y26}','lab','Lab fee (waived)',1500,'2026-08-01',0,null,null,'waived');
    insert into att.course_attendance(college_id,student_id,course_id,academic_year_id,semester,classes_held,classes_attended) values
      ('${A}','${S1}','${c1}','${Y25}',2,40,38), ('${A}','${S1}','${c1}','${Y26}',3,40,36), ('${A}','${S1}','${c2}','${Y26}',3,40,24);
    insert into campus.student_services(college_id,student_id,residence,hostel_block,room_no,transport) values ('${A}','${S1}','hostel','A','204','none');
    insert into perf.capabilio_snapshots(college_id,student_id,overall_score,aptitude,coding,communication,domain_skills,problem_solving,arena_rating,challenges_solved,streak_days,college_percentile,trend)
      values ('${A}','${S1}',72,70,80,60,75,74,1450,120,9,81,'[60,64,68,72]');`);
});

describe('profile header', () => {
  it('shows names, phones, stream and year of study', async () => {
    await db.exec(`insert into sis.guardians(college_id,student_id,name,relation,phone_enc) values
      ('${A}','${S1}','Ravi Reddy','father','${pii.encrypt('9000000001')}'), ('${A}','${S1}','Sita Reddy','mother','${pii.encrypt('9000000002')}')`);
    const p = (await inA((tx) => getStudent(tx, pii, S1)))!;
    expect(p).toMatchObject({ full_name: 'Asha Reddy', student_phone: '9876500001', parent_phone: '9000000001', father_name: 'Ravi Reddy', mother_name: 'Sita Reddy',
      stream: 'CSE', degree_name: 'B.Tech', year_of_study: 2, current_semester: 3, photo_document_id: null });
    expect((await inA((tx) => getStudent(tx, pii, S2)))).toMatchObject({ year_of_study: 1, current_semester: 1, father_name: null, parent_phone: null });
    expect(p).not.toHaveProperty('category');
  });
  it('the list has no category, and shows stream and year of study', async () => {
    const r = (await inA((tx) => listStudents(tx, pii, {}))).rows[0]!;
    expect(r).not.toHaveProperty('category');
    expect(r).toMatchObject({ stream: 'CSE', program_name: 'B.Tech CSE' });
  });
});

describe('academic history', () => {
  it('computes CGPA as the credit-weighted average and lists backlogs', async () => {
    const h = await inA((tx) => academicHistory(tx, S1));
    expect(h.cgpa).toBe(7.14); // (8*6 + 6*4.5) / 10.5 = 7.142857
    expect(h.credits_earned).toBe(9); expect(h.credits_registered).toBe(10.5);
    expect(h.backlogs).toEqual([{ course_code: 'CS103', title: 'Course CS103', semester: 2, year_label: '2025-26', status: 'fail' }]);
    expect(h.semesters.map((s) => [s.semester, s.sgpa, s.courses.length])).toEqual([[1, 8, 2], [2, 6, 1]]);
  });
  it('shows mid, internal, external and total marks per course', async () => {
    const c = (await inA((tx) => academicHistory(tx, S1))).semesters[0]!.courses[0]!;
    expect(c).toMatchObject({ course_code: 'CS101', mid1: 20, mid2: 22, internal_total: 25, external_marks: 60, total_marks: 85, grade: 'A+', status: 'pass' });
  });
  it('filters by year without changing the CGPA, and lists the semester in progress', async () => {
    const h = await inA((tx) => academicHistory(tx, S1, Y26));
    expect(h.semesters).toEqual([]); expect(h.cgpa).toBe(7.14);
    expect(h.ongoing).toMatchObject({ semester: 3, year_label: '2026-27', result: 'in_progress' });
    expect(h.ongoing!.courses[0]).toMatchObject({ mid1: 15, mid2: 16, external_marks: null });
    expect((await inA((tx) => academicHistory(tx, S1, Y25))).semesters).toHaveLength(2);
  });
  it('is empty and unharmed for a first-year student, and 404 for an unknown one', async () => {
    expect(await inA((tx) => academicHistory(tx, S2))).toMatchObject({ cgpa: null, backlogs: [], semesters: [], ongoing: null });
    await expect(inA((tx) => academicHistory(tx, '11111111-1111-4111-8111-111111111111'))).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('fees', () => {
  it('totals what is due, paid, outstanding and overdue, and ignores waived items', async () => {
    const f = await inA((tx) => feeHistory(tx, S1));
    expect(f.summary.total_due).toBe(45000 * 3 + 30000 + 300); // waived lab fee excluded
    expect(f.summary.total_paid).toBe(45000 + 45000 + 20000);
    expect(f.summary.outstanding).toBe(25000 + 30000 + 300);
    expect(f.summary.overdue).toBe(25000 + 300); // term 2 and the fine are past due; hostel is due next year
    expect(f.summary.fines_outstanding).toBe(300);
    expect(f.items.find((i) => i.description.includes('waived'))).toMatchObject({ outstanding: 0, overdue: false });
    expect(f.byType.find((t) => t.fee_type === 'tuition')).toMatchObject({ due: 135000, paid: 110000, outstanding: 25000 });
  });
});

describe('attendance', () => {
  it('reports the latest year only, per course and overall, and flags shortage', async () => {
    const a = await inA((tx) => attendanceSummary(tx, S1));
    expect(a.overall).toBe(75); expect(a.held).toBe(80); expect(a.attended).toBe(60);
    expect(a.courses.map((c) => [c.course_code, c.percent, c.short])).toEqual([['CS101', 90, false], ['CS102', 60, true]]);
    expect(a.short).toBe(false); // exactly 75% meets the minimum
  });
  it('has no figure when there is no attendance yet', async () => {
    expect(await inA((tx) => attendanceSummary(tx, S2))).toMatchObject({ overall: null, courses: [], short: false });
  });
});

describe('hostel, bus and performance', () => {
  it('shows residence and hostel dues only to people who may see fees', async () => {
    const withFees = await inA((tx) => campusInfo(tx, S1, true));
    expect(withFees).toMatchObject({ residence: 'hostel', hostel_block: 'A', room_no: '204', transport: 'none', total_outstanding: 30000 });
    expect(withFees.dues).toHaveLength(1);
    const without = await inA((tx) => campusInfo(tx, S1, false));
    expect(without.dues).toEqual([]); expect(without.total_outstanding).toBe(0); expect(without.residence).toBe('hostel');
  });
  it('returns the performance snapshot, or null', async () => {
    expect(await inA((tx) => performance(tx, S1))).toMatchObject({ overall_score: 72, arena_rating: 1450, trend: [60, 64, 68, 72], source: 'sample' });
    expect(await inA((tx) => performance(tx, S2))).toBeNull();
  });
});

describe('remarks', () => {
  it('records the author and their role at the time, newest first', async () => {
    await inA((tx) => addRemark(tx, A, FAC, S1, { category: 'academic', sentiment: 'positive', body: 'Excellent in the data structures lab.' }), FAC);
    await inA((tx) => addRemark(tx, A, PE, S1, { category: 'physical', sentiment: 'positive', body: 'Represented the college in volleyball.' }), PE);
    await inA((tx) => addRemark(tx, A, ADMIN, S1, { category: 'discipline', sentiment: 'concern', body: 'Late to two morning classes this month.' }));
    const r = await inA((tx) => listRemarks(tx, S1));
    expect(r.map((x) => [x.author, x.author_role, x.category])).toEqual([['Admin One', 'principal_admin', 'discipline'], ['Coach Physical', 'pe_coordinator', 'physical'], ['Dr Faculty', 'faculty', 'academic']]);
  });
  it('validates input and can never be edited or deleted', async () => {
    await expect(inA((tx) => addRemark(tx, A, FAC, S1, { category: 'academic', sentiment: 'positive', body: 'x' }))).rejects.toThrow();
    await expect(inA((tx) => addRemark(tx, A, FAC, S1, { category: 'gossip', sentiment: 'positive', body: 'valid text here' }))).rejects.toThrow();
    await expect(inA((tx) => addRemark(tx, A, FAC, '11111111-1111-4111-8111-111111111111', { category: 'general', sentiment: 'neutral', body: 'valid text here' }))).rejects.toMatchObject({ code: 'not_found' });
    await expect(db.exec(`update sis.student_remarks set body='changed'`)).rejects.toThrow(/append-only/);
    await expect(db.exec(`delete from sis.student_remarks`)).rejects.toThrow(/append-only/);
  });
});

describe('people search', () => {
  const all = { students: true, staff: true };
  it('finds students by name, admission number or phone, and requires two characters', async () => {
    expect((await inA((tx) => searchPeople(tx, pii, 'asha', all))).students.map((s) => s.admission_no)).toEqual(['25BCSE0001']);
    expect((await inA((tx) => searchPeople(tx, pii, '25bcse', all))).students).toHaveLength(1);
    expect((await inA((tx) => searchPeople(tx, pii, '98765 00001', all))).students.map((s) => s.full_name)).toEqual(['Asha Reddy']);
    expect(await inA((tx) => searchPeople(tx, pii, 'a', all))).toEqual({ students: [], staff: [] });
  });
  it('treats % and _ as ordinary characters, so they cannot match everything', async () => {
    expect((await inA((tx) => searchPeople(tx, pii, '%%', all))).students).toEqual([]);
    expect((await inA((tx) => searchPeople(tx, pii, '100%', all))).students.map((s) => s.full_name)).toEqual(['Bala 100% Kumar']);
  });
  it('returns only the kinds the caller may see', async () => {
    await db.exec(`insert into hr.staff(college_id,user_id,employee_no,kind,designation) values ('${A}','${FAC}','T0001','teaching','Professor')`);
    expect((await inA((tx) => searchPeople(tx, pii, 'faculty', all))).staff.map((s) => s.employee_no)).toEqual(['T0001']);
    expect((await inA((tx) => searchPeople(tx, pii, 'faculty', { students: true, staff: false }))).staff).toEqual([]);
    expect((await inA((tx) => searchPeople(tx, pii, 'asha', { students: false, staff: true }))).students).toEqual([]);
  });
  it('another college finds nothing', async () => {
    expect(await inB((tx) => searchPeople(tx, pii, 'asha', all))).toEqual({ students: [], staff: [] });
    expect(await inB((tx) => academicHistory(tx, S1)).catch((e) => e.code)).toBe('not_found');
  });
});
