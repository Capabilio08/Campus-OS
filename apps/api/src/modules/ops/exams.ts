import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { PAGE_SIZE, pageOf, uuid, type Paged } from './common';

export interface ExamsDashboard {
  students: number; passPercent: number | null; avgSgpa: number | null; withBacklogs: number; upcoming: number;
  grades: { grade: string; count: number }[];
  byProgram: { program: string; avgSgpa: number; passPercent: number }[];
}

export async function examsDashboard(tx: Tx): Promise<ExamsDashboard> {
  const [o, g, p, b, u] = await Promise.all([
    tx.query<{ students: number; avg: number | null; pass: number | null }>(
      `select count(distinct student_id)::int as students, round(avg(sgpa), 2)::float8 as avg,
              round(100.0 * count(*) filter (where result = 'pass') / nullif(count(*), 0), 1)::float8 as pass from exam.semester_results`),
    tx.query<ExamsDashboard['grades'][number]>(`select grade, count(*)::int as count from exam.course_results where grade is not null group by grade order by min(grade_points) desc nulls last`),
    tx.query<ExamsDashboard['byProgram'][number]>(
      `select p.code as program, round(avg(r.sgpa), 2)::float8 as "avgSgpa", round(100.0 * count(*) filter (where r.result = 'pass') / count(*), 1)::float8 as "passPercent"
         from exam.semester_results r join sis.students s on s.id = r.student_id join acad.programs p on p.id = s.program_id group by p.code order by "avgSgpa" desc`),
    tx.query<{ n: number }>(`select count(distinct student_id)::int as n from exam.course_results where status in ('fail','absent') and not backlog_cleared`),
    tx.query<{ n: number }>(`select count(*)::int as n from exam.schedule where exam_on >= current_date`),
  ]);
  return { students: o.rows[0]!.students, passPercent: o.rows[0]!.pass, avgSgpa: o.rows[0]!.avg, withBacklogs: b.rows[0]!.n, upcoming: u.rows[0]!.n, grades: g.rows, byProgram: p.rows };
}

export interface ResultRow { id: string; admission_no: string; full_name: string; program_name: string; semester: number; sgpa: number; credits_earned: number; result: string }

export async function listResults(tx: Tx, f: { programId?: string; semester?: number; result?: string; q?: string; page?: number } = {}): Promise<Paged<ResultRow>> {
  const where: string[] = []; const params: unknown[] = [];
  if (f.programId) { params.push(f.programId); where.push(`s.program_id = $${params.length}`); }
  if (f.semester) { params.push(f.semester); where.push(`r.semester = $${params.length}`); }
  if (f.result) { params.push(f.result); where.push(`r.result = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(s.full_name ilike $${params.length} or s.admission_no ilike $${params.length})`); }
  const page = pageOf(f.page); const w = where.length ? `where ${where.join(' and ')}` : '';
  const from = `from exam.semester_results r join sis.students s on s.id = r.student_id join acad.programs p on p.id = s.program_id ${w}`;
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n ${from}`, params)).rows[0]!.n;
  const rows = (await tx.query<ResultRow>(
    `select s.id, s.admission_no, s.full_name, p.name as program_name, r.semester, r.sgpa::float8, r.credits_earned::float8, r.result
       ${from} order by r.sgpa desc, s.admission_no limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

export interface ScheduleRow { id: string; program_code: string; course_code: string; title: string; semester: number; exam_on: string; session: string; room: string | null }

export async function listSchedule(tx: Tx, f: { programId?: string } = {}): Promise<ScheduleRow[]> {
  const params: unknown[] = []; let w = `where e.exam_on >= current_date and ((select platform.scope_all()) or e.program_id = any(coalesce((select platform.scope_program_ids()), '{}'::uuid[])))`;
  if (f.programId) { params.push(f.programId); w += ` and e.program_id = $1`; }
  return (await tx.query<ScheduleRow>(
    `select e.id, p.code as program_code, c.code as course_code, c.title, e.semester, e.exam_on::text, e.session, e.room
       from exam.schedule e join acad.programs p on p.id = e.program_id join acad.courses c on c.id = e.course_id ${w}
      order by e.exam_on, e.session, p.code limit 300`, params)).rows;
}

export const scheduleSchema = z.object({
  programId: uuid, courseId: uuid, semester: z.number().int().min(1).max(12),
  examOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), session: z.enum(['FN', 'AN']), room: z.string().trim().max(40).optional(),
});

export async function addExam(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const e = scheduleSchema.parse(raw);
  try {
    return (await tx.query<{ id: string }>(
      `insert into exam.schedule(college_id, program_id, course_id, semester, exam_on, session, room) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [collegeId, e.programId, e.courseId, e.semester, e.examOn, e.session, e.room || null])).rows[0]!.id;
  } catch (err) {
    if (err instanceof Error && /duplicate key|unique constraint/i.test(err.message)) throw new AcademicsError('That exam is already scheduled for this program and date', 'conflict');
    if (err instanceof Error && /foreign key/i.test(err.message)) throw new AcademicsError('Unknown program or course', 'invalid');
    throw err;
  }
}

export async function removeExam(tx: Tx, id: string): Promise<void> {
  await tx.query('delete from exam.schedule where id = $1', [id]);
}
