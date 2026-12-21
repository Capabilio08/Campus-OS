import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import type { FileStore } from '../documents/file-store';
import { uploadDocument } from '../documents/service';
import { budgetCheck, getSettings, type BudgetPosition } from './budgets';
import { PAGE_SIZE, pageOf, uuid, type Paged } from '../ops/common';

export const CATEGORIES = ['salary', 'equipment', 'renovation', 'maintenance', 'utilities', 'supplies', 'events', 'travel', 'other'] as const;
export const METHODS = ['bank_transfer', 'upi', 'cheque', 'cash'] as const;
export type Status = 'draft' | 'submitted' | 'finance_approved' | 'approved' | 'rejected' | 'paid' | 'cancelled';
type Perms = ReadonlySet<string>;

const date = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const money = z.coerce.number().positive().max(100_000_000).transform((n) => Math.round(n * 100) / 100);
export const expenseSchema = z.object({
  title: z.string().trim().min(3).max(160), category: z.enum(CATEGORIES), departmentId: uuid.optional().or(z.literal('').transform(() => undefined)), vendorId: uuid.optional().or(z.literal('').transform(() => undefined)),
  vendor: z.string().trim().max(160).optional(), description: z.string().trim().max(2000).optional(),
  neededBy: date.optional().or(z.literal('').transform(() => undefined)), estimatedAmount: money,
});

const seesAll = (p: Perms) => p.has('expenses.read') || p.has('expenses.approve') || p.has('expenses.pay');
/** What a person may see: finance sees every expense, everyone else only the ones they raised. */
const scope = (userId: string, p: Perms, params: unknown[], alias = 'e'): string => {
  if (seesAll(p)) return 'true'; params.push(userId); return `${alias}.requested_by = $${params.length}`;
};

export interface ExpenseRow {
  id: string; expenseNo: string; title: string; category: string; department: string | null; vendor: string | null; status: Status;
  estimated: number; approved: number | null; paid: number | null; paidOn: string | null; requestedBy: string; createdAt: string; quotations: number; bills: number;
}
const COLS = `e.id, e.expense_no, e.title, e.category, d.name as department, e.vendor, e.status, e.estimated_amount::float8 as estimated, e.approved_amount::float8 as approved,
  e.paid_amount::float8 as paid, e.paid_on::text as paid_on, u.full_name as requested_by, e.created_at::text,
  (select count(*)::int from docs.documents x where x.entity_type = 'expense' and x.entity_id = e.id and x.type_code = 'quotation' and x.is_current) as quotations,
  (select count(*)::int from docs.documents x where x.entity_type = 'expense' and x.entity_id = e.id and x.type_code = 'bill' and x.is_current) as bills`;
const FROM = `from fin.expenses e join platform.users u on u.id = e.requested_by left join acad.departments d on d.id = e.department_id`;
type Raw = { id: string; expense_no: string; title: string; category: string; department: string | null; vendor: string | null; status: Status; estimated: number; approved: number | null; paid: number | null; paid_on: string | null; requested_by: string; created_at: string; quotations: number; bills: number };
const shape = (r: Raw): ExpenseRow => ({ id: r.id, expenseNo: r.expense_no, title: r.title, category: r.category, department: r.department, vendor: r.vendor, status: r.status, estimated: r.estimated, approved: r.approved, paid: r.paid, paidOn: r.paid_on, requestedBy: r.requested_by, createdAt: r.created_at, quotations: r.quotations, bills: r.bills });

export interface Filters { q?: string; status?: string; category?: string; departmentId?: string; from?: string; to?: string; mine?: string; page?: number }
/** What an expense counts for in totals: the amount paid, else the amount approved, else the estimate. */
const AMOUNT = 'coalesce(e.paid_amount, e.approved_amount, e.estimated_amount)';
function where(f: Filters, userId: string, p: Perms, params: unknown[]): string {
  const w = [scope(userId, p, params)];
  if (f.mine === '1') { params.push(userId); w.push(`e.requested_by = $${params.length}`); }
  if (f.q?.trim()) { params.push(`%${f.q.trim()}%`); w.push(`(e.title ilike $${params.length} or e.vendor ilike $${params.length} or e.expense_no ilike $${params.length})`); }
  if (f.status && ['draft', 'submitted', 'finance_approved', 'approved', 'rejected', 'paid', 'cancelled'].includes(f.status)) { params.push(f.status); w.push(`e.status = $${params.length}`); }
  if (f.category && (CATEGORIES as readonly string[]).includes(f.category)) { params.push(f.category); w.push(`e.category = $${params.length}`); }
  if (f.departmentId && uuid.safeParse(f.departmentId).success) { params.push(f.departmentId); w.push(`e.department_id = $${params.length}`); }
  // dates filter on the day money moved when paid, otherwise on the day it was raised
  if (f.from && date.safeParse(f.from).success) { params.push(f.from); w.push(`coalesce(e.paid_on, e.created_at::date) >= $${params.length}`); }
  if (f.to && date.safeParse(f.to).success) { params.push(f.to); w.push(`coalesce(e.paid_on, e.created_at::date) <= $${params.length}`); }
  return w.join(' and ');
}

export async function listExpenses(tx: Tx, userId: string, p: Perms, f: Filters = {}): Promise<Paged<ExpenseRow>> {
  const params: unknown[] = []; const w = where(f, userId, p, params); const page = pageOf(f.page);
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n ${FROM} where ${w}`, params)).rows[0]!.n;
  const rows = (await tx.query<Raw>(`select ${COLS} ${FROM} where ${w} order by e.created_at desc limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows: rows.map(shape), total, page, pageSize: PAGE_SIZE };
}

/** Every matching expense, newest first, for a spreadsheet. Capped so one request cannot pull the whole table. */
export async function exportExpenses(tx: Tx, userId: string, p: Perms, f: Filters = {}): Promise<ExpenseRow[]> {
  const params: unknown[] = []; const w = where(f, userId, p, params);
  return (await tx.query<Raw>(`select ${COLS} ${FROM} where ${w} order by e.created_at desc limit 5000`, params)).rows.map(shape);
}

export interface Summary {
  total: { count: number; amount: number }; waitingForApproval: { count: number; amount: number }; toPay: { count: number; amount: number }; paid: { count: number; amount: number };
  byCategory: { category: string; count: number; amount: number }[]; byMonth: { month: string; amount: number }[];
  byDepartment: { department: string; amount: number }[]; byVendor: { vendor: string; count: number; amount: number }[];
}
export async function summary(tx: Tx, userId: string, p: Perms, f: Filters = {}): Promise<Summary> {
  const params: unknown[] = []; const w = where({ ...f, status: undefined, page: undefined }, userId, p, params);
  const live = `${w} and e.status not in ('draft','rejected','cancelled')`;
  const [k, cat, month, dept, vendor] = await Promise.all([
    tx.query<{ status: Status; n: number; a: number }>(`select e.status, count(*)::int as n, coalesce(sum(${AMOUNT}), 0)::float8 as a ${FROM} where ${w} group by 1`, params),
    tx.query<{ category: string; n: number; a: number }>(`select e.category, count(*)::int as n, coalesce(sum(${AMOUNT}), 0)::float8 as a ${FROM} where ${live} group by 1 order by 3 desc`, params),
    tx.query<{ month: string; a: number }>(`select to_char(e.paid_on, 'YYYY-MM') as month, sum(e.paid_amount)::float8 as a ${FROM} where ${w} and e.status = 'paid' group by 1 order by 1`, params),
    tx.query<{ department: string; a: number }>(`select coalesce(d.name, 'No department') as department, sum(${AMOUNT})::float8 as a ${FROM} where ${live} group by 1 order by 2 desc limit 10`, params),
    tx.query<{ vendor: string; n: number; a: number }>(`select e.vendor, count(*)::int as n, sum(${AMOUNT})::float8 as a ${FROM} where ${live} and e.vendor is not null group by 1 order by 3 desc limit 8`, params),
  ]);
  const by = (...s: Status[]) => k.rows.filter((r) => s.includes(r.status)).reduce((x, r) => ({ count: x.count + r.n, amount: x.amount + r.a }), { count: 0, amount: 0 });
  return {
    total: by('submitted', 'finance_approved', 'approved', 'paid'), waitingForApproval: by('submitted', 'finance_approved'), toPay: by('approved'), paid: by('paid'),
    byCategory: cat.rows.map((r) => ({ category: r.category, count: r.n, amount: r.a })), byMonth: month.rows.map((r) => ({ month: r.month, amount: r.a })),
    byDepartment: dept.rows.map((r) => ({ department: r.department, amount: r.a })), byVendor: vendor.rows.map((r) => ({ vendor: r.vendor, count: r.n, amount: r.a })),
  };
}

export async function nextNo(tx: Tx, collegeId: string): Promise<string> {
  const year = new Date().getFullYear();
  const r = await tx.query<{ last_no: number }>(
    `insert into fin.expense_counters(college_id, year, last_no) values ($1, $2, 1) on conflict (college_id, year) do update set last_no = fin.expense_counters.last_no + 1 returning last_no`, [collegeId, year]);
  return `EX${String(year).slice(2)}-${String(r.rows[0]!.last_no).padStart(4, '0')}`;
}

/** A vendor picked from the directory wins over a typed name, so reports group by the same vendor every time. */
async function vendorFields(tx: Tx, vendorId: string | undefined, typed: string | undefined): Promise<{ id: string | null; name: string | null }> {
  if (!vendorId) return { id: null, name: typed || null };
  const v = (await tx.query<{ name: string; active: boolean }>('select name, active from fin.vendors where id = $1', [vendorId])).rows[0];
  if (!v) throw new AcademicsError('That vendor is not in the directory', 'invalid');
  return { id: vendorId, name: v.name };
}

export async function createExpense(tx: Tx, collegeId: string, userId: string, body: unknown): Promise<string> {
  const b = expenseSchema.parse(body); const v = await vendorFields(tx, b.vendorId, b.vendor);
  const r = await tx.query<{ id: string }>(
    `insert into fin.expenses (college_id, expense_no, title, category, department_id, vendor, vendor_id, description, needed_by, estimated_amount, requested_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [collegeId, await nextNo(tx, collegeId), b.title, b.category, b.departmentId ?? null, v.name, v.id, b.description || null, b.neededBy ?? null, b.estimatedAmount, userId]);
  await event(tx, collegeId, r.rows[0]!.id, userId, 'created');
  return r.rows[0]!.id;
}

export interface File { id: string; type: string; typeLabel: string; name: string; sizeBytes: number; version: number; uploadedBy: string | null; at: string }
export interface Detail extends ExpenseRow {
  description: string | null; neededBy: string | null; departmentId: string | null; decisionNote: string | null; decidedBy: string | null; decidedAt: string | null;
  paidBy: string | null; paymentMethod: string | null; paymentRef: string | null; requesterId: string; vendorId: string | null;
  firstApprover: string | null; budget: BudgetPosition | null; seniorNeeded: 'limit' | 'budget' | null;
  files: File[]; events: { action: string; note: string | null; actor: string; at: string }[]; canEdit: boolean;
}

async function load(tx: Tx, id: string, userId: string, p: Perms) {
  const params: unknown[] = [uuid.parse(id)]; const sc = scope(userId, p, params);
  const r = (await tx.query<Raw & { description: string | null; needed_by: string | null; department_id: string | null; decision_note: string | null; decided_by_name: string | null; decided_at: string | null; paid_by_name: string | null; payment_method: string | null; payment_ref: string | null; requester_id: string; vendor_id: string | null; first_approver_name: string | null }>(
    `select ${COLS}, e.description, e.needed_by::text, e.department_id, e.decision_note, e.decided_at::text, e.payment_method, e.payment_ref, e.requested_by as requester_id, e.vendor_id,
            (select full_name from platform.users where id = e.first_approver) as first_approver_name,
            (select full_name from platform.users where id = e.decided_by) as decided_by_name, (select full_name from platform.users where id = e.paid_by) as paid_by_name
       ${FROM} where e.id = $1 and ${sc}`, params)).rows[0];
  if (!r) throw new AcademicsError('Expense not found', 'not_found');
  return r;
}

export async function expenseDetail(tx: Tx, id: string, userId: string, p: Perms): Promise<Detail> {
  const r = await load(tx, id, userId, p);
  const budget = ['draft', 'submitted', 'finance_approved'].includes(r.status) ? await budgetCheck(tx, { id: r.id, departmentId: r.department_id, category: r.category, amount: r.approved ?? r.estimated }) : null;
  const [files, events] = await Promise.all([
    tx.query<{ id: string; type_code: string; label: string; original_name: string; size_bytes: number; version: number; uploader: string | null; created_at: string }>(
      `select d.id, d.type_code, coalesce(t.label, d.type_code) as label, d.original_name, d.size_bytes, d.version, u.full_name as uploader, d.created_at::text
         from docs.documents d left join docs.document_types t on t.code = d.type_code and t.applies_to = 'expense' left join platform.users u on u.id = d.uploaded_by
        where d.entity_type = 'expense' and d.entity_id = $1 and d.is_current order by d.created_at`, [r.id]),
    tx.query<{ action: string; note: string | null; actor: string; at: string }>('select e.action, e.note, u.full_name as actor, e.at::text from fin.expense_events e join platform.users u on u.id = e.actor where e.expense_id = $1 order by e.at desc', [r.id]),
  ]);
  return { ...shape(r), description: r.description, neededBy: r.needed_by, departmentId: r.department_id, decisionNote: r.decision_note, decidedBy: r.decided_by_name, decidedAt: r.decided_at,
    paidBy: r.paid_by_name, paymentMethod: r.payment_method, paymentRef: r.payment_ref, requesterId: r.requester_id, vendorId: r.vendor_id, firstApprover: r.first_approver_name,
    budget, seniorNeeded: r.status === 'finance_approved' ? await seniorReason(tx, r.approved ?? r.estimated, budget) : null,
    files: files.rows.map((x) => ({ id: x.id, type: x.type_code, typeLabel: x.label, name: x.original_name, sizeBytes: x.size_bytes, version: x.version, uploadedBy: x.uploader, at: x.created_at })), events: events.rows,
    canEdit: r.status === 'draft' && r.requester_id === userId };
}

export async function updateExpense(tx: Tx, collegeId: string, userId: string, id: string, body: unknown): Promise<void> {
  const b = expenseSchema.parse(body); const d = await load(tx, id, userId, new Set());
  if (d.requester_id !== userId) throw new AcademicsError('Only the person who raised it can change it', 'forbidden');
  if (d.status !== 'draft') throw new AcademicsError('Only a draft can be changed. Ask Finance to return it first.', 'conflict');
  const v = await vendorFields(tx, b.vendorId, b.vendor);
  await tx.query(`update fin.expenses set title=$2, category=$3, department_id=$4, vendor=$5, vendor_id=$6, description=$7, needed_by=$8, estimated_amount=$9, updated_at=now() where id=$1`,
    [d.id, b.title, b.category, b.departmentId ?? null, v.name, v.id, b.description || null, b.neededBy ?? null, b.estimatedAmount]);
  await event(tx, collegeId, d.id, userId, 'edited');
}

export type FileType = 'quotation' | 'bill' | 'payment_proof';

/** Stores a quotation, bill or payment proof against an expense, if this person may add one right now. */
export async function attachFile(
  tx: Tx, store: FileStore, collegeId: string, userId: string, p: Perms, id: string, type: FileType, file: { name: string; data: Buffer },
): Promise<{ id: string; version: number }> {
  const d = await load(tx, id, userId, p);
  if (['rejected', 'cancelled'].includes(d.status)) throw new AcademicsError('Files cannot be added to a rejected or cancelled expense', 'conflict');
  if (d.requester_id !== userId && !p.has('expenses.approve') && !p.has('expenses.pay')) throw new AcademicsError('Only the requester or Finance can add files', 'forbidden');
  if (type === 'payment_proof' && !p.has('expenses.pay')) throw new AcademicsError('Only Finance can add payment proof', 'forbidden');
  const r = await uploadDocument(tx, store, collegeId, userId, { entityType: 'expense', entityId: d.id, typeCode: type, filename: file.name, data: file.data });
  await event(tx, collegeId, d.id, userId, 'file_added', `${type.replace('_', ' ')}: ${file.name}`);
  return r;
}

/** The expense a file belongs to, so a download can be checked against who may see it. */
export async function fileVisible(tx: Tx, docId: string, userId: string, p: Perms): Promise<boolean> {
  const r = await tx.query<{ entity_id: string }>(`select entity_id from docs.documents where id = $1 and entity_type = 'expense'`, [uuid.parse(docId)]);
  if (!r.rows[0]) return false;
  try { await load(tx, r.rows[0].entity_id, userId, p); return true; } catch { return false; }
}

const moveSchema = z.object({
  action: z.enum(['submit', 'approve', 'reject', 'return', 'pay', 'cancel']), note: z.string().trim().max(300).optional(), approvedAmount: money.optional(),
  method: z.enum(METHODS).optional(), reference: z.string().trim().max(80).optional(), paidOn: date.optional(), paidAmount: money.optional(),
});
const RULES: Record<string, { from: Status[]; to: Status; needs?: string; event: string }> = {
  submit: { from: ['draft'], to: 'submitted', event: 'submitted' }, approve: { from: ['submitted', 'finance_approved'], to: 'approved', needs: 'expenses.approve', event: 'approved' },
  reject: { from: ['submitted', 'finance_approved'], to: 'rejected', needs: 'expenses.approve', event: 'rejected' }, return: { from: ['submitted', 'finance_approved'], to: 'draft', needs: 'expenses.approve', event: 'returned' },
  pay: { from: ['approved'], to: 'paid', needs: 'expenses.pay', event: 'paid' }, cancel: { from: ['draft', 'submitted', 'finance_approved'], to: 'cancelled', event: 'cancelled' },
};

/** Whether a decision of this size needs the Principal's second approval, and why. */
async function seniorReason(tx: Tx, amount: number, budget: BudgetPosition | null): Promise<'limit' | 'budget' | null> {
  const s = await getSettings(tx);
  if (s.seniorAbove !== null && amount > s.seniorAbove) return 'limit';
  if (s.seniorWhenOverBudget && budget?.over) return 'budget';
  return null;
}

export async function moveExpense(tx: Tx, collegeId: string, userId: string, p: Perms, id: string, body: unknown): Promise<void> {
  const b = moveSchema.parse(body); const rule = RULES[b.action]!; const d = await load(tx, id, userId, p);
  if (rule.needs && !p.has(rule.needs)) throw new AcademicsError('You are not allowed to do that', 'forbidden');
  if ((b.action === 'submit' || b.action === 'cancel') && d.requester_id !== userId) throw new AcademicsError('Only the person who raised it can do that', 'forbidden');
  if (!rule.from.includes(d.status)) throw new AcademicsError(`An expense that is ${d.status.replace('_', ' ')} cannot do that`, 'conflict');
  // a request that has passed Finance waits for the Principal
  if (d.status === 'finance_approved' && ['approve', 'reject', 'return'].includes(b.action) && !p.has('expenses.final')) throw new AcademicsError('This is waiting for the Principal', 'forbidden');
  // nobody approves or pays their own request
  if (['approve', 'pay'].includes(b.action) && d.requester_id === userId) throw new AcademicsError('You cannot approve or pay an expense you raised yourself', 'forbidden');
  if (['reject', 'return'].includes(b.action) && !b.note) throw new AcademicsError('Say why', 'invalid');
  if (b.action === 'submit') {
    const n = (await tx.query<{ n: number }>(`select count(*)::int as n from docs.documents where entity_type = 'expense' and entity_id = $1 and is_current and type_code in ('quotation','bill')`, [d.id])).rows[0]!.n;
    if (n === 0) throw new AcademicsError('Attach a quotation or a bill before sending it for approval', 'conflict');
  }
  if (b.action === 'approve') {
    const amount = b.approvedAmount ?? d.approved ?? d.estimated;
    const why = d.status === 'submitted' && !p.has('expenses.final') ? await seniorReason(tx, amount, await budgetCheck(tx, { id: d.id, departmentId: d.department_id, category: d.category, amount })) : null;
    if (why) {
      await tx.query(`update fin.expenses set status='finance_approved', approved_amount=$2, first_approver=$3, first_approved_at=now(), decision_note=$4, updated_at=now() where id=$1`, [d.id, amount, userId, b.note ?? null]);
      await event(tx, collegeId, d.id, userId, 'first_approved', `${why === 'limit' ? 'Above the approval limit' : 'Over budget'}. Waiting for the Principal. ${b.note ?? ''}`.trim());
      return;
    }
    await tx.query(`update fin.expenses set status='approved', approved_amount=$2, decided_by=$3, decided_at=now(), decision_note=$4, updated_at=now() where id=$1`, [d.id, amount, userId, b.note ?? null]);
  } else if (b.action === 'reject' || b.action === 'return') {
    await tx.query(`update fin.expenses set status=$2, decided_by=$3, decided_at=now(), decision_note=$4, updated_at=now() where id=$1`, [d.id, rule.to, userId, b.note]);
  } else if (b.action === 'pay') {
    if (!b.method) throw new AcademicsError('Choose how it was paid', 'invalid');
    if (b.method !== 'cash' && !b.reference) throw new AcademicsError('Enter the transaction or cheque number', 'invalid');
    await tx.query(`update fin.expenses set status='paid', paid_by=$2, paid_on=coalesce($3::date, current_date), paid_amount=$4, payment_method=$5, payment_ref=$6, updated_at=now() where id=$1`,
      [d.id, userId, b.paidOn ?? null, b.paidAmount ?? d.approved ?? d.estimated, b.method, b.reference ?? null]);
  } else {
    await tx.query('update fin.expenses set status=$2, updated_at=now() where id=$1', [d.id, rule.to]);
  }
  await event(tx, collegeId, d.id, userId, rule.event, b.note);
}

async function event(tx: Tx, collegeId: string, expenseId: string, actor: string, action: string, note?: string): Promise<void> {
  await tx.query('insert into fin.expense_events (college_id, expense_id, actor, action, note) values ($1,$2,$3,$4,$5)', [collegeId, expenseId, actor, action, note ?? null]);
}
