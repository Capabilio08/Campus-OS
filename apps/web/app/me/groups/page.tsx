import Link from "next/link";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { ActionForm } from "@/components/campus/ActionForm";
import { Field } from "@/components/campus/Form";
import { EmptyState } from "@/components/org/ui";
import { groupAction, membershipAction } from "../actions";

const KIND = { class: "Class", department: "Department", club: "Club", general: "General" } as const;

export default async function Groups() {
  const me = await currentPerson();
  const groups = await campusQueryParams<{ id: string; name: string; kind: keyof typeof KIND; about: string | null; members: number; mine: boolean }>(
    `select g.id, g.name, g.kind, g.about, (select count(*)::int from social.group_members m where m.group_id=g.id) members,
            exists(select 1 from social.group_members m where m.group_id=g.id and m.user_id=$2) mine
       from social.groups g where g.college_id=$1 and not g.archived order by 5 desc, g.name`, [me.collegeId, me.userId]);
  const card = (g: (typeof groups)[number]) => (
    <article key={g.id} className="sd-dept" style={{ "--sd": "#4361ee" } as React.CSSProperties}>
      <span className="sd-code !text-[13px]">{KIND[g.kind]}</span>
      <h3 className="!text-[17px] !font-bold"><Link href={`/me/groups/${g.id}`}>{g.name}</Link></h3>
      <p className="sd-progs">{g.about ?? `${g.members} members`}</p>
      <div className="flex items-center justify-between"><small>{g.members} members</small>
        {g.mine ? <Link href={`/me/groups/${g.id}`} className="o-btn o-btn-ghost">Open</Link> : g.kind === "club" || g.kind === "general" || me.isAdmin
          ? <form action={membershipAction}><input type="hidden" name="groupId" value={g.id} /><input type="hidden" name="join" value="1" /><button type="submit" className="o-btn">Join</button></form> : <small>Added by the college</small>}</div>
    </article>
  );
  return (
    <div className="flex flex-col gap-5">
      <h1 className="me-h">Communities</h1>
      <details className="o-card p-5"><summary className="cursor-pointer font-bold">+ Start a community</summary>
        <ActionForm action={groupAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Name"><input name="name" className="o-input" required minLength={2} maxLength={80} /></Field>
          <Field label="Type"><select name="kind" className="o-input"><option value="club">Club or interest</option>{me.isAdmin && <><option value="class">Class</option><option value="department">Department</option></>}</select></Field>
          <Field label="About" wide><input name="about" className="o-input" maxLength={300} /></Field>
          <div><button type="submit" className="o-btn">Create community</button></div>
        </ActionForm></details>
      <h2 className="sd-h">Your communities</h2>
      {groups.some((g) => g.mine) ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{groups.filter((g) => g.mine).map(card)}</div> : <EmptyState title="You are not in any community yet" body="Join a club below, or start your own." />}
      {groups.some((g) => !g.mine) && <><h2 className="sd-h">Discover</h2><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{groups.filter((g) => !g.mine).map(card)}</div></>}
    </div>
  );
}
