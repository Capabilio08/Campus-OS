import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { untyped } from "@/lib/org/db";
import { mainRoleRatings } from "@/lib/arena/leaderboard-rules";
import { requireUser } from "@/lib/api/require-user";

const LEADERBOARD_LIMIT = 50;

/**
 * Global ELO rank: one row per student, by the rating on their MAIN role in the shared ledger (student_career_elo), the same figure the dashboard,
 * portfolio and Arena rank show. A higher rating on another role (an earlier role, a Plan B) never replaces it, so a penalty on the main role always shows.
 * The ledger is not publicly readable, so the aggregate read uses the service client.
 */
export async function GET() {
  const supabase = await createClient();
  const auth = await requireUser(supabase);
  if ("error" in auth) return auth.error;

  const service = createServiceClient();
  const [{ data: ledger, error }, { data: intents, error: intentError }] = await Promise.all([
    untyped(service).from("student_career_elo").select("student_id, career_id, rating"),
    untyped(service).from("student_career_intent").select("student_id, primary_career_id").not("primary_career_id", "is", null),
  ]);
  if (error || intentError) {
    console.error("[arena/domain/leaderboard] ledger read failed:", error ?? intentError);
    return NextResponse.json({ error: "Could not load the leaderboard." }, { status: 500 });
  }
  const primary = new Map(((intents ?? []) as { student_id: string; primary_career_id: string }[]).map((i) => [i.student_id, i.primary_career_id]));
  const averages = mainRoleRatings((ledger ?? []) as { student_id: string; career_id: string; rating: number }[], primary)
    .map((r) => ({ userId: r.user_id, rating: r.rating }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, LEADERBOARD_LIMIT);
  if (averages.length === 0) return NextResponse.json({ entries: [] });

  const userIds = averages.map((a) => a.userId);
  const [{ data: profiles }, { data: stats }] = await Promise.all([
    supabase.rpc("get_public_profiles", { p_ids: userIds }),
    supabase.from("arena_domain_stats").select("user_id, tasks_completed, current_streak").in("user_id", userIds),
  ]);
  const nameById = new Map((profiles ?? []).map((p: { id: string; full_name: string | null }) => [p.id, p.full_name]));
  const statsById = new Map((stats ?? []).map((s) => [s.user_id, s]));

  const entries = averages.map((a, i) => ({
    userId: a.userId,
    name: nameById.get(a.userId) ?? null,
    rating: a.rating,
    tasksCompleted: statsById.get(a.userId)?.tasks_completed ?? 0,
    streak: statsById.get(a.userId)?.current_streak ?? 0,
    rank: i + 1,
    isViewer: a.userId === auth.userId,
  }));

  return NextResponse.json({ entries });
}
