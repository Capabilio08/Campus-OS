import { NextResponse } from "next/server";
import { z } from "zod";
import { staffRoute } from "@/lib/staff/route";
import { loadAssignment } from "@/lib/staff/assignments";
import { untyped } from "@/lib/org/db";
import { notify } from "@/lib/notifications/notify";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), assignmentId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("clarify"), assignmentId: z.string().uuid(), note: z.string().trim().min(5, "Say what is unclear, in a sentence.").max(500) }).strict(),
]);

/** A faculty member accepts an assigned subject (which opens its subject check) or asks the HOD to clarify it. Both are on the caller's own assignment only. */
export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    const a = await loadAssignment(service, body.assignmentId);
    if (!a || a.membership_id !== ctx.membershipId || a.status !== "active") return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    const db = untyped(service);
    const now = new Date().toISOString();

    if (body.action === "confirm") {
      const { data, error } = await db.from("teaching_assignments").update({ confirmed_at: now, clarification_note: null, clarification_at: null }).eq("id", a.id).is("confirmed_at", null).select("id");
      if (error) throw error;
      // confirming twice is not an error: the first time stays on record
      return data && data.length > 0 ? {} : { already: true };
    }

    const { error } = await db.from("teaching_assignments").update({ clarification_note: body.note, clarification_at: now }).eq("id", a.id);
    if (error) throw error;
    // tell whoever assigned it, and the Heads of Department of the branch
    const { data: row } = await db.from("teaching_assignments").select("assigned_by_membership_id").eq("id", a.id).maybeSingle();
    const by = (row as { assigned_by_membership_id: string | null } | null)?.assigned_by_membership_id;
    if (by) {
      const { data: who } = await db.from("institution_memberships").select("user_id").eq("id", by).maybeSingle();
      const uid = (who as { user_id: string } | null)?.user_id;
      if (uid) await notify(service, { userIds: [uid], type: "subject_clarification", title: "A faculty member asked about an assigned subject", body: body.note.slice(0, 160), href: "/staff/assign", actorId: ctx.userId, institutionId: ctx.institutionId, dedupeKey: `clarify:${a.id}:${now.slice(0, 13)}` });
    }
    return {};
  });
}
