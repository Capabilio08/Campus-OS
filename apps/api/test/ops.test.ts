import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { attendanceDashboard, classDetail, liveBoard, roster, shortageList, takeAttendance } from '../src/modules/ops/attendance';
import { collectFee, defaulters, feesDashboard } from '../src/modules/ops/fees';
import { addComplaint, hostelDashboard, resolveComplaint } from '../src/modules/ops/hostel';
import { addBook, issueBook, libraryDashboard, listBooks, listIssues, returnBook } from '../src/modules/ops/library';
import { listPayments, paymentsDashboard, reconcile, refund } from '../src/modules/ops/payments';
import { addApplicant, addDrive, driveDetail, placementsDashboard, setApplicationStatus } from '../src/modules/ops/placements';
import { mySheets, pendingReviews, reviewSheet, saveSheet, sheet } from '../src/modules/ops/marks';
import { decideLeave, listLeave, leaveOverview, requestLeave } from '../src/modules/ops/leave';
import { contactVisibility, exportMyData, getPreferences, savePreferences } from '../src/modules/ops/prefs';
import { addPublication, myProfile, removePublication, saveMyProfile } from '../src/modules/ops/profile';
import { roleMatrix, setRolePermission } from '../src/modules/ops/roles';
import { addRoute, transportDashboard } from '../src/modules/ops/transport';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const FAC = '33333333-3333-4333-8333-3333333333b1';
let db: PGlite; let A = ''; let S1 = ''; let S2 = ''; let off = ''; let off2 = ''; let sec = ''; let ledger = '';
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
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${FAC}','f@x.in','Dr Faculty');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin One');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  await db.exec(`
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2026-27','2026-06-01','2027-05-31');
    insert into acad.programs(college_id,code,name,duration_years) values ('${A}','BCSE','B.Tech CSE',4);
    insert into acad.courses(college_id,code,title,credits) values ('${A}','CS101','Programming',3);`);
  const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
  const p = (await one<{ id: string }>(`select id from acad.programs`)).id;
  const c = (await one<{ id: string }>(`select id from acad.courses`)).id;
  S1 = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) values ('${A}','26BCSE0001','Asha Reddy','${p}','${y}') returning id`)).id;
  S2 = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) values ('${A}','26BCSE0002','Bala Kumar','${p}','${y}') returning id`)).id;
  sec = (await one<{ id: string }>(`insert into acad.sections(college_id,program_id,academic_year_id,semester,name) values ('${A}','${p}','${y}',1,'A') returning id`)).id;
  await db.exec(`insert into acad.section_students(college_id,section_id,student_id,academic_year_id,semester) values ('${A}','${sec}','${S1}','${y}',1),('${A}','${sec}','${S2}','${y}',1)`);
  off = (await one<{ id: string }>(`insert into acad.offerings(college_id,section_id,course_id,faculty_id) values ('${A}','${sec}','${c}','${FAC}') returning id`)).id;
  await db.exec(`insert into acad.courses(college_id,code,title,credits) values ('${A}','CS102','Maths',3)`);
  const c2 = (await one<{ id: string }>(`select id from acad.courses where code='CS102'`)).id;
  off2 = (await one<{ id: string }>(`insert into acad.offerings(college_id,section_id,course_id,faculty_id) values ('${A}','${sec}','${c2}','${FAC}') returning id`)).id;
  await db.exec(`
    insert into acad.periods(college_id,period,label,starts_at,ends_at) values ('${A}',1,'Period 1','09:00','09:50'),('${A}',2,'Period 2','09:50','10:40');
    insert into acad.timetable_slots(college_id,offering_id,section_id,faculty_id,academic_year_id,weekday,period) values
      ('${A}','${off}','${sec}','${FAC}','${y}',1,1), ('${A}','${off2}','${sec}','${FAC}','${y}',1,2);`);
  ledger = (await one<{ id: string }>(`insert into fin.fee_ledger(college_id,student_id,academic_year_id,fee_type,description,amount_due,due_on,status) values ('${A}','${S1}','${y}','tuition','Tuition term 1',45000,'2026-01-01','due') returning id`)).id;
});

describe('fees and payments', () => {
  it('shows an overdue balance, then moves it down with partial payments', async () => {
    expect((await inA(defaulters)).rows[0]).toMatchObject({ admission_no: '26BCSE0001', outstanding: 45000 });
    const r = await inA((tx) => collectFee(tx, A, S1, { ledgerId: ledger, amount: 20000, method: 'upi' }));
    expect(r.outstanding).toBe(25000);
    expect((await inA(feesDashboard)).totals).toMatchObject({ paid: 20000, outstanding: 25000 });
    await inA((tx) => collectFee(tx, A, S1, { ledgerId: ledger, amount: 25000, method: 'cash' }));
    expect((await inA((tx) => defaulters(tx))).total).toBe(0);
  });
  it('refuses an overpayment and a payment on a settled fee', async () => {
    await expect(inA((tx) => collectFee(tx, A, S1, { ledgerId: ledger, amount: 1, method: 'upi' }))).rejects.toThrow(/already paid/);
  });
  it('reconciles payments, and a refund puts the amount back on the fee line', async () => {
    expect((await inA(paymentsDashboard)).unreconciled.count).toBe(2);
    const rows = (await inA((tx) => listPayments(tx, { reconciled: 'no' }))).rows;
    expect(await inA((tx) => reconcile(tx, [rows[0]!.id]))).toBe(1);
    await inA((tx) => refund(tx, rows.find((x) => x.method === 'cash')!.id));
    expect((await inA(feesDashboard)).totals.outstanding).toBe(25000);
    await expect(inA((tx) => refund(tx, rows.find((x) => x.method === 'cash')!.id))).rejects.toThrow(/settled/);
  });
});

describe('attendance', () => {
  it('records a class, moves totals, and refuses the same class twice', async () => {
    const date = '2026-12-07';
    expect((await inA((tx) => roster(tx, off, date, 1))).students).toHaveLength(2);
    expect(await inA((tx) => takeAttendance(tx, A, FAC, { offeringId: off, heldOn: date, period: 1, absentIds: [S2] }))).toMatchObject({ present: 1, absent: 1 });
    await expect(inA((tx) => takeAttendance(tx, A, FAC, { offeringId: off, heldOn: date, period: 1, absentIds: [] }))).rejects.toThrow(/already taken/);
    const dash = await inA(attendanceDashboard);
    expect(dash).toMatchObject({ students: 2, shortage: 1 });
    expect((await inA((tx) => shortageList(tx))).rows[0]).toMatchObject({ admission_no: '26BCSE0002', percent: 0 });
    expect((await inA((tx) => roster(tx, off, date, 1))).students.find((s) => s.id === S2)!.present).toBe(false);
  });
  it('does not accept a future date', async () => {
    await expect(inA((tx) => takeAttendance(tx, A, FAC, { offeringId: off, heldOn: '2099-01-01', period: 1 }))).rejects.toThrow(/future/);
  });
});

describe('library', () => {
  it('lends, blocks when no copy is left, and fines a late return', async () => {
    const book = await inA((tx) => addBook(tx, A, { isbn: '9780000001', title: 'Compilers', author: 'Aho', copies: 1 }));
    await expect(inA((tx) => addBook(tx, A, { isbn: '9780000001', title: 'Dup', author: 'X Y', copies: 1 }))).rejects.toThrow(/already/);
    await inA((tx) => issueBook(tx, A, { bookId: book, admissionNo: '26bcse0001' }));
    await expect(inA((tx) => issueBook(tx, A, { bookId: book, admissionNo: '26BCSE0002' }))).rejects.toThrow(/Every copy/);
    expect((await inA((tx) => listBooks(tx, { q: 'compil' }))).rows[0]).toMatchObject({ available: 0 });
    await db.exec(`update library.issues set issued_on = current_date - 20, due_on = current_date - 6`);
    expect((await inA(libraryDashboard)).overdue).toBe(1);
    const id = (await inA((tx) => listIssues(tx, { view: 'overdue' }))).rows[0]!.id;
    expect(await inA((tx) => returnBook(tx, id))).toEqual({ fine: 12 });
    await expect(inA((tx) => returnBook(tx, id))).rejects.toThrow(/already returned/);
    await expect(inA((tx) => issueBook(tx, A, { bookId: book, admissionNo: 'NOPE999' }))).rejects.toThrow(/No student/);
  });
});

describe('placements', () => {
  it('adds a drive, takes applicants and records offers', async () => {
    const drive = await inA((tx) => addDrive(tx, A, { company: 'Acme Works', role: 'Engineer', ctcLpa: 6, driveOn: '2099-01-01', minCgpa: 7 }));
    await inA((tx) => addApplicant(tx, A, drive, { admissionNo: '26BCSE0001' }));
    await expect(inA((tx) => addApplicant(tx, A, drive, { admissionNo: '26BCSE0001' }))).rejects.toThrow(/already applied/);
    const app = (await inA((tx) => driveDetail(tx, drive))).applications[0]!;
    await inA((tx) => setApplicationStatus(tx, app.id, { status: 'offered' }));
    expect(await inA(placementsDashboard)).toMatchObject({ offers: 1, placedStudents: 1, highestCtc: 6 });
  });
  it('turns away a student below the drive CGPA', async () => {
    const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
    await db.exec(`insert into exam.semester_results(college_id,student_id,semester,academic_year_id,sgpa,credits_registered,credits_earned,result) values ('${A}','${S2}',1,'${y}',5.5,20,20,'pass')`);
    const drive = await inA((tx) => addDrive(tx, A, { company: 'Acme Works', role: 'Analyst', ctcLpa: 8, driveOn: '2099-02-01', minCgpa: 7 }));
    await expect(inA((tx) => addApplicant(tx, A, drive, { admissionNo: '26BCSE0002' }))).rejects.toThrow(/below the 7/);
  });
});

describe('transport and hostel', () => {
  it('adds a route and flags an expiring insurance', async () => {
    const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await inA((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 40, insuranceExpiry: soon }));
    const d = await inA(transportDashboard);
    expect(d.routes).toBe(1);
    expect(d.alerts[0]).toMatchObject({ route: 'Route 1', what: 'Insurance' });
  });
  it('logs a complaint and resolves it once', async () => {
    const id = await inA((tx) => addComplaint(tx, A, { category: 'mess', body: 'Cold food', admissionNo: '26BCSE0001' }));
    expect((await inA(hostelDashboard)).openComplaints).toBe(1);
    await inA((tx) => resolveComplaint(tx, id));
    await expect(inA((tx) => resolveComplaint(tx, id))).rejects.toThrow(/Open complaint/);
  });
});

const MONDAY = '2026-12-14';
const asFaculty = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);

describe('live attendance board', () => {
  it('shows a class as missed until its teacher takes it, then who took it and the percentage', async () => {
    let b = await inA((tx) => liveBoard(tx, { date: MONDAY }));
    expect(b.summary).toMatchObject({ scheduled: 2, taken: 0, missed: 2 });
    expect(b.classes[0]).toMatchObject({ course_code: 'CS101', faculty_name: 'Dr Faculty', state: 'missed', session: null, mine: false });
    expect((await asFaculty((tx) => liveBoard(tx, { date: MONDAY, viewerId: FAC }))).classes[0]!.mine).toBe(true);
    const r = await asFaculty((tx) => takeAttendance(tx, A, FAC, { offeringId: off, heldOn: MONDAY, period: 1, absentIds: [] }));
    expect(r).toMatchObject({ present: 2, absent: 0, percent: 100 });
    b = await inA((tx) => liveBoard(tx, { date: MONDAY }));
    expect(b.summary).toMatchObject({ taken: 1, missed: 1, averagePercent: 100 });
    expect(b.classes[0]!.session).toMatchObject({ takenBy: 'Dr Faculty', present: 2, percent: 100 });
    expect(b.recent[0]).toMatchObject({ faculty_name: 'Dr Faculty', course_code: 'CS101' });
  });
  it('lets only the assigned teacher take a class, and nobody else, not even the administrator', async () => {
    await expect(inA((tx) => takeAttendance(tx, A, ADMIN, { offeringId: off2, heldOn: MONDAY, period: 2 }))).rejects.toThrow(/assigned/);
    await expect(inA((tx) => takeAttendance(tx, A, ADMIN, { offeringId: off2, heldOn: MONDAY, period: 0 }))).rejects.toThrow(/assigned/);
    await expect(asFaculty((tx) => takeAttendance(tx, A, FAC, { offeringId: off2, heldOn: MONDAY, period: 5 }))).rejects.toThrow(/not on the timetable/);
    await expect(asFaculty((tx) => takeAttendance(tx, A, FAC, { offeringId: off, heldOn: MONDAY, period: 1 }))).rejects.toThrow(/already taken/);
  });
  it('flags students who were in the previous class and are missing from this one', async () => {
    await asFaculty((tx) => takeAttendance(tx, A, FAC, { offeringId: off2, heldOn: MONDAY, period: 2, absentIds: [S2] }));
    const d = await inA((tx) => classDetail(tx, off2, 2, MONDAY));
    expect(d.cls.compare).toMatchObject({ droppedCount: 1, previous: { course_code: 'CS101', percent: 100 } });
    expect(d.cls.compare!.droppedOut[0]).toMatchObject({ admission_no: '26BCSE0002' });
    expect(d.roster.find((x) => x.id === S2)!.present).toBe(false);
    expect((await inA((tx) => liveBoard(tx, { date: MONDAY }))).summary.withMissing).toBe(1);
    expect((await asFaculty((tx) => liveBoard(tx, { date: MONDAY, facultyId: FAC }))).classes).toHaveLength(2);
  });
});

describe('roles and permissions', () => {
  it('lets the administrator grant and withdraw a permission for a role, but never change their own', async () => {
    await inA((tx) => setRolePermission(tx, A, 'faculty', { permission: 'library.read', granted: true }));
    let m = await inA(roleMatrix);
    expect(m.roles.find((r) => r.code === 'faculty')!.permissions).toContain('library.read');
    expect(m.roles.map((r) => r.code)).toEqual(expect.arrayContaining(['chairman', 'ceo', 'director']));
    await inA((tx) => setRolePermission(tx, A, 'faculty', { permission: 'library.read', granted: false }));
    m = await inA(roleMatrix);
    expect(m.roles.find((r) => r.code === 'faculty')!.permissions).not.toContain('library.read');
    await expect(inA((tx) => setRolePermission(tx, A, 'principal_admin', { permission: 'fees.read', granted: false }))).rejects.toThrow(/always/);
    await expect(inA((tx) => setRolePermission(tx, A, 'faculty', { permission: 'nope.nope', granted: true }))).rejects.toThrow(/Unknown/);
  });
});

describe('linking a login to a person', () => {
  it('links by email on first sign-in, then recognises the login, and leaves strangers alone', async () => {
    const login = '99999999-9999-4999-8999-999999999999';
    const first = (await db.query<{ id: string }>(`select platform.resolve_user('${login}', 'F@X.in') as id`)).rows[0]!.id;
    expect(first).toBe(FAC);
    expect((await db.query<{ id: string }>(`select platform.resolve_user('${login}', null) as id`)).rows[0]!.id).toBe(FAC);
    const stranger = '88888888-8888-4888-8888-888888888888';
    expect((await db.query<{ id: string }>(`select platform.resolve_user('${stranger}', 'nobody@x.in') as id`)).rows[0]!.id).toBe(stranger);
    expect((await db.query<{ id: string }>(`select platform.resolve_user('${stranger}', 'f@x.in') as id`)).rows[0]!.id).toBe(stranger);
  });
});

describe('what staff can see', () => {
  const HOD = '33333333-3333-4333-8333-3333333333c1';
  it('shows a teacher only the students and streams they teach, a head of department their department, and everyone else the whole college', async () => {
    await db.exec(`
      insert into platform.users(id,email,full_name) values ('${HOD}','h@x.in','Dr Head');
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${HOD}',id from platform.roles where college_id='${A}' and code='hod';
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${FAC}',id from platform.roles where college_id='${A}' and code='faculty';
      insert into acad.programs(college_id,code,name,duration_years) values ('${A}','BECE','B.Tech ECE',4);`);
    const ece = (await one<{ id: string }>(`select id from acad.programs where code='BECE'`)).id;
    const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
    const S3 = (await one<{ id: string }>(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) values ('${A}','26BECE0001','Chitra Rao','${ece}','${y}') returning id`)).id;
    const names = (rows: { admission_no: string }[]) => rows.map((r) => r.admission_no).sort();
    const asUser = <R,>(u: string, fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: u }, fn);
    const everyone = async (u: string) => names((await asUser(u, (tx) => tx.query<{ admission_no: string }>('select admission_no from sis.students'))).rows);
    expect(await everyone(ADMIN)).toContain('26BECE0001');
    expect(await everyone(FAC)).toEqual(['26BCSE0001', '26BCSE0002']);
    expect(await everyone(FAC)).not.toContain('26BECE0001');
    // the teacher takes a software class in the ECE stream: those students, and that stream, now show up
    const esec = (await one<{ id: string }>(`insert into acad.sections(college_id,program_id,academic_year_id,semester,name) values ('${A}','${ece}','${y}',1,'A') returning id`)).id;
    const c = (await one<{ id: string }>(`select id from acad.courses where code='CS101'`)).id;
    await db.exec(`insert into acad.section_students(college_id,section_id,student_id,academic_year_id,semester) values ('${A}','${esec}','${S3}','${y}',1);
      insert into acad.offerings(college_id,section_id,course_id,faculty_id) values ('${A}','${esec}','${c}','${FAC}')`);
    expect(await everyone(FAC)).toContain('26BECE0001');
    const streams = (await asUser(FAC, (tx) => tx.query<{ code: string }>('select code from acad.programs p where (select platform.scope_all()) or p.id = any(platform.scope_program_ids()) order by code'))).rows.map((r) => r.code);
    expect(streams).toEqual(['BCSE', 'BECE']);
    expect((await asUser(FAC, (tx) => tx.query<{ s: boolean }>('select platform.is_scoped_staff() as s'))).rows[0]!.s).toBe(true);
    expect((await asUser(ADMIN, (tx) => tx.query<{ s: boolean }>('select platform.is_scoped_staff() as s'))).rows[0]!.s).toBe(false);
    expect(await everyone(HOD)).toEqual([]); // no department set up for this head yet: nothing is shown, never everything
  });
});

describe('staff profile', () => {
  it('saves a profile the person writes about themselves, and tracks how complete it is', async () => {
    const asFac = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);
    expect((await asFac((tx) => myProfile(tx, FAC))).completeness.percent).toBe(0);
    await asFac((tx) => saveMyProfile(tx, A, FAC, { headline: 'Teaches databases', bio: 'Twelve years of teaching databases and distributed systems to undergraduates.', expertise: ['SQL', 'sql', 'Distributed systems'], qualifications: 'M.Tech', experienceYears: 12, officeHours: 'Tue 2-4', capabilioUrl: '' }));
    const p = await asFac((tx) => myProfile(tx, FAC));
    expect(p.profile).toMatchObject({ headline: 'Teaches databases', experience_years: 12, capabilio_url: null });
    expect(p.profile.expertise).toEqual(['SQL', 'sql', 'Distributed systems']);
    expect(p.completeness).toMatchObject({ percent: 86, missing: ['a photo'] });
    await expect(asFac((tx) => saveMyProfile(tx, A, FAC, { capabilioUrl: 'javascript:alert(1)' }))).rejects.toThrow();
  });
  it('does not let one person write another person\'s profile', async () => {
    await expect(inA((tx) => saveMyProfile(tx, A, FAC, { headline: 'Hacked' }))).rejects.toThrow();
  });
});

describe('dashboard', () => {
  it('returns only the panels the caller may see, with a point for every day', async () => {
    const { dashboardData } = await import('../src/modules/ops/dashboard');
    const d = await inA((tx) => dashboardData(tx, new Set(['payments.read', 'library.read']), 14));
    expect(d.fees!.collected).toHaveLength(14);
    expect(d.library!.issued).toHaveLength(14);
    expect(d.attendance).toBeUndefined();
    expect(d.exams).toBeUndefined();
    expect((await inA((tx) => dashboardData(tx, new Set(), 999))).days).toBe(30);
  });
});

describe('marks, from teacher to head of department', () => {
  it('lets the teacher save a draft, refuses an incomplete submit, locks on submit, and lets a reviewer approve', async () => {
    const asFac = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);
    const sh = await asFac((tx) => sheet(tx, off, FAC));
    expect(sh).toMatchObject({ canEdit: true, locked: false, card: { status: 'not_started', students: 2 } });
    expect(await asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off, rows: [{ studentId: S1, mid1: 20, mid2: 22 }, { studentId: S2, mid1: 18, mid2: null }] }))).toMatchObject({ status: 'draft', saved: 2 });
    expect((await asFac((tx) => sheet(tx, off, FAC))).students.find((s) => s.id === S1)).toMatchObject({ mid1: 20, mid2: 22, internal: 25.2 });
    await expect(asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off, submit: true, rows: [{ studentId: S1, mid1: 20, mid2: 22 }, { studentId: S2, mid1: 18, mid2: null }] }))).rejects.toThrow(/1 students still have no marks/);
    await expect(asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off, rows: [{ studentId: S1, mid1: 26, mid2: 1 }] }))).rejects.toThrow();
    expect(await asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off, submit: true, rows: [{ studentId: S1, mid1: 20, mid2: 22 }, { studentId: S2, mid1: 18, mid2: 19 }] }))).toMatchObject({ status: 'submitted' });
    await expect(asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off, rows: [{ studentId: S1, mid1: 25, mid2: 25 }] }))).rejects.toThrow(/head of department/);
    expect((await inA((tx) => pendingReviews(tx, ADMIN))).map((c) => c.offeringId)).toContain(off);
    await expect(asFac((tx) => reviewSheet(tx, FAC, { offeringId: off, decision: 'approve' }))).rejects.toThrow(/own/);
    expect(await inA((tx) => reviewSheet(tx, ADMIN, { offeringId: off, decision: 'approve' }))).toBe('approved');
    await expect(asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off, rows: [{ studentId: S1, mid1: 25, mid2: 25 }] }))).rejects.toThrow(/locked/);
    expect((await asFac((tx) => mySheets(tx, FAC))).find((c) => c.offeringId === off)).toMatchObject({ status: 'approved' });
  });
  it('sends a sheet back with a reason, and then the teacher can correct it', async () => {
    const asFac = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);
    const rows = [{ studentId: S1, mid1: 10, mid2: 10 }, { studentId: S2, mid1: 12, mid2: 12 }];
    await asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off2, submit: true, rows }));
    await expect(inA((tx) => reviewSheet(tx, ADMIN, { offeringId: off2, decision: 'return' }))).rejects.toThrow(/what needs correcting/);
    await inA((tx) => reviewSheet(tx, ADMIN, { offeringId: off2, decision: 'return', note: 'Check Bala’s second test' }));
    expect((await asFac((tx) => sheet(tx, off2, FAC))).card).toMatchObject({ status: 'returned', note: 'Check Bala’s second test' });
    expect(await asFac((tx) => saveSheet(tx, A, FAC, { offeringId: off2, rows }))).toMatchObject({ status: 'draft' });
  });
  it('does not let anyone but the assigned teacher enter marks', async () => {
    await expect(inA((tx) => saveSheet(tx, A, ADMIN, { offeringId: off2, rows: [{ studentId: S1, mid1: 1, mid2: 1 }] }))).rejects.toThrow(/assigned/);
  });
});

describe('a teacher\'s own board', () => {
  it('shows only their classes, while the comparison still uses the whole section', async () => {
    const T2 = '33333333-3333-4333-8333-3333333333d1';
    const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
    await db.exec(`
      insert into platform.users(id,email,full_name) values ('${T2}','t2@x.in','Dr Other');
      insert into acad.courses(college_id,code,title,credits) values ('${A}','CS103','Networks',3);
      insert into acad.periods(college_id,period,label,starts_at,ends_at) values ('${A}',3,'Period 3','10:50','11:40');`);
    const c3 = (await one<{ id: string }>(`select id from acad.courses where code='CS103'`)).id;
    const o3 = (await one<{ id: string }>(`insert into acad.offerings(college_id,section_id,course_id,faculty_id) values ('${A}','${sec}','${c3}','${T2}') returning id`)).id;
    await db.exec(`insert into acad.timetable_slots(college_id,offering_id,section_id,faculty_id,academic_year_id,weekday,period) values ('${A}','${o3}','${sec}','${T2}','${y}',1,3)`);
    expect((await inA((tx) => liveBoard(tx, { date: MONDAY }))).classes).toHaveLength(3);
    const mine = await withTenant(runner, { collegeId: A, userId: FAC }, (tx) => liveBoard(tx, { date: MONDAY, mineOnly: FAC, viewerId: FAC }));
    expect(mine.classes.map((c) => c.course_code)).toEqual(['CS101', 'CS102']);
    expect(mine.summary.scheduled).toBe(2);
    expect(mine.classes[1]!.compare).not.toBeNull();
  });
});

describe('home feed', () => {
  it('gives a teacher their own events and management everything', async () => {
    const { homeFeed } = await import('../src/modules/ops/home');
    const mine = await withTenant(runner, { collegeId: A, userId: FAC }, (tx) => homeFeed(tx, FAC, { scope: 'mine', payments: false, complaints: false }));
    expect(mine.every((i) => i.kind === 'marks' || i.kind === 'attendance')).toBe(true);
    const all = await inA((tx) => homeFeed(tx, ADMIN, { scope: 'all', payments: true, complaints: true }));
    expect(all.some((i) => i.kind === 'payment')).toBe(true);
    expect(all.length).toBeGreaterThanOrEqual(mine.length);
  });
});

describe('publications on a profile', () => {
  it('lets a person add and remove their own papers and research, and nobody else', async () => {
    const asFac = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);
    const id = await asFac((tx) => addPublication(tx, A, FAC, { title: 'Indexing at scale', kind: 'paper', url: 'https://example.org/p', venue: 'ICDE', year: 2024 }));
    await asFac((tx) => addPublication(tx, A, FAC, { title: 'Thesis on query planners', kind: 'thesis' }));
    expect((await asFac((tx) => myProfile(tx, FAC))).publications.map((p) => p.title)).toEqual(['Indexing at scale', 'Thesis on query planners']);
    await expect(asFac((tx) => addPublication(tx, A, FAC, { title: 'Bad link', kind: 'paper', url: 'javascript:1' }))).rejects.toThrow();
    await expect(inA((tx) => removePublication(tx, ADMIN, id))).rejects.toThrow(/not found/);
    await asFac((tx) => removePublication(tx, FAC, id));
    expect((await asFac((tx) => myProfile(tx, FAC))).publications).toHaveLength(1);
  });
});

describe('student leave and on-duty', () => {
  it('is raised by a teacher, decided by someone else, and shows on the roll', async () => {
    const asFac = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);
    const day = new Date().toISOString().slice(0, 10);
    const id = await asFac((tx) => requestLeave(tx, A, FAC, { admissionNo: '26BCSE0001', kind: 'on_duty', fromDate: day, toDate: day, reason: 'Inter-college hackathon' }));
    await expect(asFac((tx) => requestLeave(tx, A, FAC, { admissionNo: '26BCSE0001', kind: 'leave', fromDate: day, toDate: day, reason: 'Fever' }))).rejects.toThrow(/overlaps/);
    await expect(asFac((tx) => requestLeave(tx, A, FAC, { admissionNo: '26BCSE0002', kind: 'leave', fromDate: '2026-01-10', toDate: '2026-01-01', reason: 'Fever' }))).rejects.toThrow(/before/);
    expect(await inA(leaveOverview)).toMatchObject({ pending: 1 });
    await expect(asFac((tx) => decideLeave(tx, FAC, { id, decision: 'approve' }))).rejects.toThrow(/raised/);
    await expect(inA((tx) => decideLeave(tx, ADMIN, { id, decision: 'reject' }))).rejects.toThrow(/why/);
    expect(await inA((tx) => decideLeave(tx, ADMIN, { id, decision: 'approve' }))).toBe('approved');
    await expect(inA((tx) => decideLeave(tx, ADMIN, { id, decision: 'approve' }))).rejects.toThrow(/already/);
    expect(await inA(leaveOverview)).toMatchObject({ pending: 0, onDutyNow: 1 });
    expect((await inA((tx) => listLeave(tx, { status: 'approved' }))).rows[0]).toMatchObject({ full_name: 'Asha Reddy', kind: 'on_duty', days: 1 });
    const r = await inA((tx) => roster(tx, off, day, 3));
    expect(r.students.find((s) => s.id === S1)).toMatchObject({ away: 'on_duty', present: true });
  });
});

describe('preferences and privacy', () => {
  it('starts with defaults, changes only what is sent, and lets others see only the contact switches', async () => {
    const asFac = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);
    expect(await asFac((tx) => getPreferences(tx, FAC))).toMatchObject({ theme: 'light', font: 'inter', showPhone: true });
    expect(await asFac((tx) => savePreferences(tx, FAC, { theme: 'dark', textSize: 112 }))).toMatchObject({ theme: 'dark', textSize: 112, font: 'inter' });
    await asFac((tx) => savePreferences(tx, FAC, { showPhone: false }));
    expect(await asFac((tx) => getPreferences(tx, FAC))).toMatchObject({ theme: 'dark', textSize: 112, showPhone: false });
    await expect(asFac((tx) => savePreferences(tx, FAC, { font: 'comic' }))).rejects.toThrow();
    expect(await inA((tx) => contactVisibility(tx, FAC))).toEqual({ show_phone: false, show_email: true });
    expect((await inA((tx) => getPreferences(tx, ADMIN))).theme).toBe('light');
    expect(await asFac((tx) => exportMyData(tx, FAC))).toMatchObject({ person: { name: 'Dr Faculty' }, preferences: { theme: 'dark' } });
  });
});

describe('head of department: department view, subject assignment and notices', () => {
  const HOD = '33333333-3333-4333-8333-3333333333e1'; const T3 = '33333333-3333-4333-8333-3333333333e2'; const OUT = '33333333-3333-4333-8333-3333333333e3';
  const asHod = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: HOD }, fn);
  let secId = ''; let cNew = ''; let deptOther = '';
  it('lists the department’s teachers and the unstaffed subjects, then assigns and hands over a subject', async () => {
    const { departmentOverview, workload, assignSubject, notices } = await import('../src/modules/ops/department');
    const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
    await db.exec(`
      insert into acad.departments(college_id,code,name) values ('${A}','CSE','Computer Science'),('${A}','MECH','Mechanical');
      insert into platform.users(id,email,full_name) values ('${HOD}','hod@x.in','Dr Head'),('${T3}','t3@x.in','Prof Third'),('${OUT}','out@x.in','Prof Outsider');
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${HOD}',id from platform.roles where college_id='${A}' and code='hod';
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${T3}',id from platform.roles where college_id='${A}' and code='faculty';
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${OUT}',id from platform.roles where college_id='${A}' and code='faculty';`);
    const cse = (await one<{ id: string }>(`select id from acad.departments where code='CSE'`)).id; deptOther = (await one<{ id: string }>(`select id from acad.departments where code='MECH'`)).id;
    await db.exec(`
      insert into hr.staff(college_id,user_id,employee_no,kind,department_id,designation) values ('${A}','${HOD}','E001','teaching','${cse}','Professor'),('${A}','${T3}','E002','teaching','${cse}','Assistant Professor'),('${A}','${OUT}','E003','teaching','${deptOther}','Assistant Professor');
      update acad.programs set department_id='${cse}' where id = (select program_id from acad.sections where id='${sec}');
      insert into acad.courses(college_id,code,title,credits) values ('${A}','CS104','Algorithms',3);`);
    cNew = (await one<{ id: string }>(`select id from acad.courses where code='CS104'`)).id; secId = sec;
    const p = (await one<{ program_id: string }>(`select program_id from acad.sections where id='${sec}'`)).program_id;
    await db.exec(`insert into acad.curriculum_entries(college_id,program_id,regulation,semester,course_id) values ('${A}','${p}','R26',1,'${cNew}')`);
    void y;
    const d = await asHod((tx) => departmentOverview(tx, HOD));
    expect(d.department?.code).toBe('CSE');
    expect(d.staff.map((s) => s.name)).toEqual(['Dr Head', 'Prof Third']);
    expect(d.totals.unstaffed).toBe(1);
    expect(Array.isArray(d.staff[0]!.today)).toBe(true);
    expect((await asHod(workload)).filter((s) => !s.offeringId).map((s) => s.code)).toEqual(['CS104']);
    await expect(asHod((tx) => assignSubject(tx, A, { sectionId: secId, courseId: cNew, facultyId: OUT }))).rejects.toThrow(/own department/);
    expect(await asHod((tx) => assignSubject(tx, A, { sectionId: secId, courseId: cNew, facultyId: T3 }))).toMatchObject({ action: 'assigned' });
    expect(await asHod((tx) => assignSubject(tx, A, { sectionId: secId, courseId: cNew, facultyId: HOD }))).toMatchObject({ action: 'reassigned' });
    const yr = (await one<{ id: string }>(`select id from acad.academic_years`)).id; const o4 = (await one<{ id: string }>(`select id from acad.offerings where section_id='${secId}' and course_id='${cNew}'`)).id;
    await db.exec(`insert into acad.periods(college_id,period,label,starts_at,ends_at) values ('${A}',7,'Period 7','15:10','16:00') on conflict do nothing; insert into acad.timetable_slots(college_id,offering_id,section_id,faculty_id,academic_year_id,weekday,period) values ('${A}','${o4}','${secId}','${HOD}','${yr}',2,7)`);
    await expect(asHod((tx) => assignSubject(tx, A, { sectionId: secId, courseId: cNew, facultyId: T3 }))).rejects.toThrow(/timetable/);
    const perms = new Set(['exams.approve', 'workload.assign']);
    expect((await asHod((tx) => notices(tx, HOD, perms))).some((n) => n.key === 'unstaffed')).toBe(false);
  });
  it('shows a teacher a notice for a sheet sent back, and the head one for a sheet waiting', async () => {
    const { notices } = await import('../src/modules/ops/department');
    const asFac = <R,>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: FAC }, fn);
    await db.exec(`insert into exam.mark_sheets(offering_id,college_id,status,note) values ('${off2}','${A}','returned','fix') on conflict (offering_id) do update set status='returned'`);
    expect((await asFac((tx) => notices(tx, FAC, new Set(['exams.enter'])))).map((n) => n.key)).toEqual(['marks-back']);
    expect(await asFac((tx) => notices(tx, FAC, new Set()))).toEqual([]);
  });
});
