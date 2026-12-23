"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Printer, StickyNote } from "lucide-react";
import type { Visual } from "@/lib/staff/visual";
import { VisualFigure } from "./Visual";

export interface Slide { title: string; bullets: string[]; notes: string; visual?: Visual }

/**
 * A presenter for the generated slides: arrow keys or the buttons to move, F or the button for full screen, N for the speaker notes.
 * Printing lays every slide on its own landscape page, so "Save as PDF" gives the slide deck.
 */
export function Slideshow({ title, slides }: { title: string; slides: Slide[] }) {
  const [i, setI] = useState(0);
  const [notes, setNotes] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const last = slides.length - 1;

  const go = useCallback((n: number) => setI(Math.min(last, Math.max(0, n))), [last]);
  const full = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.current?.requestFullscreen?.();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); setI((c) => Math.min(last, c + 1)); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); setI((c) => Math.max(0, c - 1)); }
      else if (e.key === "f" || e.key === "F") full();
      else if (e.key === "n" || e.key === "N") setNotes((v) => !v);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last, full]);

  const s = slides[i];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-[13px] text-[var(--m-muted)]">Slide {i + 1} of {slides.length}. Arrow keys to move, F for full screen, N for speaker notes.</p>
        <div className="flex gap-2">
          <button type="button" className="o-btn-ghost inline-flex items-center gap-2" onClick={() => setNotes((v) => !v)} aria-pressed={notes}><StickyNote size={15} aria-hidden />Speaker notes</button>
          <button type="button" className="o-btn-ghost inline-flex items-center gap-2" onClick={full}><Maximize2 size={15} aria-hidden />Full screen</button>
          <button type="button" className="o-btn inline-flex items-center gap-2" onClick={() => window.print()}><Printer size={15} aria-hidden />Save slides as PDF</button>
        </div>
      </div>

      <div ref={stage} className="print:hidden flex flex-col bg-[var(--m-ground)] [&:fullscreen]:justify-center [&:fullscreen]:p-8">
        <section aria-label={`Slide ${i + 1}: ${s.title}`} aria-live="polite" className="st-slide mx-auto flex aspect-video w-full max-w-[1000px] flex-col justify-center rounded-2xl bg-[#123f34] p-[6%] text-[#eef6f2] shadow-xl [&:fullscreen]:max-w-none">
          <h2 className="st-serif text-[clamp(1.6rem,4vw,3rem)] font-semibold leading-tight">{s.title}</h2>
          {s.bullets.length > 0 && (
            <ul className="mt-[3%] max-w-[34ch] space-y-[1.2%] text-[clamp(1rem,2.2vw,1.6rem)] leading-snug sm:max-w-[48ch]">
              {s.bullets.map((b) => (
                <li key={b} className="flex gap-3"><span className="mt-[0.6em] h-2 w-2 shrink-0 rounded-full bg-[#f6df7a]" aria-hidden />{b}</li>
              ))}
            </ul>
          )}
          {s.visual && <div className="mt-[3%] max-w-full rounded-xl bg-[#eef1ed] p-1 text-[#0f1f1b]"><VisualFigure visual={s.visual} /></div>}
        </section>
        {notes && (
          <aside className="mx-auto mt-3 w-full max-w-[1000px] rounded-xl border border-[var(--m-rule)] bg-[#fff] p-4 text-[14.5px] leading-relaxed text-[var(--m-ink)]">
            <p className="font-extrabold">What to say</p>
            <p className="mt-1">{s.notes || "No speaker notes for this slide."}</p>
          </aside>
        )}
        <div className="mx-auto mt-4 flex w-full max-w-[1000px] items-center justify-between">
          <button type="button" className="o-btn-ghost inline-flex items-center gap-1" onClick={() => go(i - 1)} disabled={i === 0}><ChevronLeft size={16} aria-hidden />Previous</button>
          <ol className="flex gap-1.5" aria-label="Slides">
            {slides.map((sl, n) => (
              <li key={sl.title + n}>
                <button type="button" onClick={() => go(n)} aria-label={`Go to slide ${n + 1}`} aria-current={n === i ? "true" : undefined} className={`h-2.5 w-2.5 rounded-full ${n === i ? "bg-[var(--m-accent)]" : "bg-[var(--m-soft)]"}`} />
              </li>
            ))}
          </ol>
          <button type="button" className="o-btn-ghost inline-flex items-center gap-1" onClick={() => go(i + 1)} disabled={i === last}>Next<ChevronRight size={16} aria-hidden /></button>
        </div>
      </div>

      {/* print: one slide per landscape page, with its speaker notes underneath */}
      <div className="hidden print:block">
        <p className="mb-4 text-[11pt]">{title}</p>
        {slides.map((sl, n) => (
          <section key={sl.title + n} className="st-print-slide">
            <h2>{sl.title}</h2>
            <ul>{sl.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
            {sl.visual && <VisualFigure visual={sl.visual} />}
            {sl.notes && <p className="notes">Notes: {sl.notes}</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
