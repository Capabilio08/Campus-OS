import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { notFound, studentByAdmission } from './common';

export interface PlacementsDashboard {
  companies: number; drives: number; upcoming: number; offers: number; placedStudents: number; applicants: number;
  avgCtc: number | null; highestCtc: number | null;
  topRecruiters: { company: string; offers: number; ctc: number }[];
  next: DriveRow[];
}

export interface DriveRow { id: string; company: string; website: string | null; sector: string | null; city: string | null; role: string; ctc_lpa: number | null; package_text: string | null; visit_type: string; venue: string | null; registration_closes: string | null; eligible_branches: string[]; skills: string[]; eligibility: string | null; drive_on: string | null; min_cgpa: number; status: string; applicants: number; shortlisted: number; offers: number }

const DRIVES = `select d.id, c.name as company, c.website, c.sector, c.city, d.role, d.ctc_lpa::float8, d.package_text, d.visit_type, d.venue, d.registration_closes::text, d.eligible_branches, d.skills, d.eligibility, d.drive_on::text, d.min_cgpa::float8, d.status,
  (select count(*)::int from placement.applications a where a.drive_id = d.id) as applicants,
  (select count(*)::int from placement.applications a where a.drive_id = d.id and a.status in ('shortlisted','offered')) as shortlisted,
  (select count(*)::int from placement.applications a where a.drive_id = d.id and a.status = 'offered') as offers
  from placement.drives d join placement.companies c on c.id = d.company_id`;

export const STATUSES = ['planned', 'registration_open', 'ongoing', 'completed', 'cancelled'] as const;
const OVER = `('completed', 'cancelled')`;

export async function listDrives(tx: Tx, status?: string): Promise<DriveRow[]> {
  const params: unknown[] = []; let w = '';
  if (status && (STATUSES as readonly string[]).includes(status)) { params.push(status); w = 'where d.status = $1'; }
  return (await tx.query<DriveRow>(`${DRIVES} ${w} order by d.drive_on desc nulls last, c.name`, params)).rows;
}

export async function placementsDashboard(tx: Tx): Promise<PlacementsDashboard> {
  const [c, a, top, next] = await Promise.all([
    tx.query<{ companies: number; drives: number; upcoming: number }>(
      `select (select count(*)::int from placement.companies) as companies, count(*)::int as drives, count(*) filter (where status not in ${OVER})::int as upcoming from placement.drives`),
    tx.query<{ applicants: number; offers: number; placed: number; avg: number | null; high: number | null }>(
      `select count(distinct a.student_id)::int as applicants, count(*) filter (where a.status = 'offered')::int as offers,
              count(distinct a.student_id) filter (where a.status = 'offered')::int as placed,
              round(avg(d.ctc_lpa) filter (where a.status = 'offered'), 2)::float8 as avg, max(d.ctc_lpa) filter (where a.status = 'offered')::float8 as high
         from placement.applications a join placement.drives d on d.id = a.drive_id`),
    tx.query<PlacementsDashboard['topRecruiters'][number]>(
      `select c.name as company, count(*)::int as offers, max(d.ctc_lpa)::float8 as ctc from placement.applications a join placement.drives d on d.id = a.drive_id
         join placement.companies c on c.id = d.company_id where a.status = 'offered' group by c.name order by offers desc, ctc desc limit 6`),
    tx.query<DriveRow>(`${DRIVES} where d.status not in ${OVER} order by d.drive_on nulls last limit 4`),
  ]);
  return { ...c.rows[0]!, offers: a.rows[0]!.offers, placedStudents: a.rows[0]!.placed, applicants: a.rows[0]!.applicants, avgCtc: a.rows[0]!.avg, highestCtc: a.rows[0]!.high, topRecruiters: top.rows, next: next.rows };
}

export interface DriveDetail extends DriveRow { applications: { id: string; student_id: string; admission_no: string; full_name: string; program_name: string; cgpa: number | null; status: string }[] }

export async function driveDetail(tx: Tx, id: string): Promise<DriveDetail> {
  const d = (await tx.query<DriveRow>(`${DRIVES} where d.id = $1`, [id])).rows[0] ?? notFound('Drive');
  const applications = (await tx.query<DriveDetail['applications'][number]>(
    `select a.id, s.id as student_id, s.admission_no, s.full_name, p.name as program_name,
            (select round(avg(r.sgpa), 2)::float8 from exam.semester_results r where r.student_id = s.id) as cgpa, a.status
       from placement.applications a join sis.students s on s.id = a.student_id join acad.programs p on p.id = s.program_id
      where a.drive_id = $1 order by array_position(array['offered','shortlisted','applied','rejected'], a.status), s.admission_no`, [id])).rows;
  return { ...d, applications };
}

export const statusSchema = z.object({ status: z.enum(['applied', 'shortlisted', 'offered', 'rejected']) });
export async function setApplicationStatus(tx: Tx, applicationId: string, raw: unknown): Promise<void> {
  const s = statusSchema.parse(raw);
  const r = await tx.query(`update placement.applications set status = $2, updated_at = now() where id = $1 returning id`, [applicationId, s.status]);
  if (!r.rows[0]) throw new AcademicsError('Application not found', 'not_found');
}

export async function addApplicant(tx: Tx, collegeId: string, driveId: string, raw: unknown): Promise<void> {
  const { admissionNo } = z.object({ admissionNo: z.string().trim().min(3).max(30) }).parse(raw);
  const drive = (await tx.query<{ min_cgpa: number; status: string; eligible_branches: string[] }>('select min_cgpa::float8, status, eligible_branches from placement.drives where id = $1', [driveId])).rows[0] ?? notFound('Drive');
  if (drive.status === 'completed' || drive.status === 'cancelled') throw new AcademicsError(`This visit is ${drive.status}, so registration is closed`, 'conflict');
  const s = await studentByAdmission(tx, admissionNo);
  if (drive.eligible_branches.length > 0) {
    const prog = (await tx.query<{ code: string; stream: string | null }>('select p.code, p.stream from sis.students st join acad.programs p on p.id = st.program_id where st.id = $1', [s.id])).rows[0]!;
    const mine = [prog.stream, prog.code].filter(Boolean).map((x) => x!.toUpperCase());
    const open = drive.eligible_branches.some((b) => mine.some((m) => m === b || m.endsWith(b)));
    if (!open) throw new AcademicsError(`${s.full_name}'s branch (${prog.stream ?? prog.code}) is not one this company is open to: ${drive.eligible_branches.join(', ')}`, 'invalid');
  }
  const cgpa = (await tx.query<{ c: number | null }>('select round(avg(sgpa), 2)::float8 as c from exam.semester_results where student_id = $1', [s.id])).rows[0]!.c;
  if (cgpa !== null && cgpa < drive.min_cgpa) throw new AcademicsError(`${s.full_name} has CGPA ${cgpa}, below the ${drive.min_cgpa} this drive needs`, 'invalid');
  try { await tx.query(`insert into placement.applications(college_id, drive_id, student_id) values ($1,$2,$3)`, [collegeId, driveId, s.id]); }
  catch (e) { if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(`${s.full_name} has already applied`, 'conflict'); throw e; }
}

const realDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'That date does not exist');
const website = z.string().trim().max(300).transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`))
  .refine((v) => /^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/.test(v), 'Enter a website like infosys.com');
/** "cse, ece , CSE" or ["cse", "ece"] becomes ["CSE", "ECE"]. */
const list = (upper: boolean) => z.union([z.string(), z.array(z.string())]).transform((v) => [...new Set((Array.isArray(v) ? v : v.split(',')).map((x) => x.trim()).filter(Boolean).map((x) => (upper ? x.toUpperCase() : x)))]);
const blank = <T extends z.ZodTypeAny>(t: T) => z.union([t, z.literal('').transform(() => null), z.null()]);

export const driveSchema = z.object({
  company: z.string().trim().min(2).max(120), role: z.string().trim().min(2).max(120),
  website: blank(website).optional(), sector: z.string().trim().max(60).optional(), city: z.string().trim().max(60).optional(),
  visitType: z.enum(['job', 'internship', 'competition', 'referral']).default('job'), status: z.enum(STATUSES).optional(),
  driveOn: blank(realDate).optional(), registrationCloses: blank(realDate).optional(),
  ctcLpa: blank(z.number().min(0).max(500)).optional(), packageText: blank(z.string().trim().max(100)).optional(), venue: blank(z.string().trim().max(120)).optional(),
  eligibleBranches: list(true).optional(), skills: list(false).optional(), eligibility: blank(z.string().trim().max(1000)).optional(), minCgpa: z.number().min(0).max(10).default(0),
});

/** Adds a company visit, creating the company on first use. Only the company and the role are required; a visit can be planned with the rest to follow. */
export async function addDrive(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const d = driveSchema.parse(raw);
  const company = (await tx.query<{ id: string }>(
    `insert into placement.companies(college_id, name, sector, city, website) values ($1,$2,$3,$4,$5)
     on conflict (college_id, name) do update set sector = coalesce(excluded.sector, placement.companies.sector), city = coalesce(excluded.city, placement.companies.city), website = coalesce(excluded.website, placement.companies.website) returning id`,
    [collegeId, d.company, d.sector || null, d.city || null, d.website ?? null])).rows[0]!.id;
  const status = d.status ?? 'registration_open';
  return (await tx.query<{ id: string }>(
    `insert into placement.drives(college_id, company_id, role, ctc_lpa, package_text, drive_on, registration_closes, visit_type, venue, eligible_branches, skills, eligibility, min_cgpa, status)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
    [collegeId, company, d.role, d.ctcLpa ?? null, d.packageText ?? null, d.driveOn ?? null, d.registrationCloses ?? null, d.visitType, d.venue ?? null, d.eligibleBranches ?? [], d.skills ?? [], d.eligibility ?? null, d.minCgpa, status])).rows[0]!.id;
}

const COLUMN: Record<string, string> = { role: 'role', ctcLpa: 'ctc_lpa', packageText: 'package_text', driveOn: 'drive_on', registrationCloses: 'registration_closes', visitType: 'visit_type', venue: 'venue',
  eligibleBranches: 'eligible_branches', skills: 'skills', eligibility: 'eligibility', minCgpa: 'min_cgpa', status: 'status' };

/** Changes any detail of a visit. The company's website, sector and city are the company's, so they update for all its visits. */
export async function editDrive(tx: Tx, id: string, raw: unknown): Promise<void> {
  const d = driveSchema.omit({ company: true }).partial().parse(raw);
  const cur = (await tx.query<{ company_id: string }>('select company_id from placement.drives where id = $1', [id])).rows[0] ?? notFound('Drive');
  const set: string[] = []; const params: unknown[] = [id];
  for (const [key, col] of Object.entries(COLUMN)) {
    const v = (d as Record<string, unknown>)[key];
    if (v !== undefined) { params.push(v); set.push(`${col} = $${params.length}`); }
  }
  if (set.length > 0) await tx.query(`update placement.drives set ${set.join(', ')} where id = $1`, params);
  if (d.website !== undefined || d.sector !== undefined || d.city !== undefined) {
    await tx.query(`update placement.companies set website = case when $2::boolean then $3 else website end, sector = coalesce($4, sector), city = coalesce($5, city) where id = $1`,
      [cur.company_id, d.website !== undefined, d.website ?? null, d.sector || null, d.city || null]);
  }
}

export async function setDriveStatus(tx: Tx, id: string, raw: unknown): Promise<void> {
  const { status } = z.object({ status: z.enum(STATUSES) }).parse(raw);
  const r = await tx.query(`update placement.drives set status = $2 where id = $1 returning id`, [id, status]);
  if (!r.rows[0]) throw new AcademicsError('Drive not found', 'not_found');
}
