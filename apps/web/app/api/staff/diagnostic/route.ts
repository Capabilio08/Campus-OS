import { NextResponse } from "next/server";
import { z } from "zod";
import { modelRateLimit, staffRoute } from "@/lib/staff/route";
import { loadAssignment, loadCourseContent } from "@/lib/staff/assignments";
import { DIAGNOSTIC_LENGTH, gradeDiagnostic, pickQuestions } from "@/lib/staff/diagnostic";
import { ensureFreshLabQuestions, ensureFreshQuestions, loadQuestionsByIds } from "@/lib/staff/questions";
import { untyped } from "@/lib/org/db";
import { loadConfirmations } from "@/lib/staff/confirmation";
import { confirmationAllows } from "@/lib/staff/assess-rules";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), assignmentId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("submit"), diagnosticId: z.string().uuid(), answers: z.record(z.string().uuid(), z.string().max(4)) }).strict(),
]);

/** start: opens (or resumes) the subject check for one of the caller's own assignments. submit: grades it on the server. */
export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    const db = untyped(service);

    if (body.action === "start") {
      const a = await loadAssignment(service, body.assignmentId);
      if (!a || a.membership_id !== ctx.membershipId || a.status !== "active") return NextResponse.json({ error: "Subject not found." }, { status: 404 });

      const conf = await loadConfirmations(service, [a.id]);
      if (!confirmationAllows(conf.byId.get(a.id)?.confirmedAt ?? null, conf.available)) return NextResponse.json({ error: "Confirm this subject first. The subject check opens once you accept it." }, { status: 409 });

      const { data: open } = await db.from("staff_diagnostics").select("id").eq("assignment_id", a.id).eq("status", "in_progress").maybeSingle();
      if (open) return { diagnosticId: (open as { id: string }).id };

      const limited = await modelRateLimit(ctx.userId, "staff_check", 12);
      if (limited) return limited;

      const course = await loadCourseContent(service, a.course_id);
      // a lab has experiments instead of units; its check is a viva-style one across them
      const isLab = Boolean(course && course.units.length === 0 && course.experiments.length > 0);
      if (!course || (course.units.length === 0 && !isLab)) return NextResponse.json({ error: "This subject has no units or experiments in the uploaded curriculum yet." }, { status: 409 });

      const { data: seenRows } = await db.from("staff_seen_questions").select("question_id").eq("membership_id", ctx.membershipId);
      const seen = new Set(((seenRows ?? []) as { question_id: string }[]).map((r) => r.question_id));
      const bank = isLab ? await ensureFreshLabQuestions(service, course, seen, DIAGNOSTIC_LENGTH) : await ensureFreshQuestions(service, course, seen, DIAGNOSTIC_LENGTH);
      const picked = pickQuestions(bank, seen, DIAGNOSTIC_LENGTH);
      if (picked.length < 5) return NextResponse.json({ error: "We couldn't prepare enough new questions for this subject right now. Try again shortly." }, { status: 503 });

      const { data: created, error } = await db.from("staff_diagnostics").insert({ institution_id: ctx.institutionId, membership_id: ctx.membershipId, assignment_id: a.id, course_id: a.course_id, question_ids: picked.map((q) => q.id) }).select("id").single();
      if (error?.code === "23505") {
        const { data: again } = await db.from("staff_diagnostics").select("id").eq("assignment_id", a.id).eq("status", "in_progress").maybeSingle();
        return { diagnosticId: (again as { id: string } | null)?.id };
      }
      if (error) throw error;
      // seen from the moment they are shown: leaving and coming back never makes a question fresh again
      await db.from("staff_seen_questions").upsert(picked.map((q) => ({ membership_id: ctx.membershipId, question_id: q.id })), { onConflict: "membership_id,question_id", ignoreDuplicates: true });
      return { diagnosticId: (created as { id: string }).id };
    }

    const { data: row } = await db.from("staff_diagnostics").select("id, membership_id, status, question_ids").eq("id", body.diagnosticId).maybeSingle();
    const d = row as { id: string; membership_id: string; status: string; question_ids: string[] } | null;
    if (!d || d.membership_id !== ctx.membershipId) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (d.status !== "in_progress") return NextResponse.json({ error: "This check was already submitted." }, { status: 409 });

    const questions = await loadQuestionsByIds(service, d.question_ids);
    const result = gradeDiagnostic(questions, body.answers);
    const { data: done } = await db
      .from("staff_diagnostics")
      .update({ status: "submitted", answers: body.answers, score: result.score, level: result.level, unit_scores: result.unitScores, submitted_at: new Date().toISOString() })
      .eq("id", d.id)
      .eq("status", "in_progress")
      .select("id");
    if (!done || done.length === 0) return NextResponse.json({ error: "This check was already submitted." }, { status: 409 });
    return { score: result.score, level: result.level };
  });
}
