import Link from "next/link";
import { notFound } from "next/navigation";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { Feed } from "@/components/campus/social/Feed";
import { ActionForm } from "@/components/campus/ActionForm";
import { Field } from "@/components/campus/Form";
import { ink, initials } from "@/components/campus/people-shared";
import { followAction, profileAction, startChatAction } from "../../actions";

export default async function Profile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> }) {
  const me = await currentPerson();
  const { id: raw } = await params;
  const id = raw === "me" ? me.userId : raw;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const page = Math.max(1, Math.min(1000, Math.floor(Number((await searchParams).page) || 1)));
  // the person must belong to this college: they have a post, a profile, a group or a conversation here, or are the viewer
  const [known] = await campusQueryParams<{ name: string | null }>(
    `select coalesce((select author_name from social.posts where author_id=$2 and college_id=$1 limit 1),
       (select d.full_name from social.directory d where d.auth_id=$2 and d.college_id=$1 limit 1)) name`, [me.collegeId, id]);
  const name = id === me.userId ? me.name : known?.name;
  if (!name) notFound();
  const [pr] = await campusQueryParams<{ headline: string | null; bio: string | null; location: string | null }>("select headline, bio, location from social.profiles where college_id=$1 and user_id=$2", [me.collegeId, id]);
  const [rel] = await campusQueryParams<{ following: boolean; followers: number; follows: number }>(
    "select exists(select 1 from social.follows where college_id=$1 and follower_id=$3 and followed_id=$2) following, (select count(*)::int from social.follows where college_id=$1 and followed_id=$2) followers, (select count(*)::int from social.follows where college_id=$1 and follower_id=$2) follows", [me.collegeId, id, me.userId]);
  const mine = id === me.userId;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="pl-me">
        <span className="pl-face" style={{ background: ink(name) }} aria-hidden>{initials(name)}</span>
        <h1>{name}</h1>
        <p>{pr?.headline ?? (mine ? "Add a headline below" : "No headline yet")}</p>
        {pr?.location && <p>{pr.location}</p>}
        {pr?.bio && <p className="pl-bio">{pr.bio}</p>}
        <dl className="flex gap-6"><div><dt className="text-[11px] text-[var(--m-muted)]">Followers</dt><dd className="font-bold">{rel.followers}</dd></div><div><dt className="text-[11px] text-[var(--m-muted)]">Following</dt><dd className="font-bold">{rel.follows}</dd></div></dl>
        {!mine && <div className="mt-2 flex gap-2"><form action={followAction}><input type="hidden" name="to" value={id} /><input type="hidden" name="follow" value={rel.following ? "0" : "1"} /><button type="submit" className={rel.following ? "o-btn o-btn-ghost" : "o-btn"}>{rel.following ? "Following" : "Follow"}</button></form><form action={startChatAction}><input type="hidden" name="to" value={id} /><button type="submit" className="o-btn o-btn-ghost">Message</button></form></div>}
        {mine && (
          <ActionForm action={profileAction} className="mt-3 flex w-full flex-col gap-2 text-left">
            <Field label="Headline"><input name="headline" className="o-input" defaultValue={pr?.headline ?? ""} maxLength={120} placeholder="CSE student · web developer" /></Field>
            <Field label="Location"><input name="location" className="o-input" defaultValue={pr?.location ?? ""} maxLength={80} /></Field>
            <Field label="About"><textarea name="bio" className="o-input" rows={4} defaultValue={pr?.bio ?? ""} maxLength={600} /></Field>
            <button type="submit" className="o-btn">Save profile</button>
          </ActionForm>
        )}
      </aside>
      <div className="flex flex-col gap-3"><h2 className="me-h">{mine ? "Your posts" : `Posts by ${name}`}</h2><Feed me={me} authorId={id} page={page} /><Link href="/me" className="font-semibold underline">← Back to the feed</Link></div>
    </div>
  );
}
