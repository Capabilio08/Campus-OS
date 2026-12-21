import { z } from 'zod';
import { normalisePhone, type PiiCrypto } from '../../platform/pii';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'That date does not exist');
const detailsSchema = z.object({
  fullName: z.string().trim().min(1).max(160), phone: z.string().trim().max(20), email: z.string().trim().toLowerCase().email().max(254),
  dob: date, gender: z.enum(['female', 'male', 'other']),
  fatherName: z.string().trim().min(1).max(160), motherName: z.string().trim().min(1).max(160), parentPhone: z.string().trim().max(20),
}).partial();

const mobile = (raw: string): string => { try { return normalisePhone(raw); } catch (e) { throw new AcademicsError((e as Error).message, 'invalid'); } };

/**
 * Corrects a student's own details: name, contact, date of birth, gender and parents. Only what is sent changes.
 * A student who already has a login keeps their email, because that is how they sign in.
 */
export async function updateStudentDetails(tx: Tx, pii: PiiCrypto, collegeId: string, actorId: string, studentId: string, raw: unknown): Promise<{ changed: string[] }> {
  const d = detailsSchema.parse(raw);
  const st = (await tx.query<{ email: string | null; user_id: string | null }>('select email, user_id from sis.students where id = $1 for update', [studentId])).rows[0];
  if (!st) throw new AcademicsError('Student not found', 'not_found');
  const changed: string[] = []; const set: string[] = []; const params: unknown[] = [studentId];
  const put = (col: string, val: unknown, label: string) => { params.push(val); set.push(`${col} = $${params.length}`); changed.push(label); };

  if (d.fullName !== undefined) put('full_name', d.fullName, 'name');
  if (d.phone !== undefined) { const p = mobile(d.phone); put('phone_enc', pii.encrypt(p), 'phone'); params.push(pii.blindIndex(p)); set.push(`phone_bidx = $${params.length}`); }
  if (d.email !== undefined && d.email !== (st.email ?? '').toLowerCase()) {
    if (st.user_id) throw new AcademicsError('This student already has a login, and it uses their current email. The email cannot be changed here', 'conflict');
    if ((await tx.query('select 1 from sis.students where lower(email) = $1 and id <> $2', [d.email, studentId])).rows[0]) throw new AcademicsError(`${d.email} is already used by another student`, 'conflict');
    put('email', d.email, 'email');
  }
  if (d.dob !== undefined) put('dob', d.dob, 'date of birth');
  if (d.gender !== undefined) put('gender', d.gender, 'gender');
  if (set.length > 0) await tx.query(`update sis.students set ${set.join(', ')} where id = $1`, params);

  if (d.fatherName !== undefined || d.motherName !== undefined || d.parentPhone !== undefined) {
    const have = (await tx.query<{ id: string; relation: string }>('select id, relation from sis.guardians where student_id = $1', [studentId])).rows;
    const row = (rel: string) => have.find((g) => g.relation === rel);
    for (const [rel, name] of [['father', d.fatherName], ['mother', d.motherName]] as const) {
      if (name === undefined) continue;
      if (row(rel)) await tx.query('update sis.guardians set name = $2 where id = $1', [row(rel)!.id, name]);
      else { const id = (await tx.query<{ id: string }>('insert into sis.guardians(college_id, student_id, name, relation) values ($1,$2,$3,$4) returning id', [collegeId, studentId, name, rel])).rows[0]!.id; have.push({ id, relation: rel }); }
    }
    if (d.fatherName !== undefined || d.motherName !== undefined) changed.push('parents');
    if (d.parentPhone !== undefined) {
      const target = row('father') ?? have[0];
      if (!target) throw new AcademicsError('Enter a parent’s name along with their phone number', 'invalid');
      await tx.query('update sis.guardians set phone_enc = $2 where id = $1', [target.id, pii.encrypt(mobile(d.parentPhone))]);
      changed.push('parent phone');
    }
  }
  if (changed.length > 0) await tx.query(`insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,'details',$3,$4)`, [collegeId, studentId, actorId, `Details updated: ${changed.join(', ')}`]);
  return { changed };
}
