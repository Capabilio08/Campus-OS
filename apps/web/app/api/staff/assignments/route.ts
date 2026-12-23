import { NextResponse } from "next/server";
import { z } from "zod";
import { staffRoute } from "@/lib/staff/route";
import { AssignSchema, branchInScope, canAssign } from "@/lib/staff/assignments";
import { untyped } from "@/lib/org/db";
import { notify } from "@/lib/notifications/notify";

/** A HOD (own branch) or admin gives a staff member a subject of the college's published curriculum. */
export async function POST(request: Request) {
  return staffRoute(request, AssignSchema, async ({ ctx, service }, body) => {
    if (!canAssign(ctx)) return NextResponse.json({ error: "Only a Head of Department can assign subjects." }, { status: 403 });
    const db = untyped(service);

    const { data: staff } = await db.from("institution_memberships").select("id, user_id, role, branch, status").eq("id", body.membershipId).eq("institution_id", ctx.institutionId).maybeSingle();
    const s = staff as { id: string; user_id: string; role: string; branch: string | null; status: string } | null;
    if (!s || s.status !== "active" || !["faculty", "hod"].includes(s.role)) return NextResponse.json({ error: "Pick an active faculty member of your college." }, { status: 404 });
    if (!branchInScope(ctx, s.branch)) return NextResponse.json({ error: "That staff member belongs to another department." }, { status: 403 });

    // every subject must be in this college's PUBLISHED curriculum and in the caller's branch scope: one bad id rejects the whole request
    const { data: courses } = await db.from("courses").select("id, title, import_id").in("id", body.courseIds);
    const found = (courses ?? []) as { id: string; title: string; import_id: string }[];
    const { data: imps } = await db.from("curriculum_imports").select("id, institution_id, branch, status").in("id", [...new Set(found.map((c) => c.import_id))]);
    const impById = new Map(((imps ?? []) as { id: string; institution_id: string; branch: string; status: string }[]).map((i) => [i.id, i]));
    for (const id of body.courseIds) {
      const c = found.find((x) => x.id === id);
      const i = c ? impById.get(c.import_id) : undefined;
      if (!c || !i || i.institution_id !== ctx.institutionId || i.status !== "PUBLISHED") return NextResponse.json({ error: "One of those subjects isn't in your college's published curriculum." }, { status: 404 });
      if (!branchInScope(ctx, i.branch)) return NextResponse.json({ error: `${c.title} belongs to another department.` }, { status: 403 });
    }

    const rows = body.courseIds.map((courseId) => ({
      institution_id: ctx.institutionId,
      membership_id: s.id,
      course_id: courseId,
      academic_year: body.academicYear,
      study_year: body.studyYear,
      section: body.section,
      assigned_by_membership_id: ctx.membershipId,
    }));
    // ignoreDuplicates: ticking a subject that is already assigned is not an error; only the new ones are created
    const { data: created, error } = await db.from("teaching_assignments").upsert(rows, { onConflict: "membership_id,course_id,academic_year,study_year,section", ignoreDuplicates: true }).select("course_id");
    if (error) throw error;
    const newIds = new Set(((created ?? []) as { course_id: string }[]).map((r) => r.course_id));
    if (newIds.size === 0) return NextResponse.json({ error: "Those subjects are already assigned to this person for that year and section." }, { status: 409 });

    const titles = found.filter((c) => newIds.has(c.id)).map((c) => c.title);
    await notify(service, {
      userIds: [s.user_id],
      type: "teaching_assigned",
      title: titles.length === 1 ? `New subject: ${titles[0]}` : `${titles.length} new subjects: ${titles.join(", ")}`,
      body: "Confirm each one and take its subject check.",
      href: "/staff",
      actorId: ctx.userId,
      institutionId: ctx.institutionId,
      dedupeKey: `assign:${s.id}:${[...newIds].sort().join(",")}:${body.academicYear}:${body.studyYear}:${body.section}`,
    });
    return { assigned: titles.length, skipped: body.courseIds.length - titles.length };
  });
}

const EndSchema = z.object({ assignmentId: z.string().uuid() }).strict();

/** Ends an assignment (kept as history, never deleted). */
export async function DELETE(request: Request) {
  return staffRoute(request, EndSchema, async ({ ctx, service }, body) => {
    if (!canAssign(ctx)) return NextResponse.json({ error: "Only a Head of Department can change assignments." }, { status: 403 });
    const { data } = await untyped(service).from("teaching_assignments").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", body.assignmentId).eq("institution_id", ctx.institutionId).eq("status", "active").select("id");
    if (!data || data.length === 0) return NextResponse.json({ error: "Assignment not found." }, { status: 404 });
    return {};
  });
}
