import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";

export interface OmniHit {
  id: string;
  group: "Modules" | "Students" | "Staff & Faculty" | "Drivers & Routes";
  title: string;
  sub: string;
  href: string;
}

const QUICK_MODULES: { title: string; sub: string; href: string; keywords: string }[] = [
  { title: "Home", sub: "Live telemetry dashboard & AI insights", href: "/org/campus", keywords: "home dashboard overview analytics ai" },
  { title: "Admissions", sub: "New student admissions & referrals", href: "/org/campus/admissions", keywords: "admissions admit enrol new student" },
  { title: "Students", sub: "Student directory & profiles", href: "/org/campus/students", keywords: "students roster directory" },
  { title: "Faculty & staff", sub: "Teaching & non-teaching staff cards", href: "/org/campus/faculty", keywords: "faculty staff teachers professors" },
  { title: "Departments", sub: "Add & manage academic departments", href: "/org/campus/academics?v=departments", keywords: "departments academics branches" },
  { title: "Courses", sub: "Course catalogue & credits", href: "/org/campus/academics?v=courses", keywords: "courses subjects syllabus academics" },
  { title: "Classes", sub: "Live class sections & running period", href: "/org/campus/academics?v=sections", keywords: "classes sections academics room" },
  { title: "Timetable", sub: "Weekly class timetable & breaks", href: "/org/campus/academics?v=timetable", keywords: "timetable schedule periods breaks" },
  { title: "Exams & Invigilators", sub: "Exam schedule, calendar & staff duties", href: "/org/campus/academics?v=exams", keywords: "exams schedule calendar invigilator lab hall" },
  { title: "Attendance", sub: "Dashboard, timetable, staff login/logout", href: "/org/campus/attendance", keywords: "attendance shortage staff login logout" },
  { title: "Results", sub: "Semester results, toppers & backlogs", href: "/org/campus/results", keywords: "results sgpa marks grades toppers" },
  { title: "Placements", sub: "Company visits & selected candidates", href: "/org/campus/placements", keywords: "placements tpo drives jobs companies" },
  { title: "Finance", sub: "Daybook, ledgers, payroll, budgets", href: "/org/campus/finance", keywords: "finance vouchers ledgers trial balance fees salary payroll budgets" },
  { title: "Inventory & assets", sub: "Vendors, quotations, proofs & QR assets", href: "/org/campus/inventory", keywords: "inventory assets vendors quotations proofs stores maintenance" },
  { title: "Front desk & Security", sub: "Digital QR gate passes, PTM, inbox", href: "/org/campus/front-desk", keywords: "front desk visitors gate pass qr security ptm circular inbox" },
  { title: "Transport", sub: "Bus routes, drivers & vehicles", href: "/org/campus/transport", keywords: "transport bus routes vehicles drivers" },
  { title: "Hostel", sub: "Blocks, residents, fees, menu, complaints", href: "/org/campus/hostel", keywords: "hostel rooms mess menu complaints fees" },
  { title: "Library", sub: "Catalogue, loans, overdue & fines", href: "/org/campus/library", keywords: "library books loans overdue fines" },
  { title: "Accreditation", sub: "NAAC, NBA, NIRF & audit reports", href: "/org/campus/obe", keywords: "accreditation naac nba nirf audit reports" },
  { title: "Committees", sub: "Anti-ragging, IQAC, grievance", href: "/org/campus/committees", keywords: "committees iqac anti ragging grievance" },
  { title: "Student services", sub: "Surveys, certificates, clubs, NSS", href: "/org/campus/campus-life", keywords: "student services certificates surveys clubs nss sports" },
  { title: "Research & projects", sub: "Projects, patents, grants, publications", href: "/org/campus/research", keywords: "research patents grants publications" },
  { title: "Alumni", sub: "Directory, events, mentoring, donations", href: "/org/campus/alumni", keywords: "alumni events mentoring donations" },
  { title: "Integrations", sub: "Payments, biometrics, APAAR/ABC", href: "/org/campus/integrations", keywords: "integrations apaar abc biometric payments" },
  { title: "College page", sub: "Public college profile page", href: "/org/college", keywords: "college social profile public page" },
];

/** Global Campus OS omni-search: Students, Staff/Faculty, Drivers/Bus routes, and Modules. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 1) return NextResponse.json({ results: [] });

  const qLower = q.toLowerCase();
  const results: OmniHit[] = QUICK_MODULES.filter(
    (m) => m.title.toLowerCase().includes(qLower) || m.keywords.includes(qLower)
  )
    .slice(0, 5)
    .map((m) => ({ id: m.href, group: "Modules", title: m.title, sub: m.sub, href: m.href }));

  try {
    const { supabase, user } = await requireAuthedUser();
    const ctx = await getOrgContext(supabase, user.id);
    if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
      return NextResponse.json({ results });
    }
    const collegeId = await campusCollegeId(ctx.institutionId);
    if (!collegeId) return NextResponse.json({ results });

    const like = `%${q.replace(/[%_]/g, "")}%`;
    const [students, staff, drivers] = await Promise.all([
      campusQueryParams<{ id: string; full_name: string; roll_no: string | null; program: string | null }>(
        `select s.id, s.full_name, s.roll_no, p.name program
           from sis.students s left join acad.programs p on p.id=s.program_id
          where s.college_id=$1
            and (s.full_name ilike $2 or s.roll_no ilike $2 or s.admission_no ilike $2 or s.email ilike $2)
          order by s.full_name limit 5`,
        [collegeId, like]
      ),
      campusQueryParams<{ id: string; full_name: string; designation: string | null; employee_no: string | null }>(
        `select h.id, u.full_name, h.designation, h.employee_no
           from hr.staff h join platform.users u on u.id=h.user_id
          where h.college_id=$1 and h.status<>'resigned'
            and (u.full_name ilike $2 or h.employee_no ilike $2 or h.designation ilike $2)
          order by u.full_name limit 5`,
        [collegeId, like]
      ),
      campusQueryParams<{ id: string; name: string; vehicle_no: string | null; driver_name: string | null; driver_phone: string | null }>(
        `select id, name, vehicle_no, driver_name, driver_phone
           from transport.routes
          where college_id=$1
            and (driver_name ilike $2 or driver_phone ilike $2 or name ilike $2 or vehicle_no ilike $2)
          order by name limit 4`,
        [collegeId, like]
      ),
    ]);

    for (const s of students) {
      results.push({
        id: `stu-${s.id}`,
        group: "Students",
        title: s.full_name,
        sub: [s.roll_no, s.program].filter(Boolean).join(" · ") || "Student",
        href: `/org/campus/students/${s.id}`,
      });
    }
    for (const h of staff) {
      results.push({
        id: `stf-${h.id}`,
        group: "Staff & Faculty",
        title: h.full_name,
        sub: [h.designation, h.employee_no].filter(Boolean).join(" · ") || "Staff",
        href: `/org/campus/faculty/${h.id}`,
      });
    }
    for (const r of drivers) {
      results.push({
        id: `drv-${r.id}`,
        group: "Drivers & Routes",
        title: r.driver_name ? `${r.driver_name} — ${r.name}` : r.name,
        sub: [r.vehicle_no, r.driver_phone].filter(Boolean).join(" · ") || "Bus route",
        href: `/org/campus/transport/routes/${r.id}`,
      });
    }
  } catch {
    // Return module matches cleanly on transient errors
  }

  return NextResponse.json({ results });
}
