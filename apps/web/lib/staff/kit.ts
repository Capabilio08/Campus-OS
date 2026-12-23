import { z } from "zod";
import { STAFF_LLM_TASK, retryOnce } from "./llm-task";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";
import { completeJsonDetailed } from "@/lib/ai/groq";
import { loadCourseMeta } from "./course-meta";
import { audienceOf, styleGuide } from "./discipline";
import { displayUnitTitle } from "./unit-title";
import { OptionalVisual, containsVisual } from "./visual";

type Service = SupabaseClient<Database>;

/** The shape of a kit, with the diagram field supplied by the caller. The model is asked for a plain field (a JSON Schema cannot express the clean-up rules); diagrams are validated afterwards. */
const kitShape = <V extends z.ZodType>(visual: V) => z.object({
  simple: z.string().min(20),
  lesson: z.array(z.object({ heading: z.string().min(2), body: z.string().min(40), visual })).min(3).max(8),
  keyIdeas: z.array(z.object({ idea: z.string().min(10), why: z.string().min(10) })).min(2).max(5),
  misconceptions: z.array(z.string().min(10)).min(2).max(5),
  plan: z.array(z.object({ at: z.string().min(3), step: z.string().min(10) })).min(3).max(8),
  boardNotes: z.array(z.string().min(2)).min(3).max(12),
  examQuestions: z.array(z.string().min(10)).min(3).max(6),
  slides: z.array(z.object({ title: z.string().min(2), bullets: z.array(z.string().min(2)).min(1).max(6), notes: z.string().default(""), visual })).min(6).max(14),
  reading: z.array(z.string().min(3)).max(4).default([]),
});
export const KitSchema = kitShape(OptionalVisual);
/** What the model is asked to produce. Run it through KitSchema to drop any diagram that does not hold up. */
export const KitWire = kitShape(z.unknown().optional());
export type Kit = z.infer<typeof KitSchema>;

export interface TopicRef {
  topicId: string;
  topic: string;
  courseId: string;
  courseTitle: string;
  unitId: string;
  unitNo: number;
  unitTitle: string;
  siblingTopics: string[];
  branch: string | null;
  program: string | null;
}

/**
 * The topic, but only when the staff member has an ACTIVE assignment for its course. Kits are shared content, but who may open one
 * follows the HOD's assignment, so a staff member can't browse another department's subjects by guessing an id.
 */
export async function loadTopicForStaff(service: Service, membershipId: string, topicId: string): Promise<TopicRef | null> {
  const db = untyped(service);
  const { data: t } = await db.from("unit_topics").select("id, text, unit_id, course_id").eq("id", topicId).maybeSingle();
  const topic = t as { id: string; text: string; unit_id: string; course_id: string } | null;
  if (!topic) return null;
  const { data: a } = await db.from("teaching_assignments").select("id").eq("membership_id", membershipId).eq("course_id", topic.course_id).eq("status", "active").order("id").limit(1);
  if (!a || a.length === 0) return null;
  const [{ data: unit }, meta, { data: sibs }] = await Promise.all([
    db.from("course_units").select("id, unit_no, title").eq("id", topic.unit_id).maybeSingle(),
    loadCourseMeta(service, topic.course_id),
    db.from("unit_topics").select("text").eq("unit_id", topic.unit_id).order("sort_order"),
  ]);
  const siblingTopics = ((sibs ?? []) as { text: string }[]).map((s) => s.text);
  const u = unit as { id: string; unit_no: number; title: string } | null;
  if (!u) return null;
  return {
    topicId: topic.id,
    topic: topic.text,
    courseId: topic.course_id,
    courseTitle: meta?.title ?? "Subject",
    unitId: u.id,
    unitNo: u.unit_no,
    unitTitle: displayUnitTitle(u.title, siblingTopics),
    siblingTopics,
    branch: meta?.branch ?? null,
    program: meta?.program ?? null,
  };
}

export async function loadKit(service: Service, topicId: string): Promise<Kit | null> {
  const { data } = await untyped(service).from("staff_topic_kits").select("content").eq("topic_id", topicId).maybeSingle();
  const parsed = KitSchema.safeParse((data as { content: unknown } | null)?.content);
  return parsed.success ? parsed.data : null;
}

/** A kit with diagrams runs past the 6,000-token default: cut off mid-answer, it fails, retries and falls back to a slower model. */
export const KIT_MAX_TOKENS = 10_000;

export const KIT_SYSTEM =
  "You help a college teacher prepare one lecture. The teacher already holds an M.Tech or Ph.D. and does not need the topic taught to them; " +
  "they need it SIMPLIFIED so they can explain it to their students and have notes ready. Write in plain, short sentences with no jargon left unexplained. " +
  "Use everyday analogies, one fully worked example where the topic allows it, and say what students usually get wrong. " +
  "Be technically correct: if you are not sure of a fact, leave it out. Return JSON only.";

export const VISUAL_RULES =
  `Diagrams: a "lesson" section and a "slides" entry may each carry an optional "visual" object, and 2 to 4 of them should when a picture helps more than words. Never invent a visual just to have one. Kinds: ` +
  `{"type":"table","caption":"...","tables":[{"name":"...","columns":["a","b"],"rows":[["1","x"]]}]} shows the small input tables of the example used in the text and, last, the correct result (at most 3 tables, 6 rows, 6 columns; every row has one cell per column; the numbers must match the text exactly); ` +
  `{"type":"flow","caption":"...","steps":[{"label":"short","note":"optional short note"}]} shows an order of steps or the blocks of a system (2 to 8 steps); ` +
  `{"type":"graph","caption":"...","xLabel":"...","yLabel":"...","series":[{"name":"...","points":[[0,0],[1,2]]}]} is a qualitative sketch of a curve; say "sketch" in the caption. Keep every label short.`;

export function kitPrompt(t: TopicRef): string {
  const others = t.siblingTopics.filter((s) => s !== t.topic);
  return [
    `Subject: ${t.courseTitle}${t.branch ? ` (${t.branch}${t.program ? `, ${t.program}` : ""})` : ""}`,
    `Students: ${audienceOf(t.program)}`,
    styleGuide(t.branch),
    `Unit ${t.unitNo}: ${t.unitTitle}`,
    `Topic to prepare: ${t.topic}`,
    others.length > 0 ? `Other topics in this unit (for context, do not teach them): ${others.join("; ")}` : "",
    "",
    "Return one JSON object with:",
    `- "simple": 2-3 sentences, the topic explained as to a smart 15-year-old.`,
    `- "lesson": 4-6 sections {heading, body} that explain the topic step by step in simple terms: what it is, why it exists, how it works, a worked example, where it is used. Each body is 3-6 sentences.`,
    `- "keyIdeas": 3 {idea, why} the teacher must land, and why each matters.`,
    `- "misconceptions": 3 things students usually get wrong.`,
    `- "plan": 5 {at, step} filling a 50-minute lecture ("0 to 8 min", ...).`,
    `- "boardNotes": 5-8 short lines to write on the board (formulas, definitions, a small diagram described in words).`,
    `- "examQuestions": 4 questions of mixed type, each ending with its type in brackets.`,
    `- "slides": 8-10 {title, bullets (2-5 short bullets), notes (what the teacher says)}. The first is the title slide, the last is a summary.`,
    `- "reading": up to 2 well-known textbook references you are sure exist.`,
    VISUAL_RULES,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Generates and stores the kit. Returns the stored kit; throws with a readable message when the model's output can't be used. */
export async function generateKit(service: Service, t: TopicRef): Promise<Kit> {
  const kit = KitSchema.parse((await retryOnce(() => completeJsonDetailed(kitPrompt(t), KIT_SYSTEM, KitWire, { task: STAFF_LLM_TASK, maxTokens: KIT_MAX_TOKENS }))).value);
  const { error } = await untyped(service).from("staff_topic_kits").upsert({ topic_id: t.topicId, course_id: t.courseId, unit_id: t.unitId, content: kit, model: "groq" }, { onConflict: "topic_id", ignoreDuplicates: true });
  if (error) throw error;
  return (await loadKit(service, t.topicId)) ?? kit;
}

/** True when this kit has at least one diagram (kits written before diagrams existed have none). */
export const kitHasVisuals = (kit: Kit): boolean => containsVisual(kit);

/** Writes a fresh kit over an existing one (used to add diagrams to a kit written without them). */
export async function regenerateKit(service: Service, t: TopicRef): Promise<Kit> {
  const kit = KitSchema.parse((await retryOnce(() => completeJsonDetailed(kitPrompt(t), KIT_SYSTEM, KitWire, { task: STAFF_LLM_TASK, maxTokens: KIT_MAX_TOKENS }))).value);
  const { error } = await untyped(service).from("staff_topic_kits").update({ content: kit, model: "groq" }).eq("topic_id", t.topicId);
  if (error) throw error;
  return kit;
}

/** Topics of a course in syllabus order, each with whether a kit exists and whether this person ticked it. */
export async function loadCourseTopics(service: Service, courseId: string, membershipId: string) {
  const db = untyped(service);
  const [{ data: units }, { data: topics }, { data: kits }, { data: prog }] = await Promise.all([
    db.from("course_units").select("id, unit_no, title").eq("course_id", courseId).order("unit_no"),
    db.from("unit_topics").select("id, unit_id, text, sort_order").eq("course_id", courseId).order("sort_order"),
    db.from("staff_topic_kits").select("topic_id").eq("course_id", courseId),
    db.from("staff_topic_progress").select("topic_id").eq("membership_id", membershipId),
  ]);
  const hasKit = new Set(((kits ?? []) as { topic_id: string }[]).map((k) => k.topic_id));
  const done = new Set(((prog ?? []) as { topic_id: string }[]).map((p) => p.topic_id));
  const byUnit = new Map<string, { id: string; text: string; hasKit: boolean; done: boolean }[]>();
  for (const t of (topics ?? []) as { id: string; unit_id: string; text: string }[]) {
    byUnit.set(t.unit_id, [...(byUnit.get(t.unit_id) ?? []), { id: t.id, text: t.text, hasKit: hasKit.has(t.id), done: done.has(t.id) }]);
  }
  return ((units ?? []) as { id: string; unit_no: number; title: string }[]).map((u) => ({ id: u.id, unitNo: u.unit_no, title: displayUnitTitle(u.title, (byUnit.get(u.id) ?? []).map((t) => t.text)), topics: byUnit.get(u.id) ?? [] }));
}
