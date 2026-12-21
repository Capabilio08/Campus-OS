import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { internalMarks } from '../rules/engine';
import type { Rules } from '../rules/engine';
import { effectiveRules } from '../rules/service';
import { uuid } from './common';

export type SheetStatus = 'not_started' | 'draft' | 'submitted' | 'approved' | 'returned';

export interface SheetCard {
  offeringId: string; course_code: string; title: string; isLab: boolean; section: string; students: number; entered: number;
  status: SheetStatus; note: string | null; faculty_name?: string; submittedAt?: string | null;
}

const CARD = `select o.id as "offeringId", c.code as course_code, c.title, (c.course_type = 'lab') as "isLab", p.code || ' · sem ' || s.semester || ' ' || s.name as section,
    (select count(*)::int from acad.section_students ss where ss.section_id = s.id) as students,
    (select count(*)::int from exam.course_results r join acad.section_students ss on ss.student_id = r.student_id and ss.section_id = s.id
      where r.course_id = o.course_id and r.academic_year_id = s.academic_year_id and (case when c.course_type = 'lab' then r.lab_internal is not null else r.mid1 is not null and r.mid2 is not null end)) as entered,
    coalesce(ms.status, 'not_started') as status, ms.note, u.full_name as faculty_name, ms.submitted_at::text as "submittedAt"
  from acad.offerings o join acad.courses c on c.id = o.course_id join acad.sections s on s.id = o.section_id join acad.programs p on p.id = s.program_id
  join platform.users u on u.id = o.faculty_id left join exam.mark_sheets ms on ms.offering_id = o.id`;

/** The classes this person teaches this year, with how far each mark sheet has got. */
export async function mySheets(tx: Tx, userId: string): Promise<SheetCard[]> {
  return (await tx.query<SheetCard>(`${CARD} where o.faculty_id = $1 and s.academic_year_id = (select id from acad.academic_years order by label desc limit 1) order by c.code, s.name`, [userId])).rows;
}

/** Sheets waiting for a decision, limited to the classes the reviewer is responsible for. */
export async function pendingReviews(tx: Tx, reviewerId: string): Promise<SheetCard[]> {
  return (await tx.query<SheetCard>(
    `${CARD} where ms.status = 'submitted' and o.faculty_id <> $1
        and ((select platform.scope_all()) or s.id = any(coalesce((select platform.scope_section_ids()), '{}'::uuid[]))) order by ms.submitted_at`, [reviewerId])).rows;
}

export interface Sheet {
  card: SheetCard; canEdit: boolean; locked: boolean; limits: { mid: number; lab: number };
  students: { id: string; admission_no: string; full_name: string; mid1: number | null; mid2: number | null; lab: number | null; internal: number | null }[];
}

/** The rules for a class: its program, and the admission batch of the students in it. */
async function rulesOf(tx: Tx, offeringId: string): Promise<Rules> {
  const r = (await tx.query<{ program_id: string; batch: string | null }>('select sec.program_id, acad.section_batch(sec.id) as batch from acad.offerings o join acad.sections sec on sec.id = o.section_id where o.id = $1', [offeringId])).rows[0];
  if (!r) throw new AcademicsError('Class not found', 'not_found');
  return (await effectiveRules(tx, r.program_id, r.batch)).rules;
}

export async function sheet(tx: Tx, offeringId: string, viewerId: string): Promise<Sheet> {
  const card = (await tx.query<SheetCard & { faculty_id: string }>(`${CARD.replace('select o.id', 'select o.faculty_id, o.id')} where o.id = $1`, [offeringId])).rows[0];
  if (!card) throw new AcademicsError('Class not found', 'not_found');
  const students = (await tx.query<Sheet['students'][number]>(
    `select st.id, st.admission_no, st.full_name, r.mid1::float8, r.mid2::float8, r.lab_internal::float8 as lab, r.internal_total::float8 as internal
       from acad.offerings o join acad.sections s on s.id = o.section_id join acad.section_students ss on ss.section_id = s.id join sis.students st on st.id = ss.student_id
       left join exam.course_results r on r.student_id = st.id and r.course_id = o.course_id and r.academic_year_id = s.academic_year_id
      where o.id = $1 order by st.admission_no`, [offeringId])).rows;
  const locked = card.status === 'submitted' || card.status === 'approved';
  const rules = await rulesOf(tx, offeringId);
  return { card, canEdit: card.faculty_id === viewerId && !locked, locked, limits: { mid: rules.internal.midMax, lab: rules.internal.labMax }, students };
}

// the real limits come from the college's rules for this program, checked in saveSheet; this only bounds the input
const mark = z.number().min(0).max(100).multipleOf(0.5).nullable();
export const saveSchema = z.object({
  offeringId: uuid, submit: z.boolean().default(false),
  rows: z.array(z.object({ studentId: uuid, mid1: mark.optional(), mid2: mark.optional(), lab: mark.optional() })).min(1).max(300),
});

/** Saves the teacher's marks. Only the teacher assigned to the class can, and not once the sheet is submitted or approved. */
export async function saveSheet(tx: Tx, collegeId: string, actorId: string, raw: unknown): Promise<{ status: SheetStatus; saved: number }> {
  const s = saveSchema.parse(raw);
  const o = (await tx.query<{ faculty_id: string; course_id: string; academic_year_id: string; semester: number; credits: number; is_lab: boolean; status: string | null }>(
    `select o.faculty_id, o.course_id, sec.academic_year_id, sec.semester, c.credits::float8, (c.course_type = 'lab') as is_lab, ms.status
       from acad.offerings o join acad.sections sec on sec.id = o.section_id join acad.courses c on c.id = o.course_id left join exam.mark_sheets ms on ms.offering_id = o.id where o.id = $1`, [s.offeringId])).rows[0];
  if (!o) throw new AcademicsError('Class not found', 'not_found');
  if (o.faculty_id !== actorId) throw new AcademicsError('Only the teacher assigned to this class can enter its marks', 'forbidden');
  if (o.status === 'submitted' || o.status === 'approved') throw new AcademicsError(o.status === 'approved' ? 'These marks are approved and locked' : 'These marks are with your head of department. Ask them to send it back to change anything', 'conflict');
  const rules = await rulesOf(tx, s.offeringId);
  for (const r of s.rows) {
    const over = (v: number | null | undefined, max: number, what: string) => { if (v != null && v > max) throw new AcademicsError(`${what} cannot be more than ${max}`, 'invalid'); };
    over(r.mid1, rules.internal.midMax, 'A mid-term mark'); over(r.mid2, rules.internal.midMax, 'A mid-term mark'); over(r.lab, rules.internal.labMax, 'A lab mark');
  }
  const roster = new Set((await tx.query<{ id: string }>(`select ss.student_id as id from acad.offerings o join acad.section_students ss on ss.section_id = o.section_id where o.id = $1`, [s.offeringId])).rows.map((r) => r.id));
  for (const r of s.rows) {
    if (!roster.has(r.studentId)) throw new AcademicsError('One of the students is not in this class', 'invalid');
    const mid1 = r.mid1 ?? null; const mid2 = r.mid2 ?? null; const lab = r.lab ?? null;
    await tx.query(
      `insert into exam.course_results(college_id, student_id, course_id, academic_year_id, semester, mid1, mid2, lab_internal, internal_total, credits, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'in_progress')
       on conflict (student_id, course_id, academic_year_id) do update set mid1 = excluded.mid1, mid2 = excluded.mid2, lab_internal = excluded.lab_internal, internal_total = excluded.internal_total`,
      [collegeId, r.studentId, o.course_id, o.academic_year_id, o.semester, mid1, mid2, lab, internalMarks(rules, o.is_lab, mid1, mid2, lab), o.credits]);
  }
  if (s.submit) {
    const missing = (await tx.query<{ n: number }>(
      `select count(*)::int as n from acad.offerings o join acad.section_students ss on ss.section_id = o.section_id
        left join exam.course_results r on r.student_id = ss.student_id and r.course_id = o.course_id and r.academic_year_id = $2
        where o.id = $1 and (case when $3 then r.lab_internal is null else r.mid1 is null or r.mid2 is null end)`, [s.offeringId, o.academic_year_id, o.is_lab])).rows[0]!.n;
    if (missing > 0) throw new AcademicsError(`${missing} students still have no marks. Enter every mark, or use 0 for absent, before you submit`, 'invalid');
  }
  const status: SheetStatus = s.submit ? 'submitted' : 'draft';
  await tx.query(
    `insert into exam.mark_sheets(offering_id, college_id, status, submitted_at, submitted_by, note) values ($1,$2,$3, case when $3 = 'submitted' then now() end, case when $3 = 'submitted' then $4::uuid end, null)
     on conflict (offering_id) do update set status = $3, updated_at = now(), note = null,
       submitted_at = case when $3 = 'submitted' then now() else exam.mark_sheets.submitted_at end, submitted_by = case when $3 = 'submitted' then $4::uuid else exam.mark_sheets.submitted_by end`,
    [s.offeringId, collegeId, status, actorId]);
  return { status, saved: s.rows.length };
}

export const reviewSchema = z.object({ offeringId: uuid, decision: z.enum(['approve', 'return']), note: z.string().trim().max(300).optional() });

/** A head of department approves a submitted sheet (it locks) or sends it back with a note. Nobody reviews their own sheet. */
export async function reviewSheet(tx: Tx, reviewerId: string, raw: unknown): Promise<SheetStatus> {
  const r = reviewSchema.parse(raw);
  const o = (await tx.query<{ faculty_id: string; section_id: string; status: string | null; in_scope: boolean }>(
    `select o.faculty_id, o.section_id, ms.status, ((select platform.scope_all()) or o.section_id = any(coalesce((select platform.scope_section_ids()), '{}'::uuid[]))) as in_scope
       from acad.offerings o left join exam.mark_sheets ms on ms.offering_id = o.id where o.id = $1`, [r.offeringId])).rows[0];
  if (!o) throw new AcademicsError('Class not found', 'not_found');
  if (!o.in_scope) throw new AcademicsError('This class is outside your department', 'forbidden');
  if (o.faculty_id === reviewerId) throw new AcademicsError('You cannot review your own mark sheet', 'forbidden');
  if (o.status !== 'submitted') throw new AcademicsError('This sheet is not waiting for review', 'conflict');
  if (r.decision === 'return' && !r.note) throw new AcademicsError('Say what needs correcting when you send a sheet back', 'invalid');
  const status: SheetStatus = r.decision === 'approve' ? 'approved' : 'returned';
  await tx.query(`update exam.mark_sheets set status = $2, note = $3, reviewed_at = now(), reviewed_by = $4, updated_at = now() where offering_id = $1`, [r.offeringId, status, r.note || null, reviewerId]);
  return status;
}
