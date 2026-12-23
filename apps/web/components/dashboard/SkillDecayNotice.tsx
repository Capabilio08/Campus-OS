import Link from "next/link";
import { ShieldCheck, TrendingDown } from "lucide-react";
import { createServiceClient } from "@/lib/supabase/service";
import { untyped } from "@/lib/org/db";
import { lastActiveAt, roleAssessedAt } from "@/lib/elo/activity";
import { decayStatus, personalStartDay, GRACE_DAYS, POINTS_PER_DAY, FLOOR_RATING, type DecayStatus } from "@/lib/elo/decay";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** What the student is told. Shown whenever decay is on, so the rule is never a surprise. */
export function DecayCard({ status }: { status: DecayStatus }) {
  if (status.state === "off") return null;
  const losing = status.state === "decaying";
  const urgent = losing || status.state === "warning";
  const title = losing ? `Your ELO is dropping ${POINTS_PER_DAY} a day` : status.state === "warning" ? `${days(status.daysLeft)} until your ELO starts to drop` : status.state === "floor" ? "Your ELO is resting at the starting rating" : `Your ELO is protected for ${days(status.daysLeft)}`;
  const filled = Math.min(GRACE_DAYS, status.idleDays);
  const Icon = urgent ? TrendingDown : ShieldCheck;
  return (
    <section aria-labelledby="decay-h" className={`rounded-3xl border-2 p-5 ${urgent ? "border-[#c2410c]! bg-[#fff0e8]" : "border-[var(--m-rule)]! bg-white"}`}>
      <h2 id="decay-h" className="flex items-center gap-2 font-lp-display text-[18px] font-bold text-[var(--m-ink)]"><Icon size={18} aria-hidden />{title}</h2>
      <div className="mt-3 flex gap-1" role="img" aria-label={`${status.idleDays} idle days; the first ${GRACE_DAYS} are free`}>
        {Array.from({ length: GRACE_DAYS }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < filled ? (urgent ? "bg-[#c2410c]" : "bg-[var(--m-ink)]") : "bg-[var(--m-rule)]"}`} />)}
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-[var(--m-ink)]">
        <strong>Skill decay:</strong> after {GRACE_DAYS} days with no learning and no proof, your ELO drops {POINTS_PER_DAY} points every day from day {GRACE_DAYS + 1}, down to {FLOOR_RATING} at the lowest. It changes your profile, portfolio and ranking. Finishing a role lesson, an Arena challenge or an AI Interview stops it.
      </p>
      {urgent && <div className="mt-3 flex flex-wrap gap-2"><Link href="/arena" className="rounded-full bg-[var(--m-ink)] px-4 py-2 text-[13px] font-bold text-white">Prove a skill in Arena</Link><Link href="/skillstudio" className="rounded-full border-2 border-[var(--m-ink)]! px-4 py-1.5 text-[13px] font-bold">Learn a lesson</Link></div>}
    </section>
  );
}

/** A problem reading activity hides the card: never warn a student on a guess. */
export async function SkillDecayNotice({ userId, rating }: { userId: string; rating: number }) {
  const db = untyped(createServiceClient());
  const read = await Promise.all([
    db.from("student_career_intent").select("primary_career_id").eq("student_id", userId).maybeSingle().then(({ data }) => (data as { primary_career_id: string | null } | null)?.primary_career_id ?? null),
    lastActiveAt(db, userId),
  ]).then(async ([careerId, lastActive]) => (careerId ? { lastActive, assessed: await roleAssessedAt(db, userId, careerId) } : null)).catch(() => null);
  return read ? <DecayCard status={decayStatus({ lastActive: read.lastActive, startDay: personalStartDay(read.assessed), now: new Date(), rating })} /> : null;
}
