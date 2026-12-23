import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { loadSettings } from "@/lib/staff/module-assessment";
import { isTrackModuleOpen, loadPassedTrackModules, loadTrackModule } from "@/lib/staff/track-modules";
import { findModule } from "@/lib/staff/tracks";
import { ModuleAssessmentRunner } from "@/components/staff/ModuleAssessmentRunner";

export const metadata: Metadata = { title: "Assessment — Capabilio Staff" };

export default async function StaffTrackAssessmentPage({ params }: { params: Promise<{ moduleKey: string }> }) {
  const { moduleKey } = await params;
  const { ctx, service } = await orgPageContext();
  const found = findModule(ctx.branch, moduleKey);
  if (!found) notFound();
  const [passed, settings, mod] = await Promise.all([loadPassedTrackModules(service, ctx.membershipId), loadSettings(service, ctx.institutionId), loadTrackModule(service, moduleKey)]);
  if (!isTrackModuleOpen(found.track, passed, moduleKey) || !mod) redirect(`/staff/learning/${moduleKey}`);
  const next = found.track.modules[found.index + 1];
  return (
    <div className="mx-auto max-w-[760px]">
      <Link href={`/staff/learning/${moduleKey}`} className="mb-4 inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />Back to the module</Link>
      <h1 className="st-serif text-[30px] font-semibold leading-tight">Assessment: {found.module.title}</h1>
      <p className="mb-5 mt-1 text-[14px] text-[var(--m-muted)]">{found.track.title}</p>
      <ModuleAssessmentRunner endpoint="/api/staff/track" target={{ moduleKey }} moduleHref={`/staff/learning/${moduleKey}`} passMark={settings.passPercent} nextHref={next ? `/staff/learning/${next.key}` : null} />
    </div>
  );
}
