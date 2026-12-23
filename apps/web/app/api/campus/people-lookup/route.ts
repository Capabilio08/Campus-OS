import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";

export interface PeopleLookupHit {
  id: string;
  source: "Staff" | "Student" | "Driver";
  fullName: string;
  email: string;
  phone: string;
  subtitle: string;
  suggestedRoleCode: string;
}

/** Keyword autocomplete for People invite form: searches Staff, Students, and Drivers. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 1) return NextResponse.json({ results: [] });

  try {
    const { supabase, user } = await requireAuthedUser();
    const ctx = await getOrgContext(supabase, user.id);
    if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
      return NextResponse.json({ results: [] }, { status: 403 });
    }
    const collegeId = await campusCollegeId(ctx.institutionId);
    if (!collegeId) return NextResponse.json({ results: [] });

    const like = `%${q.replace(/[%_]/g, "")}%`;

    const [staff, students, drivers] = await Promise.all([
      campusQueryParams<{
        id: string;
        full_name: string;
        email: string | null;
        phone: string | null;
        designation: string | null;
        employee_no: string | null;
        kind: string | null;
      }>(
        `select h.id, u.full_name, u.email, u.phone, h.designation, h.employee_no, h.kind
           from hr.staff h join platform.users u on u.id=h.user_id
          where h.college_id=$1 and h.status<>'resigned'
            and (u.full_name ilike $2 or u.email ilike $2 or u.phone ilike $2 or h.employee_no ilike $2 or h.designation ilike $2)
          order by u.full_name limit 6`,
        [collegeId, like]
      ),
      campusQueryParams<{
        id: string;
        full_name: string;
        email: string | null;
        phone: string | null;
        roll_no: string | null;
        program: string | null;
      }>(
        `select s.id, s.full_name, coalesce(s.email, su.email) email, su.phone, s.roll_no, p.name program
           from sis.students s
           left join platform.users su on su.id=s.user_id
           left join acad.programs p on p.id=s.program_id
          where s.college_id=$1
            and (s.full_name ilike $2 or s.email ilike $2 or su.phone ilike $2 or s.roll_no ilike $2 or s.admission_no ilike $2)
          order by s.full_name limit 6`,
        [collegeId, like]
      ),
      campusQueryParams<{
        id: string;
        driver_name: string | null;
        driver_phone: string | null;
        name: string;
        vehicle_no: string | null;
      }>(
        `select id, driver_name, driver_phone, name, vehicle_no
           from transport.routes
          where college_id=$1 and driver_name is not null
            and (driver_name ilike $2 or driver_phone ilike $2 or name ilike $2 or vehicle_no ilike $2)
          order by driver_name limit 4`,
        [collegeId, like]
      ),
    ]);

    const results: PeopleLookupHit[] = [];
    for (const h of staff) {
      const des = (h.designation ?? "").toLowerCase();
      let suggestedRoleCode = h.kind === "non_teaching" ? "office_staff" : "faculty";
      if (des.includes("hod") || des.includes("head")) suggestedRoleCode = "hod";
      else if (des.includes("principal")) suggestedRoleCode = "principal_admin";
      else if (des.includes("librarian")) suggestedRoleCode = "librarian";
      else if (des.includes("account")) suggestedRoleCode = "accountant";
      else if (des.includes("driver")) suggestedRoleCode = "driver";
      else if (des.includes("lab")) suggestedRoleCode = "lab_assistant";
      else if (des.includes("registrar")) suggestedRoleCode = "registrar";
      else if (des.includes("clerk")) suggestedRoleCode = "clerk";

      results.push({
        id: `staff-${h.id}`,
        source: "Staff",
        fullName: h.full_name,
        email: h.email ?? "",
        phone: h.phone ?? "",
        subtitle: [h.designation, h.employee_no].filter(Boolean).join(" · ") || "Staff member",
        suggestedRoleCode,
      });
    }
    for (const s of students) {
      results.push({
        id: `student-${s.id}`,
        source: "Student",
        fullName: s.full_name,
        email: s.email ?? "",
        phone: s.phone ?? "",
        subtitle: [s.roll_no, s.program].filter(Boolean).join(" · ") || "Student",
        suggestedRoleCode: "student",
      });
    }
    for (const d of drivers) {
      results.push({
        id: `driver-${d.id}`,
        source: "Driver",
        fullName: d.driver_name ?? "",
        email: "",
        phone: d.driver_phone ?? "",
        subtitle: [d.name, d.vehicle_no].filter(Boolean).join(" · ") || "Bus driver",
        suggestedRoleCode: "driver",
      });
    }

    return NextResponse.json({ results });
  } catch (e) {
    console.error("[people-lookup]", e);
    return NextResponse.json({ results: [] }, { status: 500 });
  }
}
