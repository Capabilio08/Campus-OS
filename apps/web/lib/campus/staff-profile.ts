import { z } from "zod";

/** Saving a staff member's academic profile and publications. Used by the college office and by the staff member themselves. */
export interface Tx { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> }
export class ProfileError extends Error {}

const web = z.string().trim().max(300).transform((v) => (v === "" || /^https?:\/\//i.test(v) ? v : `https://${v}`))
  .refine((v) => v === "" || /^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/i.test(v), "Enter a web address like scholar.google.com/…");
export const PROFILE_FIELDS = ["headline", "bio", "qualifications", "expertise", "years", "scholar", "orcid", "linkedin", "website", "room", "hours"] as const;
export const PUBLICATION_FIELDS = ["title", "kind", "venue", "year", "url"] as const;

const profile = z.object({
  headline: z.string().trim().max(120), bio: z.string().trim().max(1200), qualifications: z.string().trim().max(300),
  expertise: z.string().trim().max(400), years: z.string().regex(/^\d{0,2}$/, "Experience is a number of years"),
  scholar: web, orcid: z.string().trim().regex(/^([0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X])?$/, "An ORCID looks like 0000-0002-1825-0097"), linkedin: web, website: web,
  room: z.string().trim().max(40), hours: z.string().trim().max(120),
});
const publication = z.object({ title: z.string().trim().min(2, "Enter the title").max(200), kind: z.enum(["paper", "thesis", "research", "book", "patent", "other"]), venue: z.string().trim().max(120), year: z.string().regex(/^(19[5-9]\d|20\d\d|2100)?$/, "Enter a year like 2024"), url: web });

export async function saveAcademicProfile(tx: Tx, collegeId: string, userId: string, raw: Record<string, string>) {
  const v = profile.parse(Object.fromEntries(PROFILE_FIELDS.map((k) => [k, raw[k] ?? ""])));
  const tags = [...new Map(v.expertise.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean).map((t) => [t.toLowerCase(), t] as const)).values()].slice(0, 12); // one of each, ignoring capitals
  const n = (x: string) => x || null;
  await tx.query(
    `insert into hr.staff_profiles(college_id, user_id, headline, bio, qualifications, expertise, experience_years, scholar_url, orcid, linkedin_url, website_url, office_room, office_hours)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     on conflict (user_id) do update set headline=excluded.headline, bio=excluded.bio, qualifications=excluded.qualifications, expertise=excluded.expertise, experience_years=excluded.experience_years,
       scholar_url=excluded.scholar_url, orcid=excluded.orcid, linkedin_url=excluded.linkedin_url, website_url=excluded.website_url, office_room=excluded.office_room, office_hours=excluded.office_hours, updated_at=now()`,
    [collegeId, userId, n(v.headline), n(v.bio), n(v.qualifications), tags, v.years ? Number(v.years) : null, n(v.scholar), n(v.orcid), n(v.linkedin), n(v.website), n(v.room), n(v.hours)]);
}

export async function addPublication(tx: Tx, collegeId: string, userId: string, raw: Record<string, string>) {
  const v = publication.parse(Object.fromEntries(PUBLICATION_FIELDS.map((k) => [k, raw[k] ?? ""])));
  await tx.query("insert into hr.staff_publications(college_id, user_id, title, kind, venue, year, url) values ($1,$2,$3,$4,$5,$6,$7)", [collegeId, userId, v.title, v.kind, v.venue || null, v.year ? Number(v.year) : null, v.url || null]);
}

export async function removePublication(tx: Tx, collegeId: string, userId: string, pubId: string) {
  const r = await tx.query("delete from hr.staff_publications where id=$1 and college_id=$2 and user_id=$3", [z.string().uuid().parse(pubId), collegeId, userId]);
  if (!r.rowCount) throw new ProfileError("That item is already gone.");
}
