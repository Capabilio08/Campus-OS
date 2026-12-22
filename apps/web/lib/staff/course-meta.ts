import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";

export interface CourseMeta { title: string; kind: string; branch: string | null; program: string | null }

/** A course's title and kind plus the branch and programme of the curriculum it belongs to (they decide how prompts are written). */
export async function loadCourseMeta(service: SupabaseClient<Database>, courseId: string): Promise<CourseMeta | null> {
  const db = untyped(service);
  const { data: c } = await db.from("courses").select("title, kind, import_id").eq("id", courseId).maybeSingle();
  const course = c as { title: string; kind: string; import_id: string } | null;
  if (!course) return null;
  const { data: i } = await db.from("curriculum_imports").select("branch, program").eq("id", course.import_id).maybeSingle();
  const imp = i as { branch: string | null; program: string | null } | null;
  return { title: course.title, kind: course.kind, branch: imp?.branch ?? null, program: imp?.program ?? null };
}
