import Link from "next/link";
import { Award, BookOpen, Bookmark, Rocket, FileText, ImagePlus, Paperclip, FolderGit2, Heart, HelpCircle, Lightbulb, Megaphone, MessageCircle, Send } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import type { Me } from "@/lib/campus/social";
import { EmptyState } from "@/components/org/ui";
import { ActionForm } from "../ActionForm";
import { TagPicker } from "./TagPicker";
import { CreateCard } from "./CreateCard";
import { FilePick } from "./FilePick";
import { signPaths } from "@/lib/pulse/media";
import { createServiceClient } from "@/lib/supabase/service";
import { StoryRings } from "./Stories";
import { ink, initials } from "../people-shared";
import { commentAction, likeAction, postAction, removeAction, reportAction } from "@/app/me/actions";

interface Row { image_path: string | null; attachment_path: string | null; attachment_name: string | null; tags: string[] | null; tag_college: boolean; kind: string; link: string | null; id: string; author_id: string; author_name: string; author_kind: string; body: string; created_at: Date; group_name: string | null; likes: number; liked: boolean; comments: number }
interface Comment { id: string; post_id: string; author_id: string; author_name: string; body: string; created_at: Date }
const ago = (d: Date) => { const m = Math.round((Date.now() - d.getTime()) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }); };

const KIND_LABEL: Record<string, string> = { update: "Update", insight: "Insight", project: "Project", resource: "Resource", question: "Question", achievement: "Achievement", idea: "Project idea", material: "Material" };
const KIND_ICON = { update: Send, insight: Lightbulb, project: FolderGit2, resource: Bookmark, question: HelpCircle, achievement: Award, idea: Rocket, material: BookOpen } as const;
/** What each kind of person can share. Staff share ideas and materials; students share projects and achievements. */
const KINDS_FOR = { student: ["update", "insight", "project", "resource", "question", "achievement"], staff: ["update", "idea", "material", "insight", "question"] } as const;

export function Composer({ me, groupId, groups, readOnly, bare, tagDefault, asCollegeDefault }: { me: Me; groupId?: string; groups?: { id: string; name: string }[]; readOnly?: boolean; bare?: boolean; tagDefault?: { id: string; name: string; sub: string }[]; asCollegeDefault?: boolean }) {
  if (readOnly) return <div className="pl-compose pl-locked"><span className="sd-avatar !h-11 !w-11" aria-hidden style={{ background: ink(me.name) }}>{initials(me.name)}</span><p>Only {me.name.split(" ")[0]} can post here. You are previewing their community.</p></div>;
  return (
    <ActionForm action={postAction} className={bare ? "cc-form" : "pl-compose"}>
      <div className="flex items-start gap-3">
        <span className="sd-avatar !h-11 !w-11 shrink-0" aria-hidden style={{ background: ink(me.name) }}>{initials(me.name)}</span>
        <fieldset className="pl-kinds" aria-label="What are you sharing?">
          {KINDS_FOR[me.kind === "staff" ? "staff" : "student"].map((k, i) => { const Icon = KIND_ICON[k]; return <label key={k}><input type="radio" name="kind" value={k} defaultChecked={i === 0} /><span><Icon size={14} aria-hidden /> {KIND_LABEL[k]}</span></label>; })}
        </fieldset>
      </div>
      <textarea name="body" aria-label="Write a post" rows={4} maxLength={2000} required placeholder={groupId ? "Share with the community…" : me.kind === "staff" ? "Share an update, a project idea or teaching material. Use #tags so people can find it." : "What’s on your mind? Use #tags so people can find it."} className="o-input" />
      <input name="link" aria-label="Link (optional)" className="o-input" placeholder="Add a link (optional): a project, article or certificate" maxLength={300} />
      <div className="flex flex-wrap items-center gap-2"><FilePick name="photo" accept="image/png,image/jpeg,image/webp" label="Photo" icon={<ImagePlus size={16} aria-hidden />} /><FilePick name="pdf" accept={me.kind === "staff" ? ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,application/pdf" : "application/pdf"} label={me.kind === "staff" ? "Attach a file" : "Attach a PDF"} icon={<Paperclip size={16} aria-hidden />} /><small className="text-[11.5px] text-[var(--m-muted)]">up to 4 MB each</small></div>
      <div className="pl-tagrow"><span>Tag</span><TagPicker initial={tagDefault} /><label><input type="checkbox" name="tagCollege" value="1" /> Tag the college</label></div>
      <div className="flex flex-wrap items-center gap-2">
        {groupId ? <input type="hidden" name="groupId" value={groupId} /> : groups && groups.length > 0 && (
          <select name="groupId" aria-label="Post to" className="o-input !w-auto" defaultValue=""><option value="">Everyone at the college</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        )}
        {me.isAdmin && <label className="flex items-center gap-1.5 text-[12.5px] font-semibold"><input type="checkbox" name="as" value="college" defaultChecked={asCollegeDefault} /> Post as the college</label>}
        <button type="submit" className="o-btn ml-auto"><Send size={15} aria-hidden /> Post</button>
      </div>
    </ActionForm>
  );
}

/** Stories and posts in one card. */
export async function Create({ me, groups, readOnly, tagDefault, asCollegeDefault }: { me: Me; groups?: { id: string; name: string }[]; readOnly?: boolean; tagDefault?: { id: string; name: string; sub: string }[]; asCollegeDefault?: boolean }) {
  return <CreateCard name={me.name} initials={initials(me.name)} color={ink(me.name)} readOnly={readOnly} rings={await StoryRings({ me, readOnly })} post={<Composer me={me} groups={groups} bare tagDefault={tagDefault} asCollegeDefault={asCollegeDefault} />} />;
}

/** Notices the college office has sent to this person's audience and department (Front desk circulars). */
export async function Notices({ me }: { me: Me }) {
  const items = await campusQueryParams<{ id: string; title: string; body: string; pinned: boolean; published_on: Date; department: string | null }>(
    `select c.id, c.title, c.body, c.pinned, c.published_on, d.name department from campus_ops.circulars c left join acad.departments d on d.id=c.department_id
      where c.college_id=$1 and c.audience = any($3::text[]) and (c.pinned or c.published_on > current_date - 30)
        and (c.department_id is null or c.department_id = coalesce((select p.department_id from sis.students s join acad.programs p on p.id=s.program_id join auth.users a on lower(a.email)=lower(s.email) where a.id=$2 and s.college_id=$1 limit 1),
                                                                    (select h.department_id from hr.staff h join social.directory d on d.platform_id=h.user_id and d.college_id=h.college_id where d.auth_id=$2 and h.college_id=$1 limit 1)))
      order by c.pinned desc, c.published_on desc, c.created_at desc limit 5`, [me.collegeId, me.userId, me.kind === "student" ? ["all", "students"] : ["all", "staff", "faculty"]]);
  if (!items.length) return null;
  return (
    <section aria-label="Notices from the college" className="flex flex-col gap-3">
      {items.map((n) => (
        <article key={n.id} className="pl-post pl-notice">
          <header><span className="sd-avatar !h-10 !w-10" style={{ background: "#ff5701" }} aria-hidden><Megaphone size={17} /></span><span><b>College office</b><small>{n.published_on.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}{n.department ? ` · ${n.department}` : ""}</small></span><em>{n.pinned ? "Pinned notice" : "Notice"}</em></header>
          <h3>{n.title}</h3>
          <p>{n.body}</p>
        </article>
      ))}
    </section>
  );
}

/** The feed: posts for the whole college and for the groups this person belongs to, newest first. */
export async function Feed({ me, groupId, authorId, page = 1, kind, tag, following, trending, readOnly, basePath, withTagged }: { me: Me; groupId?: string; authorId?: string; page?: number; kind?: string; tag?: string; following?: boolean; trending?: boolean; readOnly?: boolean; basePath?: string; withTagged?: boolean }) {
  const PAGE = 20;
  // only the values each case uses are sent: the database cannot guess the type of an unused one
  const [where, extra] = groupId ? ["p.group_id=$3", [groupId]] : authorId ? [withTagged ? "(p.author_id=$3 or exists (select 1 from social.post_tags t where t.post_id=p.id and t.user_id=$3)) and p.group_id is null" : "p.author_id=$3 and p.group_id is null", [authorId]]
    : ["(p.group_id is null or exists (select 1 from social.group_members m where m.group_id=p.group_id and m.user_id=$2))", []];
  const params: unknown[] = [me.collegeId, me.userId, ...extra];
  const narrow = [
    ...(trending ? ["p.created_at > now() - interval '7 days'"] : []),
    ...(following ? ["p.group_id is null and exists (select 1 from social.follows f where f.college_id=p.college_id and f.follower_id=$2 and f.followed_id=p.author_id)"] : []),
    ...(kind && kind in KIND_LABEL ? [(params.push(kind), `p.kind=$${params.length}`)] : []),
    ...(tag && /^[a-z0-9_]{2,30}$/i.test(tag) ? [(params.push(`(^|[^A-Za-z0-9_])#${tag}([^A-Za-z0-9_]|$)`), `p.body ~* $${params.length}`)] : []),
  ].map((c) => ` and ${c}`).join("");
  const posts = await campusQueryParams<Row>(
    `select p.image_path, p.attachment_path, p.attachment_name, p.kind, p.link, p.tag_college, array(select d.full_name from social.post_tags t join social.directory d on d.auth_id=t.user_id and d.college_id=p.college_id where t.post_id=p.id) tags, p.id, p.author_id, p.author_name, p.author_kind, p.body, p.created_at, g.name group_name,
            (select count(*)::int from social.likes l where l.post_id=p.id) likes, exists(select 1 from social.likes l where l.post_id=p.id and l.user_id=$2) liked,
            (select count(*)::int from social.comments c where c.post_id=p.id and c.removed_at is null) comments
       from social.posts p left join social.groups g on g.id=p.group_id where p.college_id=$1 and p.removed_at is null and ${where}${narrow}
      order by ${trending ? "((select count(*) from social.likes l2 where l2.post_id=p.id) + (select count(*) from social.comments c2 where c2.post_id=p.id and c2.removed_at is null)) desc, " : ""}p.created_at desc limit ${PAGE + 1} offset ${(page - 1) * PAGE}`, params);
  const shown = posts.slice(0, PAGE);
  if (shown.length === 0) return <EmptyState title="Nothing here yet" body="Be the first to post. Updates from the college and your groups appear here." />;
  const urls = shown.some((p) => p.image_path || p.attachment_path) ? await signPaths(createServiceClient(), shown.flatMap((p) => [p.image_path, p.attachment_path])).catch(() => new Map<string, string>()) : new Map<string, string>();
  const comments = await campusQueryParams<Comment>("select id, post_id, author_id, author_name, body, created_at from social.comments where post_id = any($1::uuid[]) and removed_at is null order by created_at", [shown.map((p) => p.id)]);
  const base = basePath ?? groupId ? `/me/groups/${groupId}` : authorId ? `/me/people/${authorId}` : "/me";
  return (
    <div className="flex flex-col gap-3">
      {shown.map((p) => (
        <article key={p.id} className="pl-post">
          <header>
            <Link href={`/me/people/${p.author_id}`} className="sd-avatar !h-10 !w-10 !text-[13px]" style={{ background: p.author_kind === "college" ? "#ff5701" : ink(p.author_name) }} aria-label={p.author_name}>{initials(p.author_name)}</Link>
            <span><b>{p.author_name}</b><small>{ago(p.created_at)}{p.group_name ? ` · in ${p.group_name}` : ""}</small></span>
            <em>{p.author_kind === "college" ? "College" : KIND_LABEL[p.kind] ?? "Update"}</em>
          </header>
          <p>{p.body}</p>
          {((p.tags && p.tags.length > 0) || p.tag_college) && <p className="pl-with">with {[...(p.tags ?? []).filter(Boolean).map((t) => `@${t}`), ...(p.tag_college ? ["the college"] : [])].join(", ")}</p>}
          {p.image_path && urls.get(p.image_path) && /* eslint-disable-next-line @next/next/no-img-element */ <img src={urls.get(p.image_path)} alt="Photo shared in the post" className="pl-photo" />}
          {p.attachment_path && urls.get(p.attachment_path) && <a className="pl-link" href={urls.get(p.attachment_path)} target="_blank" rel="noopener noreferrer"><FileText size={14} className="mr-1 inline" aria-hidden />{p.attachment_name ?? "Document"}</a>}
          {p.link && <a className="pl-link" href={p.link} target="_blank" rel="noopener noreferrer">{p.link.replace(/^https?:\/\//, "")}</a>}
          {readOnly ? <footer className="pl-actions"><span><Heart size={15} aria-hidden /> {p.likes}</span><span><MessageCircle size={15} aria-hidden /> {p.comments}</span></footer> : <footer className="pl-actions">
            <form action={likeAction}><input type="hidden" name="postId" value={p.id} /><button type="submit" className={p.liked ? "on" : undefined} aria-pressed={p.liked}><Heart size={15} aria-hidden fill={p.liked ? "currentColor" : "none"} /> {p.likes}</button></form>
            <span><MessageCircle size={15} aria-hidden /> {p.comments}</span>
            <details className="ml-auto"><summary>More</summary>
              <div className="pl-more">
                {(p.author_id === me.userId || me.isAdmin) && <ActionForm action={removeAction} className="flex gap-2"><input type="hidden" name="postId" value={p.id} />{me.isAdmin && p.author_id !== me.userId && <input name="reason" className="o-input" placeholder="Reason (kept in the record)" />}<button type="submit" className="o-btn o-btn-ghost">Remove post</button></ActionForm>}
                {p.author_id !== me.userId && <ActionForm action={reportAction} className="flex gap-2"><input type="hidden" name="postId" value={p.id} /><input name="reason" className="o-input" placeholder="What is wrong with it?" required minLength={3} /><button type="submit" className="o-btn o-btn-ghost">Report</button></ActionForm>}
              </div>
            </details>
          </footer>}
          {comments.filter((c) => c.post_id === p.id).length > 0 && <ul className="pl-comments">{comments.filter((c) => c.post_id === p.id).map((c) => <li key={c.id}><b>{c.author_name}</b> {c.body}</li>)}</ul>}
          {!readOnly && <ActionForm action={commentAction} className="pl-reply"><input type="hidden" name="postId" value={p.id} /><input name="body" aria-label="Write a comment" className="o-input" placeholder="Write a comment…" maxLength={600} required /><button type="submit" className="o-btn o-btn-ghost">Reply</button></ActionForm>}
        </article>
      ))}
      <nav aria-label="Pages" className="flex justify-between">
        {page > 1 ? <Link className="sd-chip" href={`${base}?page=${page - 1}`}>← Newer</Link> : <span />}
        {posts.length > PAGE ? <Link className="sd-chip" href={`${base}?page=${page + 1}`}>Older →</Link> : <span />}
      </nav>
    </div>
  );
}
