/**
 * What a HOD or faculty member may see. Default is nothing: permissions come from their campus roles, and students are limited
 * to the HOD's own department and to the classes a faculty member teaches. Principals use the full Campus OS pages instead.
 */
export type Query = <T = Record<string, unknown>>(sql: string, params: unknown[]) => Promise<T[]>;

export interface Viewer { userId: string; perms: ReadonlySet<string>; departmentId: string | null; departmentName: string | null; sections: string[]; courses: string[] | null;
  /** scoped: own department or classes. all: every student (physical activity). hostel: hostel residents (warden). */ reach: "scoped" | "all" | "hostel"; roleLabel: string; remarkCategory: "academic" | "physical" | "hostel" }

export async function loadViewer(query: Query, collegeId: string, email: string): Promise<Viewer | null> {
  const held = await query<{ user_id: string; code: string; permission_code: string | null }>(
    `select u.id user_id, r.code, rp.permission_code from platform.users u
       join platform.memberships m on m.user_id=u.id and m.college_id=$1 and m.status='active'
       join platform.roles r on r.id=m.role_id left join platform.role_permissions rp on rp.role_id=r.id and rp.college_id=m.college_id
      where lower(u.email)=lower($2)`, [collegeId, email]);
  if (!held.length) return null;
  const userId = held[0].user_id;
  const codes = new Set(held.map((h) => h.code));
  const perms = new Set(held.flatMap((h) => (h.permission_code ? [h.permission_code] : [])));
  const [dept] = codes.has("hod")
    ? await query<{ id: string; name: string }>("select d.id, d.name from hr.staff s join acad.departments d on d.id=s.department_id where s.college_id=$1 and s.user_id=$2 limit 1", [collegeId, userId])
    : [];
  const taught = codes.has("faculty") || codes.has("hod")
    ? await query<{ section_id: string; course_id: string | null }>(
        `select section_id, course_id from acad.offerings where college_id=$1 and faculty_id=$2
         union select t.section_id, o.course_id from acad.timetable_slots t left join acad.offerings o on o.id=t.offering_id where t.college_id=$1 and t.faculty_id=$2`, [collegeId, userId])
    : [];
  const reach = codes.has("hod") || codes.has("faculty") ? "scoped" : codes.has("pe_coordinator") ? "all" : codes.has("hostel_warden") ? "hostel" : "scoped";
  return {
    userId, perms, reach,
    roleLabel: codes.has("hod") ? "HOD" : codes.has("faculty") ? "Faculty" : codes.has("pe_coordinator") ? "Physical activity coordinator" : codes.has("hostel_warden") ? "Hostel warden" : "Staff",
    remarkCategory: codes.has("hod") || codes.has("faculty") ? "academic" : codes.has("pe_coordinator") ? "physical" : codes.has("hostel_warden") ? "hostel" : "academic", departmentId: dept?.id ?? null, departmentName: dept?.name ?? null,
    sections: [...new Set(taught.map((t) => t.section_id))],
    // a HOD sees every course of their students; faculty only the courses they teach
    courses: codes.has("hod") ? null : [...new Set(taught.flatMap((t) => (t.course_id ? [t.course_id] : [])))],
  };
}

/** Students in scope. Uses $1 college, $2 department, $3 sections. */
const HOSTEL = `exists (select 1 from campus.student_services ss where ss.student_id=s.id and ss.residence='hostel')`;
export const inScope = (v: Viewer) => `s.college_id=$1 and s.status='active' and ($2::uuid is null or $3::uuid[] is null or true) and (${v.reach === "all" ? "true" : v.reach === "hostel" ? HOSTEL : "p.department_id=$2 or exists (select 1 from acad.section_students x where x.student_id=s.id and x.section_id = any($3::uuid[]))"})`;
export const scopeParams = (collegeId: string, v: Viewer) => [collegeId, v.departmentId, v.sections];
