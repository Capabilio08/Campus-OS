import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { experimentTitle, loadExperimentForStaff, loadLabKit } from "@/lib/staff/lab";
import { LabKitContent } from "@/components/staff/LabKitContent";
import { PrintButton } from "@/components/staff/KitActions";

export const metadata: Metadata = { title: "Lab notes — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function StaffLabNotesPage({ params }: { params: Promise<{ experimentId: string }> }) {
  const { experimentId } = await params;
  if (!UUID.test(experimentId)) notFound();
  const { ctx, service } = await orgPageContext();
  const exp = await loadExperimentForStaff(service, ctx.membershipId, experimentId);
  if (!exp) notFound();
  const kit = await loadLabKit(service, exp.experimentId);
  if (!kit) notFound();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/staff/lab/${exp.experimentId}`} className="inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />Back to the lab kit</Link>
        <div className="flex items-center gap-3">
          <p className="text-[13px] text-[var(--m-muted)]">In the print window, choose &ldquo;Save as PDF&rdquo;.</p>
          <PrintButton label="Save notes as PDF" />
        </div>
      </div>
      <article className="st-sheet st-lecture mx-auto max-w-[820px] p-8">
        <p className="text-[13px] text-[var(--m-muted)]">{exp.courseTitle}, experiment {exp.index}</p>
        <h1 className="st-serif mt-1 text-[28px] font-semibold leading-[1.15]">{experimentTitle(exp.text)}</h1>
        <div className="mt-8"><LabKitContent kit={kit} /></div>
      </article>
    </>
  );
}
