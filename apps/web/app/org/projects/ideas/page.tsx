import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { canAssign } from "@/lib/staff/assignments";
import { loadPosts } from "@/lib/staff/collab";
import { NOT_SET_UP } from "@/lib/staff/route";
import { ProjectTabs } from "@/components/staff/ProjectTabs";
import { NewPost } from "@/components/staff/CollabForms";
import { CollabCard } from "@/components/staff/CollabFeed";
import { STAGE_LABEL } from "@/lib/staff/collab-shared";
import { EmptyState, PageHeader } from "@/components/org/ui";

export const metadata: Metadata = { title: "Ideas and innovations — Campus OS" };

export default async function StaffIdeasPage() {
  const { ctx, service } = await orgPageContext();
  if (ctx.kind !== "staff" && ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { available, posts } = await loadPosts(service, ctx, ["idea"]);
  return (
    <>
      <PageHeader title="Ideas and innovations" subtitle="Projects, research and new ideas by your college's staff. Share yours, or say you are interested in a colleague's and work on it together." />
      <ProjectTabs active="/org/projects/ideas" staff={ctx.kind === "staff"} />
      {!available ? <EmptyState title="Not switched on yet" body={NOT_SET_UP} /> : (
        <div className="space-y-4">
          {ctx.kind === "staff" && <NewPost kinds={["idea"]} />}
          {/* a board by stage, so it is visible at a glance what is still talk and what is already running */}
          <div className="grid items-start gap-4 lg:grid-cols-3">
            {(Object.keys(STAGE_LABEL) as (keyof typeof STAGE_LABEL)[]).map((stage) => {
              const list = posts.filter((p) => (p.stage ?? "idea") === stage);
              return (
                <section key={stage} aria-label={STAGE_LABEL[stage]} className="space-y-3">
                  <h2 className="flex items-center justify-between border-b-2 border-[var(--m-accent)]! pb-2 font-lp-body text-[14px] font-extrabold text-app-charcoal">
                    {STAGE_LABEL[stage]} <span className="tabular-nums text-app-muted">{list.length}</span>
                  </h2>
                  {list.length === 0 ? <p className="rounded-xl border border-dashed border-app-border p-4 font-lp-body text-[12.5px] text-app-muted">Nothing at this stage yet.</p> : list.map((p) => <CollabCard key={p.id} p={p} canJoin={ctx.kind === "staff"} canTakeDown={canAssign(ctx)} />)}
                </section>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
