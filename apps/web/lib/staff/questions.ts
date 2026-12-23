import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";
import { completeJson } from "@/lib/ai/groq";
import { QUESTIONS_PER_UNIT, shuffleOptions, stemHash, type BankQuestion } from "./diagnostic";
import type { CourseContent, CourseUnit } from "./assignments";
import { audienceOf, styleGuide } from "./discipline";

type Service = SupabaseClient<Database>;

const GeneratedSchema = z.object({
  questions: z
    .array(
      z.object({
        stem: z.string().min(10),
        options: z.array(z.object({ key: z.string().min(1), text: z.string().min(1) })).min(3).max(5),
        correct_key: z.string().min(1),
        difficulty: z.number().int().min(1).max(3),
      })
    )
    .min(3),
});

const VerifySchema = z.object({ answers: z.array(z.object({ n: z.number().int(), key: z.string().min(1).max(4) })) });

const VERIFY_SYSTEM =
  "You are checking multiple-choice questions for a college subject. For each numbered question, work the problem out yourself and give the single key of the option you believe is correct. " +
  "If NO option is correct, answer key \"X\". Return JSON only.";

/** Second, independent pass: a question is kept only when a fresh solve picks the same option the writer marked. Model-written maths is wrong often enough to need this. */
export async function verifiedOnly<T extends { stem: string; options: { key: string; text: string }[]; correct_key: string }>(batch: T[]): Promise<T[]> {
  const prompt = batch.map((q, i) => `Q${i + 1}. ${q.stem}\n${q.options.map((o) => `${o.key}. ${o.text}`).join("\n")}`).join("\n\n") + `\n\nRespond as {"answers":[{"n":1,"key":"A"}]}`;
  const out = await completeJson(prompt, VERIFY_SYSTEM, VerifySchema, { task: "general" });
  const byN = new Map(out.answers.map((a) => [a.n, a.key.trim().toUpperCase()]));
  return batch.filter((q, i) => byN.get(i + 1) === q.correct_key.trim().toUpperCase());
}

const SYSTEM =
  "You write assessment questions for COLLEGE TEACHERS who will teach a subject. The goal is to find out whether the teacher truly understands the subject, " +
  "not whether a student could recall a definition. Write conceptual and applied questions: why something works, what a given case produces, which common misconception is wrong, " +
  "how to explain a hard idea. Every question has one clearly correct option and plausible wrong options that reflect real misconceptions. No trick wording, no 'all of the above'. Return JSON only.";

function promptFor(course: CourseContent, unit: CourseUnit, avoid: string[]): string {
  return [
    `Subject: ${course.title}${course.code ? ` (${course.code})` : ""}${course.branch ? `, ${course.branch}` : ""}`,
    `The teacher teaches ${audienceOf(course.program)}.`,
    styleGuide(course.branch),
    `Unit ${unit.unitNo}: ${unit.title}`,
    `Topics: ${unit.topics.join("; ") || "(none listed; use the unit title)"}`,
    `Write ${QUESTIONS_PER_UNIT} multiple-choice questions for this unit, mixed difficulty (1 easy, 2 medium, 3 hard), 4 options each keyed A-D.`,
    avoid.length > 0 ? `Do not repeat or rephrase these existing questions:\n- ${avoid.slice(0, 12).join("\n- ")}` : "",
    `Respond as {"questions":[{"stem":"...","options":[{"key":"A","text":"..."}],"correct_key":"A","difficulty":2}]}`,
  ]
    .filter(Boolean)
    .join("\n");
}

type BankRow = { id: string; unit_id: string | null; stem: string; options: { key: string; text: string }[]; correct_key: string; difficulty: number };
const toBank = (r: BankRow): BankQuestion => ({ id: r.id, unitId: r.unit_id, stem: r.stem, options: r.options, correctKey: r.correct_key, difficulty: r.difficulty });

export const LAB_SYSTEM =
  "You write assessment questions for a COLLEGE TEACHER who supervises a laboratory. The goal is to find out whether the teacher really understands the experiments they run: the principle behind each, how to run it, how to read the result, why a reading comes out wrong, and what to ask in a viva. " +
  "Write applied questions (what do you expect to see, what went wrong, which instrument or setting, what the result means), not definitions. One clearly correct option, plausible wrong options from real lab mistakes. Return JSON only.";

export function labPromptFor(course: CourseContent, experiments: { text: string }[], avoid: string[]): string {
  return [
    `Lab: ${course.title}${course.branch ? `, ${course.branch}` : ""}`,
    `The teacher supervises ${audienceOf(course.program)}.`,
    styleGuide(course.branch),
    `Experiments covered by these questions:\n- ${experiments.map((e) => e.text.replace(/\s+/g, " ").slice(0, 320)).join("\n- ")}`,
    `Write ${QUESTIONS_PER_UNIT} multiple-choice questions spread across those experiments, mixed difficulty (1 easy, 2 medium, 3 hard), 4 options each keyed A-D.`,
    avoid.length > 0 ? `Do not repeat or rephrase these existing questions:\n- ${avoid.slice(0, 12).join("\n- ")}` : "",
    `Respond as {"questions":[{"stem":"...","options":[{"key":"A","text":"..."}],"correct_key":"A","difficulty":2}]}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function loadBank(service: Service, courseId: string): Promise<BankQuestion[]> {
  const { data } = await untyped(service).from("staff_question_bank").select("id, unit_id, stem, options, correct_key, difficulty").eq("course_id", courseId);
  return ((data ?? []) as BankRow[]).map(toBank);
}

export async function loadQuestionsByIds(service: Service, ids: string[]): Promise<BankQuestion[]> {
  if (ids.length === 0) return [];
  const { data } = await untyped(service).from("staff_question_bank").select("id, unit_id, stem, options, correct_key, difficulty").in("id", ids);
  const byId = new Map(((data ?? []) as BankRow[]).map((r) => [r.id, toBank(r)]));
  return ids.map((id) => byId.get(id)).filter((q): q is BankQuestion => Boolean(q));
}

/**
 * Generates one batch for a unit and stores it. A failed or malformed batch is dropped with the error returned, never stored half-made.
 * Duplicates (same stem after normalising) are ignored by the table's unique key.
 */
export async function generateForUnit(service: Service, course: CourseContent, unit: CourseUnit, existingStems: string[]): Promise<{ added: number; error?: string }> {
  try {
    const out = await completeJson(promptFor(course, unit, existingStems), SYSTEM, GeneratedSchema, { task: "general" });
    const checked = await verifiedOnly(out.questions);
    const rows = checked.flatMap((q) => {
      const shuffled = shuffleOptions(q.options, q.correct_key);
      return shuffled ? [{ course_id: course.id, unit_id: unit.id, stem: q.stem.trim(), stem_hash: stemHash(q.stem), options: shuffled.options, correct_key: shuffled.correctKey, difficulty: q.difficulty, model: "groq" }] : [];
    });
    if (rows.length === 0) return { added: 0, error: "No generated question passed the independent check." };
    const { error } = await untyped(service).from("staff_question_bank").upsert(rows, { onConflict: "course_id,stem_hash", ignoreDuplicates: true });
    return error ? { added: 0, error: error.message } : { added: rows.length };
  } catch (e) {
    return { added: 0, error: e instanceof Error ? e.message : "Generation failed." };
  }
}

/** Lab version of generateForUnit: a batch covers a few experiments and its questions belong to no unit (unit_id null). */
export async function generateForLabChunk(service: Service, course: CourseContent, experiments: { text: string }[], existingStems: string[]): Promise<{ added: number; error?: string }> {
  try {
    const out = await completeJson(labPromptFor(course, experiments, existingStems), LAB_SYSTEM, GeneratedSchema, { task: "general" });
    const checked = await verifiedOnly(out.questions);
    const rows = checked.flatMap((q) => {
      const shuffled = shuffleOptions(q.options, q.correct_key);
      return shuffled ? [{ course_id: course.id, unit_id: null, stem: q.stem.trim(), stem_hash: stemHash(q.stem), options: shuffled.options, correct_key: shuffled.correctKey, difficulty: q.difficulty, model: "groq" }] : [];
    });
    if (rows.length === 0) return { added: 0, error: "No generated question passed the independent check." };
    const { error } = await untyped(service).from("staff_question_bank").upsert(rows, { onConflict: "course_id,stem_hash", ignoreDuplicates: true });
    return error ? { added: 0, error: error.message } : { added: rows.length };
  } catch (e) {
    return { added: 0, error: e instanceof Error ? e.message : "Generation failed." };
  }
}

const LAB_CHUNK = 4;

/** Tops the bank up for a lab until `needed` fresh questions exist for this person, a few experiments at a time, spread across the whole lab. */
export async function ensureFreshLabQuestions(service: Service, course: CourseContent, seen: ReadonlySet<string>, needed: number): Promise<BankQuestion[]> {
  let bank = await loadBank(service, course.id);
  const chunks: { text: string }[][] = [];
  for (let i = 0; i < course.experiments.length; i += LAB_CHUNK) chunks.push(course.experiments.slice(i, i + LAB_CHUNK));
  // start at a different place each time so repeated checks draw on different experiments
  const start = chunks.length > 0 ? bank.length % chunks.length : 0;
  for (let n = 0; n < chunks.length && bank.filter((q) => !seen.has(q.id)).length < needed; n++) {
    await generateForLabChunk(service, course, chunks[(start + n) % chunks.length], bank.map((q) => q.stem));
    bank = await loadBank(service, course.id);
  }
  return bank;
}

/** Tops the bank up until `needed` fresh questions exist for this person, trying the units with the least material first. */
export async function ensureFreshQuestions(service: Service, course: CourseContent, seen: ReadonlySet<string>, needed: number): Promise<BankQuestion[]> {
  let bank = await loadBank(service, course.id);
  const freshCount = () => bank.filter((q) => !seen.has(q.id)).length;
  const units = course.units.length > 0 ? course.units : [];
  for (const unit of [...units].sort((a, b) => bank.filter((q) => q.unitId === a.id).length - bank.filter((q) => q.unitId === b.id).length)) {
    // every unit gets material, so the check always spans the whole subject; after that, top up only while short
    if (freshCount() >= needed && bank.some((q) => q.unitId === unit.id)) continue;
    await generateForUnit(service, course, unit, bank.filter((q) => q.unitId === unit.id).map((q) => q.stem));
    bank = await loadBank(service, course.id);
  }
  return bank;
}
