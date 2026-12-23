import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { loadMetrics } from "@/lib/campus/accreditation/metrics";
import { loadEntries } from "@/lib/campus/accreditation/entries";
import { fill } from "@/lib/campus/accreditation/report";
import { isFramework } from "@/lib/campus/accreditation/templates";

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (headers: string[], rows: unknown[][]) =>
  [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");

/** Downloads live NAAC SSR, University/AICTE Affiliation, or Internal Audit Compliance CSV packs. */
export async function GET(req: Request) {
  const type = new URL(req.url).searchParams.get("type") ?? "naac";
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) return NextResponse.json({ error: "Not linked" }, { status: 404 });

  if (type === "report") {
    const fw = new URL(req.url).searchParams.get("fw");
    if (!isFramework(fw)) return NextResponse.json({ error: "Unknown report" }, { status: 400 });
    const r = fill(fw, await loadMetrics(collegeId), await loadEntries(collegeId, fw));
    const rows = r.sections.flatMap((s) => s.items.map((i, n) => [s.title, n + 1, i.label, i.value ?? "To be provided", i.source === "auto" ? "From Campus OS" : i.source === "typed" ? "Typed" : "Missing", i.evidence ?? ""]));
    return new NextResponse(toCsv(["Section", "No.", "Particulars", "Details", "Source", "Supporting document"], rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fw}-report.csv"` } });
  }

  if (type === "university") {
    const depts = await campusQueryParams<{
      code: string;
      name: string;
      programmes: string;
      courses: string;
      students: string;
      faculty: string;
      phd_faculty: string;
    }>(
      `select d.code, d.name,
              (select count(*) from acad.programs p where p.department_id=d.id)::text programmes,
              (select count(*) from acad.courses c where c.department_id=d.id)::text courses,
              (select count(*) from sis.students s join acad.programs p on p.id=s.program_id where p.department_id=d.id and s.status='active')::text students,
              (select count(*) from hr.staff h where h.department_id=d.id and h.kind<>'non_teaching' and h.status<>'resigned')::text faculty,
              (select count(*) from hr.staff h where h.department_id=d.id and h.kind<>'non_teaching' and h.status<>'resigned' and h.qualification ilike '%ph%')::text phd_faculty
         from acad.departments d
        where d.college_id=$1
        order by d.name`,
      [collegeId]
    );
    const body = toCsv(
      ["Dept Code", "Department", "Programmes", "Courses", "Active Students", "Teaching Faculty", "PhD Faculty", "Student:Faculty Ratio"],
      depts.map((d) => [
        d.code,
        d.name,
        d.programmes,
        d.courses,
        d.students,
        d.faculty,
        d.phd_faculty,
        Number(d.faculty) > 0 ? `${(Number(d.students) / Number(d.faculty)).toFixed(1)}:1` : "N/A",
      ])
    );
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="university-affiliation-submission.csv"',
        "Cache-Control": "no-store",
      },
    });
  }

  if (type === "audit") {
    const [m] = await campusQueryParams<{
      students: string;
      faculty: string;
      pass_pct: string | null;
      att_pct: string | null;
      below_75: string;
      committees: string;
      iqac: string;
      assets: string;
      assets_with_proof: string;
      overdue_books: string;
      open_hostel_complaints: string;
      expired_bus_papers: string;
      voucher_dr: string;
      voucher_cr: string;
    }>(
      `select
         (select count(*) from sis.students where college_id=$1 and status='active')::text students,
         (select count(*) from hr.staff where college_id=$1 and kind<>'non_teaching' and status<>'resigned')::text faculty,
         (select round(100.0*count(*) filter (where result ilike 'pass%')/nullif(count(*),0),1) from exam.semester_results where college_id=$1)::text pass_pct,
         (select round(100.0*sum(classes_attended)/nullif(sum(classes_held),0),1) from att.course_attendance where college_id=$1)::text att_pct,
         (select count(*) from (select student_id from att.course_attendance where college_id=$1 group by student_id having 100.0*sum(classes_attended)/nullif(sum(classes_held),0)<75) x)::text below_75,
         (select count(*) from campus_ops.committees where college_id=$1 and active)::text committees,
         (select count(*) from campus_ops.committee_meetings cm join campus_ops.committees c on c.id=cm.committee_id where cm.college_id=$1 and c.kind='iqac')::text iqac,
         (select count(*) from campus_ops.assets where college_id=$1)::text assets,
         (select count(distinct entity_id) from campus_ops.inventory_proofs where college_id=$1 and entity_type='asset')::text assets_with_proof,
         (select count(*) from library.issues where college_id=$1 and returned_on is null and due_on<current_date)::text overdue_books,
         (select count(*) from hostel.complaints where college_id=$1 and status<>'resolved')::text open_hostel_complaints,
         (select count(*) from transport.routes where college_id=$1 and (insurance_expiry<current_date or fitness_expiry<current_date))::text expired_bus_papers,
         (select coalesce(sum(debit),0) from fin.voucher_entries where college_id=$1)::text voucher_dr,
         (select coalesce(sum(credit),0) from fin.voucher_entries where college_id=$1)::text voucher_cr`,
      [collegeId]
    );
    const ratio = Number(m.faculty) > 0 ? Number(m.students) / Number(m.faculty) : 0;
    const balanced = Math.abs(Number(m.voucher_dr) - Number(m.voucher_cr)) < 0.01;
    const checks = [
      ["Academic", "Student-to-Faculty Ratio", `${ratio.toFixed(1)}:1`, ratio > 0 && ratio <= 20 ? "PASS" : "ATTENTION", "Target <= 20:1 (AICTE/NBA norm)"],
      ["Academic", "Semester Pass Rate", m.pass_pct ? `${m.pass_pct}%` : "N/A", Number(m.pass_pct ?? 0) >= 75 ? "PASS" : "ATTENTION", "Target >= 75%"],
      ["Academic", "Overall Attendance", m.att_pct ? `${m.att_pct}%` : "N/A", Number(m.att_pct ?? 0) >= 75 ? "PASS" : "ATTENTION", `${m.below_75} students below 75%`],
      ["Governance", "Statutory Committees Active", m.committees, Number(m.committees) >= 5 ? "PASS" : "ACTION NEEDED", "Anti-ragging, IQAC, Grievance, Women's Cell, Discipline"],
      ["Governance", "IQAC Meetings Logged", m.iqac, Number(m.iqac) >= 1 ? "PASS" : "ACTION NEEDED", "Log quarterly IQAC minutes"],
      ["Finance", "Accounts balanced (debit equals credit)", balanced ? "Balanced" : "Mismatch", balanced ? "PASS" : "ACTION NEEDED", `Dr ${m.voucher_dr} / Cr ${m.voucher_cr}`],
      ["Inventory", "Asset Proof Coverage", `${m.assets_with_proof}/${m.assets}`, Number(m.assets) > 0 && Number(m.assets_with_proof) === Number(m.assets) ? "PASS" : "ATTENTION", "Upload equipment photo & invoice proofs"],
      ["Transport", "Expired Bus Insurance / Fitness", m.expired_bus_papers, Number(m.expired_bus_papers) === 0 ? "PASS" : "ACTION NEEDED", "Renew expired vehicle certificates"],
      ["Library", "Overdue Books", m.overdue_books, Number(m.overdue_books) === 0 ? "PASS" : "ATTENTION", "Follow up on pending returns"],
      ["Hostel", "Open Hostel Complaints", m.open_hostel_complaints, Number(m.open_hostel_complaints) === 0 ? "PASS" : "ATTENTION", "Resolve open student issues"],
    ];
    return new NextResponse(
      toCsv(["Area", "Compliance Check", "Live Value", "Audit Status", "Guideline / Action"], checks),
      {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="internal-audit-compliance.csv"',
          "Cache-Control": "no-store",
        },
      }
    );
  }

  // Default: NAAC SSR Data Pack CSV
  const [m] = await campusQueryParams<{
    depts: string;
    progs: string;
    courses: string;
    students: string;
    faculty: string;
    phd: string;
    att_pct: string | null;
    pass_pct: string | null;
    avg_sgpa: string | null;
    projects: string;
    patents: string;
    grants: string;
    pubs: string;
    placed: string;
    books: string;
    hostel_residents: string;
    bus_riders: string;
    committees: string;
    iqac: string;
    alumni: string;
    fees_collected: string;
  }>(
    `select
       (select count(*) from acad.departments where college_id=$1)::text depts,
       (select count(*) from acad.programs where college_id=$1)::text progs,
       (select count(*) from acad.courses where college_id=$1)::text courses,
       (select count(*) from sis.students where college_id=$1 and status='active')::text students,
       (select count(*) from hr.staff where college_id=$1 and kind<>'non_teaching' and status<>'resigned')::text faculty,
       (select count(*) from hr.staff where college_id=$1 and kind<>'non_teaching' and status<>'resigned' and qualification ilike '%ph%')::text phd,
       (select round(100.0*sum(classes_attended)/nullif(sum(classes_held),0),1) from att.course_attendance where college_id=$1)::text att_pct,
       (select round(100.0*count(*) filter (where result ilike 'pass%')/nullif(count(*),0),1) from exam.semester_results where college_id=$1)::text pass_pct,
       (select round(avg(sgpa),2) from exam.semester_results where college_id=$1)::text avg_sgpa,
       (select count(*) from campus_ops.research_projects where college_id=$1)::text projects,
       (select count(*) from campus_ops.patents where college_id=$1)::text patents,
       (select coalesce(sum(amount),0) from campus_ops.grants where college_id=$1)::text grants,
       (select count(*) from campus_ops.publications where college_id=$1)::text pubs,
       (select count(*) from placement.applications where college_id=$1 and status='offered')::text placed,
       (select coalesce(sum(copies),0) from library.books where college_id=$1)::text books,
       (select count(*) from campus.student_services where college_id=$1 and residence='hostel')::text hostel_residents,
       (select count(*) from campus.student_services where college_id=$1 and transport='college_bus')::text bus_riders,
       (select count(*) from campus_ops.committees where college_id=$1 and active)::text committees,
       (select count(*) from campus_ops.committee_meetings cm join campus_ops.committees c on c.id=cm.committee_id where cm.college_id=$1 and c.kind='iqac')::text iqac,
       (select count(*) from campus_ops.alumni where college_id=$1)::text alumni,
       (select coalesce(sum(amount_paid),0) from fin.fee_ledger where college_id=$1)::text fees_collected`,
    [collegeId]
  );

  const ratio = Number(m.faculty) > 0 ? `${(Number(m.students) / Number(m.faculty)).toFixed(1)}:1` : "N/A";
  const rows = [
    ["Criterion 1", "Curricular Aspects", "Departments / Programmes / Courses", `${m.depts} depts / ${m.progs} progs / ${m.courses} courses`],
    ["Criterion 2", "Teaching-Learning & Evaluation", "Active Students", m.students],
    ["Criterion 2", "Teaching-Learning & Evaluation", "Teaching Faculty (PhD)", `${m.faculty} (${m.phd} PhD)`],
    ["Criterion 2", "Teaching-Learning & Evaluation", "Student : Faculty Ratio", ratio],
    ["Criterion 2", "Teaching-Learning & Evaluation", "Average Attendance / Pass Rate / SGPA", `${m.att_pct ?? "—"}% / ${m.pass_pct ?? "—"}% / ${m.avg_sgpa ?? "—"}`],
    ["Criterion 3", "Research, Innovations & Extension", "Projects / Patents / Publications", `${m.projects} / ${m.patents} / ${m.pubs}`],
    ["Criterion 3", "Research, Innovations & Extension", "Research Grants (INR)", m.grants],
    ["Criterion 4", "Infrastructure & Learning Resources", "Library Book Copies", m.books],
    ["Criterion 4", "Infrastructure & Learning Resources", "Hostel Residents / Bus Riders", `${m.hostel_residents} / ${m.bus_riders}`],
    ["Criterion 5", "Student Support & Progression", "Placement Offers Recorded", m.placed],
    ["Criterion 5", "Student Support & Progression", "Alumni Registered", m.alumni],
    ["Criterion 6", "Governance, Leadership & Management", "Active Committees / IQAC Meetings", `${m.committees} / ${m.iqac}`],
    ["Criterion 6", "Governance, Leadership & Management", "Total Fees Collected (INR)", m.fees_collected],
  ];

  return new NextResponse(toCsv(["NAAC Criterion", "Focus Area", "Metric", "Live Value"], rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="naac-ssr-data-pack.csv"',
      "Cache-Control": "no-store",
    },
  });
}
