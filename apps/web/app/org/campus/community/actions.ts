"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { createGroup, SocialError, type Me, type Tx } from "@/lib/campus/social";

const uuid = z.string().uuid("Choose from the list");

async function run(work: (tx: Tx, w: { collegeId: string; actorId: string }) => Promise<string>): Promise<FormState> {
  try {
    const w = await campusAdmin();
    const ok = await campusTx((tx) => work(tx as unknown as Tx, w));
    revalidatePath("/org/campus", "layout"); revalidatePath("/me", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof SocialError ? new FormError(e.message) : e);
  }
}

export async function dismissReportAction(_: FormState, f: FormData) {
  return run(async (tx, w) => { await tx.query("update social.reports set resolved_at=now() where id=$2 and college_id=$1", [w.collegeId, uuid.parse(f.get("reportId"))]); return "Report dismissed."; });
}

/** A group for a whole department or class: every active student there who has a login is added. */
export async function autoGroupAction(_: FormState, f: FormData) {
  return run(async (tx, w) => {
    const kind = z.enum(["department", "class"]).parse(f.get("kind"));
    const target = uuid.parse(f.get("target"));
    const t = (await tx.query<{ name: string }>(kind === "department" ? "select name from acad.departments where id=$2 and college_id=$1" : "select p.name || ' · Sem ' || s.semester || ' ' || s.name as name from acad.sections s join acad.programs p on p.id=s.program_id where s.id=$2 and s.college_id=$1", [w.collegeId, target])).rows[0];
    if (!t) throw new FormError("That department or class does not belong to this college.");
    const who = (await tx.query<{ id: string }>(
      kind === "department"
        ? "select distinct a.id from sis.students s join acad.programs p on p.id=s.program_id join auth.users a on lower(a.email)=lower(s.email) where s.college_id=$1 and s.status='active' and p.department_id=$2"
        : "select distinct a.id from acad.section_students x join sis.students s on s.id=x.student_id join auth.users a on lower(a.email)=lower(s.email) where x.college_id=$1 and x.section_id=$2 and s.status='active'", [w.collegeId, target])).rows.map((r) => r.id);
    const me: Me = { userId: w.actorId, collegeId: w.collegeId, name: "College office", kind: "staff", isAdmin: true };
    // the office's own id is a platform user id, which may differ from the sign-in id; it is only the group's creator
    await createGroup(tx, me, `${t.name}`.slice(0, 80), kind, null, who);
    return `Group created with ${who.length} students.`;
  });
}

export async function archiveGroupAction(_: FormState, f: FormData) {
  return run(async (tx, w) => { await tx.query("update social.groups set archived=true where id=$2 and college_id=$1", [w.collegeId, uuid.parse(f.get("groupId"))]); return "Group archived."; });
}
