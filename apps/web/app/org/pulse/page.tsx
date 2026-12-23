import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lightbulb } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { can } from "@/lib/org/roles";
import { loadPublicOrg, loadVisiblePosts } from "@/lib/org/public-org";
import { loadManagedPosts } from "@/lib/org/posts";
import { nameMap } from "@/lib/org/loaders";
import { loadProfile } from "@/lib/staff/profile";
import { loadColleagueInsights } from "@/lib/staff/insights";
import { missingFromProfile, profileCompleteness } from "@/lib/staff/profile-shared";
import { PostCard } from "@/components/org/PostCard";
import { PostComposer } from "@/components/org/PostComposer";
import { EmptyState, PageHeader, Panel } from "@/components/org/ui";
import { SimpleAction } from "@/components/staff/ProfileForms";
import { loadColleagues, loadPosts } from "@/lib/staff/collab";
import { Avatar } from "@/components/staff/Avatar";
import { ShareInsight } from "@/components/staff/ShareInsight";
import { CollabCard } from "@/components/staff/CollabFeed";

export const metadata: Metadata = { title: "Pulse — Campus OS" };

const FILTERS = [
  { key: "all", label: "Everything" },
  { key: "college", label: "From the college" },
  { key: "insights", label: "Insights" },
  { key: "staff", label: "Ideas, notes and sessions" },
] as const;

const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });

/**
 * Pulse: what is happening in the college, for faculty and Heads of Department. Announcements and events from the HOD and the college admin,
 * and the insights colleagues share from their profiles, in one feed. Faculty read it; the HOD (who holds the Posts permission) can post here.
 */
export default async function OrgPulsePage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const asked = (await searchParams).show;
  const show = FILTERS.find((f) => f.key === asked)?.key ?? "all";
  const { ctx, service } = await orgPageContext();
  if (ctx.kind !== "staff") notFound();
  const org = await loadPublicOrg(service, ctx.institutionSlug, ctx.userId);
  if (!org) notFound();
  const canPost = can(ctx, "publishPost");
  const [published, drafts, insights, mine, names, collab, colleagues] = await Promise.all([
    loadVisiblePosts(service, org, ctx.userId),
    canPost ? loadManagedPosts(service, ctx).then((all) => all.filter((p) => p.status === "draft")) : Promise.resolve([]),
    loadColleagueInsights(service, ctx),
    loadProfile(service, ctx.membershipId),
    nameMap(service, [ctx.userId]),
    loadPosts(service, ctx, ["idea", "note", "session"]),
    loadColleagues(service, ctx),
  ]);
  const manageable = new Set([...drafts, ...published].filter((p) => ctx.kind === "staff" && p.author_membership_id === ctx.membershipId).map((p) => p.id));
  const feed = [
    ...[...drafts, ...published].map((p) => ({ at: p.published_at ?? p.created_at, group: "college" as const, kind: "post" as const, post: p })),
    ...insights.map((i) => ({ at: i.createdAt, group: "insights" as const, kind: "insight" as const, insight: i })),
    ...collab.posts.map((c) => ({ at: c.createdAt, group: "staff" as const, kind: "collab" as const, collab: c })),
  ]
    .filter((item) => show === "all" || item.group === show)
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const now = new Date().toISOString();
  const sessions = collab.posts.filter((p) => p.kind === "session" && p.sessionAt && p.sessionAt >= now).sort((a, b) => (a.sessionAt! < b.sessionAt! ? -1 : 1)).slice(0, 3);
  const me = names.get(ctx.userId) ?? "You";
  const complete = profileCompleteness(mine.profile);
  const missing = missingFromProfile(mine.profile);
  const counts = [
    { label: "Insights shared", n: insights.filter((i) => i.mine).length },
    { label: "Ideas, notes, sessions", n: collab.posts.filter((p) => p.mine).length },
  ];

  return (
    <>
      <PageHeader title="Pulse" subtitle={`What ${ctx.institutionName} and your colleagues are doing.`} />
      <div className="grid items-start gap-5 lg:grid-cols-[230px_minmax(0,1fr)_260px]">
        <aside className="o-card overflow-hidden lg:sticky lg:top-24">
          <div className="h-14 bg-[var(--m-accent-soft)]" aria-hidden />
          <div className="-mt-8 px-4 pb-4">
            <Avatar name={me} size={64} />
            <p className="mt-2 font-lp-body text-[15px] font-extrabold leading-tight text-app-charcoal">{me}</p>
            <p className="mt-0.5 font-lp-body text-[12.5px] text-app-muted">{mine.profile.headline || [ctx.role === "hod" ? "Head of Department" : "Faculty", ctx.branch].filter(Boolean).join(", ")}</p>
            <dl className="mt-3 space-y-1 border-t border-app-border pt-3">
              {counts.map((c) => (
                <div key={c.label} className="flex justify-between font-lp-body text-[12.5px]"><dt className="text-app-muted">{c.label}</dt><dd className="font-bold tabular-nums text-app-charcoal">{c.n}</dd></div>
              ))}
            </dl>
            {missing.length > 0 && <p className="mt-3 font-lp-body text-[12px] leading-relaxed text-app-muted">Profile {complete}% complete. Add {missing.slice(0, 2).join(" and ")}.</p>}
            <Link href="/org/profile" className="o-btn mt-3 inline-block">Open My profile</Link>
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <ShareInsight name={me} />
          {canPost && <PostComposer orgName={org.name} logoUrl={org.profile?.logo_url ?? null} />}
          <nav aria-label="Filter the feed" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <Link key={f.key} href={f.key === "all" ? "/org/pulse" : `/org/pulse?show=${f.key}`} aria-current={f.key === show ? "page" : undefined} className={f.key === show ? "o-btn" : "o-btn-ghost"}>{f.label}</Link>
            ))}
          </nav>
          {feed.length === 0 ? (
            <EmptyState title="Nothing here yet" body="College announcements, colleagues' insights, ideas and sessions appear here. Start it off by sharing something above." />
          ) : (
            <ul className="space-y-4">
              {feed.map((item) =>
                item.kind === "post" ? (
                  <li key={`p-${item.post.id}`}><PostCard post={item.post} slug={org.slug} orgName={org.name} logoUrl={org.profile?.logo_url ?? null} verified={org.verified} manage={manageable.has(item.post.id)} /></li>
                ) : item.kind === "collab" ? (
                  <li key={`c-${item.collab.id}`}><CollabCard p={item.collab} canJoin canTakeDown={ctx.role === "hod"} /></li>
                ) : (
                  <li key={`i-${item.insight.id}`} className="o-card p-5">
                    <header className="flex items-start gap-3">
                      <Avatar name={item.insight.authorName} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-lp-body text-[13.5px] font-bold text-app-charcoal">{item.insight.mine ? "You" : item.insight.authorName}</p>
                        <p className="font-lp-body text-[12px] text-app-muted">{when(item.insight.createdAt)}</p>
                      </div>
                      <Lightbulb className="h-4 w-4 text-[var(--m-accent)]" aria-label="Insight" />
                    </header>
                    <h2 className="mt-3 font-lp-body text-[16px] font-bold leading-snug text-app-charcoal">{item.insight.title}</h2>
                    <p className="mt-1 max-w-[68ch] whitespace-pre-line font-lp-body text-[14px] leading-relaxed text-app-muted">{item.insight.body}</p>
                    {(item.insight.mine || ctx.role === "hod") && (
                      <div className="mt-3"><SimpleAction body={{ action: "insight_delete", id: item.insight.id }} label={item.insight.mine ? "Delete" : "Take down"} /></div>
                    )}
                  </li>
                )
              )}
            </ul>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Panel title="Coming up">
            {sessions.length === 0 ? <p className="font-lp-body text-[12.5px] text-app-muted">No sessions planned. <Link href="/org/projects/sharing" className="underline">Run one</Link>.</p> : (
              <ul className="space-y-2">
                {sessions.map((p) => (
                  <li key={p.id} className="font-lp-body text-[12.5px]">
                    <Link href="/org/projects/sharing" className="font-bold text-app-charcoal hover:underline">{p.title}</Link>
                    <span className="block text-app-muted">{new Date(p.sessionAt!).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}, {p.authorName}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {colleagues.length > 0 && (
            <Panel title="Colleagues">
              <ul className="space-y-3">
                {colleagues.slice(0, 4).map((c) => (
                  <li key={c.membershipId} className="flex items-center gap-2">
                    <Avatar name={c.name} size={32} />
                    <span className="min-w-0 font-lp-body text-[12.5px]">
                      <span className="block truncate font-bold text-app-charcoal">{c.name}</span>
                      <span className="block truncate text-app-muted">{c.teaches[0] ?? c.branch ?? "Staff"}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <Link href="/org/projects/peers" className="mt-3 inline-block font-lp-body text-[12.5px] font-bold underline">Find a mentor</Link>
            </Panel>
          )}
          {ctx.role === "faculty" && <p className="font-lp-body text-[12px] leading-relaxed text-app-muted">Announcements and events are posted by your Head of Department and the college admin.</p>}
        </aside>
      </div>
    </>
  );
}
