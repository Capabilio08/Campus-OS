import { z } from 'zod';
import { rollNoSchema } from '../students/roll';
import { syncStudentFees } from '../ops/feeplans';
import { maskPhone, normalisePhone, type PiiCrypto } from '../../platform/pii';
import type { Tx } from '../../platform/tenant-tx';
import { missingRequired } from '../documents/service';
import { allot } from './allotment';

export type AdmissionErrorCode = 'not_found' | 'invalid' | 'duplicate' | 'conflict';
export class AdmissionError extends Error {
  constructor(message: string, readonly code: AdmissionErrorCode) {
    super(message);
  }
}

export type AppStatus =
  | 'submitted' | 'verified' | 'rejected' | 'offered' | 'waitlisted' | 'accepted' | 'declined' | 'enrolled' | 'withdrawn';

/** Moves a person can make by hand. offered, waitlisted and enrolled are set only by allotment and enrolment. */
export const MANUAL_MOVES: Readonly<Record<string, readonly AppStatus[]>> = {
  submitted: ['verified', 'rejected', 'withdrawn'],
  verified: ['rejected', 'withdrawn'],
  offered: ['accepted', 'declined', 'withdrawn'],
  waitlisted: ['withdrawn'],
  accepted: ['withdrawn'],
};

export const applicationSchema = z.object({
  academicYearId: z.string().uuid(),
  programId: z.string().uuid(),
  applicantName: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254).optional(),
  phone: z.string().min(1).max(20),
  dob: z.string().date().optional(),
  gender: z.enum(['female', 'male', 'other']).optional(),
  score: z.number().min(0).max(100000).optional(),
  guardianName: z.string().trim().max(160).optional(),
  guardianPhone: z.string().max(20).optional(),
  fatherName: z.string().trim().max(160).optional(),
  motherName: z.string().trim().max(160).optional(),
  parentPhone: z.string().max(20).optional(),
  rollNo: rollNoSchema.optional(),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

const pad = (n: number, width: number) => String(n).padStart(width, '0');

async function logEvent(tx: Tx, collegeId: string, applicationId: string, from: string | null, to: string, actor: string, note?: string) {
  await tx.query(
    `insert into adm.application_events(college_id, application_id, from_status, to_status, actor_id, note)
     values ($1,$2,$3,$4,$5,$6)`, [collegeId, applicationId, from, to, actor, note ?? null]);
}

export async function createApplication(
  tx: Tx, pii: PiiCrypto, collegeId: string, actorId: string, raw: unknown,
): Promise<{ id: string; applicationNo: string }> {
  const i = applicationSchema.parse(raw);
  let phone: string;
  try { phone = normalisePhone(i.phone); } catch (e) { throw new AdmissionError((e as Error).message, 'invalid'); }
  const parentPhoneRaw = i.parentPhone ?? i.guardianPhone;
  let parentPhone: string | null = null;
  try { parentPhone = parentPhoneRaw ? normalisePhone(parentPhoneRaw) : null; } catch (e) { throw new AdmissionError((e as Error).message, 'invalid'); }

  const year = await tx.query<{ label: string }>('select label from acad.academic_years where id = $1', [i.academicYearId]);
  if (!year.rows[0]) throw new AdmissionError('Unknown academic year', 'invalid');
  const prog = await tx.query('select 1 from acad.programs where id = $1', [i.programId]);
  if (!prog.rows[0]) throw new AdmissionError('Unknown program', 'invalid');

  const counter = await tx.query<{ last_no: number }>(
    `insert into adm.application_counters(college_id, academic_year_id, last_no) values ($1,$2,1)
     on conflict (college_id, academic_year_id) do update set last_no = adm.application_counters.last_no + 1
     returning last_no`, [collegeId, i.academicYearId]);
  const applicationNo = `APP-${year.rows[0].label}-${pad(counter.rows[0]!.last_no, 4)}`;

  try {
    const res = await tx.query<{ id: string }>(
      `insert into adm.applications
         (college_id, academic_year_id, program_id, application_no, applicant_name, email, phone_enc, phone_bidx,
          dob, gender, score, guardian_name, father_name, mother_name, parent_phone_enc, created_by, roll_no)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning id`,
      [collegeId, i.academicYearId, i.programId, applicationNo, i.applicantName, i.email ?? null,
        pii.encrypt(phone), pii.blindIndex(phone), i.dob ?? null, i.gender ?? null, i.score ?? null,
        i.guardianName ?? null, i.fatherName || null, i.motherName || null, parentPhone ? pii.encrypt(parentPhone) : null, actorId, i.rollNo ?? null]);
    const id = res.rows[0]!.id;
    await logEvent(tx, collegeId, id, null, 'submitted', actorId);
    return { id, applicationNo };
  } catch (err) {
    if (err instanceof Error && /applications_one_per_phone|duplicate key/i.test(err.message)) {
      throw new AdmissionError('This phone number already has an application for this program and year', 'duplicate');
    }
    throw err;
  }
}

export async function setStatus(
  tx: Tx, collegeId: string, actorId: string, applicationId: string, to: AppStatus, note?: string,
): Promise<void> {
  const cur = await tx.query<{ status: AppStatus; score: string | null }>(
    'select status, score from adm.applications where id = $1 for update', [applicationId]);
  const row = cur.rows[0];
  if (!row) throw new AdmissionError('Application not found', 'not_found');
  if (!MANUAL_MOVES[row.status]?.includes(to)) {
    throw new AdmissionError(`An application that is ${row.status} cannot be marked ${to} by hand`, 'conflict');
  }
  if (to === 'verified' && row.score === null) throw new AdmissionError('Enter the score before verifying', 'invalid');
  if ((to === 'rejected' || to === 'declined') && !note?.trim()) throw new AdmissionError('Give a reason', 'invalid');
  if (to === 'verified') {
    const missing = await missingRequired(tx, 'application', applicationId);
    if (missing.length > 0) throw new AdmissionError(`Required documents not verified: ${missing.join(', ')}`, 'conflict');
  }
  // A declined or withdrawn offer stops counting against the seats, so the next allotment run can reuse it.
  await tx.query(
    `update adm.applications set status = $2, updated_at = now() where id = $1`,
    [applicationId, to]);
  await logEvent(tx, collegeId, applicationId, row.status, to, actorId, note);
}

export async function rankMerit(tx: Tx, programId: string, academicYearId: string): Promise<void> {
  await tx.query(
    `update adm.applications a set merit_rank = r.rk
       from (select id, row_number() over (order by score desc nulls last, created_at asc, id) as rk
               from adm.applications
              where program_id = $1 and academic_year_id = $2
                and status in ('verified','waitlisted','offered','accepted','enrolled')) r
      where a.id = r.id`, [programId, academicYearId]);
}

export interface AllotmentSummary { offered: number; waitlisted: number; remaining: number }

/** Ranks verified applicants by merit, then offers seats from the seat matrix. Safe to run again after seats free up. */
export async function runAllotment(
  tx: Tx, collegeId: string, actorId: string, programId: string, academicYearId: string,
): Promise<AllotmentSummary> {
  const seatRow = await tx.query<{ seats: number }>('select seats from adm.seat_matrix where program_id = $1 and academic_year_id = $2 for update', [programId, academicYearId]);
  if (seatRow.rows.length === 0) throw new AdmissionError('Set the number of seats first', 'invalid');

  await rankMerit(tx, programId, academicYearId);
  const taken = await tx.query<{ n: number }>(
    `select count(*)::int as n from adm.applications where program_id = $1 and academic_year_id = $2 and status in ('offered','accepted','enrolled')`, [programId, academicYearId]);
  const remaining = Math.max(0, seatRow.rows[0]!.seats - taken.rows[0]!.n);

  const queue = await tx.query<{ id: string; status: AppStatus }>(
    `select id, status from adm.applications
      where program_id = $1 and academic_year_id = $2 and status in ('verified','waitlisted')
      order by merit_rank`, [programId, academicYearId]);
  const result = allot(queue.rows.map((r) => r.id), remaining);

  const was = new Map(queue.rows.map((r) => [r.id, r.status]));
  for (const id of result.allotted) {
    await tx.query(`update adm.applications set status='offered', updated_at=now() where id=$1`, [id]);
    await logEvent(tx, collegeId, id, was.get(id) ?? null, 'offered', actorId);
  }
  for (const id of result.waitlist) {
    if (was.get(id) === 'waitlisted') continue;
    await tx.query(`update adm.applications set status='waitlisted', updated_at=now() where id=$1`, [id]);
    await logEvent(tx, collegeId, id, was.get(id) ?? null, 'waitlisted', actorId);
  }
  return { offered: result.allotted.length, waitlisted: result.waitlist.length, remaining: remaining - result.allotted.length };
}

export interface EnrolResult { studentId: string; admissionNo: string; feesRaised: number }

/** Turns an accepted application into a student record. */
export async function enrol(tx: Tx, collegeId: string, actorId: string, applicationId: string): Promise<EnrolResult> {
  const found = await tx.query<{
    status: AppStatus; academic_year_id: string; program_id: string; applicant_name: string; email: string | null;
    phone_enc: string | null; phone_bidx: string | null; dob: string | null; gender: string | null;
    guardian_name: string | null; father_name: string | null; mother_name: string | null; parent_phone_enc: string | null; roll_no: string | null; code: string; label: string;
  }>(
    `select a.status, a.academic_year_id, a.program_id, a.applicant_name, a.email, a.phone_enc, a.phone_bidx,
            a.dob::text, a.gender, a.guardian_name, a.father_name, a.mother_name, a.parent_phone_enc, a.roll_no, p.code, y.label
       from adm.applications a
       join acad.programs p on p.id = a.program_id
       join acad.academic_years y on y.id = a.academic_year_id
      where a.id = $1 for update of a`, [applicationId]);
  const a = found.rows[0];
  if (!a) throw new AdmissionError('Application not found', 'not_found');
  if (a.status !== 'accepted') throw new AdmissionError('Only an accepted offer can be enrolled', 'conflict');

  const counter = await tx.query<{ last_no: number }>(
    `insert into sis.admission_counters(college_id, academic_year_id, program_id, last_no) values ($1,$2,$3,1)
     on conflict (college_id, academic_year_id, program_id) do update set last_no = sis.admission_counters.last_no + 1
     returning last_no`, [collegeId, a.academic_year_id, a.program_id]);
  const admissionNo = `${a.label.slice(2, 4)}${a.code}${pad(counter.rows[0]!.last_no, 4)}`;

  const s = await tx.query<{ id: string }>(
    `insert into sis.students(college_id, admission_no, full_name, email, phone_enc, phone_bidx, dob, gender,
        program_id, academic_year_id, application_id, roll_no)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [collegeId, admissionNo, a.applicant_name, a.email, a.phone_enc, a.phone_bidx, a.dob, a.gender,
      a.program_id, a.academic_year_id, applicationId, a.roll_no]).catch((err: unknown) => {
      if (err instanceof Error && /students_roll_uq/.test(err.message)) throw new AdmissionError(`Roll number ${a.roll_no} is already given to another student`, 'conflict');
      throw err;
    });
  const studentId = s.rows[0]!.id;
  // The single parent contact goes on the father's row, or the mother's when only she is named.
  const parents = [['father', a.father_name], ['mother', a.mother_name], ['guardian', a.guardian_name]] as const;
  let phoneUsed = false;
  for (const [relation, name] of parents) {
    if (!name) continue;
    await tx.query(
      `insert into sis.guardians(college_id, student_id, name, relation, phone_enc) values ($1,$2,$3,$4,$5)`,
      [collegeId, studentId, name, relation, phoneUsed ? null : a.parent_phone_enc]);
    phoneUsed = true;
  }
  await tx.query(`insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,'enrolled',$3,$4)`,
    [collegeId, studentId, actorId, `From application ${applicationId}`]);
  await tx.query(`update adm.applications set status='enrolled', updated_at=now() where id=$1`, [applicationId]);
  await logEvent(tx, collegeId, applicationId, 'accepted', 'enrolled', actorId, `Admission number ${admissionNo}`);
  // the fee plans for this program and year are billed straight away
  const fees = await syncStudentFees(tx, collegeId, actorId, studentId, { includeAll: true });
  return { studentId, admissionNo, feesRaised: fees.added };
}

export interface ApplicationRow {
  id: string; application_no: string; applicant_name: string; email: string | null; phone: string | null;
  score: string | null; merit_rank: number | null; status: AppStatus;
  program_code: string; year_label: string; created_at: string;
}

export interface ListFilter { id?: string; status?: string; programId?: string; academicYearId?: string; q?: string }

export async function listApplications(tx: Tx, pii: PiiCrypto, f: ListFilter = {}): Promise<ApplicationRow[]> {
  const where: string[] = []; const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (f.id) add('a.id = ?', f.id);
  if (f.status) add('a.status = ?', f.status);
  if (f.programId) add('a.program_id = ?', f.programId);
  if (f.academicYearId) add('a.academic_year_id = ?', f.academicYearId);
  if (f.q) {
    const q = f.q.trim();
    let bidx: string | null = null;
    try { bidx = pii.blindIndex(normalisePhone(q)); } catch { /* not a phone number */ }
    params.push(`%${q}%`); const like = `$${params.length}`;
    if (bidx) { params.push(bidx); where.push(`(a.applicant_name ilike ${like} or a.application_no ilike ${like} or a.phone_bidx = $${params.length})`); }
    else where.push(`(a.applicant_name ilike ${like} or a.application_no ilike ${like})`);
  }
  const rows = await tx.query<ApplicationRow & { phone_enc: string | null }>(
    `select a.id, a.application_no, a.applicant_name, a.email, a.phone_enc, a.score::text, a.merit_rank,
            a.status, p.code as program_code, y.label as year_label, a.created_at::text
       from adm.applications a
       join acad.programs p on p.id = a.program_id
       join acad.academic_years y on y.id = a.academic_year_id
      ${where.length ? 'where ' + where.join(' and ') : ''}
      order by a.created_at desc limit 200`, params);
  return rows.rows.map(({ phone_enc, ...r }) => ({ ...r, phone: phone_enc ? maskPhone(pii.decrypt(phone_enc)) : null }));
}

export async function applicationHistory(tx: Tx, applicationId: string) {
  return (await tx.query<{ from_status: string | null; to_status: string; note: string | null; created_at: string; actor: string | null }>(
    `select e.from_status, e.to_status, e.note, e.created_at::text, u.full_name as actor
       from adm.application_events e left join platform.users u on u.id = e.actor_id
      where e.application_id = $1 order by e.id`, [applicationId])).rows;
}
