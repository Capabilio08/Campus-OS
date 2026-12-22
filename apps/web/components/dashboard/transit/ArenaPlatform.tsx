import Link from "next/link";
import { ArrowRight, Check, Minus, X } from "lucide-react";
import type { MatrixRow } from "@/lib/capability/matrix";
import { Panel } from "./Panel";

const RESULT = {
  passed: { icon: Check, text: "Last task passed", tone: "bg-[#e4f6ec] text-[#14663f]" },
  failed: { icon: X, text: "Last task not passed", tone: "bg-[#fde8ea] text-[#b4141f]" },
  none: { icon: Minus, text: "Not tried yet", tone: "bg-[var(--m-ground)] text-[var(--m-muted)]" },
} as const;

/** What Arena has recorded for this role's skills. Tried skills first, then ones still waiting. */
export function ArenaPlatform({ rows }: { rows: MatrixRow[] }) {
  const practisable = rows.filter((r) => r.practise);
  const passes = rows.reduce((sum, r) => sum + r.arenaPasses, 0);
  const board = [...practisable].sort((a, b) => Number(Boolean(b.lastResult)) - Number(Boolean(a.lastResult)) || (b.gap ?? 0) - (a.gap ?? 0)).slice(0, 4);
  return (
    <Panel id="arena" code="A" color="#d4202c" title="Arena challenges" explain="Timed real-work tasks. Passing one is what turns a skill from claimed into proven, and moves your rating.">
      <p className="mt-4 flex gap-6 text-[12.5px] text-[var(--m-muted)]">
        <span><strong className="block font-lp-display text-[28px] leading-none text-[var(--m-ink)]">{passes}</strong>tasks passed</span>
        <span><strong className="block font-lp-display text-[28px] leading-none text-[var(--m-ink)]">{practisable.length}</strong>skills you can practise</span>
      </p>
      {board.length > 0 ? (
        <ul className="mt-4 divide-y divide-[var(--m-rule)] border-y border-[var(--m-rule)]!">
          {board.map((r) => {
            const result = RESULT[r.lastResult ?? "none"];
            return (
              <li key={r.skillId} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0 truncate text-[13.5px] font-bold text-[var(--m-ink)]" title={r.name}>{r.name}</span>
                <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${result.tone}`}><result.icon size={12} aria-hidden />{result.text}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-4 text-[13.5px] text-[var(--m-muted)]">No practice tasks are mapped to your role&apos;s skills yet. Open Arena to see what is available.</p>}
      <div className="mt-auto pt-4"><Link href="/arena/challenges" className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-5 py-2.5 text-[13px] font-bold text-white">Go to challenges <ArrowRight size={14} aria-hidden /></Link></div>
    </Panel>
  );
}
