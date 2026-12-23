import "server-only";
import { notFound, redirect } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "./db";
import { loadViewer } from "./scope";

/** The signed-in HOD or faculty member; anyone whose role does not let them see students gets a 404. */
export async function requireViewer() {
  const { ctx, supabase } = await orgPageContext();
  if (ctx.kind === "admin" || ctx.kind === "leader") redirect("/org/campus/students");
  if (ctx.kind !== "staff") notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  const email = (await supabase.auth.getUser()).data.user?.email;
  const viewer = collegeId && email ? await loadViewer(campusQueryParams, collegeId, email) : null;
  if (!collegeId || !viewer || !viewer.perms.has("students.read")) notFound();
  return { collegeId, viewer };
}
