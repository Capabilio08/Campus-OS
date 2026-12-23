import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { loadColleagues, loadPeerRequests } from "@/lib/staff/collab";
import { NOT_SET_UP } from "@/lib/staff/route";
import { ProjectTabs } from "@/components/staff/ProjectTabs";
import { AnswerRequest, MentorDirectory } from "@/components/staff/CollabForms";
import { EmptyState, PageHeader, Panel, Pill } from "@/components/org/ui";

export const metadata: Metadata = { title: "Peer mentoring — Campus OS" };

const TONE = { pending: "warn", accepted: "ok", declined: "neutral", closed: "neutral" } as const;

export default async function StaffPeersPage() {
  const { ctx, service } = await orgPageContext();
  if (ctx.kind !== "staff") notFound();
  const [{ available, requests }, colleagues] = await Promise.all([loadPeerRequests(service, ctx), loadColleagues(service, ctx)]);
  const section = (title: string, list: typeof requests) => (
    <Panel title={title}>
      {list.length === 0 ? <p className="font-lp-body text-[13.5px] text-app-muted">Nothing here yet.</p> : (
        <ul className="space-y-4">
          {list.map((r) => (
            <li key={r.id} className="rounded-xl border border-app-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-lp-body text-[14px] font-bold text-app-charcoal">{r.topic}</p>
                <Pill tone={TONE[r.status]}>{r.status}</Pill>
              </div>
              <p className="font-lp-body text-[12.5px] text-app-muted">{r.incoming ? "From" : "To"} {r.otherName}</p>
              <p className="mt-1 whitespace-pre-line font-lp-body text-[13.5px] leading-relaxed">{r.message}</p>
              {r.reply && <p className="mt-1 font-lp-body text-[13px] text-app-muted">Reply: {r.reply}</p>}
              {r.incoming && r.status === "pending" && <AnswerRequest id={r.id} mode="decide" />}
              {r.status === "accepted" && <AnswerRequest id={r.id} mode="close" />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
  return (
    <>
      <PageHeader title="Peer mentoring" subtitle="Learn from a colleague. Only you and the person you ask can see a request." />
      <ProjectTabs active="/org/projects/peers" staff />
      {!available ? <EmptyState title="Not switched on yet" body={NOT_SET_UP} /> : (
        <div className="space-y-4">
          {requests.length > 0 && (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {section("Asked of you", requests.filter((r) => r.incoming))}
              {section("Your requests", requests.filter((r) => !r.incoming))}
            </div>
          )}
          {colleagues.length > 0 ? <MentorDirectory colleagues={colleagues} /> : <EmptyState title="No colleagues yet" body="Colleagues appear here once they join your college." />}
        </div>
      )}
    </>
  );
}
