import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { syncStudentFees } from '../ops/feeplans';

// A student's status says whether they are part of the college now. Only 'active' students are counted and listed by default;
// graduated, withdrawn and suspended students stay on record and are found by searching for them.

export const STUDENT_STATUSES = ['active', 'graduated', 'withdrawn', 'suspended'] as const;
const statusSchema = z.object({ status: z.enum(STUDENT_STATUSES), note: z.string().trim().max(300).optional() });
const LEFT = new Set(['graduated', 'withdrawn']);

/** Frees the student's hostel bed and bus seat, and waives the hostel and bus fees still unpaid. Fees already paid or owed for other things are untouched. */
async function release(tx: Tx, collegeId: string, actorId: string, studentIds: string[]): Promise<{ bed: number; seat: number }> {
  const had = (await tx.query<{ student_id: string; residence: string; transport: string }>(
    `select student_id, residence, transport from campus.student_services where student_id = any($1::uuid[]) and (residence = 'hostel' or transport = 'college_bus')`, [studentIds])).rows;
  await tx.query(
    `update campus.student_services set residence = 'day_scholar', hostel_block = null, room_no = null, transport = 'none', bus_route = null, bus_stop = null
      where student_id = any($1::uuid[])`, [studentIds]);
  for (const h of had) {
    await syncStudentFees(tx, collegeId, actorId, h.student_id, { only: 'hostel' });
    await syncStudentFees(tx, collegeId, actorId, h.student_id, { only: 'bus' });
  }
  return { bed: had.filter((h) => h.residence === 'hostel').length, seat: had.filter((h) => h.transport === 'college_bus').length };
}

/** Moves a student between active, graduated, withdrawn and suspended. Leaving the college frees their bed and seat; anything but active stops their login. */
export async function changeStudentStatus(tx: Tx, collegeId: string, actorId: string, studentId: string, raw: unknown): Promise<{ status: string; freedBed: boolean; freedSeat: boolean }> {
  const b = statusSchema.parse(raw);
  const st = (await tx.query<{ status: string; user_id: string | null }>('select status, user_id from sis.students where id = $1 for update', [studentId])).rows[0];
  if (!st) throw new AcademicsError('Student not found', 'not_found');
  if (st.status === b.status) return { status: b.status, freedBed: false, freedSeat: false };
  await tx.query('update sis.students set status = $2 where id = $1', [studentId, b.status]);
  const freed = LEFT.has(b.status) ? await release(tx, collegeId, actorId, [studentId]) : { bed: 0, seat: 0 };
  if (st.user_id) await tx.query('select platform.set_person_access($1, $2)', [st.user_id, b.status === 'active' ? 'active' : 'suspended']);
  await tx.query(`insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,'status',$3,$4)`,
    [collegeId, studentId, actorId, `Status changed from ${st.status} to ${b.status}${b.note ? `: ${b.note}` : ''}`]);
  return { status: b.status, freedBed: freed.bed > 0, freedSeat: freed.seat > 0 };
}

// A course is finished once the college has an academic year after the student's last year of study (admitted 2022-23 on a 4-year course: finished when 2026-27 is over, i.e. a later year exists).
const COMPLETED = `s.status = 'active' and (substr((select max(label) from acad.academic_years), 1, 4)::int - substr(y.label, 1, 4)::int + 1) > p.duration_years`;

/** Who has run through the full length of their course and can be graduated. */
export async function completedCourse(tx: Tx): Promise<{ total: number; byProgram: { program: string; count: number }[] }> {
  const rows = (await tx.query<{ program: string; count: number }>(
    `select p.code as program, count(*)::int as count from sis.students s join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = s.academic_year_id
      where ${COMPLETED} group by p.code order by p.code`)).rows;
  return { total: rows.reduce((n, r) => n + r.count, 0), byProgram: rows };
}

/** Graduates everyone whose course has run its full length, freeing beds and seats and stopping their logins. Safe to repeat. */
export async function graduateCompleted(tx: Tx, collegeId: string, actorId: string): Promise<{ graduated: number }> {
  const ids = (await tx.query<{ id: string }>(
    `select s.id from sis.students s join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = s.academic_year_id where ${COMPLETED}`)).rows.map((r) => r.id);
  if (ids.length === 0) return { graduated: 0 };
  await tx.query(`update sis.students set status = 'graduated' where id = any($1::uuid[])`, [ids]);
  await tx.query(`insert into sis.student_events(college_id, student_id, kind, actor_id, note) select $1, id, 'status', $2, 'Status changed from active to graduated: course completed' from unnest($3::uuid[]) id`, [collegeId, actorId, ids]);
  await release(tx, collegeId, actorId, ids);
  for (const u of (await tx.query<{ user_id: string }>('select user_id from sis.students where id = any($1::uuid[]) and user_id is not null', [ids])).rows) {
    await tx.query(`select platform.set_person_access($1, 'suspended')`, [u.user_id]);
  }
  return { graduated: ids.length };
}
