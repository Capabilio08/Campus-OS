import type { Kit } from "@/lib/staff/kit";
import { VisualFigure } from "./Visual";

/** The body of a teaching kit. Shared by the kit page and the printable notes so the two never drift apart. */
export function KitContent({ kit, includeSlidesOutline = false }: { kit: Kit; includeSlidesOutline?: boolean }) {
  return (
    <>
      <section>
        <h3 className="st-serif text-[19px] font-semibold">Say it simply</h3>
        <p className="st-serif mt-2 max-w-[60ch] text-[19px] leading-[1.6]">{kit.simple}</p>
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">The lesson, step by step</h3>
        <div className="mt-3 space-y-5">
          {kit.lesson.map((s) => (
            <div key={s.heading}>
              <h4 className="text-[15px] font-extrabold">{s.heading}</h4>
              <p className="mt-1 max-w-[66ch] text-[15px] leading-[1.75]">{s.body}</p>
              {s.visual && <VisualFigure visual={s.visual} />}
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">The ideas to land</h3>
        <ul className="mt-3 space-y-4">
          {kit.keyIdeas.map((k) => (
            <li key={k.idea}>
              <p className="st-serif max-w-[62ch] text-[16.5px] leading-[1.6]"><span className="st-mark">{k.idea}</span></p>
              <p className="mt-1 max-w-[62ch] text-[13.5px] leading-relaxed text-[var(--m-muted)]">{k.why}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">What students usually get wrong</h3>
        <ul className="mt-3 space-y-2">
          {kit.misconceptions.map((m) => (
            <li key={m} className="flex max-w-[66ch] gap-3 text-[14.5px] leading-relaxed"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--app-rose)]" aria-hidden />{m}</li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">The hour</h3>
        <ol className="mt-3 divide-y divide-[var(--m-rule)] rounded-xl border border-[var(--m-rule)]">
          {kit.plan.map((p) => (
            <li key={p.at} className="grid gap-1 px-4 py-3 sm:grid-cols-[110px_1fr] sm:gap-4">
              <span className="text-[13px] font-extrabold text-[var(--m-accent-ink)]">{p.at}</span>
              <span className="text-[14.5px] leading-relaxed">{p.step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-8 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="st-serif text-[19px] font-semibold">For the board</h3>
          <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl bg-[#123f34] p-4 text-[13.5px] leading-[1.9] text-[#e8f3ee] print:bg-transparent print:text-[#000] print:border print:border-[#999]" aria-label="Board notes">{kit.boardNotes.join("\n")}</pre>
        </div>
        <div>
          <h3 className="st-serif text-[19px] font-semibold">Questions for the exam</h3>
          <ul className="mt-3 space-y-2.5">{kit.examQuestions.map((q) => <li key={q} className="text-[14px] leading-relaxed">{q}</li>)}</ul>
        </div>
      </section>

      {includeSlidesOutline && (
        <section className="mt-8">
          <h3 className="st-serif text-[19px] font-semibold">Slide outline</h3>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-[14px]">{kit.slides.map((s) => <li key={s.title}>{s.title}</li>)}</ol>
        </section>
      )}

      {kit.reading.length > 0 && <p className="mt-8 border-t border-[var(--m-rule)] pt-4 text-[13px] text-[var(--m-muted)]">Further reading: {kit.reading.join("; ")}.</p>}
      <p className="mt-2 text-[12px] text-[var(--m-off)]">Drafted by Capabilio from your college&apos;s syllabus. Read it through and correct anything before you teach from it.</p>
    </>
  );
}
