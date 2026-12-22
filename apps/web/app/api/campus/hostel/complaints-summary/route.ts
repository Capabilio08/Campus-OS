import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";

/** Live summary polled by HostelComplaintPopup across Campus OS admin & leadership portals. */
export async function GET() {
  try {
    const { supabase, user } = await requireAuthedUser();
    const ctx = await getOrgContext(supabase, user.id);
    if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
      return NextResponse.json({ openCount: 0, latest: null }, { status: 403 });
    }
    const collegeId = await campusCollegeId(ctx.institutionId);
    if (!collegeId) {
      return NextResponse.json({ openCount: 0, latest: null });
    }

    const [[cnt], latestRows] = await Promise.all([
      campusQueryParams<{ v: string }>(
        "select count(*)::text v from hostel.complaints where college_id=$1 and status<>'resolved'",
        [collegeId]
      ),
      campusQueryParams<{
        id: string;
        full_name: string;
        block: string | null;
        room_no: string | null;
        category: string;
        body: string;
        created_at: Date;
      }>(
        `select h.id, s.full_name, v.hostel_block block, v.room_no, h.category, h.body, h.created_at
           from hostel.complaints h
           join sis.students s on s.id=h.student_id
           left join campus.student_services v on v.student_id=s.id
          where h.college_id=$1 and h.status<>'resolved'
          order by h.created_at desc
          limit 1`,
        [collegeId]
      ),
    ]);

    const row = latestRows[0];
    return NextResponse.json({
      openCount: Number(cnt?.v ?? 0),
      latest: row
        ? {
            id: row.id,
            fullName: row.full_name,
            block: row.block,
            roomNo: row.room_no,
            category: row.category,
            body: row.body,
            createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
          }
        : null,
    });
  } catch {
    return NextResponse.json({ openCount: 0, latest: null }, { status: 401 });
  }
}
