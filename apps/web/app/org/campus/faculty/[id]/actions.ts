"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { addPublication, ProfileError, PROFILE_FIELDS, PUBLICATION_FIELDS, removePublication, saveAcademicProfile, type Tx } from "@/lib/campus/staff-profile";

/** The staff member must belong to the principal's college; their sign-in id is read from the record, never taken from the form. */
async function run(staffId: string, work: (tx: Tx, c: { collegeId: string; userId: string }) => Promise<string>): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const ok = await campusTx(async (tx) => {
      const s = (await tx.query<{ user_id: string }>("select user_id from hr.staff where id=$1 and college_id=$2", [z.string().uuid().parse(staffId), collegeId])).rows[0];
      if (!s) throw new FormError("Staff member not found.");
      return work(tx as unknown as Tx, { collegeId, userId: s.user_id });
    });
    revalidatePath("/org/campus", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof ProfileError ? new FormError(e.message) : e);
  }
}
const pick = (f: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, String(f.get(k) ?? "")]));
const staff = (f: FormData) => String(f.get("staffId") ?? "");

export async function saveAcademicProfileAction(_: FormState, f: FormData) { return run(staff(f), async (tx, c) => { await saveAcademicProfile(tx, c.collegeId, c.userId, pick(f, PROFILE_FIELDS)); return "Profile saved."; }); }
export async function addPublicationAction(_: FormState, f: FormData) { return run(staff(f), async (tx, c) => { await addPublication(tx, c.collegeId, c.userId, pick(f, PUBLICATION_FIELDS)); return "Added."; }); }
export async function removePublicationAction(_: FormState, f: FormData) { return run(staff(f), async (tx, c) => { await removePublication(tx, c.collegeId, c.userId, String(f.get("pubId") ?? "")); return "Removed."; }); }
