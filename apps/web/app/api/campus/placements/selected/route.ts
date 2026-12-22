import { NextRequest, NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Exports the TPO's selected candidates register as a CSV file, scoped strictly to the signed-in college. */
export async function GET(req: NextRequest) {
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) return NextResponse.json({ error: "Not linked" }, { status: 404 });

  const dept = req.nextUrl.searchParams.get("dept");
  const drive = req.nextUrl.searchParams.get("drive");
  const uuidOk = (v: string | null) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

  const rows = await campusQueryParams<Record<string, unknown>>(
    `select s.roll_no,
            s.full_name,
            s.email,
            d.code department_code,
            d.name department_name,
            p.name programme,
            (select round(avg(r.sgpa), 2) from exam.semester_results r where r.student_id = s.id and r.college_id = $1) avg_sgpa,
            co.name company,
            dr.role,
            coalesce(dr.package_text, case when dr.ctc_lpa is not null then dr.ctc_lpa::text || ' LPA' else '' end) package,
            dr.ctc_lpa,
            dr.visit_type,
            dr.venue,
            dr.drive_on,
            a.updated_at selected_at
       from placement.applications a
       join sis.students s on s.id = a.student_id
       join placement.drives dr on dr.id = a.drive_id
       join placement.companies co on co.id = dr.company_id
       left join acad.programs p on p.id = s.program_id
       left join acad.departments d on d.id = p.department_id
      where a.college_id = $1
        and a.status = 'offered'
        and ($2::uuid is null or p.department_id = $2)
        and ($3::uuid is null or dr.id = $3)
      order by d.name nulls last, co.name, s.full_name`,
    [collegeId, uuidOk(dept), uuidOk(drive)]
  );

  const headers = [
    "Roll No",
    "Student Name",
    "Email",
    "Department Code",
    "Department",
    "Programme",
    "Avg SGPA",
    "Company",
    "Role",
    "Package",
    "CTC (LPA)",
    "Type",
    "Venue",
    "Drive Date",
    "Selected On",
  ];
  const keys = [
    "roll_no",
    "full_name",
    "email",
    "department_code",
    "department_name",
    "programme",
    "avg_sgpa",
    "company",
    "role",
    "package",
    "ctc_lpa",
    "visit_type",
    "venue",
    "drive_on",
    "selected_at",
  ];

  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((r) =>
      keys
        .map((k) => {
          const val = r[k];
          if (val instanceof Date) return csvCell(val.toISOString().slice(0, 10));
          return csvCell(val);
        })
        .join(",")
    ),
  ];

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="selected-candidates.csv"',
      "Cache-Control": "no-store",
    },
  });
}
