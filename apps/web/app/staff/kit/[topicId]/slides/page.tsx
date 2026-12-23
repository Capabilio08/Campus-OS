import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { loadKit, loadTopicForStaff } from "@/lib/staff/kit";
import { Slideshow } from "@/components/staff/Slideshow";

export const metadata: Metadata = { title: "Slides — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function StaffKitSlidesPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  if (!UUID.test(topicId)) notFound();
  const { ctx, service } = await orgPageContext();
  const topic = await loadTopicForStaff(service, ctx.membershipId, topicId);
  if (!topic) notFound();
  const kit = await loadKit(service, topic.topicId);
  if (!kit) notFound();

  return (
    <>
      <Link href={`/staff/kit/${topic.topicId}`} className="mb-4 inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)] print:hidden"><ArrowLeft size={15} aria-hidden />Back to the kit</Link>
      <h1 className="st-serif mb-4 text-[26px] font-semibold leading-tight print:hidden">{topic.topic}</h1>
      <Slideshow title={`${topic.courseTitle}: ${topic.topic}`} slides={kit.slides} />
    </>
  );
}
