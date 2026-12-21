import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BarCard, Flash, Stats, isPage, load } from '../../../components/ops';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';
import { inr, inrShort } from '../../../lib/format';

interface Data {
  byStatus: { status: string; count: number; amount: number }[]; byMethod: { method: string; count: number; amount: number }[];
  unreconciled: { count: number; amount: number; oldestDays: number }; last7: { day: string; amount: number }[];
}

async function reconcileAll(): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/payments');
  const r = await api<{ reconciled: number }>('/v1/payments/reconcile', { method: 'POST', collegeId: college.collegeId, body: {} });
  redirect(`/app/payments?${r.ok ? `ok=${encodeURIComponent(`${r.data?.reconciled ?? 0} payments marked as matched.`)}` : `error=${encodeURIComponent(r.message ?? 'Could not reconcile')}`}`);
}

export default async function Payments({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Data>('Payments and reconciliation', '/v1/payments/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data; const st = (s: string) => d.byStatus.find((x) => x.status === s);
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Payments and reconciliation</h1><div className="page-actions"><Link className="btn small ghost" href="/app/payments/transactions">All transactions</Link></div></div>
      <p className="page-lede">Every payment taken, and whether it has been matched against the bank statement. The online gateway is not connected yet, so these are payments recorded at the counter and in Fees.</p>
      <Flash ok={f.ok} error={f.error} />
      <Stats items={[
        { label: 'Settled', value: inrShort(st('settled')?.amount ?? 0), hint: `${(st('settled')?.count ?? 0).toLocaleString('en-IN')} payments`, hue: '#19b394' },
        { label: 'Waiting to match', value: inrShort(d.unreconciled.amount), hint: `${d.unreconciled.count} payments${d.unreconciled.oldestDays ? ` · oldest ${d.unreconciled.oldestDays} days` : ''}`, hue: '#f5a524' },
        { label: 'Pending', value: st('pending')?.count ?? 0, hint: inr(st('pending')?.amount ?? 0), hue: '#4361ee' },
        { label: 'Failed or refunded', value: (st('failed')?.count ?? 0) + (st('refunded')?.count ?? 0), hue: '#d93a00' },
      ]} />
      {d.unreconciled.count > 0 && (
        <section className="gcard gform" style={{ padding: '1.1rem 1.35rem', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <span><strong className="gt">{d.unreconciled.count} settled payments are not matched yet</strong><br /><span className="gmeta">Check them against the bank statement, then mark them matched. Or review them one by one.</span></span>
          <span className="page-actions"><Link className="btn small ghost" href="/app/payments/transactions?reconciled=no">Review them</Link><form action={reconcileAll}><button className="btn small" type="submit">Mark all as matched</button></form></span>
        </section>
      )}
      <div className="panels2">
        <BarCard title="Settled by method" color="#4361ee" rows={d.byMethod.map((m) => ({ label: m.method, value: Math.round(m.amount) }))} />
        <BarCard title="Collected, last 7 days" color="#19b394" rows={d.last7.map((x) => ({ label: new Date(x.day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' }), value: Math.round(x.amount) }))} />
      </div>
    </div>
  );
}
