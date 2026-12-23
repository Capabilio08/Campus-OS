import Link from "next/link";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState } from "@/components/org/ui";
import { ink, initials } from "@/components/campus/people-shared";

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await currentPerson();
  const q = (await searchParams).q?.trim().slice(0, 60) ?? "";
  const like = `%${q}%`;
  const [people, groups] = q.length < 2 ? [[], []] : await Promise.all([
    campusQueryParams<{ id: string; name: string; sub: string }>(
      `select d.auth_id id, d.full_name name, d.sub from social.directory d where d.college_id=$1 and d.active and d.full_name ilike $2 order by 2 limit 20`, [me.collegeId, like]),
    campusQueryParams<{ id: string; name: string; kind: string }>("select id, name, kind from social.groups where college_id=$1 and not archived and name ilike $2 order by name limit 10", [me.collegeId, like]),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="me-h">{q ? `Results for “${q}”` : "Search"}</h1>
      {q.length < 2 ? <EmptyState title="Type at least two letters" body="Find classmates, teachers and communities by name." /> : people.length + groups.length === 0 ? <EmptyState title="No one found" body="Check the spelling." /> : (
        <>
          {people.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{people.map((p) => <Link key={p.id} href={`/me/people/${p.id}`} className="sd-person"><span className="sd-avatar" aria-hidden style={{ background: ink(p.name) }}>{initials(p.name)}</span><span><b>{p.name}</b><small>{p.sub}</small></span></Link>)}</div>}
          {groups.length > 0 && <><h2 className="sd-h">Communities</h2><div className="grid gap-3 sm:grid-cols-2">{groups.map((g) => <Link key={g.id} href={`/me/groups/${g.id}`} className="sd-person"><span><b>{g.name}</b><small>{g.kind}</small></span></Link>)}</div></>}
        </>
      )}
    </div>
  );
}
