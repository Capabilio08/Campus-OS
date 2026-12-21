import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { uuid } from '../ops/common';
import { periodFor, periodRange } from '../reports/templates';

const CATEGORIES = ['salary', 'equipment', 'renovation', 'maintenance', 'utilities', 'supplies', 'events', 'travel', 'other'] as const;
const LIVE = `('submitted','finance_approved','approved','paid')`;
const AMOUNT = 'coalesce(e.paid_amount, e.approved_amount, e.estimated_amount)';
const money = z.coerce.number().positive().max(10_000_000_000).transform((n) => Math.round(n * 100) / 100);

// ---------- approval rules ----------
export interface Settings { seniorAbove: number | null; seniorWhenOverBudget: boolean }
export async function getSettings(tx: Tx): Promise<Settings> {
  const r = (await tx.query<{ a: number | null; o: boolean }>('select senior_above::float8 as a, senior_when_over_budget as o from fin.expense_settings')).rows[0];
  return { seniorAbove: r?.a ?? null, seniorWhenOverBudget: r?.o ?? true };
}
const settingsSchema = z.object({ seniorAbove: z.union([z.literal(''), z.null(), money]).optional(), seniorWhenOverBudget: z.coerce.boolean() });
export async function saveSettings(tx: Tx, collegeId: string, userId: string, body: unknown): Promise<void> {
  const b = settingsSchema.parse(body); const above = typeof b.seniorAbove === 'number' ? b.seniorAbove : null;
  await tx.query(`insert into fin.expense_settings(college_id, senior_above, senior_when_over_budget, updated_by) values ($1,$2,$3,$4)
                  on conflict (college_id) do update set senior_above = excluded.senior_above, senior_when_over_budget = excluded.senior_when_over_budget, updated_by = excluded.updated_by, updated_at = now()`,
    [collegeId, above, b.seniorWhenOverBudget, userId]);
}

// ---------- budgets ----------
export interface BudgetRow { id: string; period: string; departmentId: string | null; department: string | null; category: string | null; amount: number; note: string | null; committed: number; paid: number }
const scopeSql = `(b.department_id is null or e.department_id = b.department_id) and (b.category is null or e.category = b.category)`;
export async function listBudgets(tx: Tx, period: string): Promise<BudgetRow[]> {
  const p = z.string().regex(/^[0-9]{4}-[0-9]{2}$/).parse(period); const { start, end } = periodRange(p);
  const used = (status: string) => `(select coalesce(sum(${AMOUNT}), 0)::float8 from fin.expenses e where e.status ${status} and coalesce(e.paid_on, e.created_at::date) between $2 and $3 and ${scopeSql})`;
  const r = await tx.query<{ id: string; period: string; department_id: string | null; department: string | null; category: string | null; amount: number; note: string | null; committed: number; paid: number }>(
    `select b.id, b.period, b.department_id, d.name as department, b.category, b.amount::float8 as amount, b.note, ${used(`in ${LIVE}`)} as committed, ${used(`= 'paid'`)} as paid
       from fin.budgets b left join acad.departments d on d.id = b.department_id where b.period = $1 order by d.name nulls first, b.category nulls first`, [p, start, end]);
  return r.rows.map((x) => ({ id: x.id, period: x.period, departmentId: x.department_id, department: x.department, category: x.category, amount: x.amount, note: x.note, committed: x.committed, paid: x.paid }));
}
const budgetSchema = z.object({
  period: z.string().regex(/^[0-9]{4}-[0-9]{2}$/), amount: money, note: z.string().trim().max(200).optional(),
  departmentId: uuid.optional().or(z.literal('').transform(() => undefined)), category: z.enum(CATEGORIES).optional().or(z.literal('').transform(() => undefined)),
});
export async function saveBudget(tx: Tx, collegeId: string, userId: string, body: unknown): Promise<void> {
  const b = budgetSchema.parse(body);
  await tx.query(`insert into fin.budgets(college_id, period, department_id, category, amount, note, updated_by) values ($1,$2,$3,$4,$5,$6,$7)
    on conflict (college_id, period, coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(category, ''))
    do update set amount = excluded.amount, note = excluded.note, updated_by = excluded.updated_by, updated_at = now()`,
    [collegeId, b.period, b.departmentId ?? null, b.category ?? null, b.amount, b.note || null, userId]);
}
export async function deleteBudget(tx: Tx, id: string): Promise<void> {
  const r = await tx.query('delete from fin.budgets where id = $1 returning id', [uuid.parse(id)]);
  if (r.rows.length === 0) throw new AcademicsError('Budget not found', 'not_found');
}

export interface BudgetPosition { scope: string; budget: number; used: number; after: number; over: boolean }
/** Where an expense sits against the most specific budget that covers it, counting everything else already committed in the same year. */
export async function budgetCheck(tx: Tx, e: { id: string; departmentId: string | null; category: string; amount: number }, now = new Date()): Promise<BudgetPosition | null> {
  const period = periodFor(now); const { start, end } = periodRange(period);
  const b = (await tx.query<{ amount: number; department: string | null; category: string | null; department_id: string | null }>(
    `select b.amount::float8 as amount, d.name as department, b.category, b.department_id from fin.budgets b left join acad.departments d on d.id = b.department_id
      where b.period = $1 and (b.department_id is null or b.department_id = $2) and (b.category is null or b.category = $3)
      order by (b.department_id is not null) desc, (b.category is not null) desc limit 1`, [period, e.departmentId, e.category])).rows[0];
  if (!b) return null;
  const used = (await tx.query<{ n: number }>(
    `select coalesce(sum(${AMOUNT}), 0)::float8 as n from fin.expenses e where e.id <> $1 and e.status in ${LIVE} and coalesce(e.paid_on, e.created_at::date) between $2 and $3
        and ($4::uuid is null or e.department_id = $4) and ($5::text is null or e.category = $5)`, [e.id, start, end, b.department_id, b.category])).rows[0]!.n;
  const after = Math.round((used + e.amount) * 100) / 100;
  return { scope: [b.department ?? 'Whole college', b.category ?? 'all categories'].join(', '), budget: b.amount, used, after, over: after > b.amount };
}
