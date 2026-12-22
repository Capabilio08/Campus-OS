import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { requireRoleChosen, requireStage } from "@/lib/stage/guard";
import { createServiceClient } from "@/lib/supabase/service";
import { untyped } from "@/lib/org/db";
import { getPortfolioElo } from "@/lib/portfolio/elo";
import { lastActiveAt, roleAssessedAt } from "@/lib/elo/activity";
import { decayStatus, istDay, personalStartDay } from "@/lib/elo/decay";
import { summarise, type RatingEvent } from "@/lib/elo/journey";
import { DashboardSubNav } from "@/components/dashboard/DashboardSubNav";
import { LiveRefresh } from "@/components/live/LiveRefresh";
import { DecayClock } from "@/components/elo/DecayClock";
import { RatingJourney } from "@/components/elo/RatingJourney";

export const metadata: Metadata = { title: "ELO & Decay | Capabilio AI" };

export default async function RatingPage() {
  await requireStage(["student", "graduate"]);
  await requireRoleChosen();
  const { user } = await requireAuthedUser();
  const service = createServiceClient();
  const db = untyped(service);
  const { data: intent } = await db.from("student_career_intent").select("primary_career_id").eq("student_id", user.id).maybeSingle();
  const careerId = (intent as { primary_career_id: string | null } | null)?.primary_career_id;
  if (!careerId) redirect("/dashboard");
  const [elo, { data: rows, error }, lastActive, assessed] = await Promise.all([
    getPortfolioElo(service, user.id), // the same figure every other page shows
    db.from("elo_events").select("created_at, source, change, new_rating, reason").eq("student_id", user.id).eq("career_id", careerId).order("created_at", { ascending: false }).limit(60),
    lastActiveAt(db, user.id),
    roleAssessedAt(db, user.id, careerId),
  ]);
  if (error) throw error;
  const events: RatingEvent[] = ((rows ?? []) as { created_at: string; source: RatingEvent["source"]; change: number; new_rating: number; reason: string | null }[]).reverse().map((e) => ({ at: e.created_at, source: e.source, change: e.change, rating: Math.round(e.new_rating), reason: e.reason }));
  const now = new Date();
  const startDay = personalStartDay(assessed);
  const status = decayStatus({ lastActive, startDay, now, rating: elo.rating });
  // before the clock has started, show the real days since the last activity; after, the days that actually count
  const since = lastActive ?? assessed;
  const idleDays = status.state === "off" ? (since ? Math.max(0, Math.round((Date.parse(istDay(now)) - Date.parse(istDay(since))) / 86_400_000)) : 0) : status.idleDays;
  const s = summarise(events, elo.rating);
  const tiles = [["Rating now", elo.rating], ["Best", s.best], ["Gained", `+${s.gained}`], ["Lost", s.lost], ["Lost to decay", s.decayed]] as const;
  return (
    <div className="flex flex-col gap-5 pb-12">
      <LiveRefresh />
      <h1 className="font-lp-display text-[30px] font-bold text-[var(--m-ink)] sm:text-[40px]">ELO &amp; Decay</h1>
      <DashboardSubNav />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map(([label, value]) => <li key={label} className="rounded-2xl border border-[var(--m-rule)]! bg-white px-4 py-3"><p className="font-lp-display text-[28px] font-bold leading-none text-[var(--m-ink)]">{value}</p><p className="mt-1 text-[12px] text-[var(--m-muted)]">{label}</p></li>)}
      </ul>
      <DecayClock status={status} idleDays={idleDays} lastActive={lastActive} />
      <RatingJourney events={events} rating={elo.rating} idleDays={idleDays} live={status.state !== "off"} />
    </div>
  );
}
