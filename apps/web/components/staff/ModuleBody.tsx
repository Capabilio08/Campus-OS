import { ArrowRight } from "lucide-react";
import type { UnitModule } from "@/lib/staff/modules";
import { VisualFigure } from "./Visual";

const H = ({ id, children }: { id: string; children: string }) => <h2 id={id} className="st-serif scroll-mt-24 text-[22px] font-semibold">{children}</h2>;

/** The reading part of a module, shared by subject unit modules and branch-track modules so the two look and behave the same. */
export function ModuleBody({ mod }: { mod: UnitModule }) {
  const sections = [
    ["concepts", "Concepts", mod.simplified.length],
    ["today", "Then and now", mod.textbookVsToday.length],
    ["new", "New in the field", mod.newInTheField.length],
    ["teach", "Teach it", mod.teachItThisWay.length],
    ["build", "Build it", mod.tryIt.steps.length],
    ["check", "Check yourself", mod.checkYourself.length],
  ] as const;
  return (
    <>
      <p className="mt-6 border-l-4 border-[var(--m-accent)]! pl-4 text-[17px] leading-[1.7]">{mod.whyItMatters}</p>

      <nav aria-label="In this module" className="sticky top-[64px] z-10 -mx-2 mt-6 flex gap-1.5 overflow-x-auto bg-[var(--m-sheet)] px-2 py-2">
        {sections.map(([id, label, n]) => (
          <a key={id} href={`#${id}`} className="whitespace-nowrap rounded-full border border-[var(--m-rule)]! px-3 py-1.5 text-[12.5px] font-bold hover:border-[var(--m-accent)]! hover:bg-[var(--m-accent-soft)]">
            {label} <span className="tabular-nums text-[var(--m-muted)]">{n}</span>
          </a>
        ))}
      </nav>

      <section className="mt-8">
        <H id="concepts">The concepts, simplified</H>
        <ol className="mt-4 space-y-4">
          {mod.simplified.map((s, i) => (
            <li key={s.heading} className="rounded-2xl border border-[var(--m-rule)]! p-5">
              <h3 className="flex items-center gap-3 text-[16px] font-extrabold">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--m-accent)] text-[14px] text-[#fff]" aria-hidden>{i + 1}</span>
                {s.heading}
              </h3>
              <p className="mt-2 max-w-[66ch] text-[15px] leading-[1.75]">{s.body}</p>
              {s.visual && <VisualFigure visual={s.visual} />}
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10">
        <H id="today">What textbooks teach, and what is done today</H>
        <ul className="mt-4 space-y-3">
          {mod.textbookVsToday.map((r) => (
            <li key={r.older} className="grid items-stretch gap-2 md:grid-cols-[1fr_auto_1fr]">
              <p className="rounded-xl border border-dashed border-[var(--m-soft)]! p-4 text-[14px] leading-relaxed text-[var(--m-muted)]"><span className="block text-[12px] font-extrabold">Older books</span>{r.older}</p>
              <ArrowRight className="hidden self-center text-[var(--m-accent)] md:block" size={20} aria-hidden />
              <p className="rounded-xl bg-[var(--m-accent-soft)] p-4 text-[14px] leading-relaxed text-[var(--m-accent-ink)]"><span className="block text-[12px] font-extrabold">Today</span>{r.today}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <H id="new">New in the field</H>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {mod.newInTheField.map((n) => (
            <li key={n.item} className="rounded-2xl border-t-4 border-[var(--m-accent)]! bg-[var(--m-ground)] p-4">
              <p className="text-[15px] font-extrabold leading-snug">{n.item}</p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--m-muted)]">{n.detail}</p>
            </li>
          ))}
        </ul>
        {mod.confirmBeforeTeaching.length > 0 && (
          <div className="mt-4 rounded-xl bg-[var(--app-orange-container)] p-4 text-[var(--app-orange)]">
            <p className="text-[13.5px] font-extrabold">Confirm these before you teach them</p>
            <p className="mt-1 text-[13px]">Capabilio writes from what its model knew at training and cannot browse. The items below are the ones most likely to have moved on.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px]">{mod.confirmBeforeTeaching.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        )}
      </section>

      <section className="mt-10">
        <H id="teach">Teach it this way</H>
        <ul className="mt-4 space-y-3">
          {mod.teachItThisWay.map((t) => (
            <li key={t.idea} className="rounded-2xl border border-[var(--m-rule)]! p-5">
              <p className="text-[15px] font-bold"><span className="st-mark">{t.idea}</span></p>
              <p className="mt-1.5 max-w-[66ch] text-[14.5px] leading-relaxed">{t.how}</p>
              {t.visual && <VisualFigure visual={t.visual} />}
            </li>
          ))}
        </ul>
      </section>

      <section className="st-night mt-10 rounded-3xl p-6">
        <H id="build">Build it yourself</H>
        <p className="mt-2 max-w-[66ch] text-[15px] leading-relaxed opacity-90">{mod.tryIt.task}</p>
        <ol className="mt-5">
          {mod.tryIt.steps.map((s, i) => (
            <li key={s} className="relative flex gap-3 pb-4 last:pb-0">
              {i < mod.tryIt.steps.length - 1 && <span className="absolute bottom-0 left-[13px] top-7 w-0.5 bg-[rgb(255_255_255/0.22)]" aria-hidden />}
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#8fe0c4] text-[12.5px] font-extrabold text-[#0f1f1b]" aria-hidden>{i + 1}</span>
              <p className="pt-0.5 text-[14.5px] leading-relaxed">{s}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10">
        <H id="check">Check yourself</H>
        <ul className="mt-4 grid items-start gap-3 sm:grid-cols-2">
          {mod.checkYourself.map((c) => (
            <li key={c.q}>
              <details className="rounded-2xl border border-[var(--m-rule)]! p-4 open:border-[var(--m-accent)]! open:bg-[var(--m-accent-soft)]">
                <summary className="cursor-pointer text-[14.5px] font-bold leading-snug">{c.q}</summary>
                <p className="mt-2 text-[14px] leading-relaxed">{c.a}</p>
              </details>
            </li>
          ))}
        </ul>
      </section>

      {mod.reading.length > 0 && <p className="mt-8 border-t border-[var(--m-rule)]! pt-4 text-[13px] text-[var(--m-muted)]">Further reading: {mod.reading.join("; ")}.</p>}
    </>
  );
}
