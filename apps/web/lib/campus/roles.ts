/** Who holds which role, and every change to that, recorded in the college's audit log. All in the caller's transaction. */
export interface Tx { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> }
export class RoleError extends Error {}
export interface Who { collegeId: string; actorId: string }

/** The one role that must always have a holder, so the college cannot lock itself out. */
export const OWNER_ROLE = "principal_admin";

export const log = (tx: Tx, w: Who, action: string, entity: string, entityId: string, data: Record<string, unknown>) =>
  tx.query("insert into platform.audit_log(college_id, actor_id, action, entity, entity_id, data) values ($1,$2,$3,$4,$5,$6)", [w.collegeId, w.actorId, action, entity, entityId, JSON.stringify(data)]);

async function role(tx: Tx, w: Who, roleId: string) {
  const r = (await tx.query<{ id: string; code: string; name: string }>("select id, code, name from platform.roles where id=$1 and college_id=$2 for update", [roleId, w.collegeId])).rows[0];
  if (!r) throw new RoleError("That role no longer exists.");
  return r;
}
async function person(tx: Tx, w: Who, userId: string) {
  const u = (await tx.query<{ full_name: string }>("select u.full_name from platform.users u join platform.memberships m on m.user_id=u.id where u.id=$1 and m.college_id=$2 limit 1", [userId, w.collegeId])).rows[0];
  if (!u) throw new RoleError("That person is not part of this college.");
  return u.full_name;
}
const holders = async (tx: Tx, w: Who, roleId: string) =>
  (await tx.query<{ user_id: string }>("select user_id from platform.memberships where college_id=$1 and role_id=$2", [w.collegeId, roleId])).rows.map((x) => x.user_id);

export async function assignRole(tx: Tx, w: Who, userId: string, roleId: string): Promise<string> {
  const r = await role(tx, w, roleId);
  const name = await person(tx, w, userId);
  const added = await tx.query(
    `insert into platform.memberships(college_id, user_id, role_id, status)
     select $1, $2, $3, coalesce((select min(status) from platform.memberships where college_id=$1 and user_id=$2), 'active')
     on conflict (college_id, user_id, role_id) do nothing returning id`, [w.collegeId, userId, roleId]);
  if (!added.rows.length) throw new RoleError(`${name} already has the ${r.name} role.`);
  await log(tx, w, "role.assigned", "user", userId, { userId, userName: name, roleId, roleName: r.name });
  return `${name} now has the ${r.name} role.`;
}

export async function unassignRole(tx: Tx, w: Who, userId: string, roleId: string): Promise<string> {
  const r = await role(tx, w, roleId);
  const name = await person(tx, w, userId);
  if (r.code === OWNER_ROLE && (await holders(tx, w, roleId)).length <= 1) throw new RoleError(`${name} is the only ${r.name}. Give the role to someone else first.`);
  const mine = (await tx.query("select 1 from platform.memberships where college_id=$1 and user_id=$2", [w.collegeId, userId])).rows.length;
  if (mine <= 1) throw new RoleError("This is their only role. Add another first, or suspend their login instead.");
  const gone = await tx.query("delete from platform.memberships where college_id=$1 and user_id=$2 and role_id=$3 returning id", [w.collegeId, userId, roleId]);
  if (!gone.rows.length) throw new RoleError(`${name} does not have that role.`);
  await log(tx, w, "role.removed", "user", userId, { userId, userName: name, roleId, roleName: r.name });
  return `Removed ${r.name} from ${name}.`;
}

export async function setLogin(tx: Tx, w: Who, userId: string, status: "active" | "suspended"): Promise<string> {
  const name = await person(tx, w, userId);
  if (userId === w.actorId) throw new RoleError("You cannot suspend your own login.");
  await tx.query("update platform.memberships set status=$3 where college_id=$1 and user_id=$2", [w.collegeId, userId, status]);
  await log(tx, w, status === "active" ? "login.restored" : "login.suspended", "user", userId, { userId, userName: name });
  return status === "active" ? `${name} can sign in again.` : `${name}'s login is suspended.`;
}

export async function createRole(tx: Tx, w: Who, name: string, copyFrom: string | null): Promise<string> {
  const code = name.toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  if (code.length < 2) throw new RoleError("Give the role a name with at least two letters.");
  const made = (await tx.query<{ id: string }>("insert into platform.roles(college_id, code, name) values ($1,$2,$3) on conflict (college_id, code) do nothing returning id", [w.collegeId, code, name])).rows[0];
  if (!made) throw new RoleError("A role with that name already exists.");
  if (copyFrom) {
    const from = await role(tx, w, copyFrom);
    await tx.query("insert into platform.role_permissions(college_id, role_id, permission_code) select college_id, $3, permission_code from platform.role_permissions where college_id=$1 and role_id=$2", [w.collegeId, from.id, made.id]);
  }
  await log(tx, w, "role.created", "role", made.id, { roleId: made.id, roleName: name });
  return made.id;
}

export async function renameRole(tx: Tx, w: Who, roleId: string, name: string): Promise<string> {
  const r = await role(tx, w, roleId);
  await tx.query("update platform.roles set name=$2 where id=$1", [roleId, name]);
  await log(tx, w, "role.renamed", "role", roleId, { roleId, roleName: name, from: r.name });
  return "Role renamed.";
}

export async function setPermissions(tx: Tx, w: Who, roleId: string, codes: string[]): Promise<string> {
  const r = await role(tx, w, roleId);
  if (r.code === OWNER_ROLE) throw new RoleError("The principal's permissions are fixed, so the college cannot lock itself out.");
  const before = (await tx.query<{ permission_code: string }>("select permission_code from platform.role_permissions where college_id=$1 and role_id=$2", [w.collegeId, roleId])).rows.map((x) => x.permission_code);
  const known = (await tx.query<{ code: string }>("select code from platform.permissions where code = any($1)", [codes])).rows.map((x) => x.code);
  const added = known.filter((c) => !before.includes(c));
  const removed = before.filter((c) => !known.includes(c));
  if (!added.length && !removed.length) return "Nothing changed.";
  if (removed.length) await tx.query("delete from platform.role_permissions where college_id=$1 and role_id=$2 and permission_code = any($3)", [w.collegeId, roleId, removed]);
  if (added.length) await tx.query("insert into platform.role_permissions(college_id, role_id, permission_code) select $1, $2, c from unnest($3::text[]) c", [w.collegeId, roleId, added]);
  await log(tx, w, "role.permissions", "role", roleId, { roleId, roleName: r.name, added, removed });
  return `Saved. ${added.length} added, ${removed.length} removed.`;
}

/** Holders are moved to `moveTo` first; without it, a role someone holds cannot be deleted. */
export async function deleteRole(tx: Tx, w: Who, roleId: string, moveTo: string | null): Promise<void> {
  const r = await role(tx, w, roleId);
  if (r.code === OWNER_ROLE) throw new RoleError("The principal role cannot be deleted.");
  const people = await holders(tx, w, roleId);
  if (people.length && (!moveTo || moveTo === roleId)) throw new RoleError(`${people.length} people hold this role. Choose the role to move them to.`);
  if (people.length && moveTo) {
    const to = await role(tx, w, moveTo);
    await tx.query(
      `insert into platform.memberships(college_id, user_id, role_id, status) select college_id, user_id, $3, status from platform.memberships where college_id=$1 and role_id=$2
       on conflict (college_id, user_id, role_id) do nothing`, [w.collegeId, roleId, to.id]);
    for (const userId of people) await log(tx, w, "role.assigned", "user", userId, { userId, roleId: to.id, roleName: to.name, movedFrom: r.name });
    await tx.query("delete from platform.memberships where college_id=$1 and role_id=$2", [w.collegeId, roleId]);
  }
  await tx.query("delete from platform.role_permissions where college_id=$1 and role_id=$2", [w.collegeId, roleId]);
  await tx.query("delete from platform.roles where id=$1", [roleId]);
  await log(tx, w, "role.deleted", "role", roleId, { roleId, roleName: r.name, moved: people.length });
}
