import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';

export interface RoleMatrix {
  roles: { code: string; name: string; members: number; permissions: string[]; custom: boolean }[];
  permissions: { code: string; description: string }[];
}

/** Every role in the college with what it may do, and the full list of things that can be granted. */
export async function roleMatrix(tx: Tx): Promise<RoleMatrix> {
  const roles = (await tx.query<RoleMatrix['roles'][number]>(
    `select r.code, r.name,
            (select count(*)::int from platform.memberships m where m.role_id = r.id and m.status = 'active') as members, r.code not in (select code from platform.role_templates) as custom,
            coalesce((select array_agg(rp.permission_code order by rp.permission_code) from platform.role_permissions rp where rp.role_id = r.id), '{}') as permissions
       from platform.roles r order by r.name`)).rows;
  const permissions = (await tx.query<RoleMatrix['permissions'][number]>(`select code, description from platform.permissions order by code`)).rows;
  return { roles, permissions };
}

export const grantSchema = z.object({ permission: z.string().min(3).max(60), granted: z.boolean() });

/** Gives a role one permission, or takes it away. The administrator role always keeps everything. */
export async function setRolePermission(tx: Tx, collegeId: string, roleCode: string, raw: unknown): Promise<void> {
  const g = grantSchema.parse(raw);
  if (roleCode === 'principal_admin') throw new AcademicsError('The administrator role always has every permission', 'forbidden');
  const role = (await tx.query<{ id: string }>('select id from platform.roles where code = $1', [roleCode])).rows[0];
  if (!role) throw new AcademicsError('Role not found', 'not_found');
  if (!(await tx.query('select 1 from platform.permissions where code = $1', [g.permission])).rows[0]) throw new AcademicsError('Unknown permission', 'invalid');
  if (g.granted) await tx.query(`insert into platform.role_permissions(college_id, role_id, permission_code) values ($1,$2,$3) on conflict do nothing`, [collegeId, role.id, g.permission]);
  else await tx.query('delete from platform.role_permissions where role_id = $1 and permission_code = $2', [role.id, g.permission]);
}

// ---------- your own roles ----------
const FIXED = `(select code from platform.role_templates)`;
export const roleSchema = z.object({ name: z.string().trim().min(2).max(60), copyFrom: z.string().regex(/^[a-z_]{2,40}$/).optional().or(z.literal('').transform(() => undefined)) });

/** "Hostel Warden" becomes the code hostel_warden. Only letters and underscores are allowed in a role code. */
export const slugOf = (name: string): string => name.toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

/** Adds a role to this college, optionally starting from the permissions of an existing one. */
export async function createRole(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const b = roleSchema.parse(raw); const code = slugOf(b.name);
  if (code.length < 2) throw new AcademicsError('Use letters in the role name', 'invalid');
  if ((await tx.query('select 1 from platform.roles where code = $1 or lower(name) = lower($2)', [code, b.name])).rows[0]) throw new AcademicsError(`A role called “${b.name}” already exists`, 'conflict');
  const id = (await tx.query<{ id: string }>('insert into platform.roles(college_id, code, name) values ($1,$2,$3) returning id', [collegeId, code, b.name])).rows[0]!.id;
  if (b.copyFrom) {
    const from = (await tx.query<{ id: string }>('select id from platform.roles where code = $1', [b.copyFrom])).rows[0];
    if (!from) throw new AcademicsError('The role to copy from was not found', 'not_found');
    await tx.query('insert into platform.role_permissions(college_id, role_id, permission_code) select $1, $2, permission_code from platform.role_permissions where role_id = $3', [collegeId, id, from.id]);
  }
  return code;
}

async function customRole(tx: Tx, code: string): Promise<{ id: string; members: number }> {
  const r = (await tx.query<{ id: string; fixed: boolean; members: number }>(
    `select r.id, r.code in ${FIXED} as fixed, (select count(*)::int from platform.memberships m where m.role_id = r.id) as members from platform.roles r where r.code = $1`, [code])).rows[0];
  if (!r) throw new AcademicsError('Role not found', 'not_found');
  if (r.fixed) throw new AcademicsError('Built-in roles cannot be renamed or deleted. You can still change what they are allowed to do.', 'forbidden');
  return { id: r.id, members: r.members };
}
export async function renameRole(tx: Tx, code: string, raw: unknown): Promise<void> {
  const name = z.object({ name: z.string().trim().min(2).max(60) }).parse(raw).name; const r = await customRole(tx, code);
  if ((await tx.query('select 1 from platform.roles where lower(name) = lower($1) and id <> $2', [name, r.id])).rows[0]) throw new AcademicsError(`A role called “${name}” already exists`, 'conflict');
  await tx.query('update platform.roles set name = $2 where id = $1', [r.id, name]);
}
export async function deleteRole(tx: Tx, code: string): Promise<void> {
  const r = await customRole(tx, code);
  if (r.members > 0) throw new AcademicsError(`${r.members} ${r.members === 1 ? 'person has' : 'people have'} this role. Move them to another role first.`, 'conflict');
  await tx.query('delete from platform.role_permissions where role_id = $1', [r.id]);
  await tx.query('delete from platform.roles where id = $1', [r.id]);
}
