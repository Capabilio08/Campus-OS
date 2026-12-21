import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { ProfileError } from './profile';

/** Roll numbers are stored in capitals: letters, digits and - / . _ only. Empty means "none yet". */
export const rollNoSchema = z.string().trim().max(30)
  .transform((v) => v.toUpperCase())
  .refine((v) => v === '' || /^[A-Z0-9][A-Z0-9\-/._]*$/.test(v), 'Use letters, digits and - / . _ only')
  .transform((v) => (v === '' ? null : v));

const bodySchema = z.object({ rollNo: rollNoSchema });

/**
 * Sets, changes or clears a student's roll number. The student record is the single source: lists, search, the profile,
 * the student's own portal and the ID card all read it from here, so nothing else needs updating.
 */
export async function setRollNo(tx: Tx, collegeId: string, actorId: string, studentId: string, raw: unknown): Promise<{ rollNo: string | null }> {
  const { rollNo } = bodySchema.parse(raw);
  const cur = (await tx.query<{ roll_no: string | null }>('select roll_no from sis.students where id = $1 for update', [studentId])).rows[0];
  if (!cur) throw new ProfileError('Student not found', 'not_found');
  if ((cur.roll_no ?? null) === rollNo) return { rollNo };
  if (rollNo) {
    const taken = (await tx.query<{ full_name: string }>('select full_name from sis.students where upper(roll_no) = $1 and id <> $2', [rollNo, studentId])).rows[0];
    if (taken) throw new ProfileError(`That roll number already belongs to ${taken.full_name}`, 'invalid');
  }
  try { await tx.query('update sis.students set roll_no = $2 where id = $1', [studentId, rollNo]); }
  catch (e) { if (e instanceof Error && /students_roll_uq/.test(e.message)) throw new ProfileError('That roll number was just given to another student', 'invalid'); throw e; }
  const note = !rollNo ? `Roll number ${cur.roll_no} removed` : cur.roll_no ? `Roll number changed from ${cur.roll_no} to ${rollNo}` : `Roll number set to ${rollNo}`;
  await tx.query(`insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,'roll_no',$3,$4)`, [collegeId, studentId, actorId, note]);
  return { rollNo };
}
