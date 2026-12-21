import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Chip, Flash, hue, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';

interface Matrix { roles: { code: string; name: string; members: number; permissions: string[]; custom: boolean }[]; permissions: { code: string; description: string }[] }

/** Top of the college first. This is the chain of command the ERP follows. */
const LADDER = ['chairman', 'ceo', 'director', 'principal_admin', 'registrar', 'accountant', 'hod', 'faculty', 'pe_coordinator', 'librarian', 'lab_assistant', 'office_staff', 'clerk', 'student', 'parent'];
const MODULE: Record<string, string> = {
  platform: 'People and access', students: 'Student records', acad: 'Academic management', admissions: 'Admissions', documents: 'Documents', docs: 'Documents', hr: 'Staff and faculty',
  fees: 'Finance: fees', payments: 'Finance: payments', expenses: 'Finance: expenses', payroll: 'Finance: payroll', reports: 'University reports', workflow: 'Approval chains', workload: 'Department workload', leave: 'Leave and on-duty', notifications: 'Notifications', attendance: 'Attendance', exams: 'Examinations', transport: 'Transport', hostel: 'Hostel and mess', library: 'Library', placements: 'Placements',
};
const moduleOf = (code: string) => MODULE[code.split('.')[0]!] ?? code.split('.')[0]!.replace(/^./, (c) => c.toUpperCase());
const rank = (code: string) => { const i = LADDER.indexOf(code); return i === -1 ? 99 : i; };

async function toggle(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/members');
  const role = String(f.get('role'));
  const r = await api(`/v1/roles/${role}/permissions`, { method: 'POST', collegeId: college.collegeId, body: { permission: String(f.get('permission')), granted: f.get('granted') === 'true' } });
  redirect(`/app/members/roles?role=${role}${r.ok ? '' : `&error=${encodeURIComponent(r.message ?? 'Could not change that')}`}`);
}

async function addRole(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege(); if (!college) redirect('/app/members');
  const r = await api<{ code: string }>('/v1/roles', { method: 'POST', collegeId: college.collegeId, body: { name: String(f.get('name') ?? ''), copyFrom: String(f.get('copyFrom') ?? '') } });
  redirect(r.ok && r.data ? `/app/members/roles?role=${r.data.code}&ok=${encodeURIComponent('Role created. Switch on what it may do below.')}` : `/app/members/roles?error=${encodeURIComponent(r.message ?? 'Could not create the role')}`);
}
async function renameRole(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege(); if (!college) redirect('/app/members');
  const code = String(f.get('role'));
  const r = await api(`/v1/roles/${code}/rename`, { method: 'POST', collegeId: college.collegeId, body: { name: String(f.get('name') ?? '') } });
  redirect(`/app/members/roles?role=${code}&${r.ok ? 'ok=Renamed.' : `error=${encodeURIComponent(r.message ?? 'Could not rename it')}`}`);
}
async function removeRole(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege(); if (!college) redirect('/app/members');
  const code = String(f.get('role'));
  const r = await api(`/v1/roles/${code}`, { method: 'DELETE', collegeId: college.collegeId });
  redirect(r.ok ? '/app/members/roles?ok=Role deleted.' : `/app/members/roles?role=${code}&error=${encodeURIComponent(r.message ?? 'Could not delete it')}`);
}

export default async function Roles({ searchParams }: { searchParams: Promise<{ role?: string; error?: string; ok?: string }> }) {
  const f = await searchParams;
  const r = await load<Matrix>('Roles and permissions', '/v1/roles/matrix');
  if (isPage(r)) return r.page;
  const roles = [...r.data.roles].sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name));
  const role = roles.find((x) => x.code === f.role) ?? roles.find((x) => x.code === 'faculty') ?? roles[0]!;
  const locked = role.code === 'principal_admin';
  const groups = [...r.data.permissions.reduce((m, p) => m.set(moduleOf(p.code), [...(m.get(moduleOf(p.code)) ?? []), p]), new Map<string, Matrix['permissions']>())];
  const has = new Set(role.permissions);
  return (
    <div className="page wide-page">
      <h1>Roles and permissions</h1>
      <p className="page-lede">You decide which modules each role can open and what they can do there. Changes apply the next time that person loads a page.</p>
      <Flash ok={f.ok} error={f.error} />

      <p className="chain" aria-label="Chain of command">{['Student', 'Faculty', 'Head of department', 'Principal', 'Director · CEO · Chairman'].map((x, i) => <span key={x}>{i > 0 && <i aria-hidden="true">→</i>}<b>{x}</b></span>)}</p>

      <details className="gcard gform"><summary>Add a role</summary><div className="gbody">
        <form action={addRole} className="pp-invite-form">
          <label>Role name<input name="name" required minLength={2} maxLength={60} placeholder="For example: Hostel Warden" /></label>
          <label>Start from<select name="copyFrom" defaultValue=""><option value="">Nothing allowed yet</option>{roles.map((x) => <option key={x.code} value={x.code}>Same as {x.name}</option>)}</select></label>
          <button className="btn" type="submit"><Plus size={16} aria-hidden="true" /> Create role</button>
        </form>
        <p className="gmeta" style={{ marginTop: '.7rem', maxWidth: '68ch' }}>A new role can be given any combination of the permissions listed below. Then invite people into it from People and access. The permission list itself grows when a new feature arrives, because each permission is checked by that feature.</p>
      </div></details>

      <h2 className="gsection">Roles <small>top of the college first</small></h2>
      <nav className="pp-filter pp-rolegrid" aria-label="Roles">{roles.map((x) => <Link key={x.code} href={`/app/members/roles?role=${x.code}`} className={x.code === role.code ? 'on' : undefined}><b>{x.name}</b><span>{x.members}</span>{x.custom && <i className="pp-new">yours</i>}</Link>)}</nav>

      <h2 className="gsection">{role.name} <small>{role.members} {role.members === 1 ? 'person' : 'people'} · {role.permissions.length} permissions</small></h2>
      {role.custom && (
        <div className="pp-rolebar"><form action={renameRole} className="ex-row"><input type="hidden" name="role" value={role.code} /><label>Role name<input name="name" defaultValue={role.name} minLength={2} maxLength={60} required /></label><button className="btn small ghost" type="submit">Rename</button></form>
          <form action={removeRole}><input type="hidden" name="role" value={role.code} /><button className="btn small ghost" type="submit" disabled={role.members > 0} title={role.members > 0 ? 'Move its people to another role first' : undefined}>Delete role</button></form></div>)}
      {locked && <p className="notice" role="status">The administrator role always has every permission, so it cannot be edited. This keeps you from locking yourself out.</p>}
      <div className="gcards wide">
        {groups.map(([name, perms]) => {
          const on = perms.filter((p) => has.has(p.code)).length;
          return (
            <section key={name} className="gcard" style={hue(on === perms.length ? '#19b394' : on ? '#f5a524' : '#9aa0b4')} aria-label={name}>
              <div className="stack"><h3 className="gt">{name}</h3><span className="gmeta">{on} of {perms.length} allowed</span>
                {perms.map((p) => {
                  const granted = locked || has.has(p.code);
                  return (
                    <form key={p.code} action={toggle} className="perm">
                      <input type="hidden" name="role" value={role.code} /><input type="hidden" name="permission" value={p.code} /><input type="hidden" name="granted" value={String(!granted)} />
                      <span><b>{p.description}</b><small>{p.code}</small></span>
                      <button type="submit" className={granted ? 'switch-btn on' : 'switch-btn'} disabled={locked} role="switch" aria-checked={granted} aria-label={`${p.description} for ${role.name}`}><i /></button>
                    </form>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {role.code === 'student' && <Chip tone="info">Students and parents only see their own records.</Chip>}
    </div>
  );
}
