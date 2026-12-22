import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { loadSettings } from "@/lib/staff/module-assessment";
import { isTrackModuleOpen, loadPassedTrackModules, loadTrackModule } from "@/lib/staff/track-modules";
import { findModule } from "@/lib/staff/tracks";
import { ModuleBody } from "@/components/staff/ModuleBody";
import { ActivityPing } from "@/components/staff/ActivityPing";
import { PrepareTrackModule } from "@/components/staff/ModuleActions";

export const metadata: Metadata = { title: "Module — Capabilio Staff" };

export default async function StaffTrackModulePage({ params }: { params: Promise<{ moduleKey: string }> }) {
  const { moduleKey } = await params;
  const { ctx, service } = await orgPageContext();
  // only a module of this person's own branch tracks
  const found = findModule(ctx.branch, moduleKey);
  if (!found) notFound();
  const [passed, settings, mod] = await Promise.all([loadPassedTrackModules(service, ctx.membershipId), loadSettings(service, ctx.institutionId), loadTrackModule(service, moduleKey)]);
  const back = <Link href="/staff/learning" className="mb-4 inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />Learning</Link>;
  if (!isTrackModuleOpen(found.track, passed, moduleKey)) {
    return (
      <article className="st-sheet mx-auto max-w-[760px] p-8">
        {back}
        <h1 className="st-serif text-[26px] font-semibold leading-tight">This module is locked</h1>
        <p className="mt-2 text-[15px] text-[var(--m-muted)]">Pass the module before it in {found.track.title} ({settings.passPercent}% or more) and this one opens.</p>
      </article>
    );
  }
  const done = passed.has(moduleKey);
  return (
    <article className="st-sheet st-lecture mx-auto max-w-[900px] p-8">
      {back}
      <p className="text-[13px] text-[var(--m-muted)]">{found.track.title}, module {found.index + 1} of {found.track.modules.length}</p>
      <h1 className="st-serif mt-1 max-w-[28ch] text-[30px] font-semibold leading-[1.15]">{found.module.title}</h1>
      <p className="mt-2 text-[13px] text-[var(--m-muted)]">Skills: {found.module.skills.join(", ")}</p>
      {!mod ? (
        <div className="mt-8 rounded-xl border border-dashed border-[var(--m-soft)] p-6">
          <p className="max-w-[58ch] text-[15px] leading-relaxed">The core ideas in plain words, what professionals do today, something to build in a few hours, and how to bring it to your students. Written the first time someone opens it, then shared.</p>
          <div className="mt-4"><PrepareTrackModule moduleKey={moduleKey} /></div>
        </div>
      ) : (
        <>
          <ActivityPing />
          {done && <p className="mt-4 inline-block rounded-lg bg-[var(--m-accent-soft)] px-3 py-1.5 text-[13.5px] font-bold text-[var(--m-accent-ink)]">You passed this module.</p>}
          <ModuleBody mod={mod} />
          <section className="mt-8 rounded-xl border border-[var(--m-accent)] p-5">
            <h2 className="st-serif text-[20px] font-semibold">Module assessment</h2>
            <p className="mt-1 text-[14.5px] text-[var(--m-muted)]">Ten questions, {settings.passPercent}% to pass. Answers and explanations are shown after you submit.</p>
            <Link href={`/staff/learning/${moduleKey}/assessment`} className="o-btn mt-4 inline-block">{done ? "Take it again" : "Take the assessment"}</Link>
          </section>
        </>
      )}
    </article>
  );
}
