import Link from "next/link";
import { Search } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState, Panel } from "@/components/org/ui";
import { createRoleFormAction } from "@/app/org/campus/people/manage";
import { ActionForm } from "./ActionForm";
import { Field } from "./Form";
import { AccessMap } from "./AccessMap";
import { PeopleInviteForm } from "./PeopleInviteForm";
import { ink, initials, sentence, type LogRow } from "./people-shared";

export interface PeopleQuery { q?: string; role?: string; status?: string; page?: string; map?: string; area?: string; pick?: string }
const HREF = "/org/campus/people";
const PAGE = 48;
const url = (p: Record<string, string | undefined>) => `${HREF}?${new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1]))}`;

const roleRows = (collegeId: string) => campusQueryParams<{ id: string; code: string; name: string; people: number; perms: string[] }>(
  `select r.id, r.code, r.name, (select count(*)::int from platform.memberships m where m.role_id=r.id) people,
          array(select permission_code from platform.role_permissions p where p.role_id=r.id) perms
     from platform.roles r where r.college_id=$1 order by 4 desc, r.name`, [collegeId]);

export async function PeopleView({ collegeId, view, canEdit, sp }: { collegeId: string; view: string; canEdit: boolean; sp: PeopleQuery }) {
  const roles = await roleRows(collegeId);
  if (view === "activity") return <Activity collegeId={collegeId} />;
  if (view === "roles") return <Roles collegeId={collegeId} roles={roles} canEdit={canEdit} sp={sp} />;

  const q = sp.q?.trim().slice(0, 80);
  const params: unknown[] = [collegeId];
  const where = ["m.college_id=$1"];
  const add = (v: unknown, sql: (p: string) => string) => { params.push(v); where.push(sql(`$${params.length}`)); };
  if (q) add(`%${q}%`, (p) => `(u.full_name ilike ${p} or u.email ilike ${p} or u.phone ilike ${p})`);
  if (sp.role && /^[0-9a-f-]{36}$/i.test(sp.role)) add(sp.role, (p) => `exists (select 1 from platform.memberships x where x.user_id=u.id and x.college_id=$1 and x.role_id=${p})`);
  if (sp.status === "suspended") where.push("m.status='suspended'");
  const from = `from platform.memberships m join platform.users u on u.id=m.user_id join platform.roles r on r.id=m.role_id where ${where.join(" and ")}`;
  const page = Math.max(1, Math.min(10000, Math.floor(Number(sp.page) || 1)));
  const [people, [{ total }]] = await Promise.all([
    campusQueryParams<{ id: string; full_name: string; email: string | null; roles: string[]; status: string }>(
      `select u.id, u.full_name, u.email, array_agg(r.name order by r.name) roles, min(m.status) status ${from} group by u.id, u.full_name, u.email order by u.full_name, u.id limit ${PAGE} offset ${(page - 1) * PAGE}`, params),
    campusQueryParams<{ total: number }>(`select count(distinct u.id)::int total ${from}`, params),
  ]);
  const base = { v: "members", q, role: sp.role, status: sp.status };
  const last = Math.max(1, Math.ceil(total / PAGE));
  return (
    <div className="flex flex-col gap-4">
      <form action={HREF} className="sd-search" role="search">
        <Search size={20} aria-hidden /><input type="hidden" name="v" value="members" />
        {sp.role && <input type="hidden" name="role" value={sp.role} />}
        <input type="search" name="q" defaultValue={q} aria-label="Search people" placeholder="Search by name, email or phone" />
        <button type="submit">Search</button>
      </form>
      {canEdit && <PeopleInviteForm roles={roles} />}
      <div className="grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Filter by role" className="pp-rail">
          <Link href={url({ ...base, role: undefined, status: undefined })} className={!sp.role && !sp.status ? "on" : undefined}><i style={{ background: "#0c1020" }} />Everyone</Link>
          {roles.filter((r) => r.people > 0).map((r) => <Link key={r.id} href={url({ ...base, role: r.id })} className={sp.role === r.id ? "on" : undefined}><i style={{ background: ink(r.code) }} />{r.name}<small>{r.people}</small></Link>)}
          <Link href={url({ ...base, role: undefined, status: "suspended" })} className={sp.status === "suspended" ? "on" : undefined}><i style={{ background: "#b4141f" }} />Suspended logins</Link>
        </nav>
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-[var(--m-muted)]">{total.toLocaleString("en-IN")} people</p>
          {people.length === 0 ? <EmptyState title="Nobody found" body="Check the spelling or clear the filter." /> : (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {people.map((p) => (
                <Link key={p.id} href={`${HREF}/${p.id}`} className="sd-person">
                  <span className="sd-avatar" aria-hidden style={{ background: ink(p.full_name) }}>{initials(p.full_name)}</span>
                  <span className="min-w-0">
                    <b className="truncate">{p.full_name}</b><small className="truncate">{p.email ?? "No email"}</small>
                    <span className="sd-tags">{p.roles.map((r) => <em key={r}>{r}</em>)}{p.status !== "active" && <em className="!bg-[#fde8ea] !text-[#b4141f]">Suspended</em>}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
          {last > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between">
              {page > 1 ? <Link className="sd-chip" href={url({ ...base, page: String(page - 1) })}>← Previous</Link> : <span />}
              <span className="text-[13px] text-[var(--m-muted)]">Page {page} of {last}</span>
              {page < last ? <Link className="sd-chip" href={url({ ...base, page: String(page + 1) })}>Next →</Link> : <span />}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}

async function Roles({ collegeId, roles, canEdit, sp }: { collegeId: string; roles: Awaited<ReturnType<typeof roleRows>>; canEdit: boolean; sp: PeopleQuery }) {
  const all = await campusQueryParams<{ code: string; description: string }>("select code, description from platform.permissions where code not like 'module.%' and $1::uuid is not null order by code", [collegeId]);
  return (
    <div className="flex flex-col gap-4">
      {canEdit && <details className="o-card p-5"><summary className="cursor-pointer font-lp-display text-[16px] font-bold">+ New role</summary>
        <ActionForm action={createRoleFormAction} className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Role name"><input name="name" className="o-input" required minLength={2} maxLength={80} /></Field>
          <Field label="Start with the permissions of"><select name="copyFrom" className="o-input"><option value="">Nothing</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <div className="self-end"><button type="submit" className="o-btn">Create role</button></div>
        </ActionForm></details>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => (
          <Link key={r.id} href={`${HREF}/roles/${r.id}`} className="sd-dept" style={{ "--sd": ink(r.code) } as React.CSSProperties}>
            <div className="flex items-start justify-between gap-3"><h3 className="!text-[18px] !font-bold">{r.name}</h3><span className="sd-count">{r.people}<small>people</small></span></div>
            <p className="sd-progs !min-h-0">{r.perms.length} of {all.length} permissions</p>
            <div className="sd-years"><span style={{ flexGrow: r.perms.length }} /><span style={{ flexGrow: all.length - r.perms.length, background: "#ece9e1", opacity: 1 }} /></div>
          </Link>
        ))}
      </div>
      <AccessMap roles={roles} perms={all} role={sp.pick} area={sp.area} />
    </div>
  );
}

async function Activity({ collegeId }: { collegeId: string }) {
  const rows = await campusQueryParams<LogRow>(
    `select a.action, a.data, a.created_at, u.full_name actor from platform.audit_log a left join platform.users u on u.id=a.actor_id
      where a.college_id=$1 and (a.action like 'role.%' or a.action like 'login.%' or a.action like 'person.%' or a.action = 'bootstrap') order by a.id desc limit 100`, [collegeId]);
  return rows.length === 0 ? <EmptyState title="No changes yet" body="Every role and login change made from now on is listed here, with who made it." /> : (
    <Panel title="Who changed what">
      <ol className="border-l-2 border-[var(--m-rule)] pl-5">{rows.map((r, i) => { const s = sentence(r); return (
        <li key={i} className="relative pb-4"><span aria-hidden className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full bg-[#ff5701]" /><p className="text-[14px] font-semibold">{s.text}</p><p className="text-[12px] text-[var(--m-muted)]">by {s.by} · {s.when}</p></li>
      ); })}</ol>
    </Panel>
  );
}
