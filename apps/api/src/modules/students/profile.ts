import { z } from 'zod';
import { normalisePhone, type PiiCrypto } from '../../platform/pii';
import type { Tx } from '../../platform/tenant-tx';
import { attendanceStanding } from '../rules/engine';
import { effectiveRules } from '../rules/service';
import { YEAR_OF_STUDY } from './service';

const num = (v: unknown): number => Number(v ?? 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

export class ProfileError extends Error {
  constructor(message: string, readonly code: 'not_found' | 'invalid') { super(message); }
}

async function assertStudent(tx: Tx, studentId: string): Promise<void> {
  if (!(await tx.query('select 1 from sis.students where id = $1', [studentId])).rows[0]) throw new ProfileError('Student not found', 'not_found');
}

// ---------------------------------------------------------------- academics
export interface CourseResult {
  course_code: string; title: string; credits: number; mid1: number | null; mid2: number | null; lab_internal: number | null;
  internal_total: number | null; external_marks: number | null; total_marks: number | null; grade: string | null; grade_points: number | null; status: string;
}
export interface SemesterBlock { semester: number; year_id: string; year_label: string; sgpa: number | null; credits_registered: number; credits_earned: number; result: string; courses: CourseResult[] }
export interface AcademicHistory {
  cgpa: number | null; credits_earned: number; credits_registered: number;
  backlogs: { course_code: string; title: string; semester: number; year_label: string; status: string }[];
  years: { id: string; label: string }[]; semesters: SemesterBlock[]; ongoing: SemesterBlock | null;
}

/** Results by semester. CGPA is the credit-weighted average of every completed semester's SGPA, whatever year filter is applied. */
export async function academicHistory(tx: Tx, studentId: string, academicYearId?: string): Promise<AcademicHistory> {
  await assertStudent(tx, studentId);
  const sems = await tx.query<{ semester: number; academic_year_id: string; label: string; sgpa: string; credits_registered: string; credits_earned: string; result: string }>(
    `select r.semester, r.academic_year_id, y.label, r.sgpa::text, r.credits_registered::text, r.credits_earned::text, r.result
       from exam.semester_results r join acad.academic_years y on y.id = r.academic_year_id where r.student_id = $1 order by r.semester`, [studentId]);
  const courses = await tx.query<CourseResult & { semester: number; academic_year_id: string }>(
    `select c.code as course_code, c.title, r.credits::float8 as credits, r.mid1::float8, r.mid2::float8, r.lab_internal::float8, r.internal_total::float8,
            r.external_marks::float8, r.total_marks::float8, r.grade, r.grade_points::float8, r.status, r.semester, r.academic_year_id
       from exam.course_results r join acad.courses c on c.id = r.course_id where r.student_id = $1 order by r.semester, c.code`, [studentId]);
  const backlogs = await tx.query<AcademicHistory['backlogs'][number]>(
    `select c.code as course_code, c.title, r.semester, y.label as year_label, r.status
       from exam.course_results r join acad.courses c on c.id = r.course_id join acad.academic_years y on y.id = r.academic_year_id
      where r.student_id = $1 and r.status in ('fail','absent') and not r.backlog_cleared order by r.semester, c.code`, [studentId]);

  const totals = sems.rows.reduce((a, r) => ({ w: a.w + num(r.sgpa) * num(r.credits_registered), c: a.c + num(r.credits_registered), e: a.e + num(r.credits_earned) }), { w: 0, c: 0, e: 0 });
  const block = (semester: number, yearId: string, label: string, sg: string | null, cr: string, ce: string, result: string): SemesterBlock => ({
    semester, year_id: yearId, year_label: label, sgpa: sg === null ? null : num(sg), credits_registered: num(cr), credits_earned: num(ce), result,
    courses: courses.rows.filter((c) => c.semester === semester).map(({ semester: _s, academic_year_id: _y, ...c }) => c),
  });
  const all = sems.rows.map((r) => block(r.semester, r.academic_year_id, r.label, r.sgpa, r.credits_registered, r.credits_earned, r.result));
  const done = new Set(all.map((b) => b.semester));
  const live = courses.rows.filter((c) => c.status === 'in_progress' && !done.has(c.semester));
  let ongoing: SemesterBlock | null = null;
  if (live[0]) {
    const y = await tx.query<{ label: string }>('select label from acad.academic_years where id = $1', [live[0].academic_year_id]);
    ongoing = { ...block(live[0].semester, live[0].academic_year_id, y.rows[0]?.label ?? '', null, String(live.reduce((t, c) => t + c.credits, 0)), '0', 'in_progress') };
  }
  const years = [...new Map(all.map((b) => [b.year_id, b.year_label])).entries()].map(([id, label]) => ({ id, label }));
  return {
    cgpa: totals.c > 0 ? round2(totals.w / totals.c) : null, credits_earned: totals.e, credits_registered: totals.c,
    backlogs: backlogs.rows, years, semesters: academicYearId ? all.filter((b) => b.year_id === academicYearId) : all, ongoing,
  };
}

// ---------------------------------------------------------------- fees
export interface FeeItem {
  id: string; academic_year: string; fee_type: string; description: string; amount_due: number; amount_paid: number; outstanding: number;
  due_on: string; paid_on: string | null; receipt_no: string | null; status: string; overdue: boolean;
}
export interface FeeHistory {
  summary: { total_due: number; total_paid: number; outstanding: number; overdue: number; fines_outstanding: number };
  byType: { fee_type: string; due: number; paid: number; outstanding: number }[];
  items: FeeItem[];
}

export async function feeHistory(tx: Tx, studentId: string): Promise<FeeHistory> {
  await assertStudent(tx, studentId);
  const rows = await tx.query<FeeItem>(
    `select f.id, y.label as academic_year, f.fee_type, f.description, f.amount_due::float8, f.amount_paid::float8,
            case when f.status = 'waived' then 0 else greatest(f.amount_due - f.amount_paid, 0) end::float8 as outstanding,
            f.due_on::text, f.paid_on::text, f.receipt_no, f.status,
            (f.status in ('due','partial') and f.due_on < current_date) as overdue
       from fin.fee_ledger f join acad.academic_years y on y.id = f.academic_year_id
      where f.student_id = $1 order by y.label desc, f.due_on desc, f.description`, [studentId]);
  const items = rows.rows;
  const sum = (f: (i: FeeItem) => number) => round2(items.reduce((s, i) => s + f(i), 0));
  const types = [...new Set(items.map((i) => i.fee_type))];
  return {
    summary: {
      total_due: sum((i) => (i.status === 'waived' ? 0 : i.amount_due)), total_paid: sum((i) => i.amount_paid), outstanding: sum((i) => i.outstanding),
      overdue: sum((i) => (i.overdue ? i.outstanding : 0)), fines_outstanding: sum((i) => (i.fee_type === 'fine' ? i.outstanding : 0)),
    },
    byType: types.map((t) => ({ fee_type: t, due: round2(items.filter((i) => i.fee_type === t && i.status !== 'waived').reduce((s, i) => s + i.amount_due, 0)),
      paid: round2(items.filter((i) => i.fee_type === t).reduce((s, i) => s + i.amount_paid, 0)), outstanding: round2(items.filter((i) => i.fee_type === t).reduce((s, i) => s + i.outstanding, 0)) })),
    items,
  };
}

// ---------------------------------------------------------------- attendance
export interface AttendanceSummary {
  minimum: number; overall: number | null; held: number; attended: number; short: boolean; standing: 'ok' | 'condonable' | 'detained'; condonationFloor: number | null;
  courses: { course_code: string; title: string; held: number; attended: number; percent: number; short: boolean }[];
}

export async function attendanceSummary(tx: Tx, studentId: string): Promise<AttendanceSummary> {
  await assertStudent(tx, studentId);
  const st = (await tx.query<{ program_id: string; academic_year_id: string }>('select program_id, academic_year_id from sis.students where id = $1', [studentId])).rows[0]!;
  const { rules } = await effectiveRules(tx, st.program_id, st.academic_year_id);
  const r = await tx.query<{ course_code: string; title: string; held: number; attended: number }>(
    `select c.code as course_code, c.title, a.classes_held as held, a.classes_attended as attended
       from att.course_attendance a join acad.courses c on c.id = a.course_id
      where a.student_id = $1
        and a.academic_year_id = (select y.id from acad.academic_years y join att.course_attendance x on x.academic_year_id = y.id
                                   where x.student_id = $1 order by y.label desc limit 1)
      order by c.code`, [studentId]);
  const courses = r.rows.map((c) => ({ ...c, percent: c.held === 0 ? 0 : round2((c.attended / c.held) * 100), short: c.held > 0 && (c.attended / c.held) * 100 < rules.attendance.minimumPercent }));
  const held = courses.reduce((s, c) => s + c.held, 0); const attended = courses.reduce((s, c) => s + c.attended, 0);
  const overall = held === 0 ? null : round2((attended / held) * 100);
  return { minimum: rules.attendance.minimumPercent, overall, held, attended, short: overall !== null && overall < rules.attendance.minimumPercent, standing: attendanceStanding(rules, overall), condonationFloor: rules.attendance.condonationFloor, courses };
}

// ---------------------------------------------------------------- hostel and transport
export interface CampusInfo {
  residence: 'hostel' | 'day_scholar' | null; hostel_block: string | null; room_no: string | null;
  transport: 'college_bus' | 'own_vehicle' | 'none' | null; bus_route: string | null; bus_stop: string | null;
  dues: { fee_type: string; description: string; outstanding: number; due_on: string; overdue: boolean }[]; total_outstanding: number;
}

export async function campusInfo(tx: Tx, studentId: string, includeDues: boolean): Promise<CampusInfo> {
  await assertStudent(tx, studentId);
  const s = await tx.query<Omit<CampusInfo, 'dues' | 'total_outstanding'>>('select residence, hostel_block, room_no, transport, bus_route, bus_stop from campus.student_services where student_id = $1', [studentId]);
  const base = s.rows[0] ?? { residence: null, hostel_block: null, room_no: null, transport: null, bus_route: null, bus_stop: null };
  const dues = includeDues
    ? (await tx.query<CampusInfo['dues'][number]>(
        `select fee_type, description, greatest(amount_due - amount_paid, 0)::float8 as outstanding, due_on::text, (due_on < current_date) as overdue
           from fin.fee_ledger where student_id = $1 and fee_type in ('hostel','mess','transport') and status in ('due','partial') order by due_on`, [studentId])).rows
    : [];
  return { ...base, dues, total_outstanding: round2(dues.reduce((a, d) => a + d.outstanding, 0)) };
}

// ---------------------------------------------------------------- performance
export interface Performance {
  source: string; overall_score: number; aptitude: number; coding: number; communication: number; domain_skills: number; problem_solving: number;
  arena_rating: number; challenges_solved: number; streak_days: number; college_percentile: number; trend: number[]; updated_at: string;
}
export async function performance(tx: Tx, studentId: string): Promise<Performance | null> {
  await assertStudent(tx, studentId);
  const r = await tx.query<Performance>('select source, overall_score, aptitude, coding, communication, domain_skills, problem_solving, arena_rating, challenges_solved, streak_days, college_percentile, trend, updated_at::text from perf.capabilio_snapshots where student_id = $1', [studentId]);
  return r.rows[0] ?? null;
}

// ---------------------------------------------------------------- remarks
export const remarkSchema = z.object({
  category: z.enum(['academic', 'discipline', 'physical', 'achievement', 'general']),
  sentiment: z.enum(['positive', 'neutral', 'concern']),
  body: z.string().trim().min(3).max(1000),
});
export interface Remark { id: string; category: string; sentiment: string; body: string; author: string | null; author_role: string; created_at: string }

const ROLE_PRIORITY = ['principal_admin', 'hod', 'pe_coordinator', 'faculty', 'registrar', 'accountant', 'office_staff', 'lab_assistant', 'librarian', 'clerk'];

export async function listRemarks(tx: Tx, studentId: string): Promise<Remark[]> {
  await assertStudent(tx, studentId);
  return (await tx.query<Remark>(
    `select r.id, r.category, r.sentiment, r.body, u.full_name as author, r.author_role, r.created_at::text
       from sis.student_remarks r left join platform.users u on u.id = r.author_id where r.student_id = $1 order by r.created_at desc`, [studentId])).rows;
}

/** Adds a remark. The author's role is recorded as it was at the time, and a remark can never be edited or deleted. */
export async function addRemark(tx: Tx, collegeId: string, actorId: string, studentId: string, raw: unknown): Promise<string> {
  const r = remarkSchema.parse(raw);
  await assertStudent(tx, studentId);
  const roles = (await tx.query<{ code: string }>(
    `select ro.code from platform.memberships m join platform.roles ro on ro.id = m.role_id where m.user_id = $1 and m.status = 'active'`, [actorId])).rows.map((x) => x.code);
  const role = ROLE_PRIORITY.find((p) => roles.includes(p)) ?? roles[0] ?? 'staff';
  return (await tx.query<{ id: string }>(
    `insert into sis.student_remarks(college_id, student_id, author_id, author_role, category, sentiment, body) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [collegeId, studentId, actorId, role, r.category, r.sentiment, r.body])).rows[0]!.id;
}

// ---------------------------------------------------------------- search
export interface PeopleSearch {
  students: { id: string; admission_no: string; roll_no: string | null; full_name: string; status: string; program_name: string; year_of_study: number }[];
  staff: { id: string; employee_no: string; full_name: string; designation: string; kind: string; department_code: string | null }[];
}
/** Finds students (name, admission number, phone) and staff (name, employee number). Only the kinds the caller may see. */
export async function searchPeople(tx: Tx, pii: PiiCrypto, q: string, can: { students: boolean; staff: boolean }, limit = 8): Promise<PeopleSearch> {
  const term = q.trim();
  if (term.length < 2) return { students: [], staff: [] };
  const like = `%${term.replace(/[%_\\]/g, '\\$&')}%`;
  let bidx: string | null = null;
  try { bidx = pii.blindIndex(normalisePhone(term)); } catch { /* not a phone number */ }
  const students = can.students
    ? (await tx.query<PeopleSearch['students'][number]>(
        `select s.id, s.admission_no, s.roll_no, s.full_name, s.status, p.name as program_name, ${YEAR_OF_STUDY} as year_of_study
           from sis.students s join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = s.academic_year_id
          where s.full_name ilike $1 or s.admission_no ilike $1 or s.roll_no ilike $1 or s.phone_bidx = $3
          order by (lower(s.full_name) = lower($4)) desc, (s.admission_no ilike $4 || '%') desc, s.full_name limit $2`,
        [like, limit, bidx ?? '', term])).rows
    : [];
  const staff = can.staff
    ? (await tx.query<PeopleSearch['staff'][number]>(
        `select s.id, s.employee_no, u.full_name, s.designation, s.kind, d.code as department_code
           from hr.staff s join platform.users u on u.id = s.user_id left join acad.departments d on d.id = s.department_id
          where u.full_name ilike $1 or s.employee_no ilike $1 order by u.full_name limit $2`, [like, limit])).rows
    : [];
  return { students: students.map((s) => ({ ...s, year_of_study: Number(s.year_of_study) })), staff };
}

// ---------------------------------------------------------------- portfolio
export const portfolioSchema = z.object({
  kind: z.enum(['skill', 'project', 'achievement', 'credential']),
  title: z.string().trim().min(2).max(120),
  detail: z.string().trim().max(1000).optional(),
  url: z.string().trim().url().regex(/^https?:\/\//, 'Use an http or https link').optional(),
  issuer: z.string().trim().max(120).optional(),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export interface PortfolioItem { id: string; kind: string; title: string; detail: string | null; url: string | null; issuer: string | null; occurred_on: string | null }

export async function listPortfolio(tx: Tx, studentId: string): Promise<PortfolioItem[]> {
  await assertStudent(tx, studentId);
  return (await tx.query<PortfolioItem>(
    `select id, kind, title, detail, url, issuer, occurred_on::text from sis.portfolio_items where student_id = $1 order by occurred_on desc nulls last, created_at desc`, [studentId])).rows;
}

export async function addPortfolioItem(tx: Tx, collegeId: string, actorId: string, studentId: string, raw: unknown): Promise<string> {
  const p = portfolioSchema.parse(raw);
  await assertStudent(tx, studentId);
  return (await tx.query<{ id: string }>(
    `insert into sis.portfolio_items(college_id, student_id, kind, title, detail, url, issuer, occurred_on, added_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [collegeId, studentId, p.kind, p.title, p.detail || null, p.url || null, p.issuer || null, p.occurredOn || null, actorId])).rows[0]!.id;
}

export async function deletePortfolioItem(tx: Tx, studentId: string, itemId: string): Promise<void> {
  await tx.query('delete from sis.portfolio_items where id = $1 and student_id = $2', [itemId, studentId]);
}
