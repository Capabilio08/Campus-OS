import "server-only";
import { campusQueryParams } from "./db";

export interface Identity {
  /** What the person is, in one line: their Career OS role once they have chosen one, otherwise their stream at college. */
  headline: string;
  /** The line under it: "Student · CSE", or where they are now. */
  detail: string;
  elo: number | null;
  linked: boolean;
}

/** Student: "Student · <stream>". With a Career OS account and a chosen role, the role leads: "Aspiring Data Scientist". Staff: designation. */
export async function identityOf(email: string, collegeId: string): Promise<Identity> {
  const e = email.toLowerCase();
  const [s] = await campusQueryParams<{ stream: string; status: string }>(
    "select coalesce(p.stream, p.name) stream, s.status from sis.students s join acad.programs p on p.id=s.program_id where s.college_id=$1 and lower(s.email)=$2 limit 1", [collegeId, e]);
  const [career] = await campusQueryParams<{ role: string | null; elo: number | null }>(
    `select c.name role, (select e.rating::int from student_career_elo e where e.student_id=pr.id and e.career_id=i.primary_career_id) elo
       from public.profiles pr left join student_career_intent i on i.student_id=pr.id left join careers c on c.id=i.primary_career_id where lower(pr.email)=$1 limit 1`, [e]);
  const linked = !!career;
  if (s) {
    const left = s.status !== "active" ? (s.status === "graduated" ? "Alumnus" : "Former student") : "Student";
    return { headline: career?.role ? `Aspiring ${career.role}` : `${left} · ${s.stream}`, detail: career?.role ? `${left} · ${s.stream}` : "College student", elo: career?.elo ?? null, linked };
  }
  const [t] = await campusQueryParams<{ designation: string | null }>(
    "select h.designation from hr.staff h join platform.users u on u.id=h.user_id where h.college_id=$1 and lower(u.email)=$2 limit 1", [collegeId, e]);
  return { headline: t?.designation ?? "Staff", detail: "College staff", elo: null, linked };
}
