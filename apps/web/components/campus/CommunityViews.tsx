import Link from "next/link";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState, Panel } from "@/components/org/ui";
import { ActionForm } from "./ActionForm";
import { Field } from "./Form";
import { removeAction } from "@/app/me/actions";
import { archiveGroupAction, autoGroupAction, dismissReportAction } from "@/app/org/campus/community/actions";

const when = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export async function CommunityView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  if (view === "groups") {
    const [groups, depts, classes] = await Promise.all([
      campusQueryParams<{ id: string; name: string; kind: string; members: number; posts: number }>(
        `select g.id, g.name, g.kind, (select count(*)::int from social.group_members m where m.group_id=g.id) members, (select count(*)::int from social.posts p where p.group_id=g.id and p.removed_at is null) posts
           from social.groups g where g.college_id=$1 and not g.archived order by g.kind, g.name`, [collegeId]),
      campusQueryParams<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]),
      campusQueryParams<{ id: string; name: string }>("select s.id, p.name || ' · Sem ' || s.semester || ' ' || s.name as name from acad.sections s join acad.programs p on p.id=s.program_id where s.college_id=$1 order by 2 limit 300", [collegeId]),
    ]);
    return (
      <div className="flex flex-col gap-4">
        {canEdit && <Panel title="Create a group for a whole department or class">
          <p className="mb-3 text-[12.5px] text-[var(--m-muted)]">Every active student there who has a login is added. Students can leave clubs but not these.</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <ActionForm action={autoGroupAction} className="flex flex-wrap items-end gap-2"><input type="hidden" name="kind" value="department" /><Field label="Department"><select name="target" className="o-input" required>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field><button type="submit" className="o-btn">Create</button></ActionForm>
            <ActionForm action={autoGroupAction} className="flex flex-wrap items-end gap-2"><input type="hidden" name="kind" value="class" /><Field label="Class"><select name="target" className="o-input" required>{classes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field><button type="submit" className="o-btn">Create</button></ActionForm>
          </div>
        </Panel>}
        {groups.length === 0 ? <EmptyState title="No groups yet" body="Groups made by the office and clubs started by students appear here." /> : (
          <Panel title="Groups">{groups.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] py-3 last:border-0">
              <div><b>{g.name}</b><p className="text-[12.5px] text-[var(--m-muted)]">{g.kind} · {g.members} members · {g.posts} posts</p></div>
              {canEdit && <ActionForm action={archiveGroupAction} className="flex"><input type="hidden" name="groupId" value={g.id} /><button type="submit" className="o-btn o-btn-ghost">Archive</button></ActionForm>}
            </div>))}</Panel>
        )}
      </div>
    );
  }

  const [reports, recent, tagged] = await Promise.all([
    campusQueryParams<{ id: string; post_id: string; reason: string; created_at: Date; body: string; author_name: string; removed: boolean }>(
      `select r.id, r.post_id, r.reason, r.created_at, p.body, p.author_name, p.removed_at is not null removed from social.reports r join social.posts p on p.id=r.post_id where r.college_id=$1 and r.resolved_at is null order by r.created_at`, [collegeId]),
    campusQueryParams<{ id: string; author_name: string; author_kind: string; body: string; created_at: Date; group_name: string | null }>(
      `select p.id, p.author_name, p.author_kind, p.body, p.created_at, g.name group_name from social.posts p left join social.groups g on g.id=p.group_id where p.college_id=$1 and p.removed_at is null order by p.created_at desc limit 40`, [collegeId]),
    campusQueryParams<{ id: string; author_name: string; body: string; created_at: Date; group_name: string | null }>(
      `select p.id, p.author_name, p.body, p.created_at, g.name group_name from social.posts p left join social.groups g on g.id=p.group_id where p.college_id=$1 and p.removed_at is null and p.tag_college order by p.created_at desc limit 20`, [collegeId]),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--m-rule)] bg-[#fff] px-5 py-4">
        <div><p className="font-bold">Post, share a story or message students</p><p className="text-[13px] text-[var(--m-muted)]">Opens the community, where you can post as the college.</p></div>
        <Link href="/me" className="o-btn">Open the community</Link>
      </div>
      <Panel title={`Tagged the college (${tagged.length})`}>
        {tagged.length === 0 ? <p className="text-[13.5px]">No one has tagged the college lately.</p> : tagged.map((t) => (
          <div key={t.id} className="border-b border-[var(--m-rule)] py-3 last:border-0"><p className="text-[12.5px] text-[var(--m-muted)]"><b>{t.author_name}</b> · {when(t.created_at)}{t.group_name ? ` · ${t.group_name}` : ""}</p><p className="text-[14px]">{t.body}</p></div>))}
      </Panel>
      <Panel title={`Reports waiting (${reports.length})`}>
        {reports.length === 0 ? <p className="text-[13.5px]">Nothing has been reported.</p> : reports.map((r) => (
          <div key={r.id} className="border-b border-[var(--m-rule)] py-3 last:border-0">
            <p className="text-[13px] text-[var(--m-muted)]">Reported {when(r.created_at)} · “{r.reason}”</p>
            <p className="my-1.5 rounded-xl bg-[#faf9f5] p-3 text-[14px]"><b>{r.author_name}:</b> {r.body}</p>
            <div className="flex flex-wrap gap-2">
              {canEdit && !r.removed && <ActionForm action={removeAction} className="flex gap-2"><input type="hidden" name="postId" value={r.post_id} /><input name="reason" className="o-input" defaultValue={r.reason} aria-label="Reason" /><button type="submit" className="o-btn">Remove post</button></ActionForm>}
              {canEdit && <ActionForm action={dismissReportAction} className="flex"><input type="hidden" name="reportId" value={r.id} /><button type="submit" className="o-btn o-btn-ghost">{r.removed ? "Close report" : "Keep the post"}</button></ActionForm>}
            </div>
          </div>))}
      </Panel>
      <Panel title="Latest posts">
        {recent.length === 0 ? <p className="text-[13.5px]">No posts yet. <Link className="underline" href="/me">Open the community</Link></p> : recent.map((p) => (
          <div key={p.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--m-rule)] py-3 last:border-0">
            <div className="min-w-0 flex-1"><p className="text-[12.5px] text-[var(--m-muted)]"><b>{p.author_name}</b> · {p.author_kind}{p.group_name ? ` · ${p.group_name}` : ""} · {when(p.created_at)}</p><p className="text-[14px]">{p.body}</p></div>
            {canEdit && <ActionForm action={removeAction} className="flex gap-2"><input type="hidden" name="postId" value={p.id} /><input name="reason" className="o-input" placeholder="Reason" aria-label="Reason" /><button type="submit" className="o-btn o-btn-ghost">Remove</button></ActionForm>}
          </div>))}
      </Panel>
    </div>
  );
}
