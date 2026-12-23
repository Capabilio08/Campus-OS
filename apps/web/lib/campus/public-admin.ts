import "server-only";
import { getAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId } from "./db";

/** True when the person looking at the page is the principal or vice principal of this very college. Anyone else gets the visitor view. */
export async function viewerIsCollegeAdmin(collegeId: string): Promise<boolean> {
  const { supabase, user } = await getAuthedUser();
  if (!user) return false;
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || ctx.kind !== "admin") return false;
  return (await campusCollegeId(ctx.institutionId)) === collegeId;
}
