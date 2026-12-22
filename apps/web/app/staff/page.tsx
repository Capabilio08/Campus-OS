import type { Metadata } from "next";
import Link from "next/link";
import { orgPageContext } from "@/lib/org/page";
import { loadMyAssignments } from "@/lib/staff/assignments";
import { loadLatestDiagnostics } from "@/lib/staff/results";
import { loadConfirmations } from "@/lib/staff/confirmation";
import { EmptyState, PageHeader, Pill } from "@/components/org/ui";

export const metadata: Metadata = { title: "My subjects — Capabilio Staff" };

const LEVEL_TONE = { foundation: "warn", developing: "info", proficient: "ok", expert: "ok" } as const;

export default async function StaffHomePage() {
  const { ctx, service } = await orgPageContext();
  const [assignments, latest] = await Promise.all([loadMyAssignments(service, ctx.membershipId), loadLatestDiagnostics(service, ctx.membershipId)]);
  const conf = await loadConfirmations(service, assignments.map((a) => a.id));
  return (
    <>
      <PageHeader title="My subjects" subtitle="The subjects your Head of Department has given you to teach. Take the subject check for each one and Capabilio builds your learning modules from the result." />
      {assignments.length === 0 ? (
        <EmptyState title="No subjects assigned yet" body="Your Head of Department assigns subjects from the college's uploaded curriculum. They will appear here as soon as they do." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {assignments.map((a) => {
            const d = latest.get(a.id);
            const needsConfirm = conf.available && !conf.byId.get(a.id)?.confirmedAt;
            return (
              <li key={a.id}>
                <Link href={`/staff/subjects/${a.id}`} className="o-card o-lift block p-5">
                  <p className="font-lp-body text-[11px] font-bold uppercase tracking-wide text-app-muted">
                    Year {a.studyYear}
                    {a.section ? ` · Section ${a.section}` : ""} · {a.academicYear}
                  </p>
                  <h2 className="o-serif mt-1 text-[22px] leading-tight text-app-charcoal">{a.courseTitle}</h2>
                  {a.courseCode && <p className="mt-0.5 font-lp-body text-[12px] text-app-muted">{a.courseCode}</p>}
                  <div className="mt-4">
                    {needsConfirm && d?.status !== "submitted" ? (
                      <Pill tone="warn">Confirm this subject</Pill>
                    ) : d?.status === "submitted" && d.level ? (
                      <Pill tone={LEVEL_TONE[d.level]}>
                        {d.level} · {Math.round(d.score ?? 0)}%
                      </Pill>
                    ) : d?.status === "in_progress" ? (
                      <Pill tone="warn">Check in progress</Pill>
                    ) : (
                      <Pill tone="info">Subject check not taken</Pill>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
