import type { LabKit } from "@/lib/staff/lab";
import { VisualFigure } from "./Visual";

const List = ({ items }: { items: string[] }) => (
  <ul className="mt-2 space-y-1.5">{items.map((i) => <li key={i} className="flex max-w-[66ch] gap-3 text-[14.5px] leading-relaxed"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--m-accent)]" aria-hidden />{i}</li>)}</ul>
);

/** The body of a lab kit, shared by the kit page and the printable notes. */
export function LabKitContent({ kit }: { kit: LabKit }) {
  return (
    <>
      <section>
        <h3 className="st-serif text-[19px] font-semibold">Aim</h3>
        <p className="st-serif mt-2 max-w-[60ch] text-[18px] leading-[1.6]">{kit.aim}</p>
        <h4 className="mt-4 text-[14px] font-extrabold">Students will learn to</h4>
        <List items={kit.whatStudentsLearn} />
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">You need</h3>
        <List items={kit.requirements} />
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">Say before starting</h3>
        <p className="mt-2 max-w-[66ch] text-[15px] leading-[1.75]">{kit.theory}</p>
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">Procedure</h3>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14.5px] leading-relaxed marker:font-bold">{kit.procedure.map((s) => <li key={s} className="max-w-[66ch] pl-1">{s}</li>)}</ol>
        {kit.visual && <VisualFigure visual={kit.visual} />}
      </section>

      <section className="mt-8 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="st-serif text-[19px] font-semibold">Students record</h3>
          <List items={kit.record} />
        </div>
        <div>
          <h3 className="st-serif text-[19px] font-semibold">A correct result</h3>
          <p className="mt-2 text-[14.5px] leading-relaxed">{kit.expected}</p>
        </div>
      </section>

      <section className="mt-8 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="st-serif text-[19px] font-semibold">Precautions</h3>
          <List items={kit.precautions} />
        </div>
        <div>
          <h3 className="st-serif text-[19px] font-semibold">What students usually get wrong</h3>
          <ul className="mt-2 space-y-1.5">{kit.commonMistakes.map((m) => <li key={m} className="flex gap-3 text-[14.5px] leading-relaxed"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--app-rose)]" aria-hidden />{m}</li>)}</ul>
        </div>
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">Viva questions</h3>
        <ul className="mt-3 space-y-2">
          {kit.viva.map((v) => (
            <li key={v.q}>
              <details className="rounded-xl border border-[var(--m-rule)] px-4 py-3 print:open">
                <summary className="cursor-pointer text-[14.5px] font-bold leading-snug">{v.q}</summary>
                <p className="mt-2 max-w-[66ch] text-[14.5px] leading-relaxed text-[var(--m-muted)]">{v.a}</p>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h3 className="st-serif text-[19px] font-semibold">For stronger students</h3>
        <p className="mt-2 max-w-[66ch] text-[14.5px] leading-relaxed">{kit.extension}</p>
      </section>
      <p className="mt-8 text-[12px] text-[var(--m-off)]">Drafted by Capabilio from your college&apos;s syllabus. Check values, ratings and safety points against your lab manual before the session.</p>
    </>
  );
}
