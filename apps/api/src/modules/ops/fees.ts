import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { PAGE_SIZE, pageOf, uuid, type Paged } from './common';

const OUTSTANDING = `case when f.status = 'waived' then 0 else greatest(f.amount_due - f.amount_paid, 0) end`;
const OVERDUE = `(f.status in ('due','partial') and f.due_on < current_date)`;

export interface FeesDashboard {
  totals: { due: number; paid: number; outstanding: number; overdueAmount: number; overdueStudents: number };
  byType: { fee_type: string; due: number; paid: number; outstanding: number }[];
  byProgram: { program: string; outstanding: number }[];
  recent: { receipt_no: string | null; full_name: string; admission_no: string; amount_paid: number; paid_on: string | null; fee_type: string }[];
}

export async function feesDashboard(tx: Tx): Promise<FeesDashboard> {
  const [t, byType, byProgram, recent] = await Promise.all([
    tx.query<FeesDashboard['totals']>(
      `select sum(f.amount_due)::float8 as due, sum(f.amount_paid)::float8 as paid, sum(${OUTSTANDING})::float8 as outstanding,
              coalesce(sum(case when ${OVERDUE} then ${OUTSTANDING} end), 0)::float8 as "overdueAmount",
              count(distinct case when ${OVERDUE} then f.student_id end)::int as "overdueStudents" from fin.fee_ledger f`),
    tx.query<FeesDashboard['byType'][number]>(
      `select f.fee_type, sum(f.amount_due)::float8 as due, sum(f.amount_paid)::float8 as paid, sum(${OUTSTANDING})::float8 as outstanding
         from fin.fee_ledger f group by f.fee_type order by due desc`),
    tx.query<FeesDashboard['byProgram'][number]>(
      `select p.code as program, sum(${OUTSTANDING})::float8 as outstanding from fin.fee_ledger f
         join sis.students s on s.id = f.student_id join acad.programs p on p.id = s.program_id
        group by p.code having sum(${OUTSTANDING}) > 0 order by outstanding desc limit 10`),
    tx.query<FeesDashboard['recent'][number]>(
      `select f.receipt_no, s.full_name, s.admission_no, f.amount_paid::float8, f.paid_on::text, f.fee_type
         from fin.fee_ledger f join sis.students s on s.id = f.student_id where f.paid_on is not null order by f.paid_on desc, f.receipt_no desc limit 6`),
  ]);
  return { totals: t.rows[0]!, byType: byType.rows, byProgram: byProgram.rows, recent: recent.rows };
}

export interface Defaulter { id: string; admission_no: string; full_name: string; program_name: string; outstanding: number; overdue_items: number; oldest_due: string }

/** Students with fees overdue, largest balance first. */
export async function defaulters(tx: Tx, f: { q?: string; programId?: string; page?: number } = {}): Promise<Paged<Defaulter>> {
  const where = [OVERDUE]; const params: unknown[] = [];
  if (f.programId) { params.push(f.programId); where.push(`s.program_id = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(s.full_name ilike $${params.length} or s.admission_no ilike $${params.length})`); }
  const page = pageOf(f.page);
  const base = `from fin.fee_ledger f join sis.students s on s.id = f.student_id join acad.programs p on p.id = s.program_id where ${where.join(' and ')} group by s.id, p.name`;
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n from (select 1 ${base}) x`, params)).rows[0]!.n;
  const rows = (await tx.query<Defaulter>(
    `select s.id, s.admission_no, s.full_name, p.name as program_name, sum(${OUTSTANDING})::float8 as outstanding, count(*)::int as overdue_items, min(f.due_on)::text as oldest_due
       ${base} order by outstanding desc, s.admission_no limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

export const collectSchema = z.object({
  ledgerId: uuid, amount: z.number().positive().max(10_000_000),
  method: z.enum(['upi', 'card', 'netbanking', 'cash', 'cheque']), reference: z.string().trim().max(60).optional(),
});

/** Records a payment against one fee line: updates the ledger, issues a receipt and logs the payment for reconciliation. */
export async function collectFee(tx: Tx, collegeId: string, studentId: string, raw: unknown): Promise<{ receiptNo: string; outstanding: number }> {
  const p = collectSchema.parse(raw);
  const row = (await tx.query<{ amount_due: number; amount_paid: number; status: string }>(
    `select amount_due::float8, amount_paid::float8, status from fin.fee_ledger where id = $1 and student_id = $2 for update`, [p.ledgerId, studentId])).rows[0];
  if (!row) throw new AcademicsError('Fee line not found for this student', 'not_found');
  if (row.status === 'waived') throw new AcademicsError('This fee was waived', 'invalid');
  const outstanding = Math.round((row.amount_due - row.amount_paid) * 100) / 100;
  if (outstanding <= 0) throw new AcademicsError('This fee is already paid', 'conflict');
  if (p.amount > outstanding) throw new AcademicsError(`The amount is more than the ${outstanding} still due`, 'invalid');
  const receiptNo = `RC${new Date().getFullYear()}${String(Date.now()).slice(-8)}`;
  const paid = row.amount_paid + p.amount;
  await tx.query(`update fin.fee_ledger set amount_paid = $2, paid_on = current_date, receipt_no = $3, status = $4 where id = $1`,
    [p.ledgerId, paid, receiptNo, paid >= row.amount_due ? 'paid' : 'partial']);
  await tx.query(`insert into fin.payments(college_id, student_id, ledger_id, amount, method, reference) values ($1,$2,$3,$4,$5,$6)`,
    [collegeId, studentId, p.ledgerId, p.amount, p.method, p.reference || receiptNo]);
  return { receiptNo, outstanding: Math.round((row.amount_due - paid) * 100) / 100 };
}
