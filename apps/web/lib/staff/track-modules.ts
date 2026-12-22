import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { completeJsonDetailed } from "@/lib/ai/groq";
import { STAFF_LLM_TASK, retryOnce } from "./llm-task";
import { MODULE_MAX_TOKENS, MODULE_SYSTEM, ModuleSchema, ModuleWire, type UnitModule, type UnitRef } from "./modules";
import { ASSESSMENT_SIZE, ASSESSMENT_SYSTEM, AssessmentWire, assessmentPrompt, loadSettings, toPublic, type AttemptResult, type Failure, type PublicQuestion, type StoredQuestion } from "./module-assessment";
import { attemptsLeft, hasPassed, isUnlocked, percentOf } from "./assess-rules";
import { shuffleOptions, shuffled } from "./diagnostic";
import { verifiedOnly } from "./questions";
import { findModule, type Track, type TrackModule } from "./tracks";
import { VISUAL_RULES } from "./kit";
import { styleGuide } from "./discipline";

type Service = SupabaseClient<Database>;
const fail = (status: number, error: string): Failure => ({ ok: false, status, error });

/** Pure. A track module is branch learning beyond any syllabus: current practice, something to build, and how to bring it to students. */
export function trackPrompt(track: Track, module: TrackModule, branch: string | null): string {
  return [
    `Branch: ${branch ?? "engineering"}`,
    `Learning track: ${track.title}. ${track.why}`,
    `Module: ${module.title}`,
    `Skills the teacher should have afterwards: ${module.skills.join(", ")}`,
    "This is NOT a syllabus unit. Teach current professional practice to a teacher with an advanced degree who wants to stay ahead of their field.",
    styleGuide(branch),
    "",
    "Return one JSON object with:",
    `- "title": the module title.`,
    `- "whyItMatters": 2-3 sentences: why industry cares now and why the teacher should.`,
    `- "simplified": 3-5 {heading, body}: the core ideas in plain words, each 3-6 sentences, with a concrete example.`,
    `- "textbookVsToday": 3-4 {older, today}: what a typical syllabus teaches against what professionals do.`,
    `- "newInTheField": 2-4 {item, detail}: where this is heading. Do not invent products, versions or numbers.`,
    `- "teachItThisWay": 3 {idea, how}: how to bring this into class and into student projects.`,
    `- "tryIt": {task, steps}: a small thing the teacher BUILDS in two to three hours, with 3-6 steps.`,
    `- "checkYourself": 4 {q, a}.`,
    `- "confirmBeforeTeaching": up to 4 claims likely to have changed that they should verify.`,
    `- "reading": up to 3 references you are certain exist.`,
    VISUAL_RULES.replace('"lesson" section and a "slides" entry', '"simplified" section and a "teachItThisWay" idea'),
  ].join("\n");
}

const asUnit = (track: Track, module: TrackModule, branch: string | null): UnitRef => ({ unitId: module.key, unitNo: 1, unitTitle: module.title, courseId: track.key, courseTitle: track.title, topics: module.skills, branch, program: null });

export async function loadTrackModule(service: Service, moduleKey: string): Promise<UnitModule | null> {
  const { data } = await untyped(service).from("staff_track_modules").select("content").eq("module_key", moduleKey).maybeSingle();
  const parsed = ModuleSchema.safeParse((data as { content: unknown } | null)?.content);
  return parsed.success ? parsed.data : null;
}

export async function generateTrackModule(service: Service, track: Track, module: TrackModule, branch: string | null): Promise<void> {
  const out = await retryOnce(() => completeJsonDetailed(trackPrompt(track, module, branch), MODULE_SYSTEM, ModuleWire, { task: STAFF_LLM_TASK, maxTokens: MODULE_MAX_TOKENS }));
  const content = ModuleSchema.parse(out.value);
  const { error } = await untyped(service).from("staff_track_modules").upsert({ module_key: module.key, content, model: out.model.slice(0, 100) }, { onConflict: "module_key", ignoreDuplicates: true });
  if (error) throw error;
}

export async function loadPassedTrackModules(service: Service, membershipId: string): Promise<Set<string>> {
  const { data } = await untyped(service).from("staff_track_attempts").select("module_key").eq("membership_id", membershipId).eq("passed", true);
  return new Set(((data ?? []) as { module_key: string }[]).map((r) => r.module_key));
}

/** Pure. Whether a module of a track is open: the first always, each later one once the one before is passed. */
export const isTrackModuleOpen = (track: Track, passed: ReadonlySet<string>, moduleKey: string): boolean => isUnlocked(track.modules.map((m) => m.key), passed, moduleKey);

async function loadQuestions(service: Service, moduleKey: string): Promise<StoredQuestion[] | null> {
  const { data } = await untyped(service).from("staff_track_assessments").select("questions").eq("module_key", moduleKey).maybeSingle();
  const q = (data as { questions: StoredQuestion[] } | null)?.questions;
  return Array.isArray(q) ? q : null;
}

async function generateQuestions(service: Service, track: Track, module: TrackModule, branch: string | null, content: UnitModule): Promise<StoredQuestion[] | null> {
  const out = await retryOnce(() => completeJsonDetailed(assessmentPrompt(asUnit(track, module, branch), content), ASSESSMENT_SYSTEM, AssessmentWire, { task: STAFF_LLM_TASK, maxTokens: 8000 }));
  const checked = await verifiedOnly(out.value.questions);
  const questions: StoredQuestion[] = checked.flatMap((q) => {
    const sh = shuffleOptions(q.options, q.correct_key);
    return sh ? [{ id: randomUUID(), stem: q.stem.trim(), options: sh.options, correctKey: sh.correctKey, explanation: q.explanation.trim(), difficulty: q.difficulty }] : [];
  });
  if (questions.length < 6) return null;
  const { error } = await untyped(service).from("staff_track_assessments").upsert({ module_key: module.key, questions }, { onConflict: "module_key", ignoreDuplicates: true });
  if (error) throw error;
  return loadQuestions(service, module.key);
}

export async function startTrackAttempt(service: Service, ctx: OrgContext, moduleKey: string): Promise<{ ok: true; attemptId: string; attemptNo: number; passMark: number; questions: PublicQuestion[] } | Failure> {
  const found = findModule(ctx.branch, moduleKey);
  if (!found) return fail(404, "That module isn't part of your branch's tracks.");
  const [passed, settings] = await Promise.all([loadPassedTrackModules(service, ctx.membershipId), loadSettings(service, ctx.institutionId)]);
  if (!isTrackModuleOpen(found.track, passed, moduleKey)) return fail(409, "Pass the module before this one first. Modules open in order.");
  const content = await loadTrackModule(service, moduleKey);
  if (!content) return fail(409, "Open and read the module before taking its assessment.");
  const all = (await loadQuestions(service, moduleKey)) ?? (await generateQuestions(service, found.track, found.module, ctx.branch, content));
  if (!all) return fail(503, "We couldn't prepare this assessment just now. Try again in a moment.");
  const byId = new Map(all.map((q) => [q.id, q]));
  const db = untyped(service);
  const openAttempt = async () => (await db.from("staff_track_attempts").select("id, attempt_no, question_ids").eq("membership_id", ctx.membershipId).eq("module_key", moduleKey).eq("status", "in_progress").maybeSingle()).data as { id: string; attempt_no: number; question_ids: string[] } | null;
  const resume = (o: { id: string; attempt_no: number; question_ids: string[] }) => ({ ok: true as const, attemptId: o.id, attemptNo: o.attempt_no, passMark: settings.passPercent, questions: o.question_ids.flatMap((id) => (byId.get(id) ? [toPublic(byId.get(id)!)] : [])) });
  const open = await openAttempt();
  if (open) return resume(open);
  const { count } = await db.from("staff_track_attempts").select("id", { count: "exact", head: true }).eq("membership_id", ctx.membershipId).eq("module_key", moduleKey).eq("status", "submitted");
  const used = count ?? 0;
  if (attemptsLeft(settings.maxAttempts, used) === 0) return fail(409, "You have used all the attempts your college allows for this module.");
  const picked = shuffled(all).slice(0, ASSESSMENT_SIZE);
  const { data, error } = await db.from("staff_track_attempts").insert({ institution_id: ctx.institutionId, membership_id: ctx.membershipId, module_key: moduleKey, question_ids: picked.map((q) => q.id), attempt_no: used + 1 }).select("id, attempt_no").single();
  if (error?.code === "23505") {
    const again = await openAttempt();
    if (again) return resume(again);
  }
  if (error) throw error;
  const c = data as { id: string; attempt_no: number };
  return { ok: true, attemptId: c.id, attemptNo: c.attempt_no, passMark: settings.passPercent, questions: picked.map(toPublic) };
}

export async function submitTrackAttempt(service: Service, ctx: OrgContext, attemptId: string, answers: Record<string, string>): Promise<{ ok: true; result: AttemptResult } | Failure> {
  const db = untyped(service);
  const { data } = await db.from("staff_track_attempts").select("id, membership_id, module_key, question_ids, attempt_no, status").eq("id", attemptId).maybeSingle();
  const a = data as { id: string; membership_id: string; module_key: string; question_ids: string[]; attempt_no: number; status: string } | null;
  if (!a || a.membership_id !== ctx.membershipId) return fail(404, "Not found.");
  if (a.status !== "in_progress") return fail(409, "This attempt was already submitted.");
  const byId = new Map(((await loadQuestions(service, a.module_key)) ?? []).map((q) => [q.id, q]));
  const asked = a.question_ids.flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []));
  const settings = await loadSettings(service, ctx.institutionId);
  const review = asked.map((q) => ({ id: q.id, stem: q.stem, options: q.options, yourKey: answers[q.id] ?? null, correctKey: q.correctKey, explanation: q.explanation, right: answers[q.id] === q.correctKey }));
  const correct = review.filter((r) => r.right).length;
  const percentage = percentOf(correct, asked.length);
  const passed = hasPassed(percentage, settings.passPercent);
  const { data: done, error } = await db.from("staff_track_attempts").update({ status: "submitted", answers, correct, total: asked.length, percentage, pass_percent: settings.passPercent, passed, submitted_at: new Date().toISOString() }).eq("id", a.id).eq("status", "in_progress").select("id");
  if (error) throw error;
  if (!done || done.length === 0) return fail(409, "This attempt was already submitted.");
  const found = findModule(ctx.branch, a.module_key);
  const next = passed && found ? found.track.modules[found.index + 1]?.key ?? null : null;
  return { ok: true, result: { attemptNo: a.attempt_no, correct, total: asked.length, percentage, passMark: settings.passPercent, passed, review, attemptsLeft: attemptsLeft(settings.maxAttempts, a.attempt_no), nextUnitId: next } };
}
