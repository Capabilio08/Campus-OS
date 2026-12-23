import { z } from "zod";
import { STAFF_LLM_TASK, retryOnce } from "./llm-task";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";
import { completeJsonDetailed } from "@/lib/ai/groq";
import { loadCourseMeta } from "./course-meta";
import { audienceOf, styleGuide } from "./discipline";
import { OptionalVisual, containsVisual } from "./visual";
import { VISUAL_RULES } from "./kit";

type Service = SupabaseClient<Database>;

/**
 * Syllabi write an experiment as a sentence or a whole paragraph ("Experiments to determine stresses... a) ... b) ..."). The title shown is its
 * first clause, clipped; the full text stays on the page. Pure.
 */
export function experimentTitle(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const first = clean.split(/(?<=[.;:])\s|\s[a-z]\)\s|\s\(?[ivx]+\)\s/i)[0].replace(/[.;:,\s]+$/, "");
  const t = first.length >= 8 ? first : clean;
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

const labShape = <V extends z.ZodType>(visual: V) =>
  z.object({
    aim: z.string().min(10),
    whatStudentsLearn: z.array(z.string().min(5)).min(2).max(5),
    requirements: z.array(z.string().min(2)).min(1).max(10),
    theory: z.string().min(40),
    procedure: z.array(z.string().min(8)).min(3).max(12),
    record: z.array(z.string().min(3)).min(1).max(8),
    expected: z.string().min(15),
    precautions: z.array(z.string().min(5)).min(1).max(6),
    commonMistakes: z.array(z.string().min(8)).min(2).max(6),
    viva: z.array(z.object({ q: z.string().min(8), a: z.string().min(5) })).min(4).max(8),
    extension: z.string().min(15),
    visual,
  });
export const LabKitSchema = labShape(OptionalVisual);
export const LabKitWire = labShape(z.unknown().optional());
export type LabKit = z.infer<typeof LabKitSchema>;
export const labKitHasVisuals = (k: LabKit): boolean => containsVisual(k);
export const LAB_MAX_TOKENS = 8000;

export interface ExperimentRef { experimentId: string; text: string; courseId: string; courseTitle: string; branch: string | null; program: string | null; index: number }

/** The experiment, but only when the person has an ACTIVE assignment for its lab. */
export async function loadExperimentForStaff(service: Service, membershipId: string, experimentId: string): Promise<ExperimentRef | null> {
  const db = untyped(service);
  const { data: e } = await db.from("lab_experiments").select("id, text, course_id, sort_order").eq("id", experimentId).maybeSingle();
  const exp = e as { id: string; text: string; course_id: string; sort_order: number } | null;
  if (!exp) return null;
  const { data: a } = await db.from("teaching_assignments").select("id").eq("membership_id", membershipId).eq("course_id", exp.course_id).eq("status", "active").order("id").limit(1);
  if (!a || a.length === 0) return null;
  const meta = await loadCourseMeta(service, exp.course_id);
  return { experimentId: exp.id, text: exp.text, courseId: exp.course_id, courseTitle: meta?.title ?? "Lab", branch: meta?.branch ?? null, program: meta?.program ?? null, index: exp.sort_order + 1 };
}

export async function loadLabKit(service: Service, experimentId: string): Promise<LabKit | null> {
  const { data } = await untyped(service).from("staff_lab_kits").select("content").eq("experiment_id", experimentId).maybeSingle();
  const parsed = LabKitSchema.safeParse((data as { content: unknown } | null)?.content);
  return parsed.success ? parsed.data : null;
}

export const LAB_SYSTEM =
  "You help a college teacher prepare to supervise one laboratory experiment. The teacher is qualified; they need the experiment laid out so they can brief students quickly and run the session safely. " +
  "Be concrete: name the apparatus or software, give the steps in order, say what to record and what a correct result looks like. Be technically correct; if you are not sure of a value, describe the expected behaviour instead of inventing a number. Return JSON only.";

export function labPrompt(e: ExperimentRef): string {
  return [
    `Lab: ${e.courseTitle}${e.branch ? ` (${e.branch}${e.program ? `, ${e.program}` : ""})` : ""}`,
    `Students: ${audienceOf(e.program)}`,
    styleGuide(e.branch),
    `Experiment ${e.index} as written in the syllabus: ${e.text}`,
    "",
    "If the syllabus text bundles several parts, cover them as one session in a sensible order.",
    "Return one JSON object with:",
    `- "aim": one sentence.`,
    `- "whatStudentsLearn": 2-4 outcomes.`,
    `- "requirements": apparatus, components or software needed.`,
    `- "theory": 3-5 plain sentences the teacher can say before starting.`,
    `- "procedure": 4-10 steps in order.`,
    `- "record": what students must note down or measure.`,
    `- "expected": what a correct result looks like, in words.`,
    `- "precautions": safety and care points.`,
    `- "commonMistakes": 3-5 mistakes students usually make.`,
    `- "viva": 5-6 {q, a} viva questions with short answers.`,
    `- "extension": one idea to push strong students further.`,
    VISUAL_RULES.replace('a "lesson" section and a "slides" entry may each carry an optional "visual" object, and 2 to 4 of them should when a picture helps more than words', 'the whole kit may carry one optional "visual" object, only when a picture helps more than words (for example a flow of the procedure, a block diagram of the setup, or a sketch of the expected curve)'),
  ].join("\n");
}

export async function generateLabKit(service: Service, e: ExperimentRef): Promise<LabKit> {
  const kit = LabKitSchema.parse((await retryOnce(() => completeJsonDetailed(labPrompt(e), LAB_SYSTEM, LabKitWire, { task: STAFF_LLM_TASK, maxTokens: LAB_MAX_TOKENS }))).value);
  const { error } = await untyped(service).from("staff_lab_kits").upsert({ experiment_id: e.experimentId, course_id: e.courseId, content: kit, model: "groq" }, { onConflict: "experiment_id", ignoreDuplicates: true });
  if (error) throw error;
  return (await loadLabKit(service, e.experimentId)) ?? kit;
}

/** The experiments of a lab in syllabus order, each with whether a kit exists and whether this person ticked it. */
export async function loadLabExperiments(service: Service, courseId: string, membershipId: string) {
  const db = untyped(service);
  const [{ data: exps }, { data: kits }, { data: prog }] = await Promise.all([
    db.from("lab_experiments").select("id, text, sort_order").eq("course_id", courseId).order("sort_order"),
    db.from("staff_lab_kits").select("experiment_id").eq("course_id", courseId),
    db.from("staff_lab_progress").select("experiment_id").eq("membership_id", membershipId),
  ]);
  const hasKit = new Set(((kits ?? []) as { experiment_id: string }[]).map((k) => k.experiment_id));
  const done = new Set(((prog ?? []) as { experiment_id: string }[]).map((p) => p.experiment_id));
  return ((exps ?? []) as { id: string; text: string; sort_order: number }[]).map((x) => ({ id: x.id, index: x.sort_order + 1, text: x.text, title: experimentTitle(x.text), hasKit: hasKit.has(x.id), done: done.has(x.id) }));
}
