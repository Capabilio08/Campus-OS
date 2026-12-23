import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { ActionForm } from "@/components/campus/ActionForm";
import { areaName, areaOf, ink, initials, sentence, type LogRow } from "@/components/campus/people-shared";
import { PageHeader, Panel, Pill } from "@/components/org/ui";
import { personAction } from "../manage";

export const metadata: Metadata = { title: "Person — Campus OS" };

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const P = [collegeId, id];
  const held = await campusQueryParams<{ full_name: string; email: string | null; phone: string | null; role_id: string; code: string; role: string; status: string; since: string; by: string | null }>(
    `select u.full_name, u.email, u.phone, r.id role_id, r.code, r.name role, m.status, to_char(m.created_at,'DD Mon YYYY') since,
            (select au.full_name from platform.audit_log a join platform.users au on au.id=a.actor_id where a.college_id=$1 and a.action='role.assigned' and a.data->>'userId'=u.id::text and a.data->>'roleId'=r.id::text order by a.id desc limit 1) by
       from platform.memberships m join platform.users u on u.id=m.user_id join platform.roles r on r.id=m.role_id where m.college_id=$1 and m.user_id=$2 order by r.name`, P);
  if (!held.length) notFound();
  const [roles, perms, history] = await Promise.all([
    campusQueryParams<{ id: string; name: string }>("select id, name from platform.roles where college_id=$1 order by name", [collegeId]),
    campusQueryParams<{ code: string; description: string; roles: string }>(
      `select p.code, p.description, string_agg(distinct r.name, ', ') roles from platform.memberships m join platform.roles r on r.id=m.role_id
         join platform.role_permissions rp on rp.role_id=r.id join platform.permissions p on p.code=rp.permission_code where m.college_id=$1 and m.user_id=$2 group by 1,2 order by 1`, P),
    campusQueryParams<LogRow>(`select a.action, a.data, a.created_at, u.full_name actor from platform.audit_log a left join platform.users u on u.id=a.actor_id where a.college_id=$1 and a.data->>'userId'=$2 order by a.id desc limit 50`, P),
  ]);
  const me = held[0];
  const canEdit = ctx.kind === "admin";
  const suspended = held.every((h) => h.status !== "active");
  const free = roles.filter((r) => !held.some((h) => h.role_id === r.id));
  return (
    <ModuleFrame moduleKey="people" activeKey="members">
      <div className="flex max-w-[960px] flex-col gap-4">
        <Link href="/org/campus/people?v=members" className="self-start font-semibold underline underline-offset-4">← Back to Directory</Link>
        <div className="flex flex-wrap items-center gap-4">
          <span className="sd-avatar !h-16 !w-16 !text-[22px]" aria-hidden style={{ background: ink(me.full_name) }}>{initials(me.full_name)}</span>
          <PageHeader title={me.full_name} subtitle={[me.email, me.phone].filter(Boolean).join(" · ") || "No contact details"} />
          <Pill tone={suspended ? "bad" : "ok"}>{suspended ? "Login suspended" : "Can sign in"}</Pill>
        </div>
        {/* one form for the whole page, so the result message stays after the list changes */}
        <ActionForm action={personAction} className="flex flex-col gap-4">
          <input type="hidden" name="userId" value={id} />
          <Panel title="Roles held">
            {held.map((h) => (
              <div key={h.role_id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] py-3 last:border-0">
                <div><Link href={`/org/campus/people/roles/${h.role_id}`} className="font-bold"><i className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: ink(h.code) }} />{h.role}</Link>
                  <p className="text-[12.5px] text-[var(--m-muted)]">{h.by ? `Given by ${h.by}` : "Set up before changes were logged"} · since {h.since}</p></div>
                {canEdit && held.length > 1 && <button type="submit" name="do" value={`remove:${h.role_id}`} className="o-btn o-btn-ghost">Remove</button>}
              </div>
            ))}
            {canEdit && free.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">
              <select name="roleId" aria-label="Role to add" className="o-input !w-auto">{free.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
              <button type="submit" name="do" value="add" className="o-btn">Add role</button>
              <button type="submit" name="do" value={`login:${suspended ? "active" : "suspended"}`} className="o-btn o-btn-ghost ml-auto">{suspended ? "Restore login" : "Suspend login"}</button>
            </div>}
          </Panel>
        </ActionForm>
        <Panel title={`Permissions from these roles (${perms.length})`}>
          {perms.length === 0 ? <p className="text-[13px] text-[var(--m-muted)]">These roles carry no permissions.</p> : [...new Set(perms.map((p) => areaOf(p.code)))].map((a) => (
            <div key={a} className="border-b border-[var(--m-rule)] py-3 last:border-0"><h3 className="mb-1.5 text-[13px] font-bold">{areaName(a)}</h3>
              <div className="sd-tags">{perms.filter((p) => areaOf(p.code) === a).map((p) => <em key={p.code} title={`From ${p.roles}`}>{p.description}</em>)}</div></div>
          ))}
        </Panel>
        <Panel title="History">
          {history.length === 0 ? <p className="text-[13px] text-[var(--m-muted)]">No changes recorded yet.</p> : <ul className="flex flex-col gap-2 text-[13.5px]">{history.map((h, i) => { const s = sentence(h); return <li key={i}><b>{s.text}</b> · by {s.by} · {s.when}</li>; })}</ul>}
        </Panel>
      </div>
    </ModuleFrame>
  );
}
