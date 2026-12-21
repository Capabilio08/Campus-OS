import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';

export const yearSchema = z.object({
  label: z.string().regex(/^[0-9]{4}-[0-9]{2}$/, 'Use a label like 2026-27'),
  startsOn: z.string().date(),
  endsOn: z.string().date(),
});
export const programSchema = z.object({
  code: z.string().regex(/^[A-Z0-9]{2,12}$/, 'Use capital letters and digits, for example CSE'),
  name: z.string().trim().min(2).max(160),
  durationYears: z.number().int().min(1).max(8),
});
export const seatsSchema = z.object({
  programId: z.string().uuid(),
  academicYearId: z.string().uuid(),
  seats: z.number().int().min(0).max(5000),
});

export interface Program { id: string; code: string; name: string; duration_years: number; degree_code: string | null; degree_name: string | null; stream: string | null; department_code: string | null }
export interface AcademicYear { id: string; label: string; starts_on: string; ends_on: string }

export async function createYear(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const i = yearSchema.parse(raw);
  const r = await tx.query<{ id: string }>(
    'insert into acad.academic_years(college_id, label, starts_on, ends_on) values ($1,$2,$3,$4) returning id',
    [collegeId, i.label, i.startsOn, i.endsOn]);
  return r.rows[0]!.id;
}

export async function listYears(tx: Tx): Promise<AcademicYear[]> {
  return (await tx.query<AcademicYear>(
    `select id, label, starts_on::text, ends_on::text from acad.academic_years order by label desc`)).rows;
}

export async function createProgram(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const i = programSchema.parse(raw);
  const r = await tx.query<{ id: string }>(
    'insert into acad.programs(college_id, code, name, duration_years) values ($1,$2,$3,$4) returning id',
    [collegeId, i.code, i.name, i.durationYears]);
  return r.rows[0]!.id;
}

export async function listPrograms(tx: Tx): Promise<Program[]> {
  return (await tx.query<Program>(
    `select p.id, p.code, p.name, p.duration_years, d.code as degree_code, d.name as degree_name, p.stream, dep.code as department_code
       from acad.programs p left join acad.degrees d on d.id = p.degree_id left join acad.departments dep on dep.id = p.department_id
      where ((select platform.scope_all()) or p.id = any(coalesce((select platform.scope_program_ids()), '{}'::uuid[])))
      order by d.code nulls last, p.stream nulls last, p.code`)).rows;
}

/** Sets the number of seats for a program and year. */
export async function setSeats(tx: Tx, collegeId: string, raw: unknown): Promise<void> {
  const i = seatsSchema.parse(raw);
  await tx.query(
    `insert into adm.seat_matrix(college_id, program_id, academic_year_id, seats) values ($1,$2,$3,$4)
     on conflict (program_id, academic_year_id) do update set seats = excluded.seats`,
    [collegeId, i.programId, i.academicYearId, i.seats]);
}

export async function listSeats(tx: Tx, programId: string, academicYearId: string): Promise<{ seats: number } | null> {
  return (await tx.query<{ seats: number }>('select seats from adm.seat_matrix where program_id = $1 and academic_year_id = $2', [programId, academicYearId])).rows[0] ?? null;
}
