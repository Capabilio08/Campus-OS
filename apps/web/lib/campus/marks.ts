/** Internal marks (mid exams and labs) a teacher enters for the classes they teach, and the sheet that goes to the head of department. */
export interface Tx { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> }
export class MarksError extends Error {}
export interface Teacher { collegeId: string; staffId: string }

export const MID_MAX = 25;
export const LAB_MAX = 30;
/** Theory: the average of the two mids, scaled from 25 to 30. A lab course uses its lab internal as it is. */
export const internalTotal = (lab: boolean, mid1: number | null, mid2: number | null, labMarks: number | null): number | null =>
  lab ? labMarks : mid1 != null && mid2 != null ? Math.round(((mid1 + mid2) / 2) * (30 / MID_MAX) * 10) / 10 : null;

export interface SheetRow { studentId: string; name: string; admissionNo: string; mid1: number | null; mid2: number | null; lab: number | null; internal: number | null }
export interface Sheet { offeringId: string; code: string; title: string; label: string; isLab: boolean; status: "draft" | "submitted" | "approved" | "returned"; note: string | null; rows: SheetRow[] }

export type ExamKind = "mid_1" | "mid_2" | "lab_internal";
export interface ScheduledExam { kind: ExamKind; on: string; room: string | null }

/** The exams the office has scheduled for this course and class. Marks can only be entered for an exam that is on the schedule. */
export async function scheduledExams(tx: Tx, collegeId: string, offeringId: string): Promise<ScheduledExam[]> {
  return (await tx.query<{ kind: ExamKind; on: string; room: string | null }>(
    `select distinct on (e.exam_type) e.exam_type kind, to_char(e.exam_on,'YYYY-MM-DD') "on", e.room from exam.schedule e join acad.offerings o on o.course_id=e.course_id join acad.sections s on s.id=o.section_id
      where o.id=$2 and e.college_id=$1 and e.program_id=s.program_id and e.semester=s.semester and (e.section_id is null or e.section_id=o.section_id) and e.exam_type in ('mid_1','mid_2','lab_internal')
      order by e.exam_type, e.exam_on desc`, [collegeId, offeringId])).rows;
}

async function owned(tx: Tx, t: Teacher, offeringId: string) {
  const o = (await tx.query<{ course_id: string; section_id: string; semester: number; academic_year_id: string; credits: string | null; lab: boolean }>(
    `select o.course_id, o.section_id, s.semester, s.academic_year_id, c.credits::text, (c.course_type = 'lab') lab from acad.offerings o join acad.sections s on s.id=o.section_id join acad.courses c on c.id=o.course_id
      where o.id=$1 and o.college_id=$2 and o.faculty_id=$3`, [offeringId, t.collegeId, t.staffId])).rows[0];
  if (!o) throw new MarksError("You can only enter marks for a course you teach.");
  return o;
}
const sheetStatus = async (tx: Tx, offeringId: string) => (await tx.query<{ status: string }>("select status from exam.mark_sheets where offering_id=$1", [offeringId])).rows[0]?.status ?? "draft";

const num = (raw: string | undefined, max: number, label: string): number | null => {
  const v = (raw ?? "").trim();
  if (v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new MarksError(`${label} must be a number from 0 to ${max}.`);
  return Math.round(n * 2) / 2; // half marks
};

/** Save what was typed. Blank leaves a mark empty. A sheet that has been submitted or approved cannot be changed. */
export async function saveMarks(tx: Tx, t: Teacher, offeringId: string, fields: Record<string, string>): Promise<number> {
  const o = await owned(tx, t, offeringId);
  const status = await sheetStatus(tx, offeringId);
  if (status === "submitted" || status === "approved") throw new MarksError(`This sheet is ${status}, so marks cannot be changed. Ask the head of department to return it.`);
  const open = new Set((await scheduledExams(tx, t.collegeId, offeringId)).map((e) => e.kind));
  const typed = (prefix: string) => Object.entries(fields).some(([k, v]) => k.startsWith(prefix) && v.trim() !== "");
  for (const [kind, prefix, label] of [["mid_1", "m1_", "Mid 1"], ["mid_2", "m2_", "Mid 2"], ["lab_internal", "lab_", "Lab internal"]] as const) {
    if (typed(prefix) && !open.has(kind)) throw new MarksError(`${label} has not been scheduled for this class yet. Marks open once the college schedules the exam.`);
  }
  const students = (await tx.query<{ student_id: string }>("select student_id from acad.section_students where college_id=$1 and section_id=$2", [t.collegeId, o.section_id])).rows.map((r) => r.student_id);
  let saved = 0;
  for (const id of students) {
    const mid1 = o.lab || !open.has("mid_1") ? null : num(fields[`m1_${id}`], MID_MAX, "Mid 1"), mid2 = o.lab || !open.has("mid_2") ? null : num(fields[`m2_${id}`], MID_MAX, "Mid 2"), lab = o.lab && open.has("lab_internal") ? num(fields[`lab_${id}`], LAB_MAX, "Lab internal") : null;
    const keep = { mid1: o.lab || !open.has("mid_1"), mid2: o.lab || !open.has("mid_2"), lab: !o.lab || !open.has("lab_internal") };
    const total = internalTotal(o.lab, mid1, mid2, lab);
    // only results still in progress are touched: a finished result is the college's record
    await tx.query(
      `insert into exam.course_results(college_id, student_id, course_id, academic_year_id, semester, mid1, mid2, lab_internal, internal_total, credits, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::numeric, 0),'in_progress')
       on conflict (student_id, course_id, academic_year_id) do update set
         mid1 = case when $11 then exam.course_results.mid1 else excluded.mid1 end, mid2 = case when $12 then exam.course_results.mid2 else excluded.mid2 end,
         lab_internal = case when $13 then exam.course_results.lab_internal else excluded.lab_internal end
         where exam.course_results.status = 'in_progress'`, [t.collegeId, id, o.course_id, o.academic_year_id, o.semester, mid1, mid2, lab, total, o.credits, keep.mid1, keep.mid2, keep.lab]);
    // the internal total always follows what is stored: marks kept from an earlier exam still count
    await tx.query(
      `update exam.course_results set internal_total = case when $4::boolean then lab_internal when mid1 is not null and mid2 is not null then round(((mid1 + mid2) / 2 * 1.2)::numeric, 1) else null end
        where student_id=$1 and course_id=$2 and academic_year_id=$3 and status='in_progress'`, [id, o.course_id, o.academic_year_id, o.lab]);
    saved++;
  }
  await tx.query("insert into exam.mark_sheets(offering_id, college_id, status) values ($1,$2,'draft') on conflict (offering_id) do update set status = case when exam.mark_sheets.status = 'returned' then 'draft' else exam.mark_sheets.status end, updated_at = now()", [offeringId, t.collegeId]);
  return saved;
}

/** Send the sheet to the head of department. Every student must have their internal mark first. */
export async function submitSheet(tx: Tx, t: Teacher, offeringId: string): Promise<void> {
  const o = await owned(tx, t, offeringId);
  const status = await sheetStatus(tx, offeringId);
  if (status === "submitted" || status === "approved") throw new MarksError(`This sheet is already ${status}.`);
  const missing = (await tx.query<{ n: number }>(
    `select count(*)::int n from acad.section_students x left join exam.course_results r on r.student_id=x.student_id and r.course_id=$3 and r.academic_year_id=$4 where x.college_id=$1 and x.section_id=$2 and r.internal_total is null`, [t.collegeId, o.section_id, o.course_id, o.academic_year_id])).rows[0].n;
  if (missing > 0) throw new MarksError(`${missing} student${missing === 1 ? " has" : "s have"} no internal mark yet. Enter and save every mark, then submit.`);
  await tx.query("insert into exam.mark_sheets(offering_id, college_id, status, submitted_at, submitted_by) values ($1,$2,'submitted',now(),$3) on conflict (offering_id) do update set status='submitted', submitted_at=now(), submitted_by=$3, updated_at=now()", [offeringId, t.collegeId, t.staffId]);
}

/** The head of department or the office approves the sheet, or returns it to the teacher with a note. */
export async function reviewSheet(tx: Tx, collegeId: string, reviewerId: string, offeringId: string, approve: boolean, note: string): Promise<void> {
  if (!approve && note.trim().length < 3) throw new MarksError("Say what needs correcting when you return a sheet.");
  const r = await tx.query("update exam.mark_sheets set status=$3, note=$4, reviewed_at=now(), reviewed_by=$5, updated_at=now() where offering_id=$1 and college_id=$2 and status='submitted' returning offering_id",
    [offeringId, collegeId, approve ? "approved" : "returned", note.trim().slice(0, 300) || null, reviewerId]);
  if (!r.rows.length) throw new MarksError("That sheet is not waiting for review.");
}
