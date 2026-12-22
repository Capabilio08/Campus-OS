import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { canAssign } from "@/lib/staff/assignments";
import { loadPosts } from "@/lib/staff/collab";
import { NOT_SET_UP } from "@/lib/staff/route";
import { ProjectTabs } from "@/components/staff/ProjectTabs";
import { NewPost } from "@/components/staff/CollabForms";
import { CollabFeed } from "@/components/staff/CollabFeed";
import { EmptyState, PageHeader } from "@/components/org/ui";

export const metadata: Metadata = { title: "Knowledge sharing — Campus OS" };

export default async function StaffSharingPage() {
  const { ctx, service } = await orgPageContext();
  if (ctx.kind !== "staff" && ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { available, posts } = await loadPosts(service, ctx, ["note", "session"]);
  const now = new Date().toISOString();
  const upcoming = posts.filter((p) => p.kind === "session" && p.sessionAt && p.sessionAt >= now).sort((a, b) => (a.sessionAt! < b.sessionAt! ? -1 : 1));
  const rest = posts.filter((p) => !upcoming.includes(p));
  return (
    <>
      <PageHeader title="Knowledge sharing" subtitle="Share notes you teach from, and run short sessions for colleagues." />
      <ProjectTabs active="/org/projects/sharing" staff={ctx.kind === "staff"} />
      {!available ? <EmptyState title="Not switched on yet" body={NOT_SET_UP} /> : (
        <div className="space-y-4">
          {ctx.kind === "staff" && <NewPost kinds={["note", "session"]} />}
          {upcoming.length > 0 && (
            <section aria-label="Upcoming sessions">
              <h2 className="mb-2 font-lp-body text-[14px] font-extrabold text-app-charcoal">Upcoming sessions</h2>
              <CollabFeed posts={upcoming} canJoin={ctx.kind === "staff"} canTakeDown={canAssign(ctx)} emptyTitle="" emptyBody="" />
            </section>
          )}
          <CollabFeed posts={rest} canJoin={false} canTakeDown={canAssign(ctx)} emptyTitle="Nothing shared yet" emptyBody="Notes and past sessions appear here." />
        </div>
      )}
    </>
  );
}
