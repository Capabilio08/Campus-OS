import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { assignRole, createRole, deleteRole, setLogin, setPermissions, unassignRole, type Tx } from "./roles";

const C = "00000000-0000-4000-8000-000000000001", A = "00000000-0000-4000-8000-000000000002", B = "00000000-0000-4000-8000-000000000003";

it("assigns, protects the last principal, edits permissions and moves holders when a role is deleted", async () => {
  const db = new PGlite();
  await db.exec(`create schema platform;
    create table platform.users(id uuid primary key, full_name text);
    create table platform.roles(id uuid primary key default gen_random_uuid(), college_id uuid, code text, name text, unique(college_id, code));
    create table platform.memberships(id uuid default gen_random_uuid(), college_id uuid, user_id uuid, role_id uuid references platform.roles(id), status text default 'active', unique(college_id,user_id,role_id));
    create table platform.permissions(code text primary key);
    create table platform.role_permissions(college_id uuid, role_id uuid references platform.roles(id), permission_code text, primary key(role_id, permission_code));
    create table platform.audit_log(id serial, college_id uuid, actor_id uuid, action text, entity text, entity_id text, data jsonb);
    insert into platform.users values ('${A}','Asha'),('${B}','Bala'); insert into platform.permissions values ('a.read'),('b.read');`);
  const tx = db as unknown as Tx, w = { collegeId: C, actorId: A };
  const boss = await createRole(tx, w, "Principal admin", null);
  await db.query("update platform.roles set code='principal_admin' where id=$1", [boss]);
  const clerk = await createRole(tx, w, "Clerk", null), desk = await createRole(tx, w, "Desk", null);
  await db.query("insert into platform.memberships(college_id,user_id,role_id) values ($1,$2,$3),($1,$4,$5)", [C, A, boss, B, clerk]);
  await expect(unassignRole(tx, w, A, boss)).rejects.toThrow(/only/);
  await expect(unassignRole(tx, w, B, clerk)).rejects.toThrow(/only role/);
  await expect(setLogin(tx, w, A, "suspended")).rejects.toThrow(/own/);
  await assignRole(tx, w, B, desk);
  await expect(assignRole(tx, w, B, desk)).rejects.toThrow(/already/);
  await unassignRole(tx, w, B, desk);
  expect(await setPermissions(tx, w, clerk, ["a.read", "made.up"])).toBe("Saved. 1 added, 0 removed.");
  await expect(setPermissions(tx, w, boss, [])).rejects.toThrow(/fixed/);
  await expect(deleteRole(tx, w, clerk, null)).rejects.toThrow(/1 people/);
  await deleteRole(tx, w, clerk, desk);
  expect((await db.query("select role_id from platform.memberships where user_id=$1", [B])).rows).toEqual([{ role_id: desk }]);
  expect((await db.query<{ n: number }>("select count(*)::int n from platform.audit_log where action='role.deleted'")).rows[0].n).toBe(1);
});
