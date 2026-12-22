import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { loadKit, loadTopicForStaff } from "@/lib/staff/kit";
import { KitContent } from "@/components/staff/KitContent";
import { PrintButton } from "@/components/staff/KitActions";

export const metadata: Metadata = { title: "Lecture notes — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function StaffKitNotesPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  if (!UUID.test(topicId)) notFound();
  const { ctx, service } = await orgPageContext();
  const topic = await loadTopicForStaff(service, ctx.membershipId, topicId);
  if (!topic) notFound();
  const kit = await loadKit(service, topic.topicId);
  if (!kit) notFound();

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/staff/kit/${topic.topicId}`} className="inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />Back to the kit</Link>
        <div className="flex items-center gap-3">
          <p className="text-[13px] text-[var(--m-muted)]">In the print window, choose &ldquo;Save as PDF&rdquo;.</p>
          <PrintButton label="Save notes as PDF" />
        </div>
      </div>
      <article className="st-sheet st-lecture mx-auto max-w-[820px] p-8">
        <p className="text-[13px] text-[var(--m-muted)]">{topic.courseTitle}, Unit {topic.unitNo}: {topic.unitTitle}</p>
        <h1 className="st-serif mt-1 text-[30px] font-semibold leading-[1.15]">{topic.topic}</h1>
        <p className="mt-1 text-[13px] text-[var(--m-muted)]">Lecture notes</p>
        <div className="mt-8"><KitContent kit={kit} includeSlidesOutline /></div>
      </article>
    </>
  );
}
