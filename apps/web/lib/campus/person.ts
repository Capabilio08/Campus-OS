import "server-only";
import { redirect } from "next/navigation";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { campusQueryParams } from "./db";
import type { Me } from "./social";

export interface Person extends Me { email: string; sub: string; studentId: string | null; /** For staff: the id of their staff record (it differs from the sign-in id). */ platformId?: string | null; /** A head of department: sees their department's overview. */ isHod?: boolean }

/** Who is signed in to the community: a student or a staff member of a college that uses Campus OS, found by email. Anyone else is sent to sign in. */
export async function currentPerson(): Promise<Person> {
  const { user } = await requireAuthedUser();
  const email = (user.email ?? "").toLowerCase();
  const [s] = await campusQueryParams<{ id: string; college_id: string; full_name: string; program: string; status: string }>(
    "select s.id, s.college_id, s.full_name, p.name program, s.status from sis.students s join acad.programs p on p.id=s.program_id where lower(s.email)=$1 order by (s.status='active') desc limit 1", [email]);
  // a student who has left (or is suspended) no longer has the campus community: the college keeps their record
  if (s && s.status !== "active") redirect("/campus-closed");
  if (s) return { userId: user.id, email, collegeId: s.college_id, name: s.full_name, kind: "student", isAdmin: false, sub: s.program, studentId: s.id };
  const [t] = await campusQueryParams<{ college_id: string; full_name: string; designation: string | null; admin: boolean; platform_id: string; hod: boolean }>(
    `select m.college_id, u.full_name, u.id platform_id, (select h.designation from hr.staff h where h.user_id=u.id and h.college_id=m.college_id limit 1) designation,
            bool_or(r.code in ('principal_admin','registrar')) admin, bool_or(r.code = 'hod') hod
       from platform.users u join platform.memberships m on m.user_id=u.id and m.status='active' join platform.roles r on r.id=m.role_id
      where lower(u.email)=$1 group by m.college_id, u.full_name, u.id limit 1`, [email]);
  if (t) return { userId: user.id, email, collegeId: t.college_id, name: t.full_name, kind: "staff", isAdmin: t.admin, sub: t.designation ?? "Staff", studentId: null, platformId: t.platform_id, isHod: t.hod };
  redirect("/login");
}

/** True for a signed-in email that belongs to a student of a Campus OS college. */
export async function isCampusStudent(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  return (await campusQueryParams("select 1 from sis.students where lower(email)=lower($1) limit 1", [email])).length > 0;
}
