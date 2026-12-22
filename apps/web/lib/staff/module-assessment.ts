import { randomUUID } from "node:crypto";
import { z } from "zod";
import { STAFF_LLM_TASK, retryOnce } from "./llm-task";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { completeJsonDetailed } from "@/lib/ai/groq";
import { shuffleOptions, shuffled } from "./diagnostic";
import { verifiedOnly } from "./questions";
import { loadModule, loadUnitForStaff, type UnitModule, type UnitRef } from "./modules";
import { DEFAULT_PASS_PERCENT, attemptsLeft, hasPassed, isUnlocked, percentOf } from "./assess-rules";
import { audienceOf, styleGuide } from "./discipline";

type Service = SupabaseClient<Database>;

export interface StoredQuestion { id: string; stem: string; options: { key: string; text: string }[]; correctKey: string; explanation: string; difficulty: number }
export type PublicQuestion = Omit<StoredQuestion, "correctKey" | "explanation">;
export interface ReviewItem { id: string; stem: string; options: { key: string; text: string }[]; yourKey: string | null; correctKey: string; explanation: string; right: boolean }
export interface AttemptResult { attemptNo: number; correct: number; total: number; percentage: number; passMark: number; passed: boolean; review: ReviewItem[]; attemptsLeft: number | null; nextUnitId: string | null }

export const AssessmentWire = z.object({
  questions: z.array(z.object({ stem: z.string().min(10), options: z.array(z.object({ key: z.string().min(1), text: z.string().min(1) })).min(3).max(5), correct_key: z.string().min(1), explanation: z.string().min(5), difficulty: z.number().int().min(1).max(3) })).min(6),
});

export const ASSESSMENT_SIZE = 10;

export const ASSESSMENT_SYSTEM =
  "You write the end-of-module check for a COLLEGE TEACHER who has just studied a self-study module. Test understanding of the module's concepts, the difference between older textbook teaching and current practice, and how to teach the idea, not memorised wording. " +
  "Each question has one clearly correct option and plausible wrong options from real misconceptions, and a one or two sentence explanation of why the right answer is right. No trick wording. Return JSON only.";

export function assessmentPrompt(u: UnitRef, m: UnitModule): string {
  return [
    `Subject: ${u.courseTitle}${u.branch ? ` (${u.branch})` : ""}`,
    `The teacher teaches ${audienceOf(u.program)}.`,
    styleGuide(u.branch),
    `Module: ${m.title} (Unit ${u.unitNo}: ${u.unitTitle})`,
    `Concepts covered:\n${m.simplified.map((s) => `- ${s.heading}: ${s.body}`).join("\n")}`,
    `Older versus today:\n${m.textbookVsToday.map((r) => `- ${r.older} / ${r.today}`).join("\n")}`,
    `Teaching ideas:\n${m.teachItThisWay.map((t) => `- ${t.idea}`).join("\n")}`,
    `Write ${ASSESSMENT_SIZE + 2} multiple-choice questions, mixed difficulty (1 easy, 2 medium, 3 hard), 4 options each keyed A-D, each with an "explanation".`,
    `Respond as {"questions":[{"stem":"...","options":[{"key":"A","text":"..."}],"correct_key":"A","explanation":"...","difficulty":2}]}`,
  ].join("\n");
}

export async function loadSettings(service: Service, institutionId: string): Promise<{ passPercent: number; maxAttempts: number | null }> {
  const { data } = await untyped(service).from("staff_settings").select("pass_percent, max_attempts").eq("institution_id", institutionId).maybeSingle();
  const r = data as { pass_percent: number; max_attempts: number | null } | null;
  return { passPercent: r?.pass_percent ?? DEFAULT_PASS_PERCENT, maxAttempts: r?.max_attempts ?? null };
}

/** The unit ids of a course in syllabus order. */
export async function orderedUnitIds(service: Service, courseId: string): Promise<string[]> {
  const { data } = await untyped(service).from("course_units").select("id").eq("course_id", courseId).order("unit_no");
  return ((data ?? []) as { id: string }[]).map((u) => u.id);
}

/** The modules this person has passed: a passed attempt, or a progress row from before assessments existed. */
export async function loadPassedUnits(service: Service, membershipId: string, courseId: string): Promise<Set<string>> {
  const db = untyped(service);
  const [{ data: att }, { data: prog }] = await Promise.all([
    db.from("staff_module_attempts").select("unit_id").eq("membership_id", membershipId).eq("course_id", courseId).eq("passed", true),
    db.from("staff_unit_module_progress").select("unit_id").eq("membership_id", membershipId),
  ]);
  return new Set([...((att ?? []) as { unit_id: string }[]), ...((prog ?? []) as { unit_id: string }[])].map((r) => r.unit_id));
}

async function loadAssessment(service: Service, unitId: string): Promise<{ id: string; questions: StoredQuestion[] } | null> {
  const { data } = await untyped(service).from("staff_module_assessments").select("id, questions").eq("unit_id", unitId).maybeSingle();
  const r = data as { id: string; questions: StoredQuestion[] } | null;
  return r && Array.isArray(r.questions) ? r : null;
}

async function generateAssessment(service: Service, u: UnitRef, m: UnitModule): Promise<{ id: string; questions: StoredQuestion[] } | null> {
  const wire = (await retryOnce(() => completeJsonDetailed(assessmentPrompt(u, m), ASSESSMENT_SYSTEM, AssessmentWire, { task: STAFF_LLM_TASK, maxTokens: 8000 }))).value;
  const checked = await verifiedOnly(wire.questions.map((q) => ({ ...q, stem: q.stem })));
  const questions: StoredQuestion[] = checked.flatMap((q) => {
    const sh = shuffleOptions(q.options, q.correct_key);
    return sh ? [{ id: randomUUID(), stem: q.stem.trim(), options: sh.options, correctKey: sh.correctKey, explanation: q.explanation.trim(), difficulty: q.difficulty }] : [];
  });
  if (questions.length < 6) return null;
  const { error } = await untyped(service).from("staff_module_assessments").upsert({ unit_id: u.unitId, course_id: u.courseId, questions, model: "groq" }, { onConflict: "unit_id", ignoreDuplicates: true });
  if (error) throw error;
  return loadAssessment(service, u.unitId);
}

export type Failure = { ok: false; status: number; error: string };
const fail = (status: number, error: string): Failure => ({ ok: false, status, error });

export const toPublic = (q: StoredQuestion): PublicQuestion => ({ id: q.id, stem: q.stem, options: q.options, difficulty: q.difficulty });

/**
 * Opens (or resumes) an attempt. Every rule is enforced here: the module must belong to one of the caller's assigned subjects, the module before it
 * must be passed, the module must exist, and the college's attempt cap must not be used up. The browser is never trusted with any of it.
 */
export async function startAttempt(service: Service, ctx: OrgContext, unitId: string): Promise<{ ok: true; attemptId: string; attemptNo: number; passMark: number; questions: PublicQuestion[] } | Failure> {
  const unit = await loadUnitForStaff(service, ctx.membershipId, unitId);
  if (!unit) return fail(404, "That unit isn't in one of your assigned subjects.");
  const [order, passed, settings] = await Promise.all([orderedUnitIds(service, unit.courseId), loadPassedUnits(service, ctx.membershipId, unit.courseId), loadSettings(service, ctx.institutionId)]);
  if (!isUnlocked(order, passed, unitId)) return fail(409, "Pass the module before this one first. Modules open in order.");
  const mod = await loadModule(service, unitId);
  if (!mod) return fail(409, "Open and read the module before taking its assessment.");

  const db = untyped(service);
  const assessment = (await loadAssessment(service, unitId)) ?? (await generateAssessment(service, unit, mod));
  if (!assessment) return fail(503, "We couldn't prepare this assessment just now. Try again in a moment.");
  const byId = new Map(assessment.questions.map((q) => [q.id, q]));

  const { data: open } = await db.from("staff_module_attempts").select("id, attempt_no, question_ids").eq("membership_id", ctx.membershipId).eq("unit_id", unitId).eq("status", "in_progress").maybeSingle();
  const o = open as { id: string; attempt_no: number; question_ids: string[] } | null;
  if (o) return { ok: true, attemptId: o.id, attemptNo: o.attempt_no, passMark: settings.passPercent, questions: o.question_ids.flatMap((id) => (byId.get(id) ? [toPublic(byId.get(id)!)] : [])) };

  const { count } = await db.from("staff_module_attempts").select("id", { count: "exact", head: true }).eq("membership_id", ctx.membershipId).eq("unit_id", unitId).eq("status", "submitted");
  const used = count ?? 0;
  if (attemptsLeft(settings.maxAttempts, used) === 0) return fail(409, "You have used all the attempts your college allows for this module. Ask your administrator.");

  const picked = shuffled(assessment.questions).slice(0, ASSESSMENT_SIZE);
  const { data: created, error } = await db.from("staff_module_attempts").insert({ institution_id: ctx.institutionId, membership_id: ctx.membershipId, unit_id: unitId, course_id: unit.courseId, assessment_id: assessment.id, question_ids: picked.map((q) => q.id), attempt_no: used + 1 }).select("id, attempt_no").single();
  if (error?.code === "23505") {
    const { data: again } = await db.from("staff_module_attempts").select("id, attempt_no").eq("membership_id", ctx.membershipId).eq("unit_id", unitId).eq("status", "in_progress").maybeSingle();
    const a = again as { id: string; attempt_no: number } | null;
    if (a) return { ok: true, attemptId: a.id, attemptNo: a.attempt_no, passMark: settings.passPercent, questions: picked.map(toPublic) };
  }
  if (error) throw error;
  const c = created as { id: string; attempt_no: number };
  return { ok: true, attemptId: c.id, attemptNo: c.attempt_no, passMark: settings.passPercent, questions: picked.map(toPublic) };
}

/** Grades an attempt on the server, once. A pass is recorded as module progress, which is what opens the next module. */
export async function submitAttempt(service: Service, ctx: OrgContext, attemptId: string, answers: Record<string, string>): Promise<{ ok: true; result: AttemptResult } | Failure> {
  const db = untyped(service);
  const { data: row } = await db.from("staff_module_attempts").select("id, membership_id, unit_id, course_id, assessment_id, question_ids, attempt_no, status").eq("id", attemptId).maybeSingle();
  const a = row as { id: string; membership_id: string; unit_id: string; course_id: string; assessment_id: string; question_ids: string[]; attempt_no: number; status: string } | null;
  if (!a || a.membership_id !== ctx.membershipId) return fail(404, "Not found.");
  if (a.status !== "in_progress") return fail(409, "This attempt was already submitted.");

  const { data: asm } = await db.from("staff_module_assessments").select("questions").eq("id", a.assessment_id).maybeSingle();
  const all = ((asm as { questions: StoredQuestion[] } | null)?.questions ?? []);
  const byId = new Map(all.map((q) => [q.id, q]));
  const asked = a.question_ids.flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []));
  const settings = await loadSettings(service, ctx.institutionId);
  const review: ReviewItem[] = asked.map((q) => ({ id: q.id, stem: q.stem, options: q.options, yourKey: answers[q.id] ?? null, correctKey: q.correctKey, explanation: q.explanation, right: answers[q.id] === q.correctKey }));
  const correct = review.filter((r) => r.right).length;
  const percentage = percentOf(correct, asked.length);
  const passed = hasPassed(percentage, settings.passPercent);

  const { data: done, error } = await db.from("staff_module_attempts").update({ status: "submitted", answers, correct, total: asked.length, percentage, pass_percent: settings.passPercent, passed, submitted_at: new Date().toISOString() }).eq("id", a.id).eq("status", "in_progress").select("id");
  if (error) throw error;
  if (!done || done.length === 0) return fail(409, "This attempt was already submitted.");
  if (passed) await db.from("staff_unit_module_progress").upsert({ membership_id: ctx.membershipId, unit_id: a.unit_id }, { onConflict: "membership_id,unit_id", ignoreDuplicates: true });

  const order = await orderedUnitIds(service, a.course_id);
  const passedSet = await loadPassedUnits(service, ctx.membershipId, a.course_id);
  const i = order.indexOf(a.unit_id);
  return { ok: true, result: { attemptNo: a.attempt_no, correct, total: asked.length, percentage, passMark: settings.passPercent, passed, review, attemptsLeft: attemptsLeft(settings.maxAttempts, a.attempt_no), nextUnitId: passed && i >= 0 && i < order.length - 1 && passedSet.has(a.unit_id) ? order[i + 1] : null } };
}

/** The person's earlier attempts at a module, newest first, for the module page. */
export async function loadAttemptHistory(service: Service, membershipId: string, unitId: string) {
  const { data } = await untyped(service).from("staff_module_attempts").select("attempt_no, percentage, passed, submitted_at").eq("membership_id", membershipId).eq("unit_id", unitId).eq("status", "submitted").order("attempt_no", { ascending: false }).limit(10);
  return ((data ?? []) as { attempt_no: number; percentage: number | string; passed: boolean; submitted_at: string }[]).map((r) => ({ attemptNo: r.attempt_no, percentage: Number(r.percentage), passed: r.passed, submittedAt: r.submitted_at }));
}
