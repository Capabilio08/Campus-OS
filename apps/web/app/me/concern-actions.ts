"use server";

import { revalidatePath } from "next/cache";
import { fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";
import { tryPerson } from "@/lib/campus/api-person";
import { checkConcern, newCaseNo, parseCaseNo } from "@/lib/campus/concern";

const MAX_OPEN = 10;

/**
 * A student or staff member raises a concern with a committee. If they ask to stay anonymous, nothing that identifies them is stored,
 * and the case number is the only way back to it.
 */
export async function fileConcernAction(_: FormState, f: FormData): Promise<FormState & { caseNo?: string }> {
  try {
    const me = await tryPerson();
    if (!me) throw new FormError("Sign in to raise a concern.");
    const c = checkConcern(String(f.get("category") ?? ""), String(f.get("subject") ?? ""), String(f.get("details") ?? ""));
    if (!c.ok) throw new FormError(c.error);
    const anon = f.get("anonymous") === "on";
    const caseNo = await campusTx(async (tx) => {
      if (!anon) {
        const open = (await tx.query<{ n: number }>("select count(*)::int n from campus_ops.complaints where college_id=$1 and status in ('open','under_review','action_taken') and (student_id=$2 or reporter_name=$3 and source='staff')", [me.collegeId, me.studentId, me.name])).rows[0].n;
        if (open >= MAX_OPEN) throw new FormError(`You already have ${MAX_OPEN} open cases. Wait for the committee to act on them first.`);
      }
      const [com] = (await tx.query<{ id: string }>("select id from campus_ops.committees where college_id=$1 and kind=$2 and active order by created_at limit 1", [me.collegeId, c.committee])).rows;
      for (let attempt = 0; attempt < 5; attempt++) {
        const no = newCaseNo();
        const r = await tx.query(
          `insert into campus_ops.complaints(college_id, committee_id, category, subject, details, is_anonymous, student_id, reporter_name, status, case_no, source)
           values ($1,$2,$3,$4,$5,$6,$7,$8,'open',$9,$10) on conflict do nothing`,
          [me.collegeId, com?.id ?? null, c.category, c.subject, c.details, anon, anon || me.kind !== "student" ? null : me.studentId, anon ? null : me.name, no, me.kind === "student" ? "student" : "staff"]);
        if (r.rowCount) return no;
      }
      throw new FormError("The case could not be saved. Please try again.");
    });
    revalidatePath("/org/campus/committees", "layout");
    return { ok: anon ? "Your report was sent without your name." : "Your concern was sent to the committee.", caseNo };
  } catch (e) { return fail(e); }
}

/** Anyone with a case number can see where it stands: its type, its status and the committee's note. Never the details or who raised it. */
export async function trackConcernAction(_: FormState, f: FormData): Promise<FormState & { found?: { status: string; category: string; note: string | null; filed: string } }> {
  try {
    const me = await tryPerson();
    if (!me) throw new FormError("Sign in to check a case.");
    const no = parseCaseNo(String(f.get("caseNo") ?? ""));
    if (!no) throw new FormError("A case number looks like CC-26-ABC234.");
    const [r] = await campusQueryParams<{ status: string; category: string; note: string | null; filed: string }>("select status, category, resolution_note note, to_char(created_at,'DD Mon YYYY') filed from campus_ops.complaints where college_id=$1 and case_no=$2", [me.collegeId, no]);
    if (!r) throw new FormError("No case has that number.");
    return { ok: "Found.", found: r };
  } catch (e) { return fail(e); }
}
