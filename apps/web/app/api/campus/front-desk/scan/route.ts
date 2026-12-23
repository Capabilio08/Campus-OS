import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";

/** Looks up a digital gate pass by pass code (GP-YY-XXXXXX) or QR payload for the Security scanner. */
export async function GET(req: Request) {
  try {
    const { supabase, user } = await requireAuthedUser();
    const ctx = await getOrgContext(supabase, user.id);
    if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
      return NextResponse.json({ pass: null, error: "Unauthorized" }, { status: 403 });
    }
    const collegeId = await campusCollegeId(ctx.institutionId);
    if (!collegeId) return NextResponse.json({ pass: null, error: "Not linked" }, { status: 404 });

    const raw = (new URL(req.url).searchParams.get("code") ?? "").trim();
    if (!raw) return NextResponse.json({ pass: null, error: "Enter or scan a pass code." }, { status: 400 });

    // Support both plain code ("GP-26-A1B2C3") and QR URI/text containing the code
    const extracted = raw.match(/GP-\d{2}-[A-F0-9]{6,8}|GP-[A-F0-9]{8}/i)?.[0] ?? raw;

    const [p] = await campusQueryParams<{
      id: string;
      pass_code: string;
      student_id: string | null;
      person_name: string;
      roll_no: string | null;
      department: string | null;
      kind: string;
      reason: string;
      exit_period: string | null;
      attendance_note: string | null;
      status: string;
      issued_at: Date;
      exited_at: Date | null;
      returned_at: Date | null;
      valid_until: Date | null;
      issued_by_name: string | null;
      scanned_by_out: string | null;
      scanned_by_in: string | null;
      parent_phone: string | null;
    }>(
      `select gp.id, gp.pass_code, gp.student_id, gp.person_name, s.roll_no, d.name department,
              gp.kind, gp.reason, gp.exit_period, gp.attendance_note, gp.status,
              gp.issued_at, gp.exited_at, gp.returned_at, gp.valid_until,
              gp.issued_by_name, gp.scanned_by_out, gp.scanned_by_in, gp.parent_phone
         from campus_ops.gate_passes gp
         left join sis.students s on s.id=gp.student_id
         left join acad.programs pr on pr.id=s.program_id
         left join acad.departments d on d.id=pr.department_id
        where gp.college_id=$1
          and (upper(gp.pass_code)=upper($2) or gp.id::text=$2 or upper('GP-' || left(gp.id::text, 8))=upper($2))
        limit 1`,
      [collegeId, extracted]
    );

    if (!p) {
      return NextResponse.json({ pass: null, error: `No gate pass found for "${extracted}".` }, { status: 404 });
    }

    const toIso = (v: Date | null) => (v ? (v instanceof Date ? v.toISOString() : String(v)) : null);
    return NextResponse.json({
      pass: {
        id: p.id,
        passCode: p.pass_code,
        studentId: p.student_id,
        personName: p.person_name,
        rollNo: p.roll_no,
        department: p.department,
        kind: p.kind,
        reason: p.reason,
        exitPeriod: p.exit_period,
        attendanceNote: p.attendance_note,
        status: p.status,
        issuedAt: toIso(p.issued_at),
        exitedAt: toIso(p.exited_at),
        returnedAt: toIso(p.returned_at),
        validUntil: toIso(p.valid_until),
        issuedByName: p.issued_by_name,
        scannedByOut: p.scanned_by_out,
        scannedByIn: p.scanned_by_in,
        parentPhone: p.parent_phone,
      },
    });
  } catch {
    return NextResponse.json({ pass: null, error: "Lookup failed" }, { status: 500 });
  }
}
