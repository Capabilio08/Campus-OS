import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';

export interface StaffProfile {
  headline: string | null; bio: string | null; expertise: string[]; qualifications: string | null; experience_years: number | null;
  office_room: string | null; office_hours: string | null; capabilio_url: string | null;
}
export interface Publication { id: string; title: string; kind: string; url: string | null; venue: string | null; year: number | null }
export interface MyProfile {
  publications: Publication[];
  userId: string; staffId: string | null; fullName: string; email: string | null; employeeNo: string | null; designation: string | null; department: string | null;
  joinedOn: string | null; photoDocumentId: string | null; profile: StaffProfile; completeness: { percent: number; missing: string[] };
}

const EMPTY: StaffProfile = { headline: null, bio: null, expertise: [], qualifications: null, experience_years: null, office_room: null, office_hours: null, capabilio_url: null };

async function publicationsOf(tx: Tx, userId: string): Promise<Publication[]> {
  return (await tx.query<Publication>('select id, title, kind, url, venue, year from hr.staff_publications where user_id = $1 order by year desc nulls last, created_at desc', [userId])).rows;
}

/** How complete a profile is, and what is still missing, so people are nudged to finish it. */
export function completeness(p: StaffProfile, hasPhoto: boolean): { percent: number; missing: string[] } {
  const checks: [string, boolean][] = [
    ['a photo', hasPhoto], ['a one-line headline', !!p.headline], ['a short bio', (p.bio?.length ?? 0) >= 40], ['your areas of expertise', p.expertise.length > 0],
    ['your qualifications', !!p.qualifications], ['years of experience', p.experience_years !== null], ['your office hours', !!p.office_hours],
  ];
  return { percent: Math.round((checks.filter(([, ok]) => ok).length / checks.length) * 100), missing: checks.filter(([, ok]) => !ok).map(([n]) => n) };
}

const SELECT = `select u.id as user_id, u.full_name, u.email, s.id as staff_id, s.employee_no, s.designation, d.name as department, s.joined_on::text as joined_on,
    (select id from docs.documents where entity_type = 'staff' and entity_id = s.id and type_code = 'profile_photo' and is_current limit 1) as photo_document_id,
    p.headline, p.bio, coalesce(p.expertise, '{}') as expertise, coalesce(p.qualifications, s.qualification) as qualifications, p.experience_years, p.office_room, p.office_hours, p.capabilio_url
  from platform.users u left join hr.staff s on s.user_id = u.id left join acad.departments d on d.id = s.department_id left join hr.staff_profiles p on p.user_id = u.id`;

type Row = StaffProfile & { user_id: string; full_name: string; email: string | null; staff_id: string | null; employee_no: string | null; designation: string | null; department: string | null; joined_on: string | null; photo_document_id: string | null };
const shape = (r: Row, publications: Publication[]): MyProfile => {
  const profile: StaffProfile = { headline: r.headline, bio: r.bio, expertise: r.expertise, qualifications: r.qualifications, experience_years: r.experience_years, office_room: r.office_room, office_hours: r.office_hours, capabilio_url: r.capabilio_url };
  return { publications, userId: r.user_id, staffId: r.staff_id, fullName: r.full_name, email: r.email, employeeNo: r.employee_no, designation: r.designation, department: r.department,
    joinedOn: r.joined_on, photoDocumentId: r.photo_document_id, profile: { ...EMPTY, ...profile }, completeness: completeness(profile, !!r.photo_document_id) };
};

export async function myProfile(tx: Tx, userId: string): Promise<MyProfile> {
  const r = (await tx.query<Row>(`${SELECT} where u.id = $1`, [userId])).rows[0];
  if (!r) throw new AcademicsError('Person not found', 'not_found');
  return shape(r, await publicationsOf(tx, userId));
}

/** Someone else's public profile, by their staff record. */
export async function staffProfile(tx: Tx, staffId: string): Promise<MyProfile> {
  const r = (await tx.query<Row>(`${SELECT} where s.id = $1`, [staffId])).rows[0];
  if (!r) throw new AcademicsError('Staff member not found', 'not_found');
  return shape(r, await publicationsOf(tx, r.user_id));
}

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
export const profileSchema = z.object({
  headline: text(120), bio: text(1200), qualifications: text(300), officeRoom: text(40), officeHours: text(120),
  experienceYears: z.number().int().min(0).max(60).nullable().optional().transform((v) => v ?? null),
  capabilioUrl: z.string().trim().max(200).regex(/^https?:\/\//, 'Use a link that starts with http or https').optional().or(z.literal('')).transform((v) => v || null),
  expertise: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
});

/** Saves the signed-in person's own profile. Nobody can save anyone else's. */
export async function saveMyProfile(tx: Tx, collegeId: string, userId: string, raw: unknown): Promise<void> {
  const p = profileSchema.parse(raw);
  await tx.query(
    `insert into hr.staff_profiles(user_id, college_id, headline, bio, expertise, qualifications, experience_years, office_room, office_hours, capabilio_url, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
     on conflict (user_id) do update set headline = excluded.headline, bio = excluded.bio, expertise = excluded.expertise, qualifications = excluded.qualifications,
       experience_years = excluded.experience_years, office_room = excluded.office_room, office_hours = excluded.office_hours, capabilio_url = excluded.capabilio_url, updated_at = now()`,
    [userId, collegeId, p.headline, p.bio, [...new Set(p.expertise)], p.qualifications, p.experienceYears, p.officeRoom, p.officeHours, p.capabilioUrl]);
}

export const publicationSchema = z.object({
  title: z.string().trim().min(2).max(200), kind: z.enum(['paper', 'thesis', 'research', 'book', 'patent', 'other']),
  url: z.string().trim().max(300).regex(/^https?:\/\//, 'Use a link that starts with http or https').optional().or(z.literal('')).transform((v) => v || null),
  venue: text(120), year: z.number().int().min(1950).max(2100).nullable().optional().transform((v) => v ?? null),
});

/** Adds a paper, thesis or piece of research to the signed-in person's own profile. */
export async function addPublication(tx: Tx, collegeId: string, userId: string, raw: unknown): Promise<string> {
  const p = publicationSchema.parse(raw);
  return (await tx.query<{ id: string }>('insert into hr.staff_publications(college_id, user_id, title, kind, url, venue, year) values ($1,$2,$3,$4,$5,$6,$7) returning id', [collegeId, userId, p.title, p.kind, p.url, p.venue, p.year])).rows[0]!.id;
}

export async function removePublication(tx: Tx, userId: string, id: string): Promise<void> {
  const r = await tx.query('delete from hr.staff_publications where id = $1 and user_id = $2 returning id', [id, userId]);
  if (!r.rows[0]) throw new AcademicsError('Publication not found', 'not_found');
}
