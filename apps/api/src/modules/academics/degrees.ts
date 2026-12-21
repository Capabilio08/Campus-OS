import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from './errors';

export const degreeSchema = z.object({
  code: z.string().regex(/^[A-Z0-9]{2,12}$/, 'Use capital letters and digits, for example BTECH'),
  name: z.string().trim().min(2).max(120),
  level: z.enum(['diploma', 'undergraduate', 'postgraduate', 'doctoral', 'certificate']),
  durationYears: z.number().int().min(1).max(8),
});
export const streamSchema = z.object({
  degreeId: z.string().uuid(),
  code: z.string().regex(/^[A-Z0-9]{2,12}$/, 'Use capital letters and digits, for example BCSE'),
  stream: z.string().trim().min(2).max(120),
  departmentId: z.string().uuid().optional(),
});

export interface DegreeWithStreams {
  id: string; code: string; name: string; level: string; duration_years: number;
  streams: { id: string; code: string; stream: string; department_code: string | null; students: number }[];
}

const dup = (e: unknown, msg: string): never => {
  if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(msg, 'conflict');
  throw e;
};

export async function createDegree(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const d = degreeSchema.parse(raw);
  try {
    return (await tx.query<{ id: string }>('insert into acad.degrees(college_id, code, name, level, duration_years) values ($1,$2,$3,$4,$5) returning id',
      [collegeId, d.code, d.name, d.level, d.durationYears])).rows[0]!.id;
  } catch (e) { return dup(e, `A degree with code ${d.code} already exists`); }
}

/** Adds a stream (such as AI/ML) to a degree. It becomes a program that admissions, classes and students can use. */
export async function createStream(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const s = streamSchema.parse(raw);
  const deg = await tx.query<{ name: string; duration_years: number }>('select name, duration_years from acad.degrees where id = $1', [s.degreeId]);
  if (!deg.rows[0]) throw new AcademicsError('Degree not found', 'not_found');
  try {
    return (await tx.query<{ id: string }>(
      `insert into acad.programs(college_id, code, name, duration_years, degree_id, stream, department_id) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [collegeId, s.code, `${deg.rows[0].name} ${s.stream}`, deg.rows[0].duration_years, s.degreeId, s.stream, s.departmentId ?? null])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /foreign key/i.test(e.message)) throw new AcademicsError('Unknown department', 'invalid');
    return dup(e, `A program with code ${s.code} already exists`);
  }
}

export async function listDegrees(tx: Tx): Promise<DegreeWithStreams[]> {
  const degrees = await tx.query<Omit<DegreeWithStreams, 'streams'>>('select id, code, name, level, duration_years from acad.degrees d where (select platform.scope_all()) or d.id in (select degree_id from acad.programs where id = any(coalesce((select platform.scope_program_ids()), \'{}\'::uuid[]))) order by level desc, code');
  const streams = await tx.query<{ degree_id: string; id: string; code: string; stream: string; department_code: string | null; students: number }>(
    `select p.degree_id, p.id, p.code, coalesce(p.stream, p.name) as stream, dep.code as department_code,
            (select count(*)::int from sis.students s where s.program_id = p.id and s.status = 'active') as students
       from acad.programs p left join acad.departments dep on dep.id = p.department_id
      where p.degree_id is not null and ((select platform.scope_all()) or p.id = any(coalesce((select platform.scope_program_ids()), '{}'::uuid[]))) order by p.stream, p.code`);
  return degrees.rows.map((d) => ({ ...d, streams: streams.rows.filter((s) => s.degree_id === d.id).map(({ degree_id: _d, ...rest }) => rest) }));
}
