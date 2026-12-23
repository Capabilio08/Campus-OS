"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusQueryParams, campusTx } from "@/lib/campus/db";
import { tryPerson } from "@/lib/campus/api-person";
import { fail, FormError, type FormState } from "@/lib/campus/auth";

const id = z.string().uuid();
async function student() {
  const me = await tryPerson();
  if (!me || me.kind !== "student" || !me.studentId) throw new FormError("Only a student can do this.");
  return { collegeId: me.collegeId, studentId: me.studentId };
}

/** Join a club, or leave it if already a member. The club must belong to the student's own college. */
export async function toggleClubAction(form: FormData) {
  const { collegeId, studentId } = await student();
  const clubId = id.parse(String(form.get("id")));
  await campusTx(async (tx) => {
    const own = await tx.query("select 1 from campus_ops.clubs where id=$1 and college_id=$2", [clubId, collegeId]);
    if (!own.rowCount) throw new FormError("Club not found.");
    const left = await tx.query("delete from campus_ops.club_members where club_id=$1 and student_id=$2", [clubId, studentId]);
    if (!left.rowCount) await tx.query("insert into campus_ops.club_members(club_id, student_id, college_id) values ($1,$2,$3)", [clubId, studentId, collegeId]);
    await tx.query("update campus_ops.clubs set members_count=(select count(*) from campus_ops.club_members where club_id=$1) where id=$1", [clubId]);
  });
  revalidatePath("/services"); revalidatePath("/org/campus", "layout");
}

/** Say you will attend an event, or take it back. */
export async function toggleEventAction(form: FormData) {
  const { collegeId, studentId } = await student();
  const eventId = id.parse(String(form.get("id")));
  await campusTx(async (tx) => {
    const own = await tx.query("select 1 from campus_ops.campus_events where id=$1 and college_id=$2 and event_on >= current_date", [eventId, collegeId]);
    if (!own.rowCount) throw new FormError("Event not found.");
    const left = await tx.query("delete from campus_ops.event_rsvps where event_id=$1 and student_id=$2", [eventId, studentId]);
    if (!left.rowCount) await tx.query("insert into campus_ops.event_rsvps(event_id, student_id, college_id) values ($1,$2,$3)", [eventId, studentId, collegeId]);
    await tx.query("update campus_ops.campus_events set participants_count=(select count(*) from campus_ops.event_rsvps where event_id=$1) where id=$1", [eventId]);
  });
  revalidatePath("/services"); revalidatePath("/org/campus", "layout");
}

/** A student applies for a scholarship. The office verifies it and sets the amount. */
export async function applyScholarshipAction(_: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, studentId } = await student();
    const v = z.object({ scheme: z.string().trim().min(3, "Name the scheme").max(120), provider: z.string().trim().max(120).optional() }).safeParse({ scheme: String(f.get("scheme") ?? ""), provider: String(f.get("provider") ?? "") });
    if (!v.success) throw new FormError(v.error.issues[0].message);
    const dup = await campusQueryParams("select 1 from campus_ops.scholarships where college_id=$1 and student_id=$2 and lower(scheme_name)=lower($3) and status in ('applied','verified','sanctioned')", [collegeId, studentId, v.data.scheme]);
    if (dup.length) throw new FormError("You have already applied for this scheme.");
    await campusQueryParams("insert into campus_ops.scholarships(college_id, student_id, scheme_name, provider, amount, status) values ($1,$2,$3,$4,0,'applied')", [collegeId, studentId, v.data.scheme, v.data.provider || null]);
    revalidatePath("/services"); revalidatePath("/org/campus", "layout");
    return { ok: "Applied. The office will verify your documents and update the status here." };
  } catch (e) { return fail(e); }
}
