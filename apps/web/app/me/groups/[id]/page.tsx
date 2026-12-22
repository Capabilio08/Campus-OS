import Link from "next/link";
import { notFound } from "next/navigation";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { Composer, Feed } from "@/components/campus/social/Feed";
import { membershipAction } from "../../actions";

export default async function Group({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> }) {
  const me = await currentPerson();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const page = Math.max(1, Math.min(1000, Math.floor(Number((await searchParams).page) || 1)));
  const [g] = await campusQueryParams<{ name: string; kind: string; about: string | null; members: number; mine: boolean }>(
    `select g.name, g.kind, g.about, (select count(*)::int from social.group_members m where m.group_id=g.id) members, exists(select 1 from social.group_members m where m.group_id=g.id and m.user_id=$3) mine
       from social.groups g where g.id=$2 and g.college_id=$1 and not g.archived`, [me.collegeId, id, me.userId]);
  if (!g) notFound();
  const people = g.mine ? await campusQueryParams<{ user_id: string; name: string | null }>(
    `select m.user_id, coalesce((select author_name from social.posts p where p.author_id=m.user_id limit 1), (select d.full_name from social.directory d where d.auth_id=m.user_id and d.college_id=$2 limit 1)) name
       from social.group_members m where m.group_id=$1 order by m.role, m.joined_at limit 40`, [id, me.collegeId]) : [];
  return (
    <div className="flex flex-col gap-4">
      <Link href="/me/groups" className="self-start font-semibold underline underline-offset-4">← All groups</Link>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="me-h">{g.name}</h1><p className="text-[13.5px] text-[var(--m-muted)]">{g.about ?? `${g.kind} group`} · {g.members} members</p></div>
        {g.mine && g.kind !== "department" && g.kind !== "class" && <form action={membershipAction}><input type="hidden" name="groupId" value={id} /><input type="hidden" name="join" value="0" /><button type="submit" className="o-btn o-btn-ghost">Leave group</button></form>}
        {!g.mine && (g.kind === "club" || me.isAdmin) && <form action={membershipAction}><input type="hidden" name="groupId" value={id} /><input type="hidden" name="join" value="1" /><button type="submit" className="o-btn">Join group</button></form>}</div>
      {g.mine ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="flex flex-col gap-3"><Composer me={me} groupId={id} /><Feed me={me} groupId={id} page={page} /></div>
          <aside className="pl-me !items-stretch !text-left"><h2 className="sd-h !text-[16px]">Members</h2><ul className="flex flex-col gap-1.5">{people.map((p) => <li key={p.user_id}><Link href={`/me/people/${p.user_id}`} className="text-[13.5px] font-semibold">{p.name ?? "Member"}</Link></li>)}</ul></aside>
        </div>
      ) : <p className="o-card p-5 text-[14px]">Join this group to see its posts and members.</p>}
    </div>
  );
}
