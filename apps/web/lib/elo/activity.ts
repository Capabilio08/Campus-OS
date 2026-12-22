// What counts as "still working on your skills": proving (Arena, AI Interview, projects) or learning (lessons, practice). A ticket that only timed out
// is not activity, because nothing was submitted.
import type { SupabaseClient } from "@supabase/supabase-js";

/** table, the column naming the student, the column that says when they did it */
export const ACTIVITY: readonly (readonly [string, string, string])[] = [
  ["arena_domain_assignments", "user_id", "submitted_at"],
  ["arena_attempt_completions", "user_id", "completed_at"],
  ["arena_challenge_attempts", "user_id", "completed_at"],
  ["arena_mission_attempts", "user_id", "completed_at"],
  ["challenge_attempts", "student_id", "submitted_at"],
  ["ai_interview_sessions", "user_id", "completed_at"],
  ["language_lesson_progress", "user_id", "completed_at"],
  ["language_practice_passes", "user_id", "passed_at"],
  ["language_module_proof", "user_id", "updated_at"],
  ["lesson_exercise_attempts", "student_id", "updated_at"],
  ["roadmap_project_submissions", "student_id", "updated_at"],
];

/** The latest activity, or null when there is none. Throws when a table cannot be read: guessing "idle" would cost the student points. */
export async function lastActiveAt(db: SupabaseClient, userId: string): Promise<Date | null> {
  const found = await Promise.all(ACTIVITY.map(async ([table, who, when]) => {
    const { data, error } = await db.from(table).select(when).eq(who, userId).not(when, "is", null).order(when, { ascending: false }).limit(1);
    if (error) throw new Error(`activity read failed on ${table}: ${error.message}`);
    return (data?.[0] as unknown as Record<string, string> | undefined)?.[when] ?? null;
  }));
  const latest = found.filter((x): x is string => x !== null).sort().at(-1);
  return latest ? new Date(latest) : null;
}

/** When the student finished the assessment for this role, or null. */
export async function roleAssessedAt(db: SupabaseClient, userId: string, careerId: string): Promise<Date | null> {
  const { data, error } = await db.from("assess_sessions").select("completed_at").eq("student_id", userId).eq("layer", "CAREER").eq("career_id", careerId).not("completed_at", "is", null).order("completed_at", { ascending: true }).limit(1);
  if (error) throw new Error(`assessment read failed: ${error.message}`);
  const at = (data?.[0] as { completed_at?: string } | undefined)?.completed_at;
  return at ? new Date(at) : null;
}
