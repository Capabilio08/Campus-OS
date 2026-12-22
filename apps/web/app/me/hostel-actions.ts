"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { tryPerson } from "@/lib/campus/api-person";
import { checkComplaint } from "@/lib/campus/hostel";

const MAX_OPEN = 5;

/**
 * A hostel complaint. A student logs their own, and only if they stay in the hostel.
 * The college office can log one for a hostel resident from that student's profile.
 */
export async function logHostelComplaintAction(_: FormState, f: FormData): Promise<FormState> {
  try {
    const me = await tryPerson();
    let collegeId: string, studentId: string;
    if (me?.kind === "student" && me.studentId) { collegeId = me.collegeId; studentId = me.studentId; }
    else {
      const admin = await campusAdmin();
      collegeId = admin.collegeId; studentId = z.string().uuid("Choose a student").parse(String(f.get("studentId") ?? ""));
    }
    const c = checkComplaint(String(f.get("category") ?? ""), String(f.get("body") ?? ""));
    if (!c.ok) throw new FormError(c.error);
    await campusTx(async (tx) => {
      const [st] = (await tx.query<{ block: string | null; room: string | null }>("select hostel_block block, room_no room from campus.student_services where college_id=$1 and student_id=$2 and residence='hostel'", [collegeId, studentId])).rows;
      if (!st) throw new FormError("Only students who stay in the hostel can log a hostel complaint.");
      if ((await tx.query<{ n: number }>("select count(*)::int n from hostel.complaints where college_id=$1 and student_id=$2 and status='open'", [collegeId, studentId])).rows[0].n >= MAX_OPEN) throw new FormError(`There are already ${MAX_OPEN} open complaints. Wait for the warden to resolve some first.`);
      await tx.query("insert into hostel.complaints(college_id, student_id, category, body, status) values ($1,$2,$3,$4,'open')", [collegeId, studentId, c.category, c.body]);
      await tx.query("insert into sis.student_events(college_id, student_id, kind, note) values ($1,$2,'hostel_complaint_filed',$3)", [collegeId, studentId, `Hostel ${c.category} complaint (${[st.block ? `Block ${st.block}` : null, st.room ? `Room ${st.room}` : null].filter(Boolean).join(", ") || "Hostel"}): ${c.body.slice(0, 140)}`]);
    });
    revalidatePath("/org/campus/hostel", "layout"); revalidatePath("/me", "layout"); revalidatePath(`/org/campus/students/${studentId}`);
    return { ok: "Sent to the hostel warden. You will see its status here." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}
