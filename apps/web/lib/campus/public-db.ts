import "server-only";
import { campusQueryParams } from "./db";
import type { PostKind } from "./public-page";

export interface PublicCollege {
  collegeId: string;
  name: string;
  slug: string;
  city: string | null;
  state: string | null;
  isPublic: boolean;
  tagline: string | null;
  about: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  established: number | null;
}

export interface PublicPost {
  id: string;
  kind: PostKind;
  title: string;
  body: string;
  important: boolean;
  pinned: boolean;
  eventOn: string | null;
  attachmentPath: string | null;
  attachmentName: string | null;
  status: "draft" | "published";
  publishedAt: string | null;
  authorName: string;
}

const POST_COLS = `id, kind, title, body, important, pinned, event_on::text "eventOn", attachment_path "attachmentPath", attachment_name "attachmentName", status, published_at::text "publishedAt", author_name "authorName"`;
export const PAGE_SIZE = 12;

const COLLEGE_SQL = `select c.id "collegeId", c.name, i.slug, i.city, i.state, coalesce(p.is_public,false) "isPublic", p.tagline, p.about, p.website, p.email, p.phone, p.address, p.established
  from platform.colleges c join public.institutions i on i.id = c.institution_id left join campus_ops.public_page p on p.college_id = c.id`;

/** A college by its web address. Whether the page is public is for the caller to decide. */
export async function collegeBySlug(slug: string): Promise<PublicCollege | null> {
  if (!/^[a-z0-9-]{2,120}$/.test(slug)) return null;
  return (await campusQueryParams<PublicCollege>(`${COLLEGE_SQL} where i.slug = $1 limit 1`, [slug]))[0] ?? null;
}

export async function collegeById(collegeId: string): Promise<PublicCollege | null> {
  return (await campusQueryParams<PublicCollege>(`${COLLEGE_SQL} where c.id = $1 limit 1`, [collegeId]))[0] ?? null;
}

export interface FeedQuery { kind?: PostKind; q?: string; page?: number }

/** Published posts, pinned first, then newest. `page` starts at 1. */
export async function publishedPosts(collegeId: string, { kind, q, page = 1 }: FeedQuery): Promise<{ rows: PublicPost[]; total: number }> {
  const params: unknown[] = [collegeId, kind ?? null, q ? `%${q.replace(/[%_\\]/g, "\\$&")}%` : null];
  const where = `college_id = $1 and status = 'published' and ($2::text is null or kind = $2) and ($3::text is null or title ilike $3 or body ilike $3)`;
  const [rows, total] = await Promise.all([
    campusQueryParams<PublicPost>(`select ${POST_COLS} from campus_ops.public_posts where ${where} order by pinned desc, published_at desc limit ${PAGE_SIZE} offset ${(Math.max(1, page) - 1) * PAGE_SIZE}`, params),
    campusQueryParams<{ n: number }>(`select count(*)::int n from campus_ops.public_posts where ${where}`, params),
  ]);
  return { rows, total: total[0]?.n ?? 0 };
}

export async function kindCounts(collegeId: string): Promise<Record<string, number>> {
  const r = await campusQueryParams<{ kind: string; n: number }>(`select kind, count(*)::int n from campus_ops.public_posts where college_id = $1 and status = 'published' group by kind`, [collegeId]);
  return Object.fromEntries(r.map((x) => [x.kind, x.n]));
}

/** The next events, soonest first. */
export async function upcomingEvents(collegeId: string, limit = 5): Promise<PublicPost[]> {
  return campusQueryParams<PublicPost>(`select ${POST_COLS} from campus_ops.public_posts where college_id = $1 and status = 'published' and kind = 'event' and event_on >= now() - interval '2 hours' order by event_on limit ${limit}`, [collegeId]);
}

export async function publishedPost(collegeId: string, id: string): Promise<PublicPost | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await campusQueryParams<PublicPost>(`select ${POST_COLS} from campus_ops.public_posts where college_id = $1 and id = $2 and status = 'published'`, [collegeId, id]))[0] ?? null;
}

export async function latestPosts(collegeId: string, exceptId: string, limit = 3): Promise<PublicPost[]> {
  return campusQueryParams<PublicPost>(`select ${POST_COLS} from campus_ops.public_posts where college_id = $1 and status = 'published' and id <> $2 order by published_at desc limit ${limit}`, [collegeId, exceptId]);
}

/** Everything the college's own admin sees, drafts included. */
export async function adminPosts(collegeId: string): Promise<PublicPost[]> {
  return campusQueryParams<PublicPost>(`select ${POST_COLS} from campus_ops.public_posts where college_id = $1 order by (status = 'draft') desc, pinned desc, coalesce(published_at, created_at) desc limit 200`, [collegeId]);
}

/** The public address of a stored attachment. */
export function attachmentUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/college-public/${path.split("/").map(encodeURIComponent).join("/")}`;
}
