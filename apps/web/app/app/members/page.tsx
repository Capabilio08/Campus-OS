import Link from 'next/link';
import { Briefcase, Calculator, ClipboardList, Crown, Dumbbell, FlaskConical, GraduationCap, Library, ShieldCheck, UserCog, UserPlus, Users, UserX, type LucideIcon } from 'lucide-react';
import { NoAccess, Unavailable, when } from '../../../components/insights';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';

interface Data {
  total: number; suspended: number; byRole: { role: string; count: number }[];
  recentInvites: { name: string | null; role: string | null; by: string | null; created_at: string }[];
}

const ACRONYMS: Record<string, string> = { hod: 'HOD', pe: 'PE', ceo: 'CEO', it: 'IT' };
const roleName = (code: string) => code.split('_').map((w) => ACRONYMS[w] ?? w[0]!.toUpperCase() + w.slice(1)).join(' ');
const ROLE_ICON: Record<string, [LucideIcon, string]> = {
  faculty: [GraduationCap, 'violet'], office_staff: [ClipboardList, 'teal'], lab_assistant: [FlaskConical, 'green'], hod: [Briefcase, 'orange'],
  clerk: [ClipboardList, 'slate'], accountant: [Calculator, 'amber'], librarian: [Library, 'indigo'], pe_coordinator: [Dumbbell, 'rose'],
  registrar: [UserCog, 'teal'], principal_admin: [Crown, 'orange'],
};
const initials = (n: string | null) => (n ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

export default async function PeopleDashboard() {
  const college = await getCollege();
  if (!college) return <Unavailable title="People and access" message="No college is linked to your account." />;
  const res = await api<Data>('/v1/insights/people', { collegeId: college.collegeId });
  if (res.status === 403) return <NoAccess title="People and access" />;
  if (!res.data) return <Unavailable title="People and access" message={res.message} />;
  const d = res.data; const top = Math.max(1, ...d.byRole.map((r) => r.count));
  const stats: { label: string; value: number; sub: string; Icon: LucideIcon; tone: string }[] = [
    { label: 'People with access', value: d.total, sub: 'Can sign in today', Icon: Users, tone: 'indigo' },
    { label: 'Suspended', value: d.suspended, sub: d.suspended ? 'Access paused' : 'Nobody is blocked', Icon: UserX, tone: d.suspended ? 'rose' : 'green' },
    { label: 'Roles in use', value: d.byRole.length, sub: 'Each with its own permissions', Icon: ShieldCheck, tone: 'violet' },
  ];
  return (
    <div className="page wide-page pp">
      <div className="page-head">
        <div><h1>People and access</h1><p className="page-lede">Who can sign in to {college.collegeName}, and what each person is allowed to do.</p></div>
        <div className="page-actions"><Link className="btn small ghost" href="/app/members/roles">Roles and permissions</Link><Link className="btn small" href="/app/members/manage"><UserPlus size={16} aria-hidden="true" /> Invite someone</Link></div>
      </div>

      <section className="pp-stats" aria-label="Summary">
        {stats.map(({ label, value, sub, Icon, tone }) => (
          <article key={label} className={`pp-stat pt-${tone}`}>
            <span className="pp-ico"><Icon size={22} strokeWidth={1.8} aria-hidden="true" /></span>
            <div><p className="pp-k">{label}</p><p className="pp-v">{value.toLocaleString('en-IN')}</p><p className="pp-s">{sub}</p></div>
          </article>
        ))}
      </section>

      <h2 className="pp-h">People by role <small>{d.byRole.length} roles</small></h2>
      <section className="pp-roles" aria-label="People by role">
        {d.byRole.map((r) => {
          const [Icon, tone] = ROLE_ICON[r.role] ?? [Users, 'slate']; const share = d.total ? Math.round((r.count / d.total) * 100) : 0;
          return (
            <Link key={r.role} href={`/app/members/manage?role=${r.role}`} className={`pp-role pt-${tone}`}>
              <span className="pp-ico"><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>
              <span className="pp-rn">{roleName(r.role)}</span>
              <span className="pp-rc">{r.count.toLocaleString('en-IN')}</span>
              <span className="pp-bar" aria-hidden="true"><i style={{ width: `${Math.max(4, (r.count / top) * 100)}%` }} /></span>
              <span className="pp-share">{share}% of everyone</span>
            </Link>
          );
        })}
      </section>

      <h2 className="pp-h">Recent invites <small>latest {d.recentInvites.length}</small></h2>
      {d.recentInvites.length === 0 ? <p className="notice" role="status">No invites yet.</p> : (
        <section className="pp-invites" aria-label="Recent invites">
          {d.recentInvites.map((i, k) => (
            <article key={k} className="pp-invite">
              <span className="pp-av" aria-hidden="true">{initials(i.name)}</span>
              <div><p className="pp-in">{i.name ?? 'Someone'}</p><p className="pp-ir">{i.role ? roleName(i.role) : 'No role'}</p><p className="pp-is">{i.by ? `Invited by ${i.by} · ` : ''}{when(i.created_at)}</p></div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
