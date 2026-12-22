"use client";

import { useState } from "react";
import { forecast, type RatingEvent } from "@/lib/elo/journey";
import { FLOOR_RATING } from "@/lib/elo/decay";

const NAME: Record<RatingEvent["source"], string> = { ASSESSMENT: "Assessment", ARENA: "Arena challenge", DECAY: "Skill decay" };
const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const W = 1000, H = 280, PAD = 28, AHEAD = 30;
const FILTERS = [["all", "Everything"], ["gain", "Gains"], ["loss", "Losses"], ["DECAY", "Decay"]] as const;

/**
 * The rating as one line the student has travelled: a station for every change (green gain, red loss, amber decay), then a dashed stretch showing the
 * next 30 days if they did nothing. Choose a station, or a row, to read what happened there.
 */
export function RatingJourney({ events, rating, idleDays, live }: { events: RatingEvent[]; rating: number; idleDays: number; live: boolean }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [at, setAt] = useState(events.length - 1);
  const ahead = forecast(rating, idleDays, AHEAD);
  const all = [...events.map((e) => e.rating), ...ahead, FLOOR_RATING];
  const lo = Math.min(...all) - 6, hi = Math.max(...all) + 6;
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (H - PAD * 2);
  const split = W * 0.68;
  const x = (i: number) => (events.length <= 1 ? split : PAD + (i / (events.length - 1)) * (split - PAD));
  const line = events.map((e, i) => `${i ? "L" : "M"}${x(i)},${y(e.rating)}`).join(" ");
  const future = ahead.map((v, i) => `${i ? "L" : "M"}${split + (i / AHEAD) * (W - PAD - split)},${y(v)}`).join(" ");
  const colour = (e: RatingEvent) => (e.source === "DECAY" ? "#d97706" : e.change < 0 ? "#b4141f" : "#17784a");
  const picked = events[at];
  const rows = events.map((e, i) => ({ e, i })).filter(({ e }) => (filter === "all" ? true : filter === "gain" ? e.change > 0 : filter === "loss" ? e.change < 0 : e.source === "DECAY")).reverse();
  return (
    <section aria-labelledby="journey-h" className="overflow-hidden rounded-3xl bg-[#141414] text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
        <h2 id="journey-h" className="font-lp-display text-[20px] font-bold">Your rating journey</h2>
        <p className="text-[12px] text-white/60">Dashed line: the next {AHEAD} days if you did nothing{live ? "" : " once your decay clock starts"}</p>
      </div>
      <div className="overflow-x-auto px-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[640px]" role="group" aria-label={`Rating now ${rating}. ${events.length} changes. If idle, ${ahead[AHEAD]} in ${AHEAD} days.`}>
          <line x1={PAD} x2={W - PAD} y1={y(FLOOR_RATING)} y2={y(FLOOR_RATING)} stroke="#ffffff33" strokeDasharray="2 6" />
          <text x={W / 2} y={y(FLOOR_RATING) + 16} textAnchor="middle" fontSize="12" fill="#ffffff80">floor {FLOOR_RATING}</text>
          <path d={line} fill="none" stroke="#ff5701" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
          <path d={future} fill="none" stroke="#d97706" strokeWidth="3" strokeDasharray="9 8" />
          <text x={W - PAD} y={y(ahead[AHEAD]) - 10} textAnchor="end" fontSize="14" fontWeight="700" fill="#fbbf24">{ahead[AHEAD]}</text>
          {events.map((e, i) => (
            <circle key={i} cx={x(i)} cy={y(e.rating)} r={i === at ? 11 : 7} fill={i === at ? "#fff" : colour(e)} stroke={colour(e)} strokeWidth="4" tabIndex={0} role="button" aria-label={`${when(e.at)}, ${NAME[e.source]}, ${signed(e.change)}, rating ${e.rating}`} onClick={() => setAt(i)} onFocus={() => setAt(i)} onMouseEnter={() => setAt(i)} className="cursor-pointer outline-none" />
          ))}
        </svg>
      </div>
      {picked ? (
        <div role="status" className="mx-5 mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl bg-white/10 px-4 py-3">
          <strong className="font-lp-display text-[28px]" style={{ color: picked.change < 0 ? "#fca5a5" : "#86efac" }}>{signed(picked.change)}</strong>
          <span className="min-w-0 flex-1 text-[13.5px]"><strong className="block">{NAME[picked.source]} · {when(picked.at)}</strong><span className="text-white/70">{picked.reason ?? "No note recorded"}</span></span>
          <span className="text-[13px] text-white/70">rating after <strong className="text-white">{picked.rating}</strong></span>
        </div>
      ) : <p className="px-5 pb-4 text-[13.5px] text-white/70">No changes yet. Your first Arena challenge starts the line.</p>}
      <div className="bg-white p-5 text-[var(--m-ink)]">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {FILTERS.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`rounded-full border-2 border-[var(--m-ink)]! px-3.5 py-1 text-[12.5px] font-bold ${filter === id ? "bg-[var(--m-ink)] text-white" : ""}`}>{label}</button>)}
        </div>
        <ul className="mt-3 max-h-[320px] divide-y divide-[var(--m-rule)] overflow-y-auto">
          {rows.map(({ e, i }) => (
            <li key={i}>
              <button type="button" onClick={() => setAt(i)} aria-current={i === at || undefined} className={`grid w-full grid-cols-[4.5rem_1fr_3rem_3.5rem] items-center gap-3 px-2 py-2 text-left text-[13px] ${i === at ? "bg-[var(--m-accent-soft)]" : ""}`}>
                <span className="text-[var(--m-muted)]">{when(e.at)}</span>
                <span className="truncate">{NAME[e.source]}</span>
                <strong className="text-right tabular-nums" style={{ color: colour(e) }}>{signed(e.change)}</strong>
                <span className="text-right font-bold tabular-nums">{e.rating}</span>
              </button>
            </li>
          ))}
          {rows.length === 0 && <li className="py-3 text-[13px] text-[var(--m-muted)]">Nothing of this kind yet.</li>}
        </ul>
      </div>
    </section>
  );
}
