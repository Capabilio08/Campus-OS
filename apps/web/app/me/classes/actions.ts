"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusTx } from "@/lib/campus/db";
import { fail, FormError, type FormState } from "@/lib/campus/auth";
import { currentPerson } from "@/lib/campus/person";
import { submitProject, TeachError, type Tx } from "@/lib/campus/teach";

/** A student hands in work for a project of their own class. */
export async function submitProjectAction(_: FormState, f: FormData): Promise<FormState> {
  try {
    const me = await currentPerson();
    if (me.kind !== "student" || !me.studentId) throw new FormError("Only students hand in project work.");
    await campusTx((tx) => submitProject(tx as unknown as Tx, { collegeId: me.collegeId, studentId: me.studentId!, authId: me.userId, name: me.name }, { projectId: String(f.get("projectId") ?? ""), link: String(f.get("link") ?? ""), note: String(f.get("note") ?? "") }));
    revalidatePath("/me", "layout"); revalidatePath("/org/campus", "layout");
    return { ok: "Handed in. Your teacher has been told." };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof TeachError ? new FormError(e.message) : e);
  }
}
