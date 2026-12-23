import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { PathStation } from "@/lib/dashboard/path-line";
import { Panel } from "./Panel";

/** The roadmap as a metro line: down the page on a phone, across it on a wide screen. */
export function LearningLine({ stations }: { stations: PathStation[] }) {
  const here = stations.find((s) => s.state === "here");
  return (
    <Panel id="path" code="L" color="#0b5cad" title="Your learning path" explain="Each station is a stage of your roadmap. A stage fills up only when your work proves its topics, not just by reading them.">
      {stations.length === 0 ? (
        <p className="mt-5 text-[13.5px] text-[var(--m-muted)]">Your roadmap for this role is not ready yet. It appears here as soon as it is.</p>
      ) : (
        <ol className="mt-6 flex flex-col md:flex-row">
          {stations.map((s, i) => (
            <li key={s.key} aria-current={s.state === "here" ? "step" : undefined} className="relative flex-1 pb-6 pl-11 last:pb-0 md:pb-0 md:pl-0 md:pr-4 md:pt-11">
              {i < stations.length - 1 && <span aria-hidden className={`absolute bottom-0 left-[11px] top-3 w-1.5 md:bottom-auto md:left-3 md:right-[-12px] md:top-[11px] md:h-1.5 md:w-auto ${s.state === "done" ? "bg-[#0b5cad]" : "bg-[var(--m-rule)]"}`} />}
              <span aria-hidden className={`absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full border-[5px] ${s.state === "done" ? "border-[#0b5cad]! bg-[#0b5cad] text-white" : s.state === "here" ? "border-[var(--m-accent)]! bg-white ring-4 ring-[var(--m-accent-soft)]" : "border-[var(--m-soft)]! bg-white"}`}>{s.state === "done" && <Check size={14} />}</span>
              <p className="font-lp-display text-[15px] font-bold leading-tight text-[var(--m-ink)]">{s.title}</p>
              <p className="mt-0.5 text-[12px] text-[var(--m-muted)]">{s.progress}% proven · {s.assessed}/{s.topics} topics measured</p>
              <p className={`mt-1 text-[12px] font-bold ${s.state === "here" ? "text-[var(--m-accent-ink)]" : "text-[var(--m-muted)]"}`}>{s.state === "here" ? "You are here" : s.state === "done" ? "Completed" : "Coming up"}</p>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--m-rule)]! pt-4">
        {here && here.upNext.length > 0 && <span className="text-[12.5px] font-bold text-[var(--m-ink)]">Next topics:</span>}
        {here?.upNext.map((t) => <span key={t.title} className="rounded-full bg-[var(--m-ground)] px-3 py-1 text-[12.5px] text-[var(--m-ink)]">{t.title}{t.learning ? " (learning)" : ""}</span>)}
        <Link href="/dashboard/roadmap" className="ml-auto inline-flex items-center gap-1 text-[13px] font-bold text-[var(--m-ink)] hover:underline">Open full roadmap <ArrowRight size={14} aria-hidden /></Link>
      </div>
    </Panel>
  );
}
