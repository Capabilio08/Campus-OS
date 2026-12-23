import "server-only";
import { cache } from "react";
import { campusCollegeId, campusQueryParams } from "./db";
import type { OrgContext } from "@/lib/org/context";

export interface CampusAccess { collegeId: string | null; money: boolean }

/** Fees, expenses, vendors and salaries are for the roles the college lists (default chairman, CEO, director). A principal sees none of it unless the college adds that role. */
export const campusAccess = cache(async (institutionId: string, role: string): Promise<CampusAccess> => {
  const collegeId = await campusCollegeId(institutionId);
  if (!collegeId) return { collegeId: null, money: false };
  const r = (await campusQueryParams<{ roles: string[] }>("select campus_money_roles roles from platform.colleges where id=$1", [collegeId]))[0];
  return { collegeId, money: (r?.roles ?? []).includes(role) };
});

export const canSeeMoney = (ctx: Pick<OrgContext, "institutionId" | "role">) => campusAccess(ctx.institutionId, ctx.role).then((a) => a.money);
