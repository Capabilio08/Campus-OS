import { Tiles } from '../../../../components/insights';
import { PortalNotice, chip } from '../../../../components/portal';
import { portal } from '../../../../lib/portal';
import { dash, date, inr } from '../../../../lib/format';

interface Fees { summary: { total_due: number; total_paid: number; outstanding: number; overdue: number; fines_outstanding: number }; items: { id: string; academic_year: string; description: string; amount_due: number; amount_paid: number; outstanding: number; due_on: string; paid_on: string | null; receipt_no: string | null; status: string; overdue: boolean }[] }
interface Payment { id: string; amount: number; method: string; reference: string | null; status: string; paid_at: string; fee: string | null }

export default async function PortalFees() {
  const { res } = await portal<{ fees: Fees; payments: Payment[] }>('fees');
  const d = res?.data;
  return (
    <div className="page">
      <h1>My fees and payments</h1>
      {!d ? <PortalNotice message={res?.message ?? null} /> : (
        <>
          <Tiles items={[{ label: 'Total fees', value: inr(d.fees.summary.total_due) }, { label: 'Paid', value: inr(d.fees.summary.total_paid) }, { label: 'Outstanding', value: inr(d.fees.summary.outstanding) }, { label: 'Overdue', value: inr(d.fees.summary.overdue), hint: 'Past the due date' }]} />
          <section className="panel" style={{ marginTop: '1rem' }}><h2>Fees, newest first</h2>
            <div className="table-wrap" style={{ border: 0 }}><table className="table">
              <thead><tr><th>Year</th><th>Fee</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Outstanding</th><th>Receipt</th><th>Status</th></tr></thead>
              <tbody>{d.fees.items.map((f) => (
                <tr key={f.id}><td>{f.academic_year}</td><td>{f.description}</td><td>{date(f.due_on)}</td><td>{inr(f.amount_due)}</td><td>{f.amount_paid ? `${inr(f.amount_paid)} · ${date(f.paid_on)}` : '-'}</td><td>{f.outstanding > 0 ? inr(f.outstanding) : '-'}</td><td>{dash(f.receipt_no)}</td><td>{f.overdue ? chip('overdue') : chip(f.status)}</td></tr>
              ))}</tbody></table></div>
          </section>
          <section className="panel" style={{ marginTop: '1rem' }}><h2>Transactions</h2>
            {d.payments.length === 0 ? <p className="notice" role="status">No payments recorded yet.</p> : (
              <div className="table-wrap" style={{ border: 0 }}><table className="table">
                <thead><tr><th>Date</th><th>For</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th></tr></thead>
                <tbody>{d.payments.map((p) => <tr key={p.id}><td>{date(p.paid_at)}</td><td>{dash(p.fee)}</td><td>{inr(p.amount)}</td><td style={{ textTransform: 'uppercase' }}>{p.method}</td><td>{dash(p.reference)}</td><td>{chip(p.status)}</td></tr>)}</tbody></table></div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
