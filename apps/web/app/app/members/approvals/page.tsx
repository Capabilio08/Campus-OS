import { Clock, GitMerge, ThumbsDown, ThumbsUp, Hourglass } from 'lucide-react';
import { NoAccess, Unavailable } from '../../../../components/insights';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';

interface Appr { pending: number; approved30d: number; rejected30d: number; oldestPendingHours: number | null; chains: { code: string; name: string; version: number; steps: number }[] }

/** Who has to say yes before something goes ahead, and what is waiting. */
export default async function Approvals() {
  const college = await getCollege();
  if (!college) return <Unavailable title="Approval chains" message="No college is linked to your account." />;
  const res = await api<Appr>('/v1/insights/approvals', { collegeId: college.collegeId });
  if (res.status === 403) return <NoAccess title="Approval chains" />;
  if (!res.data) return <Unavailable title="Approval chains" message={res.message} />;
  const d = res.data;
  const stats = [
    { label: 'Waiting for a decision', value: String(d.pending), sub: 'Needs someone to act', Icon: Hourglass, tone: 'amber' },
    { label: 'Oldest waiting', value: d.oldestPendingHours === null ? '-' : `${d.oldestPendingHours} h`, sub: d.oldestPendingHours === null ? 'Nothing is waiting' : 'Longest wait so far', Icon: Clock, tone: 'indigo' },
    { label: 'Approved, last 30 days', value: String(d.approved30d), sub: 'Decisions that said yes', Icon: ThumbsUp, tone: 'green' },
    { label: 'Rejected, last 30 days', value: String(d.rejected30d), sub: 'Decisions that said no', Icon: ThumbsDown, tone: 'rose' },
  ];
  return (
    <div className="page wide-page pp">
      <div className="page-head"><div><h1>Approval chains</h1><p className="page-lede">The steps a request goes through before it is approved, such as the head of department and then the Principal.</p></div></div>
      <section className="pp-stats" aria-label="Summary">
        {stats.map(({ label, value, sub, Icon, tone }) => (
          <article key={label} className={`pp-stat pt-${tone}`}><span className="pp-ico"><Icon size={22} strokeWidth={1.8} aria-hidden="true" /></span><div><p className="pp-k">{label}</p><p className="pp-v">{value}</p><p className="pp-s">{sub}</p></div></article>
        ))}
      </section>
      <h2 className="pp-h">Chains <small>{d.chains.length}</small></h2>
      {d.chains.length === 0 ? <p className="notice" role="status">No chains defined yet. A chain such as “head of department, then Principal” can be set up once leave and other requests move onto it.</p> : (
        <section className="pp-roles" aria-label="Approval chains">
          {d.chains.map((c) => (
            <article key={c.code} className="pp-role pt-violet"><span className="pp-ico"><GitMerge size={20} strokeWidth={1.8} aria-hidden="true" /></span><span className="pp-rc">{c.steps}</span>
              <span className="pp-rn">{c.name}</span><span className="pp-share">{c.steps === 1 ? '1 step' : `${c.steps} steps`} · version {c.version}</span></article>
          ))}
        </section>)}
    </div>
  );
}
