import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { PAGE_SIZE, pageOf, studentByAdmission, uuid, type Paged } from './common';

export interface LeaveRow {
  id: string; kind: 'leave' | 'on_duty'; from_date: string; to_date: string; reason: string; status: 'pending' | 'approved' | 'rejected'; decision_note: string | null; created_at: string;
  student_id: string; full_name: string; admission_no: string; program_name: string; requested_by: string; decided_by: string | null; days: number;
}

const COLS = `select l.id, l.kind, l.from_date::text, l.to_date::text, l.reason, l.status, l.decision_note, l.created_at::text, s.id as student_id, s.full_name, s.admission_no, p.name as program_name,
    ru.full_name as requested_by, du.full_name as decided_by, (l.to_date - l.from_date + 1)::int as days
  from att.leave_requests l join sis.students s on s.id = l.student_id join acad.programs p on p.id = s.program_id
  join platform.users ru on ru.id = l.requested_by left join platform.users du on du.id = l.decided_by`;

export interface LeaveOverview { pending: number; approvedNow: number; onDutyNow: number; month: number }

export async function leaveOverview(tx: Tx): Promise<LeaveOverview> {
  const r = (await tx.query<LeaveOverview>(
    `select count(*) filter (where status = 'pending')::int as pending,
            count(*) filter (where status = 'approved' and kind = 'leave' and current_date between from_date and to_date)::int as "approvedNow",
            count(*) filter (where status = 'approved' and kind = 'on_duty' and current_date between from_date and to_date)::int as "onDutyNow",
            count(*) filter (where created_at > now() - interval '30 days')::int as month from att.leave_requests`)).rows[0]!;
  return r;
}

export async function listLeave(tx: Tx, f: { status?: string; page?: number } = {}): Promise<Paged<LeaveRow>> {
  const params: unknown[] = []; let w = '';
  if (f.status === 'pending' || f.status === 'approved' || f.status === 'rejected') { params.push(f.status); w = 'where l.status = $1'; }
  const page = pageOf(f.page);
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n from att.leave_requests l ${w}`, params)).rows[0]!.n;
  const rows = (await tx.query<LeaveRow>(`${COLS} ${w} order by (l.status = 'pending') desc, l.from_date desc, l.created_at desc limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

export const leaveSchema = z.object({
  admissionNo: z.string().trim().min(3).max(30), kind: z.enum(['leave', 'on_duty']),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(300),
});

/** Records a request for a student in the person's own classes. A head of department then approves or rejects it. */
export async function requestLeave(tx: Tx, collegeId: string, actorId: string, raw: unknown): Promise<string> {
  const l = leaveSchema.parse(raw);
  if (l.toDate < l.fromDate) throw new AcademicsError('The last day cannot be before the first day', 'invalid');
  const student = await studentByAdmission(tx, l.admissionNo);
  const clash = await tx.query(`select 1 from att.leave_requests where student_id = $1 and status <> 'rejected' and from_date <= $3 and to_date >= $2`, [student.id, l.fromDate, l.toDate]);
  if (clash.rows[0]) throw new AcademicsError(`${student.full_name} already has a request that overlaps these dates`, 'conflict');
  try {
    return (await tx.query<{ id: string }>(`insert into att.leave_requests(college_id, student_id, kind, from_date, to_date, reason, requested_by) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [collegeId, student.id, l.kind, l.fromDate, l.toDate, l.reason, actorId])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /check constraint/i.test(e.message)) throw new AcademicsError('A request can cover at most 31 days', 'invalid');
    throw e;
  }
}

export const decideSchema = z.object({ id: uuid, decision: z.enum(['approve', 'reject']), note: z.string().trim().max(300).optional() });

/** Approves or rejects a pending request. Nobody decides a request they raised themselves. */
export async function decideLeave(tx: Tx, actorId: string, raw: unknown): Promise<'approved' | 'rejected'> {
  const d = decideSchema.parse(raw);
  const l = (await tx.query<{ status: string; requested_by: string }>('select status, requested_by from att.leave_requests where id = $1', [d.id])).rows[0];
  if (!l) throw new AcademicsError('Request not found', 'not_found');
  if (l.status !== 'pending') throw new AcademicsError('This request is already decided', 'conflict');
  if (l.requested_by === actorId) throw new AcademicsError('You cannot decide a request you raised. Ask your head of department or the principal', 'forbidden');
  if (d.decision === 'reject' && !d.note) throw new AcademicsError('Say why you are rejecting it', 'invalid');
  const status = d.decision === 'approve' ? 'approved' : 'rejected';
  await tx.query('update att.leave_requests set status = $2, decided_by = $3, decided_at = now(), decision_note = $4 where id = $1', [d.id, status, actorId, d.note || null]);
  return status;
}
