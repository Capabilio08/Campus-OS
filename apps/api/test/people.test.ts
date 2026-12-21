import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { MemberError, type IdentityAdmin } from '../src/platform/members';
import { addPerson, inviteExisting, leaveCollege, lookupPeople, personDetail, returnToCollege, setAccess, setRoles, updatePerson } from '../src/platform/people';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
let db: PGlite; let A = ''; let B = ''; let dept = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
let nextAuth = 1; const taken = new Set<string>();
const identity: IdentityAdmin = { async inviteByEmail(email) {
  if (taken.has(email)) throw new MemberError('exists', 'exists');
  if (email.startsWith('down@')) throw new MemberError('down', 'identity');
  taken.add(email); return { userId: `77777777-7777-4777-8777-${String(nextAuth++).padStart(12, '0')}` };
} };
const ctxA = { collegeId: '', actorId: ADMIN, redirectTo: 'http://localhost/auth' };
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const inB = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: B, userId: OTHER }, fn);
const add = (over: object = {}) => addPerson(runner, identity, { ...ctxA, collegeId: A }, { fullName: 'Ramesh Kumar', phone: '98480 12345', roleCode: 'clerk', staffType: 'non_teaching', designation: 'Driver', ...over });
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal One');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
  await db.exec(`insert into acad.departments(college_id,code,name) values ('${A}','TRN','Transport')`);
  dept = (await one<{ id: string }>(`select id from acad.departments where code='TRN'`)).id;
});

describe('adding someone with only a name and a mobile number', () => {
  let driver = '';
  it('needs no email and no login, and numbers them as staff', async () => {
    const r = await add({ departmentId: dept, joinedOn: '2026-12-01' });
    driver = r.userId; expect(r).toMatchObject({ invited: false, employeeNo: 'N0001' });
    const d = await inA((tx) => personDetail(tx, driver));
    expect(d).toMatchObject({ name: 'Ramesh Kumar', email: null, phone: '98480 12345', loginState: 'none', access: 'active', shared: false });
    expect(d.staff).toMatchObject({ employeeNo: 'N0001', kind: 'non_teaching', designation: 'Driver', department: 'Transport', status: 'active' });
    expect(d.roles).toEqual([{ code: 'clerk', name: 'Clerk', status: 'active' }]);
    expect((await add({ fullName: 'Sita Devi', phone: '99000 11111', designation: 'Cleaner' })).employeeNo).toBe('N0002');
    expect((await add({ fullName: 'Dr Anil', phone: '90000 22222', roleCode: 'faculty', staffType: 'teaching', designation: 'Assistant Professor' })).employeeNo).toBe('T0001');
  });
  it('needs some way to reach them, and a valid mobile number', async () => {
    await expect(add({ fullName: 'No Contact', phone: undefined })).rejects.toThrow(/mobile number or an email/);
    await expect(add({ fullName: 'Bad Phone', phone: 'abc' })).rejects.toThrow(/digits only/);
    await expect(add({ fullName: 'Wants Login', phone: '97000 33333', sendInvite: true })).rejects.toThrow(/needs an email/);
    await expect(add({ fullName: 'Unknown Role', phone: '97000 44444', roleCode: 'nobody' })).rejects.toThrow();
  });
  it('shows matching people while typing, by name, mobile or employee number', async () => {
    const by = (q: string) => inA((tx) => lookupPeople(tx, q));
    expect((await by('ramesh'))[0]).toMatchObject({ name: 'Ramesh Kumar', roles: ['Clerk'], employeeNo: 'N0001', designation: 'Driver', department: 'Transport', email: null, phoneTail: '2345' });
    expect((await by('98480')).map((m) => m.name)).toEqual(['Ramesh Kumar']);
    expect((await by('N0002')).map((m) => m.name)).toEqual(['Sita Devi']);
    expect(await by('r')).toEqual([]); // too short to search
    expect((await by('principal')).map((m) => m.name)).toEqual(['Principal One']);
    expect(await inB((tx) => lookupPeople(tx, 'ramesh'))).toEqual([]); // another college sees nobody
  });
  it('warns before adding the same person twice, unless told it is someone else', async () => {
    await expect(add()).rejects.toThrow(/already here \(N0001\)/);
    expect((await add({ allowDuplicate: true })).employeeNo).toBe('N0003');
  });
});

describe('giving someone a login', () => {
  let id = '';
  it('invites at the time of adding, and links the login', async () => {
    const r = await add({ fullName: 'Lakshmi Rao', phone: undefined, email: 'Lakshmi@college.in', roleCode: 'registrar', staffType: 'none', sendInvite: true });
    id = r.userId; expect(r).toMatchObject({ invited: true, employeeNo: null });
    expect(await inA((tx) => personDetail(tx, id))).toMatchObject({ email: 'lakshmi@college.in', loginState: 'linked', staff: null });
    await expect(add({ fullName: 'Someone Else', phone: '96000 55555', email: 'lakshmi@college.in' })).rejects.toThrow(/already belongs to someone/);
  });
  it('still adds the person when the invite cannot be sent, and says so', async () => {
    const r = await add({ fullName: 'Offline Case', phone: '95000 66666', email: 'down@college.in', sendInvite: true });
    expect(r.invited).toBe(false); expect(r.inviteNote).toMatch(/could not be sent/);
    expect((await inA((tx) => personDetail(tx, r.userId))).loginState).toBe('by_email');
  });
  it('gives a person who had no email a login later', async () => {
    const r = await add({ fullName: 'Gopal Naidu', phone: '94000 77777', designation: 'Electrician' });
    expect(await inviteExisting(runner, identity, { ...ctxA, collegeId: A }, r.userId, { email: 'gopal@college.in' })).toEqual({ invited: true, inviteNote: null });
    expect(await inA((tx) => personDetail(tx, r.userId))).toMatchObject({ email: 'gopal@college.in', loginState: 'linked' });
    await expect(inviteExisting(runner, identity, { ...ctxA, collegeId: A }, r.userId, { email: 'again@college.in' })).rejects.toThrow(/already has a login/);
  });
  it('treats an email that already has an account as ready to sign in', async () => {
    taken.add('exists@college.in');
    const r = await add({ fullName: 'Has Account', phone: '93000 88888' });
    expect((await inviteExisting(runner, identity, { ...ctxA, collegeId: A }, r.userId, { email: 'exists@college.in' })).inviteNote).toMatch(/already has an account/);
  });
});

describe('changing a person', () => {
  let id = '';
  beforeAll(async () => { id = (await add({ fullName: 'Venkat Rao', phone: '92000 99999', designation: 'Guard' })).userId; });
  it('updates their details and staff record', async () => {
    await inA((tx) => updatePerson(tx, id, { fullName: 'Venkata Rao', phone: '92000 11112', designation: 'Security Supervisor', departmentId: dept, qualification: '10th pass', joinedOn: '2024-04-01' }));
    const d = await inA((tx) => personDetail(tx, id));
    expect(d).toMatchObject({ name: 'Venkata Rao', phone: '92000 11112' }); expect(d.staff).toMatchObject({ designation: 'Security Supervisor', department: 'Transport', qualification: '10th pass', joinedOn: '2024-04-01' });
    await expect(inA((tx) => updatePerson(tx, id, { fullName: 'V', phone: '92000 11112' }))).rejects.toThrow();
  });
  it('cannot change the email of someone who already signs in, or to one in use', async () => {
    const linked = (await inA((tx) => lookupPeople(tx, 'Lakshmi')))[0]!.userId;
    await expect(inA((tx) => updatePerson(tx, linked, { fullName: 'Lakshmi Rao', email: 'new@college.in' }))).rejects.toThrow(/already signs in/);
    await expect(inA((tx) => updatePerson(tx, id, { fullName: 'Venkata Rao', phone: '92000 11112', email: 'lakshmi@college.in' }))).rejects.toThrow(/already belongs to someone/);
  });
  it('replaces their roles, never leaving none, and protects the last administrator', async () => {
    await inA((tx) => setRoles(tx, id, { roles: ['clerk', 'librarian'] }));
    expect((await inA((tx) => personDetail(tx, id))).roles.map((r) => r.code)).toEqual(['clerk', 'librarian']);
    await inA((tx) => setRoles(tx, id, { roles: ['librarian'] }));
    expect((await inA((tx) => personDetail(tx, id))).roles.map((r) => r.code)).toEqual(['librarian']);
    await expect(inA((tx) => setRoles(tx, id, { roles: [] }))).rejects.toThrow();
    await expect(inA((tx) => setRoles(tx, id, { roles: ['ghost'] }))).rejects.toThrow(/unknown role/);
    await expect(inA((tx) => setRoles(tx, ADMIN, { roles: ['faculty'] }))).rejects.toThrow(/at least one administrator/);
  });
  it('suspends and restores access, but never your own', async () => {
    await inA((tx) => setAccess(tx, id, { status: 'suspended' })); expect((await inA((tx) => personDetail(tx, id))).access).toBe('suspended');
    await inA((tx) => setAccess(tx, id, { status: 'active' })); expect((await inA((tx) => personDetail(tx, id))).access).toBe('active');
    await expect(inA((tx) => setAccess(tx, ADMIN, { status: 'suspended' }))).rejects.toThrow(/your own access/);
  });
});

describe('when someone leaves', () => {
  let id = '';
  beforeAll(async () => {
    id = (await add({ fullName: 'Leaving Lecturer', phone: '91000 12121', roleCode: 'faculty', staffType: 'teaching', designation: 'Lecturer' })).userId;
    await db.exec(`insert into hr.staff_profiles(user_id,college_id,headline,bio) values ('${id}','${A}','Maths','I teach maths.')`);
  });
  it('keeps the record but removes access and marks them as left', async () => {
    await inA((tx) => leaveCollege(tx, id, { leftOn: '2026-12-15', reason: 'Joined another college', clearProfile: false }));
    const d = await inA((tx) => personDetail(tx, id));
    expect(d.access).toBe('suspended'); expect(d.staff).toMatchObject({ status: 'resigned', leftOn: '2026-12-15', leftReason: 'Joined another college' }); expect(d.profile).toMatchObject({ bio: 'I teach maths.' });
  });
  it('can come back', async () => {
    await inA((tx) => returnToCollege(tx, id));
    const d = await inA((tx) => personDetail(tx, id)); expect(d.access).toBe('active'); expect(d.staff).toMatchObject({ status: 'active', leftOn: null });
  });
  it('can also clear what they wrote about themselves, and cannot remove you or the last administrator', async () => {
    await inA((tx) => leaveCollege(tx, id, { clearProfile: true }));
    expect((await inA((tx) => personDetail(tx, id))).profile).toBeNull();
    await expect(inA((tx) => leaveCollege(tx, ADMIN, {}))).rejects.toThrow(/your own access/);
  });
});

describe('colleges stay apart, and profile editing is a permission', () => {
  it('hides people of another college and refuses changes to them', async () => {
    const mine = (await inA((tx) => lookupPeople(tx, 'Ramesh')))[0]!.userId;
    await expect(inB((tx) => personDetail(tx, mine))).rejects.toThrow(/not found/);
    await expect(inB((tx) => updatePerson(tx, mine, { fullName: 'Hacked Name', phone: '90909 09090' }))).rejects.toThrow(/not found/);
    await expect(inB((tx) => setAccess(tx, mine, { status: 'suspended' }))).rejects.toThrow(/not found/);
  });
  it('knows when a person also belongs to another college, and refuses edits to their shared details', async () => {
    const id = (await add({ fullName: 'Shared Teacher', phone: '90123 45678', roleCode: 'faculty', staffType: 'teaching' })).userId;
    expect((await inA((tx) => personDetail(tx, id))).shared).toBe(false);
    await db.exec(`insert into platform.memberships(college_id,user_id,role_id) select '${B}','${id}',id from platform.roles where college_id='${B}' and code='faculty'`);
    expect((await inA((tx) => personDetail(tx, id))).shared).toBe(true);
    await expect(inA((tx) => updatePerson(tx, id, { fullName: 'Renamed By A', phone: '90123 45678' }))).rejects.toThrow(/another college/);
    await inA((tx) => setRoles(tx, id, { roles: ['faculty', 'hod'] })); // roles and access are this college's own business
  });
  it('lets the administrator decide which roles may edit their own profile', async () => {
    const has = async (role: string) => (await one<{ n: number }>(`select count(*)::int as n from platform.role_permissions rp join platform.roles r on r.id = rp.role_id where r.code='${role}' and rp.permission_code='profile.edit' and r.college_id='${A}'`)).n;
    expect([await has('faculty'), await has('hod'), await has('principal_admin'), await has('clerk')]).toEqual([1, 1, 1, 0]);
  });
});
