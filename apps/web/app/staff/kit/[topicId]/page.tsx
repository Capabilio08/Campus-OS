import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Presentation } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { kitHasVisuals, loadCourseTopics, loadKit, loadTopicForStaff } from "@/lib/staff/kit";
import { KitContent } from "@/components/staff/KitContent";
import { MarkPrepared, PrepareKit, RefreshKit } from "@/components/staff/KitActions";

export const metadata: Metadata = { title: "Teaching kit — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function StaffKitPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  if (!UUID.test(topicId)) notFound();
  const { ctx, service } = await orgPageContext();
  const topic = await loadTopicForStaff(service, ctx.membershipId, topicId);
  if (!topic) notFound();
  const [kit, units] = await Promise.all([loadKit(service, topic.topicId), loadCourseTopics(service, topic.courseId, ctx.membershipId)]);
  const done = units.flatMap((u) => u.topics).find((t) => t.id === topic.topicId)?.done ?? false;

  return (
    <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
      <aside className="st-sheet h-fit max-h-[calc(100vh-7rem)] overflow-y-auto p-4 lg:sticky lg:top-24" aria-label={`${topic.courseTitle} syllabus`}>
        <p className="px-2 text-[14px] font-extrabold">{topic.courseTitle}</p>
        <div className="mt-2 space-y-3">
          {units.map((u) => (
            <div key={u.id}>
              <p className="px-2 text-[12.5px] font-bold text-[var(--m-muted)]">Unit {u.unitNo}: {u.title}</p>
              <ul className="mt-1 space-y-0.5">
                {u.topics.map((t) => {
                  const on = t.id === topic.topicId;
                  return (
                    <li key={t.id}>
                      <Link href={`/staff/kit/${t.id}`} aria-current={on ? "page" : undefined} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] leading-snug ${on ? "bg-[var(--m-accent-soft)] font-bold text-[var(--m-accent-ink)]" : "text-[var(--m-ink)] hover:bg-[var(--m-ground)]"}`}>
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${t.done ? "bg-[var(--m-accent)]" : t.hasKit ? "border-2 border-[var(--m-accent)]" : "border-2 border-[var(--m-soft)]"}`} aria-hidden />
                        <span>{t.text}<span className="sr-only">{t.done ? ", prepared" : t.hasKit ? ", kit ready" : ", no kit yet"}</span></span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-3 px-2 text-[12px] text-[var(--m-muted)]">Filled dot: prepared. Ring: kit ready.</p>
      </aside>

      <article className="st-sheet st-lecture p-8">
        <header>
          <p className="text-[13px] text-[var(--m-muted)]">Unit {topic.unitNo}: {topic.unitTitle}</p>
          <h1 className="st-serif mt-1 max-w-[26ch] text-[30px] font-semibold leading-[1.15]">{topic.topic}</h1>
          {kit ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={`/staff/kit/${topic.topicId}/notes`} className="o-btn-ghost inline-flex items-center gap-2"><FileText size={15} aria-hidden />Notes as PDF</Link>
              <Link href={`/staff/kit/${topic.topicId}/slides`} className="o-btn inline-flex items-center gap-2"><Presentation size={15} aria-hidden />Open slides</Link>
              <MarkPrepared topicId={topic.topicId} done={done} />
              {!kitHasVisuals(kit) && <RefreshKit topicId={topic.topicId} />}
            </div>
          ) : null}
        </header>

        {kit ? (
          <div className="mt-8"><KitContent kit={kit} /></div>
        ) : (
          <div className="mt-8 rounded-xl border border-dashed border-[var(--m-soft)] p-6">
            <p className="max-w-[56ch] text-[15px] leading-relaxed">No kit for this topic yet. Capabilio writes a simple explanation, lecture notes, slides, a plan for the hour and exam questions from your syllabus. You only wait the first time; after that it is saved for everyone who teaches this subject.</p>
            <div className="mt-4"><PrepareKit topicId={topic.topicId} /></div>
          </div>
        )}
      </article>
    </div>
  );
}
