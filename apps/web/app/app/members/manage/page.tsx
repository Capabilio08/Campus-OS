import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Search, UserPlus } from 'lucide-react';
import { AddPersonForm, type AddState } from '../../../../components/AddPersonForm';
import { Pager } from '../../../../components/Pager';
import { api } from '../../../../lib/api';
import { createClient } from '../../../../lib/supabase/server';

interface College { collegeId: string; roleCode: string }
interface Person { user_id: string; email: string | null; phone: string | null; full_name: string; role_code: string; role_name: string; status: string; staff_id: string | null; employee_no: string | null; designation: string | null; department: string | null }
interface Page { rows: Person[]; total: number; page: number; pageSize: number }
interface Role { id: string; code: string; name: string }
interface Matrix { roles: { code: string; name: string; members: number }[] }

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

const FIELDS = ['fullName', 'phone', 'email', 'staffType', 'roleCode', 'designation', 'departmentId', 'joinedOn', 'sendInvite'] as const;

async function addPersonAction(_prev: AddState, f: FormData): Promise<AddState> {
  'use server';
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(f.get(k) ?? '')]));
  const res = await api<{ userId: string; invited: boolean; inviteNote: string | null; employeeNo: string | null }>('/v1/members/people', {
    method: 'POST', collegeId: String(f.get('college') ?? ''),
    body: { ...values, sendInvite: f.get('sendInvite') === 'on', allowDuplicate: f.get('allowDuplicate') === 'on' },
  });
  if (!res.ok || !res.data) return { error: res.message ?? 'Could not add the person', duplicate: /already here/.test(res.message ?? ''), values: { ...values, sendInvite: f.get('sendInvite') === 'on' ? 'on' : '' } };
  const d = res.data;
  const note = [`${values.fullName} was added${d.employeeNo ? ` as ${d.employeeNo}` : ''}.`, d.invited ? 'A login invite was sent.' : '', d.inviteNote ?? ''].filter(Boolean).join(' ');
  redirect(`/app/members/${d.userId}?ok=${encodeURIComponent(note)}`);
}

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ role?: string; q?: string; page?: string }> }) {
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) redirect('/login');

  const me = await api<{ colleges: College[] }>('/v1/me');
  const college = me.data?.colleges[0];
  const f = await searchParams;

  const qs = new URLSearchParams(Object.entries({ role: f.role, q: f.q, page: f.page }).filter(([, v]) => v) as [string, string][]);
  const [people, roles, matrix, depts] = college
    ? await Promise.all([
        api<Page>(`/v1/members/search?${qs}`, { collegeId: college.collegeId }),
        api<Role[]>('/v1/roles', { collegeId: college.collegeId }),
        api<Matrix>('/v1/roles/matrix', { collegeId: college.collegeId }),
        api<{ id: string; name: string }[]>('/v1/academics/departments', { collegeId: college.collegeId }),
      ])
    : [null, null, null, null];
  const roleName = matrix?.data?.roles.find((r) => r.code === f.role)?.name ?? roles?.data?.find((r) => r.code === f.role)?.name;
  const allCount = matrix?.data?.roles.reduce((n, r) => n + r.members, 0);
  const href = (role?: string) => (role ? `/app/members/manage?role=${role}` : '/app/members/manage');
  const d = people?.data;

  return (
    <div className="page wide-page pp">
      <div className="page-head"><div><h1>People and access</h1><p className="page-lede">Everyone with an account at your college. Nobody can sign up on their own; you invite them here.</p></div>
        <div className="page-actions"><Link className="btn small ghost" href="/app/members/roles">Roles and permissions</Link></div></div>

      {me.status === 0 && <p className="notice" role="status">The college service is not reachable right now. Try again in a moment.</p>}
      {me.ok && !college && <p className="notice" role="status">Your account is not linked to a college yet.</p>}
      {college && people?.status === 403 && <p className="notice" role="status">Your role cannot view or invite people. Ask an administrator.</p>}

      {college && people?.ok && d && (
        <>
          <section className="pp-invite-card" id="add" aria-labelledby="inv-h">
            <h2 id="inv-h"><UserPlus size={20} aria-hidden="true" /> Add a person</h2>
            <p className="gmeta" style={{ margin: '0 0 1rem', maxWidth: '70ch' }}>Teachers, office staff, drivers, cleaners, guards: anyone who works at the college. A name and a mobile number is enough. Add an email only for people who will sign in to Campus OS, and they get a login invite. As you type the name, anyone already here is shown so nobody is added twice.</p>
            <AddPersonForm action={addPersonAction} roles={(roles?.data ?? []).map((r) => ({ code: r.code, name: r.name }))} departments={depts?.data ?? []} college={college.collegeId} initialRole={f.role} />
          </section>

          <h2 className="pp-h">Find people <small>{roleName ? roleName : 'everyone'}</small></h2>
          <nav className="pp-filter" aria-label="Filter by role">
            <Link href={href()} className={!f.role ? 'on' : undefined}><b>Everyone</b><span>{allCount ?? ''}</span></Link>
            {matrix?.data?.roles.filter((r) => r.members > 0 || r.code === f.role).sort((a, b) => b.members - a.members).map((r) => (
              <Link key={r.code} href={href(r.code)} className={f.role === r.code ? 'on' : undefined}><b>{r.name}</b><span>{r.members}</span></Link>))}
          </nav>
          <form method="get" className="pp-search" role="search">
            {f.role && <input type="hidden" name="role" value={f.role} />}
            <Search size={18} aria-hidden="true" />
            <input name="q" type="search" defaultValue={f.q} placeholder={`Search ${roleName ? roleName.toLowerCase() : 'people'} by name, email or employee number`} aria-label="Search people" />
            <button className="btn small" type="submit">Search</button>{(f.q || f.role) && <Link className="btn small ghost" href="/app/members/manage">Clear</Link>}
          </form>

          {d.rows.length === 0 ? <p className="notice" role="status">{f.q ? `Nobody matches “${f.q}”${roleName ? ` in ${roleName}` : ''}.` : 'Nobody here yet.'}</p> : (
            <section className="pp-people" aria-label="People">
              {d.rows.map((m) => (
                <article key={`${m.user_id}-${m.role_code}`} className={`pp-person${m.status !== 'active' ? ' off' : ''}`}>
                  <span className="pp-av" aria-hidden="true">{initials(m.full_name)}</span>
                  <div className="pp-pbody">
                    <h3><Link href={`/app/members/${m.user_id}`}>{m.full_name}</Link></h3>
                    <p className="pp-pr"><span className="pp-rolechip">{m.role_name}</span>{m.status !== 'active' && <span className="pp-rolechip bad">{m.status}</span>}</p>
                    {(m.designation || m.department) && <p className="pp-pd">{[m.designation, m.department].filter(Boolean).join(' · ')}</p>}
                    <p className="pp-pe">{m.email ?? (m.phone ? `Mobile ${m.phone}` : 'No email or mobile')}</p>{m.employee_no && <p className="pp-pn">{m.employee_no}</p>}
                  </div>
                </article>
              ))}
            </section>)}
          <Pager basePath="/app/members/manage" params={{ role: f.role, q: f.q }} page={d.page} total={d.total} pageSize={d.pageSize} noun={roleName ? roleName.toLowerCase() : 'people'} />
        </>
      )}
    </div>
  );
}
