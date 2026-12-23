import "server-only";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "./db";
import { campusAccess } from "./access";

export class CampusAuthError extends Error {}

/** Writes in Campus OS: the principal or vice principal of a college that has ERP records. College and actor come from the session, never the request. */
export async function campusAdmin(): Promise<{ collegeId: string; actorId: string; institutionId: string }> {
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || ctx.kind !== "admin") throw new CampusAuthError("Only the principal or vice principal can do this.");
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) throw new CampusAuthError("This college has no Campus OS records linked yet.");
  const actor = (await campusQueryParams<{ id: string }>("select id from platform.users where lower(email)=lower($1) limit 1", [user.email ?? ""]))[0];
  if (!actor) throw new CampusAuthError("Your login is not linked to a Campus OS user yet.");
  return { collegeId, actorId: actor.id, institutionId: ctx.institutionId };
}

export interface FormState { error?: string; ok?: string }
export const fail = (e: unknown, fallback = "That could not be saved. Nothing was changed."): FormState => ({ error: e instanceof CampusAuthError || e instanceof FormError ? e.message : fallback });
export class FormError extends Error {}

/** Money actions (approve, pay, vendors, salaries): only the roles the college lists, such as chairman, CEO or director. */
export async function campusMoney(): Promise<{ collegeId: string; actorId: string; institutionId: string }> {
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) throw new CampusAuthError("You do not have access to Finance.");
  const a = await campusAccess(ctx.institutionId, ctx.role);
  if (!a.collegeId || !a.money) throw new CampusAuthError("You do not have access to Finance.");
  const actor = (await campusQueryParams<{ id: string }>("select id from platform.users where lower(email)=lower($1) limit 1", [user.email ?? ""]))[0];
  if (!actor) throw new CampusAuthError("Your login is not linked to a Campus OS user yet.");
  return { collegeId: a.collegeId, actorId: actor.id, institutionId: ctx.institutionId };
}
