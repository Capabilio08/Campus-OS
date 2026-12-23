import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { Create, Feed, Notices } from "@/components/campus/social/Feed";

export default async function MeFeed({ searchParams }: { searchParams: Promise<{ page?: string; show?: string; tag?: string }> }) {
  const me = await currentPerson();
  const sp = await searchParams;
  const page = Math.max(1, Math.min(1000, Math.floor(Number(sp.page) || 1)));
  const groups = await campusQueryParams<{ id: string; name: string }>("select g.id, g.name from social.groups g join social.group_members m on m.group_id=g.id where g.college_id=$1 and m.user_id=$2 and not g.archived order by g.name", [me.collegeId, me.userId]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="me-h">{sp.tag ? `#${sp.tag}` : sp.show === "insights" ? "Insights" : sp.show === "following" ? "Following" : sp.show === "trending" ? "Trending this week" : "My feed"}</h1>
      <Create me={me} groups={groups} />
      {page === 1 && !sp.show && !sp.tag && <Notices me={me} />}
      <Feed me={me} page={page} kind={sp.show === "insights" ? "insight" : undefined} following={sp.show === "following"} trending={sp.show === "trending"} tag={sp.tag} />
    </div>
  );
}
