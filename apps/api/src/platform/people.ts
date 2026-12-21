import { z } from 'zod';
import { AcademicsError } from '../modules/academics/errors';
import { MemberError, type IdentityAdmin, type InviteContext } from './members';
import { withTenant, type Tx, type TxRunner } from './tenant-tx';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Not a valid id');
const blank = <T extends z.ZodTypeAny>(s: T) => z.union([z.literal('').transform(() => undefined), s]).optional();
/** Mobile numbers are kept as typed: digits, spaces, brackets and dashes, with an optional leading +. */
export const phoneSchema = z.string().trim().regex(/^\+?[0-9][0-9 ()-]{5,17}$/, 'Enter the mobile number with digits only, for example 98480 12345');
const emailSchema = z.string().trim().toLowerCase().email().max(254);

/** The database speaks in plain-language exceptions; turn them into errors the API can map to a status. */
async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err.code === 'P0001') throw new AcademicsError(err.message ?? 'Not allowed', 'conflict');
    if (err.code === 'P0002') throw new AcademicsError('Person not found', 'not_found');
    if (err.code === '23505') throw new AcademicsError(/employee_no/.test(err.message ?? '') ? 'That employee number is already used' : 'That email already belongs to someone', 'conflict');
    throw e;
  }
}

// ---------------------------------------------------------------- finding people
export interface Match { userId: string; name: string; roles: string[]; employeeNo: string | null; designation: string | null; department: string | null; email: string | null; phoneTail: string | null; status: string; staffId: string | null }

/** Up to eight people whose name, mobile number, email or employee number starts with or contains what was typed. For the "is this person already here?" check. */
export async function lookupPeople(tx: Tx, q: string): Promise<Match[]> {
  const term = q.trim(); if (term.length < 2) return [];
  const digits = /^[+\d\s()-]+$/.test(term) ? term.replace(/\D/g, '') : ''; // only treat it as a phone number when it looks like one
  const r = await tx.query<{ user_id: string; name: string; roles: string[]; employee_no: string | null; designation: string | null; department: string | null; email: string | null; phone: string | null; status: string; staff_id: string | null }>(
    `select u.id as user_id, u.full_name as name, array_agg(distinct r.name) filter (where r.name is not null) as roles, s.employee_no, s.designation, d.name as department, u.email, u.phone,
            coalesce(s.status, min(m.status), 'active') as status, s.id as staff_id
       from platform.users u
       left join platform.memberships m on m.user_id = u.id left join platform.roles r on r.id = m.role_id
       left join hr.staff s on s.user_id = u.id left join acad.departments d on d.id = s.department_id
      where (m.id is not null or s.id is not null)
        and (u.full_name ilike $1 or u.email ilike $1 or s.employee_no ilike $1 or ($2 <> '' and regexp_replace(coalesce(u.phone, ''), '\\D', '', 'g') like $3))
      group by u.id, s.id, d.name order by (u.full_name ilike $4) desc, u.full_name limit 8`,
    [`%${term}%`, digits.length >= 4 ? digits : '', `%${digits}%`, `${term}%`]);
  return r.rows.map((x) => ({ userId: x.user_id, name: x.name, roles: x.roles ?? [], employeeNo: x.employee_no, designation: x.designation, department: x.department, email: x.email, phoneTail: x.phone ? x.phone.replace(/\D/g, '').slice(-4) : null, status: x.status, staffId: x.staff_id }));
}

// ---------------------------------------------------------------- adding someone
export const addPersonSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: blank(phoneSchema), email: blank(emailSchema),
  roleCode: z.string().regex(/^[a-z_]{2,40}$/),
  staffType: z.enum(['teaching', 'non_teaching', 'none']).default('none'),
  designation: blank(z.string().trim().min(2).max(80)), departmentId: blank(uuid), joinedOn: blank(z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)),
  employeeNo: blank(z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,20}$/, 'Employee number: letters, digits and dashes')),
  sendInvite: z.coerce.boolean().default(false), allowDuplicate: z.coerce.boolean().default(false),
}).refine((v) => v.phone || v.email, { message: 'Enter a mobile number or an email so the person can be reached', path: ['phone'] });

export interface Added { userId: string; invited: boolean; inviteNote: string | null; employeeNo: string | null }

/** Adds a person with whatever they have: a name and a mobile number is enough. If an email is given and an invite is wanted, they also get a login. */
export async function addPerson(runner: TxRunner, identity: IdentityAdmin, ctx: InviteContext, raw: unknown): Promise<Added> {
  const b = addPersonSchema.parse(raw); const tenant = { collegeId: ctx.collegeId, userId: ctx.actorId };
  if (b.sendInvite && !b.email) throw new AcademicsError('A login invite needs an email address', 'invalid');
  const made = await withTenant(runner, tenant, (tx) => guarded(async () => {
    if (!b.allowDuplicate && b.phone) {
      const same = await lookupPeople(tx, b.phone);
      const hit = same.find((m) => m.phoneTail && m.phoneTail === b.phone!.replace(/\D/g, '').slice(-4) && m.name.toLowerCase() === b.fullName.toLowerCase());
      if (hit) throw new AcademicsError(`${hit.name} with a mobile number ending ${hit.phoneTail} is already here${hit.employeeNo ? ` (${hit.employeeNo})` : ''}. Open them instead, or add anyway if this is a different person.`, 'conflict');
    }
    const id = (await tx.query<{ id: string }>('select platform.register_person($1,$2,$3,$4,$5,$6,$7,$8,$9) as id',
      [b.fullName, b.phone ?? null, b.email ?? null, b.roleCode, b.staffType === 'none' ? null : b.staffType, b.designation ?? null, b.departmentId ?? null, b.joinedOn ?? null, b.employeeNo ?? null])).rows[0]!.id;
    const no = (await tx.query<{ employee_no: string }>('select employee_no from hr.staff where user_id = $1', [id])).rows[0]?.employee_no ?? null;
    return { userId: id, employeeNo: no };
  }));
  if (!b.sendInvite || !b.email) return { ...made, invited: false, inviteNote: null };
  const login = await sendInvite(runner, identity, ctx, made.userId, b.email, b.fullName);
  return { ...made, ...login };
}

async function sendInvite(runner: TxRunner, identity: IdentityAdmin, ctx: InviteContext, userId: string, email: string, name: string): Promise<{ invited: boolean; inviteNote: string | null }> {
  try {
    const { userId: authId } = await identity.inviteByEmail(email, name, ctx.redirectTo);
    await withTenant(runner, { collegeId: ctx.collegeId, userId: ctx.actorId }, (tx) => guarded(() => tx.query('select platform.link_login($1,$2,$3)', [userId, authId, email])));
    return { invited: true, inviteNote: null };
  } catch (e) {
    if (e instanceof MemberError && e.code === 'exists') return { invited: false, inviteNote: 'That email already has an account, so they can already sign in.' };
    if (e instanceof MemberError) return { invited: false, inviteNote: 'The person was added, but the invite email could not be sent. Try “Send login invite” again from their page.' };
    throw e;
  }
}

const emailOnly = z.object({ email: emailSchema });
/** Gives an existing person a login: records their email if they had none, then sends the invite. */
export async function inviteExisting(runner: TxRunner, identity: IdentityAdmin, ctx: InviteContext, userId: string, raw: unknown): Promise<{ invited: boolean; inviteNote: string | null }> {
  const { email } = emailOnly.parse(raw); uuid.parse(userId);
  const p = await withTenant(runner, { collegeId: ctx.collegeId, userId: ctx.actorId }, async (tx) => {
    const r = (await tx.query<{ full_name: string; auth_id: string | null }>('select u.full_name, u.auth_id from platform.users u where u.id = $1 and exists (select 1 from platform.memberships m where m.user_id = u.id)', [userId])).rows[0];
    if (!r) throw new AcademicsError('Person not found', 'not_found');
    if (r.auth_id) throw new AcademicsError('This person already has a login', 'conflict');
    return r;
  });
  return sendInvite(runner, identity, ctx, userId, email, p.full_name);
}

// ---------------------------------------------------------------- one person
export interface PersonDetail {
  userId: string; name: string; email: string | null; phone: string | null; loginState: 'linked' | 'by_email' | 'none';
  roles: { code: string; name: string; status: string }[]; access: 'active' | 'suspended' | 'mixed';
  staff: { id: string; employeeNo: string; kind: string; designation: string; departmentId: string | null; department: string | null; qualification: string | null; joinedOn: string | null; status: string; leftOn: string | null; leftReason: string | null } | null;
  profile: { headline: string | null; bio: string | null; expertise: string[]; qualifications: string | null; officeRoom: string | null; officeHours: string | null; updatedAt: string } | null;
  shared: boolean;
}
export async function personDetail(tx: Tx, userId: string): Promise<PersonDetail> {
  const id = uuid.parse(userId);
  const u = (await tx.query<{ id: string; full_name: string; email: string | null; phone: string | null; auth_id: string | null }>('select id, full_name, email, phone, auth_id from platform.users where id = $1', [id])).rows[0];
  const [roles, staff, profile, other] = await Promise.all([
    tx.query<{ code: string; name: string; status: string }>('select r.code, r.name, m.status from platform.memberships m join platform.roles r on r.id = m.role_id where m.user_id = $1 order by r.name', [id]),
    tx.query<{ id: string; employee_no: string; kind: string; designation: string; department_id: string | null; department: string | null; qualification: string | null; joined_on: string | null; status: string; left_on: string | null; left_reason: string | null }>(
      'select s.id, s.employee_no, s.kind, s.designation, s.department_id, d.name as department, s.qualification, s.joined_on::text, s.status, s.left_on::text, s.left_reason from hr.staff s left join acad.departments d on d.id = s.department_id where s.user_id = $1', [id]),
    tx.query<{ headline: string | null; bio: string | null; expertise: string[]; qualifications: string | null; office_room: string | null; office_hours: string | null; updated_at: string }>(
      'select headline, bio, expertise, qualifications, office_room, office_hours, updated_at::text from hr.staff_profiles where user_id = $1', [id]),
    tx.query<{ shared: boolean }>('select platform.person_is_shared($1) as shared', [id]),
  ]);
  if (!u || (roles.rows.length === 0 && staff.rows.length === 0)) throw new AcademicsError('Person not found', 'not_found');
  const s = staff.rows[0]; const p = profile.rows[0]; const states = new Set(roles.rows.map((r) => r.status));
  return {
    userId: u.id, name: u.full_name, email: u.email, phone: u.phone, loginState: u.auth_id ? 'linked' : u.email ? 'by_email' : 'none', roles: roles.rows, access: states.size > 1 ? 'mixed' : states.has('suspended') ? 'suspended' : 'active',
    staff: s ? { id: s.id, employeeNo: s.employee_no, kind: s.kind, designation: s.designation, departmentId: s.department_id, department: s.department, qualification: s.qualification, joinedOn: s.joined_on, status: s.status, leftOn: s.left_on, leftReason: s.left_reason } : null,
    profile: p ? { headline: p.headline, bio: p.bio, expertise: p.expertise, qualifications: p.qualifications, officeRoom: p.office_room, officeHours: p.office_hours, updatedAt: p.updated_at } : null,
    shared: other.rows[0]!.shared,
  };
}

// ---------------------------------------------------------------- changing a person
export const updatePersonSchema = z.object({
  fullName: z.string().trim().min(2).max(120), phone: blank(phoneSchema), email: blank(emailSchema),
  designation: blank(z.string().trim().min(2).max(80)), departmentId: blank(uuid), qualification: blank(z.string().trim().max(160)), joinedOn: blank(z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)),
});
export async function updatePerson(tx: Tx, userId: string, raw: unknown): Promise<void> {
  const b = updatePersonSchema.parse(raw);
  await guarded(() => tx.query('select platform.update_person($1,$2,$3,$4,$5,$6,$7,$8)', [uuid.parse(userId), b.fullName, b.phone ?? null, b.email ?? null, b.designation ?? null, b.departmentId ?? null, b.qualification ?? null, b.joinedOn ?? null]));
}
export async function setRoles(tx: Tx, userId: string, raw: unknown): Promise<void> {
  const b = z.object({ roles: z.array(z.string().regex(/^[a-z_]{2,40}$/)).min(1).max(10) }).parse(raw);
  await guarded(() => tx.query('select platform.set_person_roles($1,$2::text[])', [uuid.parse(userId), [...new Set(b.roles)]]));
}
export async function setAccess(tx: Tx, userId: string, raw: unknown): Promise<void> {
  const b = z.object({ status: z.enum(['active', 'suspended']) }).parse(raw);
  await guarded(() => tx.query('select platform.set_person_access($1,$2)', [uuid.parse(userId), b.status]));
}
export async function leaveCollege(tx: Tx, userId: string, raw: unknown): Promise<void> {
  const b = z.object({ leftOn: blank(z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)), reason: blank(z.string().trim().max(300)), clearProfile: z.coerce.boolean().default(false) }).parse(raw);
  await guarded(() => tx.query('select platform.offboard_person($1,$2,$3,$4)', [uuid.parse(userId), b.leftOn ?? null, b.reason ?? null, b.clearProfile]));
}
export async function returnToCollege(tx: Tx, userId: string): Promise<void> { await guarded(() => tx.query('select platform.rehire_person($1)', [uuid.parse(userId)])); }
