import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { PAGE_SIZE, pageOf, type Paged } from './common';

export interface PaymentsDashboard {
  byStatus: { status: string; count: number; amount: number }[];
  byMethod: { method: string; count: number; amount: number }[];
  unreconciled: { count: number; amount: number; oldestDays: number };
  last7: { day: string; amount: number }[];
}

export async function paymentsDashboard(tx: Tx): Promise<PaymentsDashboard> {
  const [s, m, u, d] = await Promise.all([
    tx.query<PaymentsDashboard['byStatus'][number]>(`select status, count(*)::int as count, sum(amount)::float8 as amount from fin.payments group by status order by amount desc`),
    tx.query<PaymentsDashboard['byMethod'][number]>(`select method, count(*)::int as count, sum(amount)::float8 as amount from fin.payments where status = 'settled' group by method order by amount desc`),
    tx.query<PaymentsDashboard['unreconciled']>(
      `select count(*)::int as count, coalesce(sum(amount), 0)::float8 as amount, coalesce(max(current_date - paid_at::date), 0)::int as "oldestDays"
         from fin.payments where status = 'settled' and not reconciled`),
    tx.query<PaymentsDashboard['last7'][number]>(
      `select g::date::text as day, coalesce(sum(p.amount), 0)::float8 as amount from generate_series(current_date - 6, current_date, '1 day') g
         left join fin.payments p on p.paid_at::date = g::date and p.status = 'settled' group by g order by g`),
  ]);
  return { byStatus: s.rows, byMethod: m.rows, unreconciled: u.rows[0]!, last7: d.rows };
}

export interface PaymentRow { id: string; full_name: string; admission_no: string; amount: number; method: string; reference: string | null; status: string; paid_at: string; reconciled: boolean; fee_type: string | null }

export async function listPayments(tx: Tx, f: { status?: string; reconciled?: string; q?: string; page?: number } = {}): Promise<Paged<PaymentRow>> {
  const where: string[] = []; const params: unknown[] = [];
  if (f.status) { params.push(f.status); where.push(`p.status = $${params.length}`); }
  if (f.reconciled === 'no') where.push(`not p.reconciled and p.status = 'settled'`);
  if (f.reconciled === 'yes') where.push('p.reconciled');
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(s.full_name ilike $${params.length} or s.admission_no ilike $${params.length} or p.reference ilike $${params.length})`); }
  const page = pageOf(f.page); const w = where.length ? `where ${where.join(' and ')}` : '';
  const from = `from fin.payments p join sis.students s on s.id = p.student_id left join fin.fee_ledger l on l.id = p.ledger_id ${w}`;
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n ${from}`, params)).rows[0]!.n;
  const rows = (await tx.query<PaymentRow>(
    `select p.id, s.full_name, s.admission_no, p.amount::float8, p.method, p.reference, p.status, p.paid_at::text, p.reconciled, l.fee_type
       ${from} order by p.paid_at desc limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

/** Marks settled payments as matched with the bank statement. With no ids, every unmatched settled payment is cleared. */
export async function reconcile(tx: Tx, ids?: string[]): Promise<number> {
  const r = ids?.length
    ? await tx.query(`update fin.payments set reconciled = true, reconciled_at = now() where id = any($1::uuid[]) and status = 'settled' and not reconciled returning id`, [ids])
    : await tx.query(`update fin.payments set reconciled = true, reconciled_at = now() where status = 'settled' and not reconciled returning id`);
  return r.rows.length;
}

/** Refunds a settled payment and puts the amount back on the student's fee line. */
export async function refund(tx: Tx, paymentId: string): Promise<void> {
  const p = (await tx.query<{ ledger_id: string | null; amount: number; status: string }>(
    `select ledger_id, amount::float8, status from fin.payments where id = $1 for update`, [paymentId])).rows[0];
  if (!p) throw new AcademicsError('Payment not found', 'not_found');
  if (p.status !== 'settled') throw new AcademicsError('Only a settled payment can be refunded', 'conflict');
  await tx.query(`update fin.payments set status = 'refunded' where id = $1`, [paymentId]);
  if (p.ledger_id) {
    await tx.query(
      `update fin.fee_ledger set amount_paid = greatest(amount_paid - $2, 0),
         status = case when greatest(amount_paid - $2, 0) = 0 then 'due' else 'partial' end,
         paid_on = case when greatest(amount_paid - $2, 0) = 0 then null else paid_on end where id = $1`, [p.ledger_id, p.amount]);
  }
}
