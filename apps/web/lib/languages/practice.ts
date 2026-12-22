import type { SupabaseClient } from "@supabase/supabase-js";
import { untyped } from "@/lib/org/db";
import { lessonPractice as htmlPractice } from "./html/practice";
import { lessonPractice as sqlPractice } from "./sql/practice";
import { modulePractice as htmlModules } from "./html/module-practice";
import { modulePractice as sqlModules } from "./sql/module-practice";
import type { HtmlChallenge, SqlChallenge } from "./types";

export { PRACTICE_PASSES_NEEDED, practiceDone } from "./practice-rules";

export type PracticeTask = SqlChallenge | HtmlChallenge;
// Lesson tasks and module challenges share one lookup and one pass table; their keys never collide (module-practice.test.ts).
const BY_TRACK: Record<string, Record<string, PracticeTask[]>> = { sql: { ...sqlPractice, ...sqlModules }, html: { ...htmlPractice, ...htmlModules } };

/** Pure. The graded practice tasks written for a lesson or a module (easy, medium, hard), or none. */
export const practiceFor = (track: string, lessonKey: string): PracticeTask[] => BY_TRACK[track]?.[lessonKey] ?? [];

export async function loadPracticePasses(service: SupabaseClient, userId: string, track: string, lessonKey: string): Promise<number[]> {
  const { data, error } = await untyped(service).from("language_practice_passes").select("task_index").eq("user_id", userId).eq("track", track).eq("lesson_key", lessonKey);
  if (error) throw new Error(`could not read practice passes: ${error.message}`);
  return ((data as { task_index: number }[] | null) ?? []).map((r) => r.task_index).sort((a, b) => a - b);
}

/** A pass stays: recording it again changes nothing. */
export async function recordPracticePass(service: SupabaseClient, userId: string, track: string, lessonKey: string, taskIndex: number): Promise<void> {
  const { error } = await untyped(service).from("language_practice_passes").upsert({ user_id: userId, track, lesson_key: lessonKey, task_index: taskIndex }, { onConflict: "user_id,track,lesson_key,task_index", ignoreDuplicates: true });
  if (error) throw new Error(`could not record the pass: ${error.message}`);
}
