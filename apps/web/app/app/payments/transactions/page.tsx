import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Pager } from '../../../../components/Pager';
import { Chip, Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { date, inr } from '../../../../lib/format';

interface Page { rows: { id: string; full_name: string; admission_no: string; amount: number; method: string; reference: string | null; status: string; paid_at: string; reconciled: boolean; fee_type: string | null }[]; total: number; page: number; pageSize: number }

async function act(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/payments');
  const id = String(f.get('id')); const kind = String(f.get('kind'));
  const r = kind === 'refund'
    ? await api(`/v1/payments/${id}/refund`, { method: 'POST', collegeId: college.collegeId })
    : await api('/v1/payments/reconcile', { method: 'POST', collegeId: college.collegeId, body: { ids: [id] } });
  redirect(`/app/payments/transactions?${r.ok ? `ok=${kind === 'refund' ? 'Refunded.' : 'Marked as matched.'}` : `error=${encodeURIComponent(r.message ?? 'Failed')}`}`);
}

const TONE = { settled: 'good', pending: 'warn', failed: 'bad', refunded: 'info' } as const;

export default async function Transactions({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; reconciled?: string; page?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const qs = new URLSearchParams(Object.entries({ q: f.q, status: f.status, reconciled: f.reconciled, page: f.page }).filter(([, v]) => v) as [string, string][]).toString();
  const r = await load<Page>('Transactions', `/v1/payments${qs ? `?${qs}` : ''}`);
  if (isPage(r)) return r.page;
  const d = r.data;
  const pill = (label: string, href: string, on: boolean) => <Link key={label} className={on ? 'pill-opt on' : 'pill-opt'} href={href}>{label}</Link>;
  return (
    <div className="page wide-page">
      <h1>Transactions</h1>
      <p className="page-lede">Match each payment with the bank statement. A refund returns the amount to the student's fee line.</p>
      <Flash ok={f.ok} error={f.error} />
      <div className="pickrow">
        {pill('All', '/app/payments/transactions', !f.status && !f.reconciled)}
        {pill('Waiting to match', '/app/payments/transactions?reconciled=no', f.reconciled === 'no')}
        {['pending', 'failed', 'refunded'].map((s) => pill(s, `/app/payments/transactions?status=${s}`, f.status === s))}
      </div>
      <form method="get" className="filters">{f.status && <input type="hidden" name="status" value={f.status} />}{f.reconciled && <input type="hidden" name="reconciled" value={f.reconciled} />}
        <label>Search<input name="q" defaultValue={f.q} placeholder="Name, admission number or reference" /></label><button className="btn small" type="submit">Search</button></form>
      {d.rows.length === 0 ? <p className="notice" role="status">No payments match.</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Student</th><th>For</th><th className="num">Amount</th><th>Method</th><th>Reference</th><th>Date</th><th>Status</th><th /></tr></thead>
          <tbody>{d.rows.map((p) => (
            <tr key={p.id}><td>{p.full_name}<br /><small>{p.admission_no}</small></td><td>{p.fee_type ?? '-'}</td><td className="num">{inr(p.amount)}</td><td>{p.method}</td><td><small>{p.reference ?? '-'}</small></td><td>{date(p.paid_at)}</td>
              <td><Chip tone={TONE[p.status as keyof typeof TONE]}>{p.status}</Chip>{p.status === 'settled' && !p.reconciled && <> <Chip tone="warn">not matched</Chip></>}</td>
              <td>{p.status === 'settled' && (
                <span className="chips">
                  {!p.reconciled && <form action={act} className="rowform"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="kind" value="match" /><button className="btn small" type="submit">Match</button></form>}
                  <form action={act} className="rowform"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="kind" value="refund" /><button className="btn small ghost" type="submit">Refund</button></form>
                </span>)}</td></tr>
          ))}</tbody></table></div>
      )}
      <Pager basePath="/app/payments/transactions" params={{ q: f.q, status: f.status, reconciled: f.reconciled }} page={d.page} total={d.total} pageSize={d.pageSize} noun="payments" />
    </div>
  );
}
