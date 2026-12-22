import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { loadModule, loadUnitForStaff } from "@/lib/staff/modules";
import { loadPassedUnits, loadSettings, orderedUnitIds } from "@/lib/staff/module-assessment";
import { isUnlocked } from "@/lib/staff/assess-rules";
import { ModuleAssessmentRunner } from "@/components/staff/ModuleAssessmentRunner";

export const metadata: Metadata = { title: "Module assessment — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function StaffModuleAssessmentPage({ params }: { params: Promise<{ unitId: string }> }) {
  const { unitId } = await params;
  if (!UUID.test(unitId)) notFound();
  const { ctx, service } = await orgPageContext();
  const unit = await loadUnitForStaff(service, ctx.membershipId, unitId);
  if (!unit) notFound();
  const [order, passed, settings, mod] = await Promise.all([orderedUnitIds(service, unit.courseId), loadPassedUnits(service, ctx.membershipId, unit.courseId), loadSettings(service, ctx.institutionId), loadModule(service, unit.unitId)]);
  // locked, or the module has not been opened yet: the page does not offer an assessment (the API refuses it as well)
  if (!isUnlocked(order, passed, unit.unitId) || !mod) redirect(`/staff/units/${unit.unitId}`);
  const i = order.indexOf(unit.unitId);
  const next = i >= 0 && i < order.length - 1 ? `/staff/units/${order[i + 1]}` : null;

  return (
    <div className="mx-auto max-w-[760px]">
      <Link href={`/staff/units/${unit.unitId}`} className="mb-4 inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />Back to the module</Link>
      <h1 className="st-serif text-[30px] font-semibold leading-tight">Assessment: {mod.title}</h1>
      <p className="mb-5 mt-1 text-[14px] text-[var(--m-muted)]">{unit.courseTitle}, Unit {unit.unitNo}</p>
      <ModuleAssessmentRunner endpoint="/api/staff/module-assessment" target={{ unitId: unit.unitId }} moduleHref={`/staff/units/${unit.unitId}`} passMark={settings.passPercent} nextHref={next} />
    </div>
  );
}
