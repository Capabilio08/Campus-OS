import Link from "next/link";
import { campusQueryParams } from "@/lib/campus/db";
import type { Me } from "@/lib/campus/social";
import { ink, initials } from "../people-shared";

/** The rings of people you follow who have a story right now (and your own, if you have one). */
export async function StoryRings({ me, readOnly }: { me: Me; readOnly?: boolean }) {
  const people = await campusQueryParams<{ author_id: string; author_name: string; n: number }>(
    `select s.author_id, s.author_name, count(*)::int n from social.stories s
      where s.college_id=$1 and s.expires_at > now() and s.removed_at is null
        and (s.author_id=$2 or exists (select 1 from social.follows f where f.college_id=$1 and f.follower_id=$2 and f.followed_id=s.author_id))
      group by 1,2 order by (s.author_id=$2) desc, max(s.created_at) desc limit 20`, [me.collegeId, me.userId]);
  if (people.length === 0) return <p className="cc-none">Follow people to see their 24-hour stories here.</p>;
  return (
    <>{people.map((p) => (
      <Link key={p.author_id} href={readOnly ? "#" : `/me/stories/${p.author_id}`} className="cc-ring" aria-label={`${p.author_name}’s story`}>
        <span style={{ background: ink(p.author_name) }}>{initials(p.author_name)}</span><small>{p.author_id === me.userId ? `Mine (${p.n})` : p.author_name.split(" ")[0]}</small>
      </Link>
    ))}</>
  );
}
