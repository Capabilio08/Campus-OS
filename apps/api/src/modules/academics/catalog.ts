import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from './errors';

export const departmentSchema = z.object({
  code: z.string().regex(/^[A-Z0-9]{2,12}$/, 'Use capital letters and digits, for example CSE'),
  name: z.string().trim().min(2).max(160),
});

export const courseSchema = z.object({
  code: z.string().regex(/^[A-Z0-9-]{2,20}$/, 'Use capital letters, digits and dashes, for example CS301'),
  title: z.string().trim().min(2).max(200),
  departmentId: z.string().uuid().optional(),
  credits: z.number().min(0).max(30).multipleOf(0.5),
  lectureHours: z.number().int().min(0).max(20).default(0),
  tutorialHours: z.number().int().min(0).max(20).default(0),
  practicalHours: z.number().int().min(0).max(20).default(0),
  courseType: z.enum(['core', 'elective', 'lab', 'project', 'audit']).default('core'),
});

export const curriculumSchema = z.object({
  programId: z.string().uuid(),
  regulation: z.string().regex(/^[A-Z0-9-]{2,12}$/, 'Use a name like R20'),
  semester: z.number().int().min(1).max(12),
  courseId: z.string().uuid(),
  isElective: z.boolean().default(false),
});

export interface Department { id: string; code: string; name: string }
export interface Course {
  id: string; code: string; title: string; department_code: string | null; credits: string;
  lecture_hours: number; tutorial_hours: number; practical_hours: number; course_type: string;
}

const unique = (err: unknown, what: string): never => {
  if (err instanceof Error && /duplicate key|unique constraint/i.test(err.message)) throw new AcademicsError(what, 'conflict');
  throw err;
};

export async function createDepartment(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const d = departmentSchema.parse(raw);
  try {
    return (await tx.query<{ id: string }>('insert into acad.departments(college_id, code, name) values ($1,$2,$3) returning id', [collegeId, d.code, d.name])).rows[0]!.id;
  } catch (e) { return unique(e, `A department with code ${d.code} already exists`); }
}

export async function listDepartments(tx: Tx): Promise<Department[]> {
  return (await tx.query<Department>('select id, code, name from acad.departments order by code')).rows;
}

export async function createCourse(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const c = courseSchema.parse(raw);
  try {
    return (await tx.query<{ id: string }>(
      `insert into acad.courses(college_id, code, title, department_id, credits, lecture_hours, tutorial_hours, practical_hours, course_type)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [collegeId, c.code, c.title, c.departmentId ?? null, c.credits, c.lectureHours, c.tutorialHours, c.practicalHours, c.courseType])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /foreign key/i.test(e.message)) throw new AcademicsError('Unknown department', 'invalid');
    return unique(e, `A course with code ${c.code} already exists`);
  }
}

export async function listCourses(tx: Tx, f: { q?: string; departmentId?: string } = {}): Promise<Course[]> {
  const where: string[] = []; const params: unknown[] = [];
  if (f.departmentId) { params.push(f.departmentId); where.push(`c.department_id = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(c.code ilike $${params.length} or c.title ilike $${params.length})`); }
  where.push(`((select platform.scope_all()) or c.id in (select e.course_id from acad.curriculum_entries e where e.program_id = any(coalesce((select platform.scope_program_ids()), '{}'::uuid[])))
    or c.id in (select o.course_id from acad.offerings o where o.section_id = any(coalesce((select platform.scope_section_ids()), '{}'::uuid[]))))`);
  return (await tx.query<Course>(
    `select c.id, c.code, c.title, d.code as department_code, c.credits::text, c.lecture_hours, c.tutorial_hours, c.practical_hours, c.course_type
       from acad.courses c left join acad.departments d on d.id = c.department_id
      ${where.length ? 'where ' + where.join(' and ') : ''} order by c.code limit 500`, params)).rows;
}

export async function addToCurriculum(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const e = curriculumSchema.parse(raw);
  const course = await tx.query('select 1 from acad.courses where id = $1', [e.courseId]);
  const prog = await tx.query('select 1 from acad.programs where id = $1', [e.programId]);
  if (!course.rows[0]) throw new AcademicsError('Unknown course', 'invalid');
  if (!prog.rows[0]) throw new AcademicsError('Unknown program', 'invalid');
  try {
    return (await tx.query<{ id: string }>(
      `insert into acad.curriculum_entries(college_id, program_id, regulation, semester, course_id, is_elective) values ($1,$2,$3,$4,$5,$6) returning id`,
      [collegeId, e.programId, e.regulation, e.semester, e.courseId, e.isElective])).rows[0]!.id;
  } catch (err) { return unique(err, 'That course is already in this program and regulation'); }
}

export async function removeFromCurriculum(tx: Tx, entryId: string): Promise<void> {
  const r = await tx.query('delete from acad.curriculum_entries where id = $1 returning id', [entryId]);
  if (!r.rows[0]) throw new AcademicsError('Curriculum entry not found', 'not_found');
}

export interface SemesterPlan {
  semester: number; credits: number;
  courses: { entry_id: string; code: string; title: string; credits: number; course_type: string; is_elective: boolean }[];
}

export async function listRegulations(tx: Tx, programId: string): Promise<string[]> {
  return (await tx.query<{ regulation: string }>('select distinct regulation from acad.curriculum_entries where program_id = $1 order by regulation', [programId])).rows.map((r) => r.regulation);
}

/** The program's course plan for one regulation, semester by semester, with credit totals. */
export async function curriculumFor(tx: Tx, programId: string, regulation: string): Promise<{ semesters: SemesterPlan[]; totalCredits: number }> {
  const rows = await tx.query<{ entry_id: string; semester: number; code: string; title: string; credits: string; course_type: string; is_elective: boolean }>(
    `select e.id as entry_id, e.semester, c.code, c.title, c.credits::text, c.course_type, e.is_elective
       from acad.curriculum_entries e join acad.courses c on c.id = e.course_id
      where e.program_id = $1 and e.regulation = $2 order by e.semester, c.code`, [programId, regulation]);
  const bySem = new Map<number, SemesterPlan>();
  for (const r of rows.rows) {
    const plan = bySem.get(r.semester) ?? { semester: r.semester, credits: 0, courses: [] };
    const credits = Number(r.credits);
    bySem.set(r.semester, { ...plan, credits: plan.credits + credits,
      courses: [...plan.courses, { entry_id: r.entry_id, code: r.code, title: r.title, credits, course_type: r.course_type, is_elective: r.is_elective }] });
  }
  const semesters = [...bySem.values()].sort((a, b) => a.semester - b.semester);
  return { semesters, totalCredits: semesters.reduce((s, p) => s + p.credits, 0) };
}

// ---------------------------------------------------------------- curriculum upload
const MAX_IMPORT_ROWS = 400;
const importRow = z.object({
  semester: z.number().int().min(1).max(12),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, 'Course code: capital letters, digits and dashes'),
  title: z.string().trim().min(2).max(200).optional(),
  credits: z.number().min(0).max(30).multipleOf(0.5).optional(),
  courseType: z.enum(['core', 'elective', 'lab', 'project', 'audit']).optional(),
  lectureHours: z.number().int().min(0).max(20).optional(),
  tutorialHours: z.number().int().min(0).max(20).optional(),
  practicalHours: z.number().int().min(0).max(20).optional(),
  isElective: z.boolean().optional(),
});
export const curriculumImportSchema = z.object({
  programId: z.string().uuid(),
  regulation: z.string().regex(/^[A-Z0-9-]{2,12}$/, 'Use a name like R26'),
  rows: z.array(importRow).min(1, 'The file has no courses').max(MAX_IMPORT_ROWS, `At most ${MAX_IMPORT_ROWS} courses per upload`),
});

/**
 * Loads a whole regulation for one stream in one go. A course code already in the catalogue is reused;
 * a new code needs a title and credits and is added to the catalogue. All or nothing: any bad row stops the upload.
 */
type ImportRow = z.infer<typeof importRow>;

/** Places one branch's rows. `lineOf` gives the file line of a row, so errors point at the right place. */
async function placeRows(tx: Tx, collegeId: string, programId: string, regulation: string, rows: readonly ImportRow[], lineOf: (i: number) => number): Promise<number> {
  const seen = new Set<string>(); let newCourses = 0;
  for (const [i, r] of rows.entries()) {
    const line = lineOf(i);
    if (seen.has(r.code)) throw new AcademicsError(`Line ${line}: ${r.code} appears twice for the same branch`, 'invalid');
    seen.add(r.code);
    let courseId = (await tx.query<{ id: string }>('select id from acad.courses where code = $1', [r.code])).rows[0]?.id;
    if (!courseId) {
      if (!r.title || r.credits === undefined) throw new AcademicsError(`Line ${line}: ${r.code} is not in the course catalogue, so it needs a title and credits`, 'invalid');
      courseId = (await tx.query<{ id: string }>(
        `insert into acad.courses(college_id, code, title, credits, lecture_hours, tutorial_hours, practical_hours, course_type) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
        [collegeId, r.code, r.title, r.credits, r.lectureHours ?? 0, r.tutorialHours ?? 0, r.practicalHours ?? 0, r.courseType ?? 'core'])).rows[0]!.id;
      newCourses += 1;
    }
    await tx.query(
      `insert into acad.curriculum_entries(college_id, program_id, regulation, semester, course_id, is_elective) values ($1,$2,$3,$4,$5,$6)
       on conflict (program_id, regulation, course_id) do update set semester = excluded.semester, is_elective = excluded.is_elective`,
      [collegeId, programId, regulation, r.semester, courseId, r.isElective ?? r.courseType === 'elective']);
  }
  return newCourses;
}

export async function importCurriculum(tx: Tx, collegeId: string, raw: unknown): Promise<{ placed: number; newCourses: number }> {
  const imp = curriculumImportSchema.parse(raw);
  if (!(await tx.query('select 1 from acad.programs where id = $1', [imp.programId])).rows[0]) throw new AcademicsError('Unknown program', 'invalid');
  const newCourses = await placeRows(tx, collegeId, imp.programId, imp.regulation, imp.rows, (i) => i + 2); // line 1 is the header
  return { placed: imp.rows.length, newCourses };
}

const MAX_ALL_ROWS = 4000;
export const curriculumImportAllSchema = z.object({
  regulation: z.string().regex(/^[A-Z0-9-]{2,12}$/, 'Use a name like R26'),
  rows: z.array(importRow.extend({ branch: z.string().trim().toUpperCase().min(1, 'Every row needs a branch').max(12) })).min(1, 'The file has no courses').max(MAX_ALL_ROWS, `At most ${MAX_ALL_ROWS} rows per upload`),
});

/**
 * Loads one regulation for every branch named in the file, in one go. The branch column holds the program code, such as BCSE.
 * All or nothing: an unknown branch or any bad row stops the whole upload and nothing is saved.
 */
export async function importCurriculumAll(tx: Tx, collegeId: string, raw: unknown): Promise<{ placed: number; newCourses: number; branches: { code: string; name: string; courses: number }[] }> {
  const imp = curriculumImportAllSchema.parse(raw);
  const programs = (await tx.query<{ id: string; code: string; name: string }>('select id, code, name from acad.programs')).rows;
  const byCode = new Map(programs.map((p) => [p.code.toUpperCase(), p]));
  const groups = new Map<string, { rows: ImportRow[]; lines: number[] }>();
  for (const [i, r] of imp.rows.entries()) {
    if (!byCode.has(r.branch)) throw new AcademicsError(`Line ${i + 2}: there is no branch with code ${r.branch}. Branch codes are: ${programs.map((p) => p.code).sort().join(', ')}`, 'invalid');
    const g = groups.get(r.branch) ?? { rows: [], lines: [] }; g.rows.push(r); g.lines.push(i + 2); groups.set(r.branch, g);
  }
  let newCourses = 0; const branches: { code: string; name: string; courses: number }[] = [];
  for (const [code, g] of groups) {
    const p = byCode.get(code)!;
    newCourses += await placeRows(tx, collegeId, p.id, imp.regulation, g.rows, (i) => g.lines[i]!);
    branches.push({ code, name: p.name, courses: g.rows.length });
  }
  return { placed: imp.rows.length, newCourses, branches };
}

/** Every branch with a loaded curriculum: which regulations, and how many courses and credits each holds. */
export async function curriculumOverview(tx: Tx): Promise<{ programId: string; code: string; name: string; regulation: string; courses: number; credits: number; semesters: number }[]> {
  const r = await tx.query<{ program_id: string; code: string; name: string; regulation: string; courses: number; credits: number; semesters: number }>(
    `select p.id as program_id, p.code, p.name, e.regulation, count(*)::int as courses, coalesce(sum(c.credits), 0)::float8 as credits, count(distinct e.semester)::int as semesters
       from acad.curriculum_entries e join acad.programs p on p.id = e.program_id join acad.courses c on c.id = e.course_id group by p.id, e.regulation order by e.regulation desc, p.code`);
  return r.rows.map((x) => ({ programId: x.program_id, code: x.code, name: x.name, regulation: x.regulation, courses: x.courses, credits: x.credits, semesters: x.semesters }));
}
