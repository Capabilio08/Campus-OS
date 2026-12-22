import Link from "next/link";
import { FLOOR_RATING, GRACE_DAYS, POINTS_PER_DAY, type DecayStatus } from "@/lib/elo/decay";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** A 14-segment dial of free days. Always shown, so the rule is known before it ever costs anything. */
export function DecayClock({ status, idleDays, lastActive }: { status: DecayStatus; idleDays: number; lastActive: Date | null }) {
  const off = status.state === "off";
  const losing = status.state === "decaying";
  const urgent = losing || status.state === "warning";
  const used = Math.min(GRACE_DAYS, idleDays);
  const tone = urgent ? "#c2410c" : "#17784a";
  const headline = off ? "Your decay clock has not started" : losing ? `Dropping ${POINTS_PER_DAY} points a day` : status.state === "floor" ? "Resting at the starting rating" : `Protected for ${days(status.daysLeft)}`;
  const arc = (i: number) => {
    const a = ((i / GRACE_DAYS) * 360 - 90) * (Math.PI / 180), b = (((i + 0.82) / GRACE_DAYS) * 360 - 90) * (Math.PI / 180);
    const p = (t: number) => `${100 + 82 * Math.cos(t)},${100 + 82 * Math.sin(t)}`;
    return `M${p(a)} A82,82 0 0 1 ${p(b)}`;
  };
  return (
    <section aria-labelledby="clock-h" className="flex flex-col gap-5 rounded-3xl border-2 border-[var(--m-ink)]! bg-white p-5 sm:flex-row sm:items-center">
      <svg viewBox="0 0 200 200" className="mx-auto w-[180px] shrink-0" role="img" aria-label={`${idleDays} days since you last learned or proved something. ${GRACE_DAYS} days are free.`}>
        {Array.from({ length: GRACE_DAYS }, (_, i) => <path key={i} d={arc(i)} fill="none" strokeWidth="16" stroke={i < used ? tone : "#e1e1da"} />)}
        <text x="100" y="104" textAnchor="middle" fontSize="44" fontWeight="800" fill="#141414">{idleDays}</text>
        <text x="100" y="128" textAnchor="middle" fontSize="13" fill="#5c5c55">{idleDays === 1 ? "day idle" : "days idle"}</text>
      </svg>
      <div className="min-w-0">
        <h2 id="clock-h" className="font-lp-display text-[24px] font-bold leading-tight text-[var(--m-ink)]">{headline}</h2>
        <p className="mt-1 text-[13px] text-[var(--m-muted)]">{lastActive ? `Last learning or proof: ${lastActive.toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}.` : "No learning or proof recorded yet."}{off ? " It starts when you finish your role assessment; no points are being lost." : ""}</p>
        <ul className="mt-3 flex flex-col gap-1 text-[13.5px] text-[var(--m-ink)]">
          <li><strong>{GRACE_DAYS} days</strong> without learning or proving cost nothing.</li>
          <li>From day {GRACE_DAYS + 1}: <strong>−{POINTS_PER_DAY} every day</strong>, never below {FLOOR_RATING}. It changes your profile, portfolio and ranking.</li>
          <li>A lesson, practice task, Arena submission, project or AI Interview <strong>resets the clock</strong>.</li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/arena" className="rounded-full bg-[var(--m-ink)] px-4 py-2 text-[13px] font-bold text-white">Prove a skill</Link>
          <Link href="/skillstudio" className="rounded-full border-2 border-[var(--m-ink)]! px-4 py-1.5 text-[13px] font-bold">Learn a lesson</Link>
        </div>
      </div>
    </section>
  );
}
