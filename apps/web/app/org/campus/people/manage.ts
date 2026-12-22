"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { assignRole, createRole, deleteRole, renameRole, RoleError, setLogin, setPermissions, unassignRole, type Tx, type Who } from "@/lib/campus/roles";

const uuid = z.string().uuid("Choose from the list");
const roleName = z.string().trim().min(2, "Enter a role name").max(80);

async function run(work: (tx: Tx, who: Who) => Promise<string>): Promise<FormState> {
  try {
    const who = await campusAdmin();
    const ok = await campusTx((tx) => work(tx as unknown as Tx, who));
    revalidatePath("/org/campus", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof RoleError ? new FormError(e.message) : e);
  }
}
const field = (f: FormData, k: string) => String(f.get(k) ?? "");

/** The buttons on a person's page: give a role, take one away, suspend or restore the login. */
export async function personAction(_: FormState, f: FormData) {
  return run((tx, w) => {
    const userId = uuid.parse(f.get("userId"));
    const [verb, arg] = field(f, "do").split(":");
    if (verb === "remove") return unassignRole(tx, w, userId, uuid.parse(arg));
    if (verb === "login") return setLogin(tx, w, userId, z.enum(["active", "suspended"]).parse(arg));
    return assignRole(tx, w, userId, uuid.parse(f.get("roleId")));
  });
}

/** Rename, permissions and holders on a role's page. */
export async function roleAction(_: FormState, f: FormData) {
  return run((tx, w) => {
    const roleId = uuid.parse(f.get("roleId"));
    const [verb, arg] = field(f, "do").split(":");
    if (verb === "rename") return renameRole(tx, w, roleId, roleName.parse(f.get("name")));
    if (verb === "permissions") return setPermissions(tx, w, roleId, f.getAll("perm").map(String));
    if (verb === "remove") return unassignRole(tx, w, uuid.parse(arg), roleId);
    return assignRole(tx, w, uuid.parse(f.get("userId")), roleId);
  });
}

export async function createRoleFormAction(_: FormState, f: FormData): Promise<FormState> {
  let id = "";
  const state = await run(async (tx, w) => { id = await createRole(tx, w, roleName.parse(f.get("name")), field(f, "copyFrom") ? uuid.parse(f.get("copyFrom")) : null); return "Role created."; });
  if (state.ok) redirect(`/org/campus/people/roles/${id}`);
  return state;
}

export async function deleteRoleAction(_: FormState, f: FormData): Promise<FormState> {
  const state = await run(async (tx, w) => {
    if (f.get("sure") !== "on") throw new RoleError("Tick the box to confirm the deletion.");
    await deleteRole(tx, w, uuid.parse(f.get("roleId")), field(f, "moveTo") ? uuid.parse(f.get("moveTo")) : null);
    return "Role deleted.";
  });
  if (state.ok) redirect("/org/campus/people?v=roles");
  return state;
}
