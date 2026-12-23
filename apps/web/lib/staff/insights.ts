import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { nameMap } from "@/lib/org/loaders";

export interface ColleagueInsight { id: string; title: string; body: string; createdAt: string; authorName: string; mine: boolean }

/** Insights colleagues in the same college shared, newest first. A missing table (migration not applied yet) reads as none. */
export async function loadColleagueInsights(service: SupabaseClient<Database>, ctx: OrgContext, limit = 30): Promise<ColleagueInsight[]> {
  const db = untyped(service);
  const { data: members } = await db.from("institution_memberships").select("id, user_id").eq("institution_id", ctx.institutionId).eq("status", "active").in("role", ["faculty", "hod"]);
  const ms = (members ?? []) as { id: string; user_id: string }[];
  if (ms.length === 0) return [];
  const { data } = await db.from("staff_insights").select("id, membership_id, title, body, created_at").in("membership_id", ms.map((m) => m.id)).is("removed_at", null).order("created_at", { ascending: false }).limit(limit);
  const rows = (data ?? []) as { id: string; membership_id: string; title: string; body: string; created_at: string }[];
  const userOf = new Map(ms.map((m) => [m.id, m.user_id]));
  const names = await nameMap(service, [...new Set(rows.map((r) => userOf.get(r.membership_id) ?? ""))].filter(Boolean));
  return rows.map((r) => ({ id: r.id, title: r.title, body: r.body, createdAt: r.created_at, authorName: names.get(userOf.get(r.membership_id) ?? "") ?? "A colleague", mine: r.membership_id === ctx.membershipId }));
}
