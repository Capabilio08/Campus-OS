import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { canViewIndividualFaculty } from "@/lib/org/roles";
import { loadFacultyOverview } from "@/lib/staff/overview";
import { loadPath } from "@/lib/staff/modules";
import { STATUS_LABEL, STATUS_NOTE } from "@/lib/staff/status";
import { EmptyState, PageHeader, Panel, Pill } from "@/components/org/ui";

export const metadata: Metadata = { title: "Faculty member — Campus OS" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function OrgFacultyMemberPage({ params }: { params: Promise<{ membershipId: string }> }) {
  const { membershipId } = await params;
  if (!UUID.test(membershipId)) notFound();
  const { ctx, service } = await orgPageContext();
  // an individual report: leadership and admin only, never a HOD
  if (!canViewIndividualFaculty(ctx.role)) notFound();
  // the overview already applies the viewer's branch scope: someone outside it is simply not in the list
  const { staff } = await loadFacultyOverview(service, ctx);
  const person = staff.find((s) => s.membershipId === membershipId);
  if (!person) notFound();
  const path = await loadPath(service, person.membershipId);

  return (
    <>
      <Link href="/org/faculty" className="mb-4 inline-flex items-center gap-1 font-lp-body text-[13px] text-app-muted hover:text-app-charcoal"><ArrowLeft className="h-4 w-4" aria-hidden />Faculty</Link>
      <PageHeader title={person.name} subtitle={`${person.role === "hod" ? "Head of Department" : "Faculty"}${person.branch ? `, ${person.branch}` : ""}. ${STATUS_NOTE[person.status]}`} action={<Pill tone={person.status === "on_track" ? "ok" : person.status === "just_assigned" || person.status === "no_subjects" ? "info" : "warn"}>{STATUS_LABEL[person.status]}</Pill>} />

      {path.length === 0 ? (
        <EmptyState title="No subjects assigned" body="The Head of Department assigns subjects from the staff portal. Their results and progress appear here once they do." />
      ) : (
        <div className="space-y-4">
          {path.map((s) => (
            <Panel key={s.assignmentId} title={s.courseTitle}>
              <p className="mb-3 font-lp-body text-[13px] text-app-muted">
                {s.checked ? `Subject check: ${s.level}, ${Math.round(s.score ?? 0)}%.` : "Subject check not taken yet."} Modules open in syllabus order; units that were weak are flagged.
              </p>
              <ul className="ws-rows">
                {s.units.map((u) => {
                  const weak = u.total ? (u.correct ?? 0) / u.total < 0.7 : false;
                  return (
                    <li key={u.unitId} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="font-lp-body text-[14px] font-bold text-app-charcoal">Unit {u.unitNo}: {u.title}</p>
                        <p className="font-lp-body text-[12.5px] text-app-muted">{u.total ? `${u.correct} of ${u.total} right in the check.` : "Not checked yet."}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {weak && <Pill tone="warn">Weak in the check</Pill>}
                        <Pill tone={u.done ? "ok" : u.hasModule ? "info" : "neutral"}>{u.done ? "Module finished" : u.hasModule ? "Module in progress" : "Module not started"}</Pill>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
          <p className="font-lp-body text-[12.5px] text-app-muted">Kits prepared: {person.kitsPrepared} of {person.kitsTotal} topics. Modules finished: {person.modulesFinished} of {person.modulesTotal}. Branch track modules passed: {person.trackModulesPassed}.</p>
        </div>
      )}
    </>
  );
}
