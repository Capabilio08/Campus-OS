import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from './errors';

// Correcting the college's reference data. Codes and labels stay as they are (other records and rules refer to them); names, credits and dates can change.

const id = z.string().uuid();
const found = async (tx: Tx, sql: string, key: string, what: string): Promise<void> => {
  if (!(await tx.query(sql, [id.parse(key)])).rows[0]) throw new AcademicsError(`${what} not found`, 'not_found');
};

const courseSchema = z.object({ title: z.string().trim().min(2).max(160), credits: z.number().min(0.5).max(30), courseType: z.enum(['core', 'elective', 'lab', 'project', 'audit']) }).partial();
export async function editCourse(tx: Tx, courseId: string, raw: unknown): Promise<void> {
  const c = courseSchema.parse(raw); await found(tx, 'select 1 from acad.courses where id = $1', courseId, 'Course');
  await tx.query('update acad.courses set title = coalesce($2, title), credits = coalesce($3, credits), course_type = coalesce($4, course_type) where id = $1', [courseId, c.title ?? null, c.credits ?? null, c.courseType ?? null]);
}

const programSchema = z.object({ name: z.string().trim().min(2).max(120), stream: z.string().trim().min(2).max(120), departmentId: id.nullable() }).partial();
export async function editProgram(tx: Tx, programId: string, raw: unknown): Promise<void> {
  const p = programSchema.parse(raw); await found(tx, 'select 1 from acad.programs where id = $1', programId, 'Program');
  if (p.departmentId) await found(tx, 'select 1 from acad.departments where id = $1', p.departmentId, 'Department');
  await tx.query('update acad.programs set name = coalesce($2, name), stream = coalesce($3, stream), department_id = case when $4::boolean then $5::uuid else department_id end where id = $1',
    [programId, p.name ?? null, p.stream ?? null, p.departmentId !== undefined, p.departmentId ?? null]);
}

const nameOnly = z.object({ name: z.string().trim().min(2).max(160) });
export async function editDepartment(tx: Tx, departmentId: string, raw: unknown): Promise<void> {
  const d = nameOnly.parse(raw); await found(tx, 'select 1 from acad.departments where id = $1', departmentId, 'Department');
  await tx.query('update acad.departments set name = $2 where id = $1', [departmentId, d.name]);
}
export async function editDegree(tx: Tx, degreeId: string, raw: unknown): Promise<void> {
  const d = nameOnly.parse(raw);
  const cur = (await tx.query<{ name: string }>('select name from acad.degrees where id = $1', [id.parse(degreeId)])).rows[0];
  if (!cur) throw new AcademicsError('Degree not found', 'not_found');
  await tx.query('update acad.degrees set name = $2 where id = $1', [degreeId, d.name]);
  // programs named "<degree> <stream>" keep following their degree; a program with a name of its own is left alone
  await tx.query(`update acad.programs set name = $2 || ' ' || stream where degree_id = $1 and stream is not null and name = $3 || ' ' || stream`, [degreeId, d.name, cur.name]);
}

const yearSchema = z.object({ startsOn: z.string().date(), endsOn: z.string().date() }).partial();
/** Changes the dates of an academic year. Its label (like 2026-27) stays, since results and rules refer to it. */
export async function editYear(tx: Tx, yearId: string, raw: unknown): Promise<void> {
  const y = yearSchema.parse(raw);
  const cur = (await tx.query<{ starts_on: string; ends_on: string }>('select starts_on::text, ends_on::text from acad.academic_years where id = $1', [id.parse(yearId)])).rows[0];
  if (!cur) throw new AcademicsError('Academic year not found', 'not_found');
  const starts = y.startsOn ?? cur.starts_on; const ends = y.endsOn ?? cur.ends_on;
  if (ends <= starts) throw new AcademicsError('The year must end after it starts', 'invalid');
  await tx.query('update acad.academic_years set starts_on = $2, ends_on = $3 where id = $1', [yearId, starts, ends]);
}
