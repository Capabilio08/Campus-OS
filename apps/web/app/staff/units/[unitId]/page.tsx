import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { loadModule, loadUnitForStaff, moduleHasVisuals } from "@/lib/staff/modules";
import { loadAttemptHistory, loadPassedUnits, loadSettings, orderedUnitIds } from "@/lib/staff/module-assessment";
import { isUnlocked } from "@/lib/staff/assess-rules";
import { PrepareModule, RefreshModule } from "@/components/staff/ModuleActions";
import { ModuleBody } from "@/components/staff/ModuleBody";
import { ActivityPing } from "@/components/staff/ActivityPing";

export const metadata: Metadata = { title: "Module — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;
const ASSESS_INTRO = (pass: number, max: number | null) => `Ten questions. You need ${pass}% to pass${max ? `, and you have ${max} attempts` : ""}.`;

export default async function StaffModulePage({ params }: { params: Promise<{ unitId: string }> }) {
  const { unitId } = await params;
  if (!UUID.test(unitId)) notFound();
  const { ctx, service } = await orgPageContext();
  const unit = await loadUnitForStaff(service, ctx.membershipId, unitId);
  if (!unit) notFound();
  // modules open in order: checked here on the server, and again by every API route
  const [order, passedUnits, settings] = await Promise.all([orderedUnitIds(service, unit.courseId), loadPassedUnits(service, ctx.membershipId, unit.courseId), loadSettings(service, ctx.institutionId)]);
  if (!isUnlocked(order, passedUnits, unit.unitId)) {
    return (
      <article className="st-sheet mx-auto max-w-[760px] p-8">
        <Link href="/staff" className="mb-4 inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />My subjects</Link>
        <h1 className="st-serif text-[26px] font-semibold leading-tight">This module is locked</h1>
        <p className="mt-2 max-w-[56ch] text-[15px] leading-relaxed text-[var(--m-muted)]">Modules open in order. Pass the assessment of the module before this one ({settings.passPercent}% or more) and Unit {unit.unitNo}: {unit.unitTitle} opens.</p>
        <Link href="/staff" className="o-btn mt-5 inline-block">Back to My subjects</Link>
      </article>
    );
  }
  const [mod, history] = await Promise.all([loadModule(service, unit.unitId), loadAttemptHistory(service, ctx.membershipId, unit.unitId)]);
  const done = passedUnits.has(unit.unitId);

  return (
    <article className="st-sheet st-lecture mx-auto max-w-[900px] p-8">
      <Link href="/staff" className="mb-4 inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />My subjects</Link>
      <p className="text-[13px] text-[var(--m-muted)]">{unit.courseTitle}, Unit {unit.unitNo}: {unit.unitTitle}</p>
      <h1 className="st-serif mt-1 max-w-[28ch] text-[30px] font-semibold leading-[1.15]">{mod?.title ?? unit.unitTitle}</h1>

      {!mod ? (
        <div className="mt-8 rounded-xl border border-dashed border-[var(--m-soft)] p-6">
          <p className="max-w-[58ch] text-[15px] leading-relaxed">This module covers {unit.topics.length > 0 ? unit.topics.slice(0, 5).join(", ") + (unit.topics.length > 5 ? " and more" : "") : "the unit"}. Capabilio writes it for you: the concepts in simple terms, what older textbooks teach against what is done today, how to teach the hard parts, and a task to try. You only wait the first time.</p>
          <div className="mt-4"><PrepareModule unitId={unit.unitId} /></div>
        </div>
      ) : (
        <>
          {done && <p className="mt-4 inline-block rounded-lg bg-[var(--m-accent-soft)] px-3 py-1.5 text-[13.5px] font-bold text-[var(--m-accent-ink)]">You passed this module&apos;s assessment.</p>}
          {!moduleHasVisuals(mod) && <div className="mt-4"><RefreshModule unitId={unit.unitId} /></div>}
          <ActivityPing />
          <ModuleBody mod={mod} />

          <section className="mt-8 rounded-xl border border-[var(--m-accent)] p-5">
            <h2 className="st-serif text-[20px] font-semibold">Module assessment</h2>
            <p className="mt-1 max-w-[60ch] text-[14.5px] leading-relaxed text-[var(--m-muted)]">{ASSESS_INTRO(settings.passPercent, settings.maxAttempts)} Pass to open the next module. After you submit, you see every correct answer with its explanation.</p>
            <Link href={`/staff/units/${unit.unitId}/assessment`} className="o-btn mt-4 inline-block">{done ? "Take it again" : history.length > 0 ? "Try the assessment again" : "Take the assessment"}</Link>
            {history.length > 0 && (
              <ul className="mt-4 space-y-1 text-[13.5px]">
                {history.map((h) => <li key={h.attemptNo}>Attempt {h.attemptNo}: <span className="font-bold">{h.percentage}%</span>, {h.passed ? "passed" : "not passed"}, {new Date(h.submittedAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}</li>)}
              </ul>
            )}
          </section>
          <p className="mt-6 text-[13.5px] text-[var(--m-muted)]">Ready to teach it? Open a topic&apos;s teaching kit from <Link href="/staff" className="underline">My subjects</Link> for notes and slides.</p>
        </>
      )}
    </article>
  );
}
