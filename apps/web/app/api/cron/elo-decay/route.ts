import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { untyped } from "@/lib/org/db";
import { lastActiveAt, roleAssessedAt } from "@/lib/elo/activity";
import { decayStatus, personalStartDay, FLOOR_RATING, istDay, POINTS_PER_DAY } from "@/lib/elo/decay";

export const maxDuration = 300;

/** Daily: takes skill decay from students idle for more than 14 days since their own start day. Fails closed without CRON_SECRET. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = untyped(createServiceClient());
  const now = new Date();
  const { data: intents, error } = await db.from("student_career_intent").select("student_id, primary_career_id").not("primary_career_id", "is", null);
  if (error) return NextResponse.json({ error: "Could not read students." }, { status: 500 });
  let decayed = 0, failed = 0;
  // ponytail: one student at a time; batch the activity read in SQL once there are thousands of students
  for (const s of (intents ?? []) as { student_id: string; primary_career_id: string }[]) {
    try {
      const { data: elo } = await db.from("student_career_elo").select("rating").eq("student_id", s.student_id).eq("career_id", s.primary_career_id).maybeSingle();
      const rating = (elo as { rating: number } | null)?.rating;
      if (rating === undefined || rating <= FLOOR_RATING) continue;
      const own = personalStartDay(await roleAssessedAt(db, s.student_id, s.primary_career_id));
      if (decayStatus({ lastActive: await lastActiveAt(db, s.student_id), startDay: own, now, rating }).state !== "decaying") continue;
      const { data: change, error: failure } = await db.rpc("apply_elo_decay", { p_student: s.student_id, p_career: s.primary_career_id, p_points: POINTS_PER_DAY, p_floor: FLOOR_RATING, p_day: istDay(now) });
      if (failure) throw failure;
      if (Number(change) < 0) decayed++;
    } catch (e) {
      failed++;
      console.error("[elo decay]", e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.json({ decayed, failed });
}
