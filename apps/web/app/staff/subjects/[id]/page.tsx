import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { loadAssignment, loadCourseContent } from "@/lib/staff/assignments";
import { loadLatestDiagnostics } from "@/lib/staff/results";
import { loadCourseTopics } from "@/lib/staff/kit";
import { loadLabExperiments } from "@/lib/staff/lab";
import { loadPath } from "@/lib/staff/modules";
import { StartCheck } from "@/components/staff/StartCheck";
import { SubjectConfirm } from "@/components/staff/SubjectConfirm";
import { loadConfirmations } from "@/lib/staff/confirmation";
import { confirmationAllows } from "@/lib/staff/assess-rules";
import { PageHeader, Panel, Pill } from "@/components/org/ui";

export const metadata: Metadata = { title: "Subject — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;
const LEVEL_TONE = { foundation: "warn", developing: "info", proficient: "ok", expert: "ok" } as const;

export default async function StaffSubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { ctx, service } = await orgPageContext();
  const a = await loadAssignment(service, id);
  if (!a || a.membership_id !== ctx.membershipId) notFound();
  // an ended assignment (reassigned, or its curriculum replaced) must not keep showing the old subject from a bookmark or an open tab
  if (a.status !== "active") redirect("/staff");
  const [course, latest, kitUnits] = await Promise.all([loadCourseContent(service, a.course_id), loadLatestDiagnostics(service, ctx.membershipId), loadCourseTopics(service, a.course_id, ctx.membershipId)]);
  const topicsOf = new Map(kitUnits.map((u) => [u.id, u.topics]));
  if (!course) notFound();
  // a lab subject has experiments instead of units: its teaching material is one lab kit per experiment
  const isLab = course.units.length === 0 && course.experiments.length > 0;
  const unitModules = isLab ? [] : (await loadPath(service, ctx.membershipId)).find((s) => s.assignmentId === a.id)?.units ?? [];
  const experiments = isLab ? await loadLabExperiments(service, a.course_id, ctx.membershipId) : [];
  const conf = await loadConfirmations(service, [a.id]);
  const confirmation = conf.byId.get(a.id);
  const canCheck = confirmationAllows(confirmation?.confirmedAt ?? null, conf.available);
  const d = latest.get(a.id);
  const submitted = d?.status === "submitted" ? d : null;

  return (
    <>
      <Link href="/staff" className="mb-4 inline-flex items-center gap-1 font-lp-body text-[13px] text-app-muted hover:text-app-charcoal">
        <ArrowLeft className="h-4 w-4" aria-hidden /> My subjects
      </Link>
      <PageHeader title={course.title} subtitle={[course.code, course.credits ? `${course.credits} credits` : null, isLab ? `${course.experiments.length} experiments` : `${course.units.length} units`].filter(Boolean).join(" · ")} />

      <div className="grid gap-4 md:grid-cols-[1fr_300px]">
        <Panel title={isLab ? "Experiments and lab kits, from your college's curriculum" : "Units and teaching kits, from your college's curriculum"}>
          {isLab ? (
            <ol className="space-y-1">
              {experiments.map((x) => (
                <li key={x.id}>
                  <Link href={`/staff/lab/${x.id}`} className="flex items-start gap-2 rounded-md py-1.5 font-lp-body text-[13.5px] leading-snug text-app-charcoal hover:underline">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${x.done ? "bg-[var(--m-accent)]" : x.hasKit ? "border-2 border-[var(--m-accent)]" : "border-2 border-[var(--m-soft)]"}`} aria-hidden />
                    <span>{x.index}. {x.title}</span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : course.units.length === 0 ? (
            <p className="font-lp-body text-[13px] text-app-muted">The uploaded curriculum has no units for this subject yet.</p>
          ) : (
            <ol className="space-y-4">
              {course.units.map((u) => {
                const s = submitted?.unitScores?.[u.id];
                return (
                  <li key={u.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-lp-body text-[14px] font-bold text-app-charcoal">
                        Unit {u.unitNo}: {u.title}
                      </h3>
                      {s && (
                        <span className="shrink-0 font-lp-body text-[12px] text-app-muted">
                          {s.correct}/{s.total} right
                        </span>
                      )}
                    </div>
                    {(topicsOf.get(u.id) ?? []).length > 0 && (
                      <ul className="mt-1.5 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
                        {(topicsOf.get(u.id) ?? []).map((t) => (
                          <li key={t.id}>
                            <Link href={`/staff/kit/${t.id}`} className="flex items-start gap-2 rounded-md py-1 font-lp-body text-[13px] leading-snug text-app-charcoal hover:underline">
                              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${t.done ? "bg-[var(--m-accent)]" : t.hasKit ? "border-2 border-[var(--m-accent)]" : "border-2 border-[var(--m-soft)]"}`} aria-hidden />
                              {t.text}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <Panel title="Subject check">
          {submitted?.level ? (
            <div className="space-y-3">
              <Pill tone={LEVEL_TONE[submitted.level]}>{submitted.level}</Pill>
              <p className="o-serif text-[40px] leading-none text-app-charcoal">{Math.round(submitted.score ?? 0)}%</p>
              <p className="font-lp-body text-[12.5px] leading-relaxed text-app-muted">Units where you scored low are marked in the unit modules below. A new check always uses questions you have not seen.</p>
              <StartCheck assignmentId={a.id} label="Take another check" />
            </div>
          ) : !canCheck ? (
            <SubjectConfirm assignmentId={a.id} asked={confirmation?.clarificationNote ?? null} />
          ) : (
            <div className="space-y-3">
              <p className="font-lp-body text-[13px] leading-relaxed text-app-muted">15 questions across {isLab ? "the experiments" : "the units"} above, written for someone who {isLab ? "supervises this lab" : "teaches the subject"}. It shows where you are strong and where to build.</p>
              <StartCheck assignmentId={a.id} label={d?.status === "in_progress" ? "Resume the check" : "Start the check"} />
            </div>
          )}
        </Panel>
      </div>

      {unitModules.length > 0 && (
        <Panel title="Unit modules: understand it deeply before you teach it" className="mt-4">
          <p className="mb-2 font-lp-body text-[13px] text-app-muted">One module per unit, in order. Pass its short assessment to open the next.</p>
          <ol className="divide-y divide-app-border">
            {unitModules.map((u) => (
              <li key={u.unitId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                {u.locked ? <span className="font-lp-body text-[13.5px] text-app-muted">Unit {u.unitNo}: {u.title}</span> : <Link href={`/staff/units/${u.unitId}`} className="font-lp-body text-[13.5px] font-bold text-app-charcoal hover:underline">Unit {u.unitNo}: {u.title}</Link>}
                <span className="flex gap-2">{u.weak && <Pill tone="warn">Weak in your check</Pill>}<Pill tone={u.done ? "ok" : u.locked ? "neutral" : "info"}>{u.done ? "Passed" : u.locked ? "Locked" : "Open"}</Pill></span>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <p className="mt-4 font-lp-body text-[13px] text-app-muted">
        <Link href={course.branch ? `/org/students?branch=${encodeURIComponent(course.branch)}` : "/org/students"} className="font-bold underline">See the students of {course.branch ?? "this branch"}</Link>, with their profiles.
      </p>
    </>
  );
}
