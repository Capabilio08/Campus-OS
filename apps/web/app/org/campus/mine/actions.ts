"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusQueryParams } from "@/lib/campus/db";
import { fail, type FormState } from "@/lib/campus/auth";
import { requireViewer } from "@/lib/campus/viewer";
import { inScope, scopeParams } from "@/lib/campus/scope";

/** A remark from a HOD or teacher. Who they are and whether this student is theirs is worked out again here, never taken from the form. */
export async function myRemarkAction(_: FormState, form: FormData): Promise<FormState> {
  const { collegeId, viewer } = await requireViewer();
  if (!viewer.perms.has("students.remark")) return { error: "Your role cannot add remarks." };
  const v = z.object({ studentId: z.string().uuid(), sentiment: z.enum(["positive", "neutral", "concern"]), body: z.string().trim().min(3, "Write the remark").max(1000) }).safeParse(Object.fromEntries(form));
  if (!v.success) return { error: v.error.issues[0].message };
  try {
    const made = await campusQueryParams(
      `insert into sis.student_remarks(college_id, student_id, author_id, author_role, category, sentiment, body, author_name)
       select $1::uuid, s.id, $5::uuid, $6::text, $9::text, $7::text, $8::text, (select full_name from platform.users where id=$5::uuid) from sis.students s join acad.programs p on p.id=s.program_id where ${inScope(viewer)} and s.id=$4 returning id`,
      [...scopeParams(collegeId, viewer), v.data.studentId, viewer.userId, viewer.roleLabel, v.data.sentiment, v.data.body, viewer.remarkCategory]);
    if (!made.length) return { error: "This student is not one of yours." };
    revalidatePath(`/org/campus/mine/${v.data.studentId}`);
    return { ok: "Remark added." };
  } catch (e) {
    return fail(e);
  }
}
