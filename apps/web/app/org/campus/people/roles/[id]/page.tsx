import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { OWNER_ROLE } from "@/lib/campus/roles";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { ActionForm } from "@/components/campus/ActionForm";
import { areaName, areaOf, ink, initials } from "@/components/campus/people-shared";
import { PageHeader, Panel } from "@/components/org/ui";
import { deleteRoleAction, roleAction } from "../../manage";

export const metadata: Metadata = { title: "Role — Campus OS" };
const SHOWN = 60;

export default async function RolePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ find?: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  const find = (await searchParams).find?.trim().slice(0, 80);
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const P = [collegeId, id];
  const [role] = await campusQueryParams<{ code: string; name: string; people: number }>("select code, name, (select count(*)::int from platform.memberships m where m.role_id=r.id) people from platform.roles r where college_id=$1 and id=$2", P);
  if (!role) notFound();
  const [perms, people, others, found] = await Promise.all([
    campusQueryParams<{ code: string; description: string; on: boolean }>(
      `select p.code, p.description, exists(select 1 from platform.role_permissions rp where rp.college_id=$1 and rp.role_id=$2 and rp.permission_code=p.code) as on from platform.permissions p where p.code not like 'module.%' order by p.code`, P),
    campusQueryParams<{ id: string; full_name: string; email: string | null; since: string; by: string | null }>(
      `select u.id, u.full_name, u.email, to_char(m.created_at,'DD Mon YYYY') since,
              (select au.full_name from platform.audit_log a join platform.users au on au.id=a.actor_id where a.college_id=$1 and a.action='role.assigned' and a.data->>'userId'=u.id::text and a.data->>'roleId'=m.role_id::text order by a.id desc limit 1) by
         from platform.memberships m join platform.users u on u.id=m.user_id where m.college_id=$1 and m.role_id=$2 order by u.full_name limit ${SHOWN}`, P),
    campusQueryParams<{ id: string; name: string }>("select id, name from platform.roles where college_id=$1 and id<>$2 order by name", P),
    find ? campusQueryParams<{ id: string; full_name: string; email: string | null }>(
      `select distinct u.id, u.full_name, u.email from platform.users u join platform.memberships m on m.user_id=u.id
        where m.college_id=$1 and (u.full_name ilike $3 or u.email ilike $3) and not exists (select 1 from platform.memberships x where x.college_id=$1 and x.user_id=u.id and x.role_id=$2) order by u.full_name limit 20`, [...P, `%${find}%`]) : Promise.resolve([]),
  ]);
  const canEdit = ctx.kind === "admin";
  const owner = role.code === OWNER_ROLE;
  return (
    <ModuleFrame moduleKey="people" activeKey="roles">
      <div className="flex max-w-[960px] flex-col gap-4">
        <Link href="/org/campus/people?v=roles" className="self-start font-semibold underline underline-offset-4">← Back to Roles</Link>
        <PageHeader title={role.name} subtitle={`${role.people} people · ${perms.filter((p) => p.on).length} of ${perms.length} permissions`} />
        {canEdit && <Panel title="Name">
          <ActionForm action={roleAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="roleId" value={id} />
            <input name="name" aria-label="Role name" className="o-input !w-auto" defaultValue={role.name} required />
            <button type="submit" name="do" value="rename" className="o-btn o-btn-ghost">Rename</button>
          </ActionForm>
        </Panel>}

        <Panel title="What this role can do">
          {owner && <p className="mb-3 text-[13px] text-[var(--m-muted)]">The principal’s permissions are fixed, so the college cannot lock itself out.</p>}
          {/* the key resets the switches to what was saved */}
          <ActionForm key={perms.filter((p) => p.on).map((p) => p.code).join()} action={roleAction} className="flex flex-col">
            <input type="hidden" name="roleId" value={id} />
            {[...new Set(perms.map((p) => areaOf(p.code)))].map((a) => { const mine = perms.filter((p) => areaOf(p.code) === a); return (
              <details key={a} className="border-b border-[var(--m-rule)] py-3" open={mine.some((p) => p.on) && !owner}>
                <summary className="flex cursor-pointer items-center justify-between text-[14px] font-bold">{areaName(a)}<small className="font-semibold text-[var(--m-muted)]">{mine.filter((p) => p.on).length} of {mine.length}</small></summary>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">{mine.map((p) => <label key={p.code} className="pp-switch"><input type="checkbox" name="perm" value={p.code} defaultChecked={p.on} disabled={!canEdit || owner} /><span>{p.description}</span></label>)}</div>
              </details>
            ); })}
            {canEdit && !owner && <div className="mt-4"><button type="submit" name="do" value="permissions" className="o-btn">Save permissions</button></div>}
          </ActionForm>
        </Panel>

        <Panel title={`Who has this role (${role.people})`}>
          {canEdit && <form className="mb-3 flex flex-wrap gap-2"><input name="find" aria-label="Find a person to add" className="o-input !w-auto flex-1" placeholder="Find a person to give this role" defaultValue={find} /><button type="submit" className="o-btn o-btn-ghost">Find</button></form>}
          <ActionForm action={roleAction} className="flex flex-col">
            <input type="hidden" name="roleId" value={id} />
            {find && found.length === 0 && <p className="py-2 text-[13px] text-[var(--m-muted)]">No one without this role matches “{find}”.</p>}
            {found.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#f4f2ec] p-3">
              <select name="userId" aria-label="Person" className="o-input !w-auto flex-1">{found.map((f) => <option key={f.id} value={f.id}>{f.full_name} ({f.email ?? "no email"})</option>)}</select>
              <button type="submit" name="do" value="add" className="o-btn">Give role</button></div>}
            {people.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] py-2.5 last:border-0">
                <Link href={`/org/campus/people/${p.id}`} className="flex items-center gap-3"><span className="sd-avatar !h-9 !w-9 !text-[12px]" aria-hidden style={{ background: ink(p.full_name) }}>{initials(p.full_name)}</span>
                  <span><b className="block text-[14px]">{p.full_name}</b><small className="text-[12px] text-[var(--m-muted)]">{p.by ? `Given by ${p.by}` : "Set up before changes were logged"} · since {p.since}</small></span></Link>
                {canEdit && <button type="submit" name="do" value={`remove:${p.id}`} className="o-btn o-btn-ghost">Remove</button>}
              </div>
            ))}
          </ActionForm>
          {role.people > SHOWN && <Link href={`/org/campus/people?v=members&role=${id}`} className="mt-3 inline-block font-semibold underline">See all {role.people} in the Directory</Link>}
        </Panel>

        {canEdit && !owner && <details className="o-card border-[#f4c7c4] p-5"><summary className="cursor-pointer font-bold text-[#b4141f]">Delete this role</summary>
          <ActionForm action={deleteRoleAction} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="roleId" value={id} />
            {role.people > 0 && <label className="text-[13px] font-semibold">Move its {role.people} people to<select name="moveTo" className="o-input mt-1" required defaultValue=""><option value="" disabled>Choose a role</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="sure" required />I understand this cannot be undone.</label>
            <div><button type="submit" className="o-btn o-btn-ghost !text-[#b4141f]">Delete role</button></div>
          </ActionForm></details>}
      </div>
    </ModuleFrame>
  );
}
