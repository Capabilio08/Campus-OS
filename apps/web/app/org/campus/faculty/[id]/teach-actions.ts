"use server";

import { revalidatePath } from "next/cache";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { MarksError, reviewSheet, type Tx } from "@/lib/campus/marks";
import { log, type Tx as RolesTx } from "@/lib/campus/roles";

const field = (f: FormData, k: string) => String(f.get(k) ?? "");

/** The college office approves a submitted mark sheet, or returns it to the teacher with a note. Recorded in the audit log. */
export async function reviewMarksAction(_: FormState, f: FormData): Promise<FormState> {
  const approve = field(f, "do") === "approve";
  try {
    const admin = await campusAdmin();
    await campusTx(async (tx) => {
      await reviewSheet(tx as unknown as Tx, admin.collegeId, admin.actorId, field(f, "offeringId"), approve, field(f, "note"));
      await log(tx as unknown as RolesTx, admin, approve ? "marks.approve" : "marks.return", "staff", field(f, "staffId"), { offeringId: field(f, "offeringId") });
    });
    revalidatePath("/org/campus", "layout"); revalidatePath("/me", "layout");
    return { ok: approve ? "Approved. The marks are final." : "Returned to the teacher." };
  } catch (e) {
    return fail(e instanceof MarksError ? new FormError(e.message) : e);
  }
}
