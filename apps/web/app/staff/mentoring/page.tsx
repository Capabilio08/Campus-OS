import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { canAssign } from "@/lib/staff/assignments";
import { loadMentorInbox, type MentorInboxRow } from "@/lib/staff/profile";
import { MentorDecide } from "@/components/staff/ProfileForms";
import { EmptyState, PageHeader, Panel, Pill } from "@/components/org/ui";

export const metadata: Metadata = { title: "Mentoring — Capabilio Staff" };

function Person({ r }: { r: MentorInboxRow }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-lp-body text-[15px] font-bold text-app-charcoal">{r.name}</p>
        <p className="font-lp-body text-[12.5px] text-app-muted">{r.role === "hod" ? "Head of Department" : "Faculty"}{r.branch ? `, ${r.branch}` : ""}</p>
      </div>
      <dl className="mt-2 grid gap-x-6 gap-y-1 font-lp-body text-[13px] sm:grid-cols-2">
        <div><dt className="inline font-bold">Experience: </dt><dd className="inline">{r.experienceYears === null ? "not on their profile" : `${r.experienceYears} years`}</dd></div>
        <div className="sm:col-span-2"><dt className="inline font-bold">Qualifications: </dt><dd className="inline">{r.qualifications.length === 0 ? "none on their profile" : r.qualifications.map((q) => `${q.degree}${q.year ? ` (${q.year})` : ""}`).join("; ")}</dd></div>
        <div className="sm:col-span-2"><dt className="inline font-bold">Teaches: </dt><dd className="inline">{r.subjects.length === 0 ? "no subjects assigned" : r.subjects.join(", ")}</dd></div>
        <div className="sm:col-span-2"><dt className="inline font-bold">Wants to mentor on: </dt><dd className="inline">{r.topics.join(", ")}</dd></div>
      </dl>
    </>
  );
}

export default async function StaffMentoringPage() {
  const { ctx, service } = await orgPageContext();
  if (!canAssign(ctx)) notFound();
  const { pending, approved } = await loadMentorInbox(service, ctx);

  return (
    <>
      <PageHeader title="Mentoring" subtitle="Faculty who want to mentor student project groups apply from their profile. You decide from their experience, qualifications and the subjects they teach. Only approved mentors are offered to students." />
      <div className="space-y-6">
        <Panel title={`Waiting for your decision (${pending.length})`}>
          {pending.length === 0 ? <EmptyState title="Nothing waiting" body="When a faculty member applies, their application appears here and you are notified." /> : (
            <ul className="space-y-5">
              {pending.map((r) => (
                <li key={r.applicationId} className="rounded-xl border border-app-border p-4">
                  <Person r={r} />
                  <blockquote className="mt-3 max-w-[70ch] border-l-2 border-app-border pl-3 font-lp-body text-[13.5px] leading-relaxed text-app-charcoal">{r.statement}</blockquote>
                  <MentorDecide id={r.applicationId} mode="pending" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={`Approved mentors (${approved.length})`}>
          {approved.length === 0 ? <p className="font-lp-body text-[13.5px] text-app-muted">No approved mentors yet.</p> : (
            <ul className="space-y-5">
              {approved.map((r) => (
                <li key={r.applicationId} className="rounded-xl border border-app-border p-4">
                  <div className="mb-2"><Pill tone="ok">Approved</Pill></div>
                  <Person r={r} />
                  <MentorDecide id={r.applicationId} mode="approved" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
