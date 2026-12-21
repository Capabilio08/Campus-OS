import { maskPhone, normalisePhone, type PiiCrypto } from '../../platform/pii';
import type { Tx } from '../../platform/tenant-tx';

export interface StudentRow {
  id: string; admission_no: string; roll_no: string | null; full_name: string; email: string | null; phone: string | null;
  status: string; program_code: string; program_name: string; stream: string | null; year_label: string; year_of_study: number;
}

/** A safe 1-based page number: junk, NaN, negatives and absurdly large values all become something sane. */
export function safePage(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100_000, Math.max(1, Math.floor(n))) : 1;
}

export interface Page<T> { rows: T[]; total: number; page: number; pageSize: number }
export const PAGE_SIZE = 50;

/** Which year of the program the student is in now, from their joining year and the latest academic year. */
export const YEAR_OF_STUDY = `greatest(1, least(p.duration_years, (substr((select max(label) from acad.academic_years), 1, 4)::int - substr(y.label, 1, 4)::int) + 1))`;

export async function listStudents(
  tx: Tx, pii: PiiCrypto, f: { q?: string; programId?: string; status?: string; page?: number } = {},
): Promise<Page<StudentRow>> {
  const where: string[] = []; const params: unknown[] = [];
  // the list shows current students; a search looks across everyone ever enrolled, and a status filter (or 'all') says exactly what is wanted
  const status = f.status ?? (f.q ? 'all' : 'active');
  if (status !== 'all') { params.push(status); where.push(`s.status = $${params.length}`); }
  if (f.programId) { params.push(f.programId); where.push(`s.program_id = $${params.length}`); }
  if (f.q) {
    const q = f.q.trim();
    params.push(`%${q}%`); const like = `$${params.length}`;
    let bidx: string | null = null;
    try { bidx = pii.blindIndex(normalisePhone(q)); } catch { /* not a phone number */ }
    if (bidx) { params.push(bidx); where.push(`(s.full_name ilike ${like} or s.admission_no ilike ${like} or s.roll_no ilike ${like} or s.phone_bidx = $${params.length})`); }
    else where.push(`(s.full_name ilike ${like} or s.admission_no ilike ${like} or s.roll_no ilike ${like})`);
  }
  const clause = where.length ? 'where ' + where.join(' and ') : '';
  const page = safePage(f.page);
  const total = Number((await tx.query<{ n: string }>(`select count(*) as n from sis.students s ${clause}`, params)).rows[0]?.n ?? 0);
  const rows = await tx.query<StudentRow & { phone_enc: string | null }>(
    `select s.id, s.admission_no, s.roll_no, s.full_name, s.email, s.phone_enc, s.status,
            p.code as program_code, p.name as program_name, p.stream, y.label as year_label, ${YEAR_OF_STUDY} as year_of_study
       from sis.students s join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = s.academic_year_id
      ${clause} order by s.admission_no limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params);
  return {
    rows: rows.rows.map(({ phone_enc, ...r }) => ({ ...r, phone: phone_enc ? maskPhone(pii.decrypt(phone_enc)) : null })),
    total, page, pageSize: PAGE_SIZE,
  };
}

export interface Guardian { name: string; relation: string; phone: string | null }
export interface StudentProfile {
  id: string; admission_no: string; roll_no: string | null; full_name: string; email: string | null; status: string;
  dob: string | null; gender: string | null; student_phone: string | null; parent_phone: string | null;
  father_name: string | null; mother_name: string | null; guardians: Guardian[];
  program_code: string; program_name: string; stream: string | null; degree_name: string | null; duration_years: number;
  year_label: string; year_of_study: number; current_semester: number; application_id: string | null; photo_document_id: string | null; has_login: boolean;
  timeline: { kind: string; note: string | null; created_at: string; actor: string | null }[];
}

/** Full personal profile for staff with students.read. Phone numbers are shown in full here and masked in lists. */
export async function getStudent(tx: Tx, pii: PiiCrypto, id: string): Promise<StudentProfile | null> {
  const s = await tx.query<Omit<StudentProfile, 'guardians' | 'timeline' | 'student_phone' | 'parent_phone' | 'father_name' | 'mother_name' | 'photo_document_id'> & { phone_enc: string | null }>(
    `select s.id, s.admission_no, s.roll_no, s.full_name, s.email, s.phone_enc, s.status, s.dob::text, s.gender, s.application_id, (s.user_id is not null) as has_login,
            p.code as program_code, p.name as program_name, p.stream, d.name as degree_name, p.duration_years,
            y.label as year_label, ${YEAR_OF_STUDY} as year_of_study, (${YEAR_OF_STUDY}) * 2 - 1 as current_semester
       from sis.students s join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = s.academic_year_id
       left join acad.degrees d on d.id = p.degree_id
      where s.id = $1`, [id]);
  const row = s.rows[0];
  if (!row) return null;
  const g = await tx.query<{ name: string; relation: string; phone_enc: string | null }>(
    'select name, relation, phone_enc from sis.guardians where student_id = $1 order by relation, name', [id]);
  const t = await tx.query<StudentProfile['timeline'][number]>(
    `select e.kind, e.note, e.created_at::text, u.full_name as actor
       from sis.student_events e left join platform.users u on u.id = e.actor_id
      where e.student_id = $1 order by e.id desc`, [id]);
  const photo = await tx.query<{ id: string }>(
    `select id from docs.documents where entity_type = 'student' and entity_id = $1 and type_code = 'profile_photo' and is_current limit 1`, [id]);
  const guardians = g.rows.map((x) => ({ name: x.name, relation: x.relation, phone: x.phone_enc ? pii.decrypt(x.phone_enc) : null }));
  const father = guardians.find((x) => x.relation === 'father'); const mother = guardians.find((x) => x.relation === 'mother');
  const { phone_enc, ...rest } = row;
  return {
    ...rest, year_of_study: Number(rest.year_of_study), current_semester: Number(rest.current_semester),
    student_phone: phone_enc ? pii.decrypt(phone_enc) : null,
    parent_phone: (father ?? guardians[0])?.phone ?? null,
    father_name: father?.name ?? null, mother_name: mother?.name ?? null, guardians,
    photo_document_id: photo.rows[0]?.id ?? null, timeline: t.rows,
  };
}
