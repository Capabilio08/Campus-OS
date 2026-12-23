import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { canViewFaculty, canViewIndividualFaculty } from "@/lib/org/roles";
import { loadFacultyOverview } from "@/lib/staff/overview";
import { NEEDS_ATTENTION, STATUS_LABEL, STATUS_NOTE, MIN_GROUP_FOR_AGGREGATES, canShowAggregates, type StaffStatus } from "@/lib/staff/status";
import { EmptyState, PageHeader, Panel, Pill, Stat } from "@/components/org/ui";
import { FacultyTable } from "@/components/staff/FacultyTable";
import { PassMarkForm } from "@/components/staff/PassMarkForm";
import { loadSettings } from "@/lib/staff/module-assessment";

export const metadata: Metadata = { title: "Faculty — Capabilio AI" };

const TONE: Record<StaffStatus, "ok" | "warn" | "info" | "neutral"> = { on_track: "ok", needs_support: "warn", not_started: "warn", stalled: "warn", just_assigned: "info", no_subjects: "neutral" };

export default async function OrgFacultyPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").slice(0, 80);
  const { ctx, service } = await orgPageContext();
  if (!canViewFaculty(ctx.role)) notFound();
  const { staff, totals, statusCounts } = await loadFacultyOverview(service, ctx);
  const individuals = canViewIndividualFaculty(ctx.role);
  const settings = await loadSettings(service, ctx.institutionId);
  // a HOD sees a department summary, and an average over one or two people is their own figure: those are held back for small departments
  const showAggregates = individuals || canShowAggregates(staff.length);
  const attention = staff.filter((s) => NEEDS_ATTENTION.includes(s.status));
  const scope = ctx.role === "hod" && ctx.branch ? ctx.branch : "the whole college";

  return (
    <>
      <PageHeader action={individuals ? <Link href="/org/faculty/report" className="o-btn">Monthly report</Link> : undefined} title={individuals ? "Faculty" : "Department summary"} subtitle={individuals ? `How the staff of ${scope} are doing: the subjects they teach, their subject-check results and their progress through the learning path.` : `Totals for ${scope}. You assign subjects and decide on mentoring. Each person's own scores and progress are shared with the principal and college management, not shown here.`} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Faculty" value={totals.staff} hint={`${totals.subjects} subjects assigned`} />
        <Stat label="Subject checks taken" value={totals.checksTaken} hint={`of ${totals.subjects} subjects`} />
        {showAggregates && <Stat label="Average check score" value={totals.averageScore === null ? "None yet" : `${totals.averageScore}%`} hint="across staff who have taken one" />}
        <Stat label="Modules finished" value={totals.modulesFinished} hint={`of ${totals.modulesTotal} in assigned subjects`} />
        {showAggregates && <Stat label="Need attention" value={totals.attention} hint="not started, low score or stalled" tone={totals.attention > 0 ? "text-app-rose" : "text-app-success"} />}
      </div>

      {ctx.kind === "admin" && (
        <Panel title="Learning rules" className="mb-6">
          <PassMarkForm passPercent={settings.passPercent} maxAttempts={settings.maxAttempts} />
        </Panel>
      )}

      {!individuals && staff.length > 0 && !showAggregates && (
        <Panel title="Where the department stands">
          <p className="font-lp-body text-[13.5px] text-app-muted">Averages and counts by status appear once at least {MIN_GROUP_FOR_AGGREGATES} faculty are in the department. With fewer, a number would be one person&apos;s own result.</p>
        </Panel>
      )}

      {!individuals && staff.length > 0 && showAggregates && (
        <Panel title="Where the department stands">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(statusCounts) as StaffStatus[]).filter((k) => statusCounts[k] > 0).map((k) => (
              <li key={k} className="flex items-center justify-between gap-3 rounded-xl border border-app-border px-4 py-3">
                <span><span className="block font-lp-body text-[13.5px] font-bold text-app-charcoal">{STATUS_LABEL[k]}</span><span className="block font-lp-body text-[12px] text-app-muted">{STATUS_NOTE[k]}</span></span>
                <span className="o-serif text-[26px] text-app-charcoal">{statusCounts[k]}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {staff.length === 0 ? (
        <EmptyState title="No faculty yet" body="Invite faculty from Team and access, then have the Head of Department assign each of them subjects from the staff portal." />
      ) : (
        individuals && <>
          {attention.length > 0 && (
            <Panel title="Needs attention" className="mb-6">
              <ul className="ws-rows">
                {attention.map((s) => (
                  <li key={s.membershipId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <Link href={`/org/faculty/${s.membershipId}`} className="font-lp-body text-[14.5px] font-bold text-app-charcoal hover:underline">{s.name}</Link>
                      <p className="font-lp-body text-[12.5px] text-app-muted">{STATUS_NOTE[s.status]}</p>
                    </div>
                    <Pill tone={TONE[s.status]}>{STATUS_LABEL[s.status]}</Pill>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Everyone who teaches">
            <FacultyTable key={q} staff={staff} initialQuery={q} tones={TONE} labels={STATUS_LABEL} />
          </Panel>
        </>
      )}
    </>
  );
}
