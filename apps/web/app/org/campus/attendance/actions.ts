"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

function refreshAttendance() {
  revalidatePath("/org/campus/attendance", "layout");
  revalidatePath("/org/campus");
}

/** Update or mark a staff member's attendance status and optional login/logout times for a given day. */
export async function updateStaffAttendanceAction(
  staffId: string,
  day: string,
  status: "present" | "absent" | "on_leave" | "half_day",
  checkInIso?: string | null,
  checkOutIso?: string | null,
  note?: string | null
): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const okStaff = z.string().uuid().parse(staffId);
    const okDay = z.string().regex(dateRe, "Invalid date").parse(day);

    await campusQueryParams(
      `insert into hr.staff_attendance (college_id, staff_id, day, status, note, check_in_at, check_out_at)
       values ($1,$2,$3::date,$4,$5,$6::timestamptz,$7::timestamptz)
       on conflict (staff_id, day) do update
         set status = excluded.status,
             note = coalesce(excluded.note, hr.staff_attendance.note),
             check_in_at = coalesce(excluded.check_in_at, hr.staff_attendance.check_in_at),
             check_out_at = coalesce(excluded.check_out_at, hr.staff_attendance.check_out_at)`,
      [collegeId, okStaff, okDay, status, note?.trim() || null, checkInIso || null, checkOutIso || null]
    );
    refreshAttendance();
    return { ok: "Staff attendance updated." };
  } catch (e) {
    return fail(e);
  }
}

/** One-click Login ("in") or Logout ("out") timestamp for a staff member. */
export async function staffClockAction(staffId: string, day: string, kind: "in" | "out"): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const okStaff = z.string().uuid().parse(staffId);
    const okDay = z.string().regex(dateRe, "Invalid date").parse(day);
    const nowIso = new Date().toISOString();

    if (kind === "in") {
      await campusQueryParams(
        `insert into hr.staff_attendance (college_id, staff_id, day, status, check_in_at)
         values ($1,$2,$3::date,'present',$4::timestamptz)
         on conflict (staff_id, day) do update
           set status = case when hr.staff_attendance.status='absent' then 'present' else hr.staff_attendance.status end,
               check_in_at = $4::timestamptz`,
        [collegeId, okStaff, okDay, nowIso]
      );
    } else {
      await campusQueryParams(
        `insert into hr.staff_attendance (college_id, staff_id, day, status, check_out_at)
         values ($1,$2,$3::date,'present',$4::timestamptz)
         on conflict (staff_id, day) do update
           set check_out_at = $4::timestamptz`,
        [collegeId, okStaff, okDay, nowIso]
      );
    }
    refreshAttendance();
    return { ok: kind === "in" ? "Login time recorded." : "Logout time recorded." };
  } catch (e) {
    return fail(e);
  }
}

