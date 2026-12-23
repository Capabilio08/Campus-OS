import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { KeyRound, LogOut, Mail, Phone, ShieldCheck, UserCog, UserRound } from 'lucide-react';
import { Flash } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { date } from '../../../../lib/format';

interface Detail {
  userId: string; name: string; email: string | null; phone: string | null; loginState: 'linked' | 'by_email' | 'none'; roles: { code: string; name: string; status: string }[]; access: 'active' | 'suspended' | 'mixed'; shared: boolean;
  staff: { id: string; employeeNo: string; kind: string; designation: string; departmentId: string | null; department: string | null; qualification: string | null; joinedOn: string | null; status: string; leftOn: string | null; leftReason: string | null } | null;
  profile: { headline: string | null; bio: string | null; expertise: string[]; qualifications: string | null; officeRoom: string | null; officeHours: string | null; updatedAt: string } | null;
}
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const LOGIN: Record<string, string> = { linked: 'Signs in to Campus OS', by_email: 'Has an email. Invite sent, or ready to send', none: 'No login. Recorded with a mobile number only' };

async function call(f: FormData, path: string, method: string, body?: unknown): Promise<void> {
  const id = str(f, 'id'); const r = await api<{ invited?: boolean; inviteNote?: string | null }>(`/v1/members/people/${id}${path}`, { method, collegeId: str(f, 'college'), body });
  const msg = r.ok ? (r.data?.invited ? 'Login invite sent.' : r.data?.inviteNote ?? 'Saved.') : null;
  redirect(`/app/members/${id}?${r.ok ? `ok=${encodeURIComponent(msg!)}` : `error=${encodeURIComponent(r.message ?? 'Could not do that')}`}`);
}
async function saveDetails(f: FormData): Promise<void> {
  'use server';
  await call(f, '', 'PUT', { fullName: str(f, 'fullName'), phone: str(f, 'phone'), email: str(f, 'email'), designation: str(f, 'designation'), departmentId: str(f, 'departmentId'), qualification: str(f, 'qualification'), joinedOn: str(f, 'joinedOn') });
}
async function saveRoles(f: FormData): Promise<void> { 'use server'; await call(f, '/roles', 'POST', { roles: f.getAll('roles').map(String) }); }
async function setAccess(f: FormData): Promise<void> { 'use server'; await call(f, '/access', 'POST', { status: str(f, 'status') }); }
async function sendLogin(f: FormData): Promise<void> { 'use server'; await call(f, '/login', 'POST', { email: str(f, 'email') }); }
async function leave(f: FormData): Promise<void> { 'use server'; await call(f, '/leave', 'POST', { leftOn: str(f, 'leftOn'), reason: str(f, 'reason'), clearProfile: f.get('clearProfile') === 'on' }); }
async function rejoin(f: FormData): Promise<void> { 'use server'; await call(f, '/return', 'POST'); }

export default async function Person({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params; const q = await searchParams; const college = await getCollege(); if (!college) notFound();
  const [res, roles, depts] = await Promise.all([api<Detail>(`/v1/members/people/${id}`, { collegeId: college.collegeId }), api<{ code: string; name: string }[]>('/v1/roles', { collegeId: college.collegeId }), api<{ id: string; name: string }[]>('/v1/academics/departments', { collegeId: college.collegeId })]);
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.data) return <div className="page"><h1>Person</h1><p className="notice" role="alert">{res.message ?? 'Could not load this person.'}</p></div>;
  const d = res.data; const left = d.staff?.status === 'resigned'; const mine = new Set(d.roles.map((r) => r.code));
  const hid = <><input type="hidden" name="id" value={d.userId} /><input type="hidden" name="college" value={college.collegeId} /></>;
  const initials = d.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return (
    <div className="page wide-page pp pv">
      <div className="pv-head">
        <span className="pp-av pv-av" aria-hidden="true">{initials}</span>
        <div><p className="rp-auth"><Link href="/app/members/manage">People and access</Link></p><h1>{d.name}</h1>
          <p className="pv-chips">{d.roles.map((r) => <span key={r.code} className="pp-rolechip">{r.name}</span>)}{d.staff && <span className="pp-rolechip">{d.staff.employeeNo}</span>}
            {left ? <span className="pp-rolechip bad">Left {d.staff?.leftOn ? date(d.staff.leftOn) : ''}</span> : d.access !== 'active' && <span className="pp-rolechip bad">Access {d.access}</span>}</p>
          <p className="pv-contact">{d.phone && <span><Phone size={14} aria-hidden="true" /> {d.phone}</span>}{d.email && <span><Mail size={14} aria-hidden="true" /> {d.email}</span>}{!d.phone && !d.email && <span>No contact details</span>}</p></div>
      </div>
      <Flash ok={q.ok} error={q.error} />
      {d.shared && <p className="notice" role="status">This person also belongs to another college, so their name, mobile and email can only be changed by them. Roles and access here apply to your college only.</p>}

      <div className="pv-grid">
        <section className="ex-card" aria-labelledby="det-h"><h2 id="det-h"><UserRound size={18} aria-hidden="true" /> Details</h2>
          <form action={saveDetails}>{hid}
            <div className="ex-fields">
              <label className="wide">Full name<input name="fullName" required minLength={2} maxLength={120} defaultValue={d.name} disabled={d.shared} /></label>
              <label>Mobile number<input name="phone" type="tel" defaultValue={d.phone ?? ''} maxLength={18} disabled={d.shared} /></label>
              <label>Email<input name="email" type="email" defaultValue={d.email ?? ''} disabled={d.shared || d.loginState === 'linked'} title={d.loginState === 'linked' ? 'They already sign in with this email' : undefined} /></label>
              {d.staff && <><label>Designation<input name="designation" defaultValue={d.staff.designation} maxLength={80} /></label>
                <label>Department<select name="departmentId" defaultValue={d.staff.departmentId ?? ''}><option value="">Not in a department</option>{depts.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
                <label>Qualification<input name="qualification" defaultValue={d.staff.qualification ?? ''} maxLength={160} /></label>
                <label>Joined on<input name="joinedOn" type="date" defaultValue={d.staff.joinedOn ?? ''} /></label></>}
            </div>
            <div className="ex-actions"><button className="btn small" type="submit" disabled={d.shared}>Save details</button>{d.staff?.kind === 'teaching' && <Link className="btn small ghost" href={`/app/hr/faculty/${d.staff.id}`}>Open faculty profile</Link>}</div>
          </form></section>

        <section className="ex-card" aria-labelledby="acc-h"><h2 id="acc-h"><KeyRound size={18} aria-hidden="true" /> Login and access</h2>
          <p className="pv-line"><b>Login:</b> {LOGIN[d.loginState]}</p>
          <p className="pv-line"><b>Access to Campus OS:</b> {d.access === 'active' ? 'On' : d.access === 'suspended' ? 'Suspended' : 'Partly suspended'}</p>
          {d.loginState !== 'linked' && (
            <form action={sendLogin} className="ex-row">{hid}<label className="grow">{d.email ? 'Send the invite again to' : 'Email to send a login invite to'}<input name="email" type="email" required defaultValue={d.email ?? ''} /></label><button className="btn small" type="submit">Send login invite</button></form>)}
          <form action={setAccess} className="ex-actions">{hid}<input type="hidden" name="status" value={d.access === 'active' ? 'suspended' : 'active'} />
            <button className="btn small ghost" type="submit">{d.access === 'active' ? 'Suspend access' : 'Restore access'}</button></form>
          <p className="ex-hint">Suspending stops them signing in but keeps everything they did on record.</p>
        </section>

        <section className="ex-card pv-wide" aria-labelledby="role-h"><h2 id="role-h"><ShieldCheck size={18} aria-hidden="true" /> Roles</h2>
          <p className="ex-hint" style={{ marginTop: 0 }}>A role decides what they can open and do. Tick more than one if they do more than one job. <Link href="/app/members/roles">Edit what each role may do</Link></p>
          <form action={saveRoles}>{hid}
            <div className="pv-roles">{roles.data?.map((r) => <label key={r.code} className="pv-role"><input type="checkbox" name="roles" value={r.code} defaultChecked={mine.has(r.code)} /><span>{r.name}</span></label>)}</div>
            <div className="ex-actions"><button className="btn small" type="submit">Save roles</button></div></form></section>

        {d.profile && (
          <section className="ex-card pv-wide" aria-labelledby="prof-h"><h2 id="prof-h"><UserCog size={18} aria-hidden="true" /> Their profile</h2>
            <p className="ex-hint" style={{ marginTop: 0 }}>Written by {d.name.split(' ')[0]} from My profile. Last updated {date(d.profile.updatedAt)}.</p>
            {d.profile.headline && <p className="pv-line"><b>{d.profile.headline}</b></p>}{d.profile.bio && <p className="ex-desc">{d.profile.bio}</p>}
            {d.profile.expertise.length > 0 && <p className="pv-chips">{d.profile.expertise.map((e) => <span key={e} className="pp-rolechip">{e}</span>)}</p>}
            {(d.profile.officeRoom || d.profile.officeHours) && <p className="ex-hint">{[d.profile.officeRoom && `Room ${d.profile.officeRoom}`, d.profile.officeHours].filter(Boolean).join(' · ')}</p>}</section>)}

        {d.staff && (left ? (
          <section className="ex-card pv-wide" aria-labelledby="left-h"><h2 id="left-h"><LogOut size={18} aria-hidden="true" /> Left the college</h2>
            <p className="pv-line">Left on <b>{d.staff.leftOn ? date(d.staff.leftOn) : 'an unrecorded date'}</b>{d.staff.leftReason ? `: ${d.staff.leftReason}` : ''}. Their record, attendance, classes and payroll history are kept, but they cannot sign in and they are out of the working lists.</p>
            <form action={rejoin} className="ex-actions">{hid}<button className="btn small" type="submit">Bring back to the college</button></form></section>
        ) : (
          <section className="ex-card pv-wide pv-danger" aria-labelledby="left-h"><h2 id="left-h"><LogOut size={18} aria-hidden="true" /> Remove from the college (when they leave)</h2>
            <p className="ex-hint" style={{ marginTop: 0 }}>Marks them as left, stops their access and removes them from the working lists and counts. If they drive a bus route, the route is left without a driver. Their history stays on record, and you can bring them back later.</p>
            <form action={leave} className="ex-row">{hid}<label>Last working day<input name="leftOn" type="date" /></label><label className="grow">Reason<input name="reason" maxLength={300} placeholder="Retired, resigned, contract ended…" /></label>
              <label className="ex-check"><input type="checkbox" name="clearProfile" /> Also delete the bio and publications they wrote</label><button className="btn small ghost" type="submit">Mark as left</button></form></section>
        ))}
      </div>
    </div>
  );
}
