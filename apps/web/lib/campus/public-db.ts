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
  collegeType: string | null;
  tagline: string | null;
  about: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  established: number | null;
  coverPath: string | null;
  logoPath: string | null;
}

export interface PublicPost {
  id: string;
  kind: PostKind;
  title: string;
  body: string;
  important: boolean;
  pinned: boolean;
  eventOn: string | null;
  images: string[];
  attachmentPath: string | null;
  attachmentName: string | null;
  status: "draft" | "published";
  publishedAt: string | null;
  authorName: string;
  likes: number;
  liked: boolean;
}

/** `$VIEWER` is replaced with the parameter number that holds the signed-in person's id (or null for a visitor). */
const postCols = (viewer: number) => `id, kind, title, body, important, pinned, event_on::text "eventOn", images, attachment_path "attachmentPath", attachment_name "attachmentName", status, published_at::text "publishedAt", author_name "authorName",
  (select count(*)::int from campus_ops.post_likes l where l.post_id = p.id) likes,
  coalesce((select true from campus_ops.post_likes l where l.post_id = p.id and l.user_id = $${viewer}::uuid), false) liked`;
export const PAGE_SIZE = 10;

const COLLEGE_SQL = `select c.id "collegeId", c.name, i.slug, i.city, i.state, coalesce(p.is_public,false) "isPublic", p.college_type "collegeType", p.tagline, p.about, p.website, p.email, p.phone, p.address, p.established, p.cover_path "coverPath", p.logo_path "logoPath"
  from platform.colleges c join public.institutions i on i.id = c.institution_id left join campus_ops.public_page p on p.college_id = c.id`;

/** A college by its web address. Whether the page is public is for the caller to decide. */
export async function collegeBySlug(slug: string): Promise<PublicCollege | null> {
  if (!/^[a-z0-9-]{2,120}$/.test(slug)) return null;
  return (await campusQueryParams<PublicCollege>(`${COLLEGE_SQL} where i.slug = $1 limit 1`, [slug]))[0] ?? null;
}

export async function collegeById(collegeId: string): Promise<PublicCollege | null> {
  return (await campusQueryParams<PublicCollege>(`${COLLEGE_SQL} where c.id = $1 limit 1`, [collegeId]))[0] ?? null;
}

export interface FeedQuery { kind?: PostKind; q?: string; page?: number; viewerId?: string | null }

/** Published posts, pinned first, then newest. `page` starts at 1. */
export async function publishedPosts(collegeId: string, { kind, q, page = 1, viewerId = null }: FeedQuery): Promise<{ rows: PublicPost[]; total: number }> {
  const params: unknown[] = [collegeId, kind ?? null, q ? `%${q.replace(/[%_\\]/g, "\\$&")}%` : null, viewerId];
  const where = `college_id = $1 and status = 'published' and ($2::text is null or kind = $2) and ($3::text is null or title ilike $3 or body ilike $3)`;
  const [rows, total] = await Promise.all([
    campusQueryParams<PublicPost>(`select ${postCols(4)} from campus_ops.public_posts p where ${where} order by pinned desc, published_at desc limit ${PAGE_SIZE} offset ${(Math.max(1, page) - 1) * PAGE_SIZE}`, params),
    campusQueryParams<{ n: number }>(`select count(*)::int n from campus_ops.public_posts where ${where}`, params.slice(0, 3)),
  ]);
  return { rows, total: total[0]?.n ?? 0 };
}

export async function kindCounts(collegeId: string): Promise<Record<string, number>> {
  const r = await campusQueryParams<{ kind: string; n: number }>(`select kind, count(*)::int n from campus_ops.public_posts where college_id = $1 and status = 'published' group by kind`, [collegeId]);
  return Object.fromEntries(r.map((x) => [x.kind, x.n]));
}

export async function followerCount(collegeId: string): Promise<number> {
  return (await campusQueryParams<{ n: number }>(`select count(*)::int n from campus_ops.page_follows where college_id = $1`, [collegeId]))[0]?.n ?? 0;
}

export async function isFollowing(collegeId: string, userId: string | null): Promise<boolean> {
  if (!userId) return false;
  return (await campusQueryParams(`select 1 from campus_ops.page_follows where college_id = $1 and user_id = $2`, [collegeId, userId])).length > 0;
}

/** The programme names are public by nature (they are what the college offers); no student numbers. */
export async function programmeNames(collegeId: string): Promise<string[]> {
  const r = await campusQueryParams<{ name: string }>(`select distinct name from acad.programs where college_id = $1 order by name limit 40`, [collegeId]);
  return r.map((x) => x.name);
}

/** Upcoming events soonest first; past events newest first. */
export async function events(collegeId: string, when: "upcoming" | "past", limit = 12, viewerId: string | null = null): Promise<PublicPost[]> {
  const cond = when === "upcoming" ? "event_on >= now() - interval '2 hours'" : "event_on < now() - interval '2 hours'";
  const order = when === "upcoming" ? "event_on" : "event_on desc";
  return campusQueryParams<PublicPost>(`select ${postCols(2)} from campus_ops.public_posts p where college_id = $1 and status = 'published' and kind = 'event' and ${cond} order by ${order} limit ${limit}`, [collegeId, viewerId]);
}

export async function publishedPost(collegeId: string, id: string, viewerId: string | null = null): Promise<PublicPost | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await campusQueryParams<PublicPost>(`select ${postCols(3)} from campus_ops.public_posts p where college_id = $1 and id = $2 and status = 'published'`, [collegeId, id, viewerId]))[0] ?? null;
}

export async function latestPosts(collegeId: string, exceptId: string, limit = 3, viewerId: string | null = null): Promise<PublicPost[]> {
  return campusQueryParams<PublicPost>(`select ${postCols(3)} from campus_ops.public_posts p where college_id = $1 and status = 'published' and id <> $2 order by published_at desc limit ${limit}`, [collegeId, exceptId, viewerId]);
}

/** Every photo from published posts, newest first, each linked to its post. */
export async function gallery(collegeId: string, limit = 60): Promise<{ path: string; postId: string; title: string }[]> {
  return campusQueryParams<{ path: string; postId: string; title: string }>(
    `select img path, id "postId", title from campus_ops.public_posts, unnest(images) img where college_id = $1 and status = 'published' order by published_at desc limit ${limit}`, [collegeId]);
}

/** Posts not yet published: only the college's own admin ever sees these. */
export async function adminDrafts(collegeId: string): Promise<PublicPost[]> {
  return campusQueryParams<PublicPost>(`select ${postCols(2)} from campus_ops.public_posts p where college_id = $1 and status = 'draft' order by created_at desc limit 50`, [collegeId, null]);
}

/** Everything the college's own admin sees, drafts included. */
export async function adminPosts(collegeId: string): Promise<PublicPost[]> {
  return campusQueryParams<PublicPost>(`select ${postCols(2)} from campus_ops.public_posts p where college_id = $1 order by (status = 'draft') desc, pinned desc, coalesce(published_at, created_at) desc limit 200`, [collegeId, null]);
}

export { mediaUrl } from "./public-media";
