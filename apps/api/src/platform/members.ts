import { z } from 'zod';
import { withTenant, type Tx, type TxRunner } from './tenant-tx';

export const inviteSchema = z.object({
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().min(1).max(120),
  roleCode: z.string().regex(/^[a-z_]{2,40}$/),
});
export type InviteInput = z.infer<typeof inviteSchema>;

export type MemberErrorCode = 'exists' | 'unknown_role' | 'identity';
export class MemberError extends Error {
  constructor(message: string, readonly code: MemberErrorCode) {
    super(message);
  }
}

/** Creates the login (and emails the invite). Real implementation talks to Supabase Auth. */
export interface IdentityAdmin {
  inviteByEmail(email: string, fullName: string, redirectTo: string): Promise<{ userId: string }>;
}

export class SupabaseIdentityAdmin implements IdentityAdmin {
  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** New-style secret keys (sb_secret_...) go in `apikey` only; legacy service_role JWTs also go in Authorization. */
  private authHeaders(): Record<string, string> {
    const base = { apikey: this.serviceKey, 'Content-Type': 'application/json' };
    return this.serviceKey.startsWith('sb_secret_') ? base : { ...base, Authorization: `Bearer ${this.serviceKey}` };
  }

  async inviteByEmail(email: string, fullName: string, redirectTo: string): Promise<{ userId: string }> {
    const res = await this.fetchFn(`${this.url}/auth/v1/invite?redirect_to=${encodeURIComponent(redirectTo)}`, {
      method: 'POST',
      headers: this.authHeaders(),
      body: JSON.stringify({ email, data: { full_name: fullName } }),
    });
    if (res.status === 422 || res.status === 409) throw new MemberError('That email already has an account', 'exists');
    if (!res.ok) throw new MemberError(`Identity service returned ${res.status}`, 'identity');
    const body = (await res.json()) as { id?: unknown };
    if (typeof body.id !== 'string') throw new MemberError('Identity service returned no user id', 'identity');
    return { userId: body.id };
  }
}

export interface InviteContext {
  collegeId: string;
  actorId: string;
  redirectTo: string;
}

/** Caller must already hold platform.members_write. Returns the new membership id. */
export async function inviteMember(
  runner: TxRunner, identity: IdentityAdmin, ctx: InviteContext, raw: unknown,
): Promise<string> {
  const input = inviteSchema.parse(raw);
  const tenant = { collegeId: ctx.collegeId, userId: ctx.actorId };

  const role = await withTenant(runner, tenant, (tx) =>
    tx.query('select 1 from platform.roles where code = $1', [input.roleCode]));
  if (role.rows.length === 0) throw new MemberError(`Unknown role ${input.roleCode}`, 'unknown_role');

  const { userId } = await identity.inviteByEmail(input.email, input.fullName, ctx.redirectTo);
  return withTenant(runner, tenant, async (tx) =>
    (await tx.query<{ id: string }>('select platform.register_member($1,$2,$3,$4) as id',
      [userId, input.email, input.fullName, input.roleCode])).rows[0]!.id);
}

export interface MemberRow { user_id: string; email: string; full_name: string; role_code: string; status: string }

export async function listMembers(tx: Tx): Promise<MemberRow[]> {
  return (await tx.query<MemberRow>(
    `select u.id as user_id, u.email, u.phone, u.full_name, r.code as role_code, m.status
       from platform.memberships m
       join platform.users u on u.id = m.user_id
       join platform.roles r on r.id = m.role_id
      order by u.email, r.code`)).rows;
}

export interface PersonCard { user_id: string; email: string | null; phone: string | null; full_name: string; role_code: string; role_name: string; status: string; staff_id: string | null; employee_no: string | null; designation: string | null; department: string | null }
export interface PeoplePage { rows: PersonCard[]; total: number; page: number; pageSize: number }
const PEOPLE_PAGE = 48;

/** People with accounts, one card each, filtered by role and by a search over name, email and employee number. */
export async function searchMembers(tx: Tx, f: { role?: string; q?: string; page?: number }): Promise<PeoplePage> {
  const params: unknown[] = []; const w: string[] = [];
  if (f.role && /^[a-z_]{2,40}$/.test(f.role)) { params.push(f.role); w.push(`r.code = $${params.length}`); }
  if (f.q?.trim()) {
    params.push(`%${f.q.trim()}%`); const t = params.length; const digits = /^[+\d\s()-]+$/.test(f.q.trim()) ? f.q.replace(/\D/g, '') : '';
    const phone = digits.length >= 4 ? (params.push(`%${digits}%`), ` or regexp_replace(coalesce(u.phone, ''), '\\D', '', 'g') like $${params.length}`) : '';
    w.push(`(u.full_name ilike $${t} or u.email ilike $${t} or s.employee_no ilike $${t}${phone})`);
  }
  const page = Math.min(100_000, Math.max(1, Math.floor(Number(f.page) || 1)));
  const from = `from platform.memberships m join platform.users u on u.id = m.user_id join platform.roles r on r.id = m.role_id
                left join hr.staff s on s.user_id = u.id and s.college_id = m.college_id left join acad.departments d on d.id = s.department_id ${w.length ? `where ${w.join(' and ')}` : ''}`;
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n ${from}`, params)).rows[0]!.n;
  const rows = (await tx.query<PersonCard>(
    `select u.id as user_id, u.email, u.phone, u.full_name, r.code as role_code, r.name as role_name, m.status, s.id as staff_id, s.employee_no, s.designation, d.name as department
       ${from} order by u.full_name, u.email limit ${PEOPLE_PAGE} offset ${(page - 1) * PEOPLE_PAGE}`, params)).rows;
  return { rows, total, page, pageSize: PEOPLE_PAGE };
}
