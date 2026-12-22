import { z } from "zod";
import { STAFF_LLM_TASK, retryOnce } from "./llm-task";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";
import { completeJsonDetailed } from "@/lib/ai/groq";
import { loadMyAssignments } from "./assignments";
import { loadCourseMeta } from "./course-meta";
import { audienceOf, styleGuide } from "./discipline";
import { displayUnitTitle } from "./unit-title";
import { isUnlocked } from "./assess-rules";
import { OptionalVisual, containsVisual } from "./visual";
import { VISUAL_RULES } from "./kit";
import { loadLatestDiagnostics } from "./results";

type Service = SupabaseClient<Database>;

const moduleShape = <V extends z.ZodType>(visual: V) => z.object({
  title: z.string().min(5),
  whyItMatters: z.string().min(20),
  simplified: z.array(z.object({ heading: z.string().min(2), body: z.string().min(40), visual })).min(3).max(6),
  textbookVsToday: z.array(z.object({ older: z.string().min(8), today: z.string().min(8) })).min(2).max(6),
  newInTheField: z.array(z.object({ item: z.string().min(3), detail: z.string().min(20) })).min(2).max(6),
  teachItThisWay: z.array(z.object({ idea: z.string().min(5), how: z.string().min(20), visual })).min(2).max(5),
  tryIt: z.object({ task: z.string().min(15), steps: z.array(z.string().min(5)).min(2).max(8) }),
  checkYourself: z.array(z.object({ q: z.string().min(10), a: z.string().min(5) })).min(3).max(5),
  confirmBeforeTeaching: z.array(z.string().min(8)).max(5).default([]),
  reading: z.array(z.string().min(3)).max(4).default([]),
});
export const ModuleSchema = moduleShape(OptionalVisual);
/** What the model is asked to produce (see KitWire). Run it through ModuleSchema to drop any diagram that does not hold up. */
export const ModuleWire = moduleShape(z.unknown().optional());
export type UnitModule = z.infer<typeof ModuleSchema>;

export interface UnitRef { unitId: string; unitNo: number; unitTitle: string; courseId: string; courseTitle: string; topics: string[]; branch: string | null; program: string | null }

/** The unit, but only when the person has an ACTIVE assignment for its course (kits and modules follow the HOD's assignment). */
export async function loadUnitForStaff(service: Service, membershipId: string, unitId: string): Promise<UnitRef | null> {
  const db = untyped(service);
  const { data: u } = await db.from("course_units").select("id, unit_no, title, course_id").eq("id", unitId).maybeSingle();
  const unit = u as { id: string; unit_no: number; title: string; course_id: string } | null;
  if (!unit) return null;
  const { data: a } = await db.from("teaching_assignments").select("id").eq("membership_id", membershipId).eq("course_id", unit.course_id).eq("status", "active").order("id").limit(1);
  if (!a || a.length === 0) return null;
  const [meta, { data: topics }] = await Promise.all([loadCourseMeta(service, unit.course_id), db.from("unit_topics").select("text").eq("unit_id", unit.id).order("sort_order")]);
  const topicList = ((topics ?? []) as { text: string }[]).map((t) => t.text);
  return { unitId: unit.id, unitNo: unit.unit_no, unitTitle: displayUnitTitle(unit.title, topicList), courseId: unit.course_id, courseTitle: meta?.title ?? "Subject", topics: topicList, branch: meta?.branch ?? null, program: meta?.program ?? null };
}

export async function loadModule(service: Service, unitId: string): Promise<UnitModule | null> {
  const { data } = await untyped(service).from("staff_unit_modules").select("content").eq("unit_id", unitId).maybeSingle();
  const parsed = ModuleSchema.safeParse((data as { content: unknown } | null)?.content);
  return parsed.success ? parsed.data : null;
}

/** See KIT_MAX_TOKENS: a module with diagrams needs about 7,500 tokens. */
export const MODULE_MAX_TOKENS = 10_000;

export const MODULE_SYSTEM =
  "You write a self-study module for a COLLEGE TEACHER who already holds an advanced degree and teaches this unit to their students. " +
  "The module has two jobs: (1) simplify the unit's concepts so the teacher can explain them in plain words, and (2) bring the teacher up to date, because the prescribed textbooks are often years old. " +
  "Say clearly what older textbooks present and what current practice does instead. Prefer how the field works today over history. " +
  "You cannot browse: write only what you are confident is true, never invent papers, tools, version numbers or statistics, and list in confirmBeforeTeaching any claim about recent developments that the teacher should verify. " +
  "Do not re-teach the basics at textbook length; be direct, specific and respectful of the reader's expertise. Return JSON only.";

export function modulePrompt(u: UnitRef): string {
  return [
    `Subject: ${u.courseTitle}${u.branch ? ` (${u.branch}${u.program ? `, ${u.program}` : ""})` : ""}`,
    `Students: ${audienceOf(u.program)}`,
    styleGuide(u.branch),
    `Unit ${u.unitNo}: ${u.unitTitle}`,
    `Syllabus topics: ${u.topics.join("; ") || "(none listed, use the unit title)"}`,
    "",
    "Return one JSON object with:",
    `- "title": a specific module title, like "Neural networks: what the textbook leaves out".`,
    `- "whyItMatters": 2-3 sentences on why this unit matters for the students' careers and for the teacher.`,
    `- "simplified": 3-5 {heading, body}: the unit's core concepts in simple terms, each 3-5 sentences, with an everyday analogy where it helps.`,
    `- "textbookVsToday": 3-5 {older, today}: what an older textbook or syllabus presents, and what current practice does instead.`,
    `- "newInTheField": 3-5 {item, detail}: developments in this area that a 2020s graduate should know. Be specific but do not invent names or numbers.`,
    `- "teachItThisWay": 3 {idea, how}: classroom approaches, demos or analogies that make the hardest part of the unit land.`,
    `- "tryIt": {task, steps}: a hands-on task the teacher does in under an hour (a small notebook, derivation or experiment) with 3-6 steps.`,
    `- "checkYourself": 4 {q, a}: questions with short model answers that test depth, not recall.`,
    `- "confirmBeforeTeaching": up to 4 claims above about recent developments to verify before class.`,
    `- "reading": up to 3 references you are certain exist.`,
    VISUAL_RULES.replace('"lesson" section and a "slides" entry', '"simplified" section and a "teachItThisWay" idea'),
  ].join("\n");
}

export async function generateModule(service: Service, u: UnitRef): Promise<UnitModule> {
  const mod = ModuleSchema.parse((await retryOnce(() => completeJsonDetailed(modulePrompt(u), MODULE_SYSTEM, ModuleWire, { task: STAFF_LLM_TASK, maxTokens: MODULE_MAX_TOKENS }))).value);
  const { error } = await untyped(service).from("staff_unit_modules").upsert({ unit_id: u.unitId, course_id: u.courseId, content: mod, model: "groq" }, { onConflict: "unit_id", ignoreDuplicates: true });
  if (error) throw error;
  return (await loadModule(service, u.unitId)) ?? mod;
}

/** True when this module has at least one diagram (modules written before diagrams existed have none). */
export const moduleHasVisuals = (m: UnitModule): boolean => containsVisual(m);

/** Writes a fresh module over an existing one (used to add diagrams to a module written without them). */
export async function regenerateModule(service: Service, u: UnitRef): Promise<UnitModule> {
  const mod = ModuleSchema.parse((await retryOnce(() => completeJsonDetailed(modulePrompt(u), MODULE_SYSTEM, ModuleWire, { task: STAFF_LLM_TASK, maxTokens: MODULE_MAX_TOKENS }))).value);
  const { error } = await untyped(service).from("staff_unit_modules").update({ content: mod, model: "groq" }).eq("unit_id", u.unitId);
  if (error) throw error;
  return mod;
}

export interface PathUnit { unitId: string; unitNo: number; title: string; correct: number | null; total: number | null; hasModule: boolean; done: boolean; locked: boolean; weak: boolean }
export interface PathSubject { assignmentId: string; courseTitle: string; checked: boolean; level: string | null; score: number | null; units: PathUnit[] }

/** Pure. A unit the subject check found below 70 percent. */
export const isWeak = (correct: number | null, total: number | null): boolean => Boolean(total) && (correct ?? 0) / (total as number) < 0.7;

/**
 * The learning path in syllabus order: modules open one after another, so each unit says whether it is locked (the one before is not passed yet),
 * finished (passed), and whether the subject check found it weak.
 */
export async function loadPath(service: Service, membershipId: string): Promise<PathSubject[]> {
  const db = untyped(service);
  const [assignments, latest, { data: progress }, { data: passedAttempts }] = await Promise.all([
    loadMyAssignments(service, membershipId),
    loadLatestDiagnostics(service, membershipId),
    db.from("staff_unit_module_progress").select("unit_id").eq("membership_id", membershipId),
    db.from("staff_module_attempts").select("unit_id").eq("membership_id", membershipId).eq("passed", true),
  ]);
  const done = new Set([...((progress ?? []) as { unit_id: string }[]), ...((passedAttempts ?? []) as { unit_id: string }[])].map((p) => p.unit_id));
  const out: PathSubject[] = [];
  for (const a of assignments) {
    const d = latest.get(a.id)?.status === "submitted" ? latest.get(a.id) : undefined;
    const [{ data: units }, { data: mods }, { data: tps }] = await Promise.all([
      db.from("course_units").select("id, unit_no, title").eq("course_id", a.courseId).order("unit_no"),
      db.from("staff_unit_modules").select("unit_id").eq("course_id", a.courseId),
      db.from("unit_topics").select("unit_id, text, sort_order").eq("course_id", a.courseId).order("sort_order"),
    ]);
    const topicsByUnit = new Map<string, string[]>();
    for (const t of (tps ?? []) as { unit_id: string; text: string }[]) topicsByUnit.set(t.unit_id, [...(topicsByUnit.get(t.unit_id) ?? []), t.text]);
    const has = new Set(((mods ?? []) as { unit_id: string }[]).map((m) => m.unit_id));
    const rows = (units ?? []) as { id: string; unit_no: number; title: string }[];
    const order = rows.map((u) => u.id);
    const list: PathUnit[] = rows.map((u) => {
      const correct = d?.unitScores?.[u.id]?.correct ?? null;
      const total = d?.unitScores?.[u.id]?.total ?? null;
      return { unitId: u.id, unitNo: u.unit_no, title: displayUnitTitle(u.title, topicsByUnit.get(u.id) ?? []), correct, total, hasModule: has.has(u.id), done: done.has(u.id), locked: !isUnlocked(order, done, u.id), weak: isWeak(correct, total) };
    });
    out.push({ assignmentId: a.id, courseTitle: a.courseTitle, checked: Boolean(d), level: d?.level ?? null, score: d?.score ?? null, units: list });
  }
  return out;
}
