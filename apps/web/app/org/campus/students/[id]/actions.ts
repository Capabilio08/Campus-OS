"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { blindIndex, encryptPii, normalisePhone } from "@/lib/campus/pii";

type Tx = Parameters<Parameters<typeof campusTx>[0]>[0];
type Who = { collegeId: string; actorId: string; studentId: string };

/** The student must belong to the signed-in principal's college; every change is written to the timeline. */
async function run(form: FormData, work: (tx: Tx, who: Who, data: Record<string, string>) => Promise<string>): Promise<FormState> {
  try {
    const me = await campusAdmin();
    const data = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v).trim()]));
    const studentId = z.string().uuid().parse(data.studentId);
    const ok = await campusTx(async (tx) => {
      const own = await tx.query("select 1 from sis.students where id=$2 and college_id=$1 for update", [me.collegeId, studentId]);
      if (!own.rowCount) throw new FormError("Student not found.");
      return work(tx, { collegeId: me.collegeId, actorId: me.actorId, studentId }, data);
    });
    revalidatePath("/org/campus", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e);
  }
}

const log = (tx: Tx, w: Who, kind: string, note: string) => tx.query("insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,$3,$4,$5)", [w.collegeId, w.studentId, kind, w.actorId, note]);

export async function saveDetailsAction(_: FormState, form: FormData) {
  return run(form, async (tx, w, d) => {
    const v = z.object({
      fullName: z.string().min(1, "Enter the name").max(160), rollNo: z.string().max(30), email: z.string().email("Enter a valid email").or(z.literal("")),
      dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")), gender: z.enum(["female", "male", "other", ""]), mobile: z.string(),
    }).parse(d);
    const rollNo = v.rollNo.toUpperCase() || null;
    if (rollNo && (await tx.query("select 1 from sis.students where college_id=$1 and upper(roll_no)=$2 and id<>$3", [w.collegeId, rollNo, w.studentId])).rowCount) throw new FormError(`Roll number ${rollNo} belongs to another student.`);
    await tx.query("update sis.students set full_name=$2, roll_no=$3, email=$4, dob=$5, gender=$6 where id=$1", [w.studentId, v.fullName, rollNo, v.email.toLowerCase() || null, v.dob || null, v.gender || null]);
    if (v.mobile) {
      let phone: string;
      try { phone = normalisePhone(v.mobile); } catch (e) { throw new FormError((e as Error).message); }
      await tx.query("update sis.students set phone_enc=$2, phone_bidx=$3 where id=$1", [w.studentId, encryptPii(phone), blindIndex(phone)]);
    }
    await log(tx, w, "details", "Details updated");
    return "Details saved.";
  });
}

export async function setStatusAction(_: FormState, form: FormData) {
  return run(form, async (tx, w, d) => {
    const v = z.object({ status: z.enum(["active", "suspended", "withdrawn", "graduated"]), reason: z.string().min(3, "Give a short reason").max(300) }).parse(d);
    const r = await tx.query("update sis.students set status=$2 where id=$1 and status<>$2", [w.studentId, v.status]);
    if (!r.rowCount) throw new FormError("The student already has that status.");
    await log(tx, w, "status", `Marked ${v.status}: ${v.reason}`);
    return `Marked ${v.status}. It is recorded on the timeline.`;
  });
}

export async function addRemarkAction(_: FormState, form: FormData) {
  return run(form, async (tx, w, d) => {
    const v = z.object({ category: z.enum(["academic", "discipline", "physical", "achievement", "general", "hostel"]), sentiment: z.enum(["positive", "neutral", "concern"]), body: z.string().min(3, "Write the remark").max(1000) }).parse(d);
    await tx.query("insert into sis.student_remarks(college_id, student_id, author_id, author_role, category, sentiment, body, author_name) values ($1,$2,$3,'Principal',$4,$5,$6,(select full_name from platform.users where id=$3))", [w.collegeId, w.studentId, w.actorId, v.category, v.sentiment, v.body]);
    return "Remark added.";
  });
}
