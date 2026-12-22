import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";

/** Loads section students + existing attendance marks for a timetable period slot. */
export async function GET(req: Request) {
  try {
    const { supabase, user } = await requireAuthedUser();
    const ctx = await getOrgContext(supabase, user.id);
    if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
      return NextResponse.json({ students: [], error: "Unauthorized" }, { status: 403 });
    }
    const collegeId = await campusCollegeId(ctx.institutionId);
    if (!collegeId) return NextResponse.json({ students: [] }, { status: 404 });

    const url = new URL(req.url);
    const sectionId = url.searchParams.get("sectionId") ?? "";
    const offeringId = url.searchParams.get("offeringId") ?? "";
    const heldOn = url.searchParams.get("heldOn") ?? "";
    const period = Number(url.searchParams.get("period") ?? "0");
    if (!/^[0-9a-f-]{36}$/i.test(sectionId) || !/^[0-9a-f-]{36}$/i.test(offeringId) || !/^\d{4}-\d{2}-\d{2}$/.test(heldOn) || period < 1) {
      return NextResponse.json({ students: [], error: "Invalid parameters" }, { status: 400 });
    }

    const [session] = await campusQueryParams<{ id: string; taken_at: Date }>(
      `select id, taken_at from att.sessions
        where college_id=$1 and offering_id=$2 and held_on=$3::date and period=$4
        limit 1`,
      [collegeId, offeringId, heldOn, period]
    );

    const rows = await campusQueryParams<{
      id: string;
      full_name: string;
      roll_no: string | null;
      present: boolean | null;
    }>(
      `select s.id, s.full_name, s.roll_no,
              (select m.present from att.marks m where m.session_id=$3 and m.student_id=s.id limit 1) present
         from acad.section_students ss
         join sis.students s on s.id=ss.student_id
        where ss.college_id=$1 and ss.section_id=$2 and s.status='active'
        order by s.roll_no nulls last, s.full_name
        limit 120`,
      [collegeId, sectionId, session?.id ?? null]
    );

    return NextResponse.json({
      takenAt: session?.taken_at ? (session.taken_at instanceof Date ? session.taken_at.toISOString() : String(session.taken_at)) : null,
      students: rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        rollNo: r.roll_no,
        present: r.present ?? true,
      })),
    });
  } catch {
    return NextResponse.json({ students: [], error: "Could not load roster" }, { status: 500 });
  }
}
