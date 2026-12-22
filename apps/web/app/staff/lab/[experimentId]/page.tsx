import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { experimentTitle, loadExperimentForStaff, loadLabExperiments, loadLabKit } from "@/lib/staff/lab";
import { LabKitContent } from "@/components/staff/LabKitContent";
import { MarkLabPrepared, PrepareLabKit } from "@/components/staff/LabActions";

export const metadata: Metadata = { title: "Lab kit — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function StaffLabKitPage({ params }: { params: Promise<{ experimentId: string }> }) {
  const { experimentId } = await params;
  if (!UUID.test(experimentId)) notFound();
  const { ctx, service } = await orgPageContext();
  const exp = await loadExperimentForStaff(service, ctx.membershipId, experimentId);
  if (!exp) notFound();
  const [kit, list] = await Promise.all([loadLabKit(service, exp.experimentId), loadLabExperiments(service, exp.courseId, ctx.membershipId)]);
  const done = list.find((x) => x.id === exp.experimentId)?.done ?? false;

  return (
    <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
      <aside className="st-sheet h-fit max-h-[calc(100vh-7rem)] overflow-y-auto p-4 lg:sticky lg:top-24" aria-label={`${exp.courseTitle} experiments`}>
        <p className="px-2 text-[14px] font-extrabold">{exp.courseTitle}</p>
        <ul className="mt-2 space-y-0.5">
          {list.map((x) => {
            const on = x.id === exp.experimentId;
            return (
              <li key={x.id}>
                <Link href={`/staff/lab/${x.id}`} aria-current={on ? "page" : undefined} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] leading-snug ${on ? "bg-[var(--m-accent-soft)] font-bold text-[var(--m-accent-ink)]" : "hover:bg-[var(--m-ground)]"}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${x.done ? "bg-[var(--m-accent)]" : x.hasKit ? "border-2 border-[var(--m-accent)]" : "border-2 border-[var(--m-soft)]"}`} aria-hidden />
                  <span>{x.index}. {x.title}<span className="sr-only">{x.done ? ", prepared" : x.hasKit ? ", kit ready" : ", no kit yet"}</span></span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 px-2 text-[12px] text-[var(--m-muted)]">Filled dot: prepared. Ring: kit ready.</p>
      </aside>

      <article className="st-sheet st-lecture p-8">
        <p className="text-[13px] text-[var(--m-muted)]">{exp.courseTitle}, experiment {exp.index}</p>
        <h1 className="st-serif mt-1 max-w-[30ch] text-[28px] font-semibold leading-[1.15]">{experimentTitle(exp.text)}</h1>
        {exp.text.length > 90 && <p className="mt-3 max-w-[70ch] text-[13.5px] leading-relaxed text-[var(--m-muted)]"><span className="font-bold text-[var(--m-ink)]">In your syllabus: </span>{exp.text}</p>}
        {kit ? (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={`/staff/lab/${exp.experimentId}/notes`} className="o-btn-ghost inline-flex items-center gap-2"><FileText size={15} aria-hidden />Notes as PDF</Link>
              <MarkLabPrepared experimentId={exp.experimentId} done={done} />
            </div>
            <div className="mt-8"><LabKitContent kit={kit} /></div>
          </>
        ) : (
          <div className="mt-8 rounded-xl border border-dashed border-[var(--m-soft)] p-6">
            <p className="max-w-[56ch] text-[15px] leading-relaxed">No lab kit for this experiment yet. Capabilio writes the aim, requirements, procedure, what to record, precautions, common mistakes and viva questions from your syllabus. You only wait the first time.</p>
            <div className="mt-4"><PrepareLabKit experimentId={exp.experimentId} /></div>
          </div>
        )}
      </article>
    </div>
  );
}
