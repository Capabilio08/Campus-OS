import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { nameMap } from "@/lib/org/loaders";
import type { CollabPost, PeerRequest, PostKind } from "./collab-shared";

type Service = SupabaseClient<Database>;

async function staffOf(service: Service, institutionId: string) {
  const { data } = await untyped(service).from("institution_memberships").select("id, user_id, role, branch").eq("institution_id", institutionId).eq("status", "active").in("role", ["faculty", "hod"]);
  const rows = (data ?? []) as { id: string; user_id: string; role: string; branch: string | null }[];
  const names = await nameMap(service, rows.map((r) => r.user_id));
  return rows.map((r) => ({ membershipId: r.id, userId: r.user_id, role: r.role, branch: r.branch, name: names.get(r.user_id) ?? "A colleague" }));
}

export async function loadColleagues(service: Service, ctx: OrgContext) {
  const [staff, { data: asg }] = await Promise.all([
    staffOf(service, ctx.institutionId),
    untyped(service).from("teaching_assignments").select("membership_id, course_id").eq("institution_id", ctx.institutionId).eq("status", "active").limit(500),
  ]);
  const rows = (asg ?? []) as { membership_id: string; course_id: string }[];
  const { data: courses } = rows.length ? await untyped(service).from("courses").select("id, title").in("id", [...new Set(rows.map((r) => r.course_id))]) : { data: [] };
  const title = new Map(((courses ?? []) as { id: string; title: string }[]).map((c) => [c.id, c.title]));
  return staff
    .filter((s) => s.membershipId !== ctx.membershipId)
    .map((s) => ({ ...s, teaches: [...new Set(rows.filter((r) => r.membership_id === s.membershipId).map((r) => title.get(r.course_id) ?? ""))].filter(Boolean) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Posts of this college only. `available` is false when the migration has not been applied. */
export async function loadPosts(service: Service, ctx: OrgContext, kinds: PostKind[]): Promise<{ available: boolean; posts: CollabPost[] }> {
  const db = untyped(service);
  const { data, error } = await db.from("staff_posts").select("id, membership_id, kind, title, body, stage, link, session_at, created_at").eq("institution_id", ctx.institutionId).in("kind", kinds).is("removed_at", null).order("created_at", { ascending: false }).limit(60);
  if (error) return { available: false, posts: [] };
  const rows = (data ?? []) as { id: string; membership_id: string; kind: PostKind; title: string; body: string; stage: CollabPost["stage"]; link: string | null; session_at: string | null; created_at: string }[];
  const [staff, { data: joins }] = await Promise.all([staffOf(service, ctx.institutionId), rows.length ? db.from("staff_post_joins").select("post_id, membership_id").in("post_id", rows.map((r) => r.id)) : Promise.resolve({ data: [] })]);
  const name = new Map(staff.map((s) => [s.membershipId, s.name]));
  const j = (joins ?? []) as { post_id: string; membership_id: string }[];
  return {
    available: true,
    posts: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, stage: r.stage, link: r.link, sessionAt: r.session_at, createdAt: r.created_at, authorName: name.get(r.membership_id) ?? "A former colleague", mine: r.membership_id === ctx.membershipId, joined: j.some((x) => x.post_id === r.id && x.membership_id === ctx.membershipId), joinedNames: j.filter((x) => x.post_id === r.id).map((x) => name.get(x.membership_id) ?? "A colleague") })),
  };
}

/** Peer mentoring requests the viewer sent or received. Nobody else can read them. */
export async function loadPeerRequests(service: Service, ctx: OrgContext): Promise<{ available: boolean; requests: PeerRequest[] }> {
  const { data, error } = await untyped(service).from("staff_peer_requests").select("id, from_membership_id, to_membership_id, topic, message, status, reply, created_at").or(`from_membership_id.eq.${ctx.membershipId},to_membership_id.eq.${ctx.membershipId}`).order("created_at", { ascending: false }).limit(60);
  if (error) return { available: false, requests: [] };
  const rows = (data ?? []) as { id: string; from_membership_id: string; to_membership_id: string; topic: string; message: string; status: PeerRequest["status"]; reply: string | null; created_at: string }[];
  const name = new Map((await staffOf(service, ctx.institutionId)).map((s) => [s.membershipId, s.name]));
  return { available: true, requests: rows.map((r) => { const incoming = r.to_membership_id === ctx.membershipId; return { id: r.id, topic: r.topic, message: r.message, status: r.status, reply: r.reply, createdAt: r.created_at, incoming, otherName: name.get(incoming ? r.from_membership_id : r.to_membership_id) ?? "A colleague" }; }) };
}
