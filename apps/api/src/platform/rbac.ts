import { AuthError } from './auth';
import { assertUuid, withTenant, type Tx, type TxRunner } from './tenant-tx';

/** Colleges the user can act in (login-time lookup; SECURITY DEFINER in the DB). */
export async function listUserColleges(
  runner: TxRunner,
  userId: string,
): Promise<{ collegeId: string; collegeName: string; roleCode: string }[]> {
  assertUuid(userId, 'userId');
  const res = await runner.run((tx: Tx) =>
    tx.query<{ college_id: string; college_name: string; role_code: string }>('select * from platform.user_colleges($1)', [userId]),
  );
  return res.rows.map((r) => ({ collegeId: r.college_id, collegeName: r.college_name, roleCode: r.role_code }));
}

/** Throws 403 unless the user holds `permission` through an active membership in `collegeId`. */
export async function requirePermission(
  runner: TxRunner,
  userId: string,
  collegeId: string,
  permission: string,
): Promise<void> {
  const allowed = await withTenant(runner, { userId, collegeId }, async (tx) => {
    const res = await tx.query<{ ok: boolean }>(
      `select exists (
         select 1 from platform.memberships m
         join platform.role_permissions rp on rp.role_id = m.role_id and rp.college_id = m.college_id
         where m.user_id = $1 and m.status = 'active' and rp.permission_code = $2
       ) as ok`,
      [userId, permission],
    );
    return res.rows[0]?.ok === true;
  });
  if (!allowed) throw new AuthError(`Missing permission ${permission}`, 403);
}

/** The person this login belongs to. First sign-in links a login to a person created earlier with the same email. */
export async function resolveUserId(runner: TxRunner, authId: string, email: string | null): Promise<string> {
  assertUuid(authId, 'userId');
  const res = await runner.run((tx: Tx) => tx.query<{ id: string }>('select platform.resolve_user($1, $2) as id', [authId, email]));
  return res.rows[0]?.id ?? authId;
}
