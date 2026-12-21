import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { uuid } from '../ops/common';

// Double-entry books: ledgers, vouchers, trial balance, and posting of fee receipts and paid expenses.

const GROUPS = ['asset', 'liability', 'equity', 'income', 'expense'] as const;
export type Group = (typeof GROUPS)[number];

const DEFAULT_ACCOUNTS: [code: string, name: string, group: Group, subGroup: string, side: 'debit' | 'credit'][] = [
  ['1010', 'Cash in Hand', 'asset', 'Current Assets', 'debit'], ['1020', 'Bank Account (Main)', 'asset', 'Current Assets', 'debit'], ['1030', 'Fee Receivables', 'asset', 'Current Assets', 'debit'],
  ['2010', 'Vendor Payables', 'liability', 'Current Liabilities', 'credit'], ['2020', 'Statutory Dues (PF / ESI / TDS)', 'liability', 'Current Liabilities', 'credit'], ['3010', 'Corpus & Capital Fund', 'equity', 'Capital Account', 'credit'],
  ['4010', 'Tuition Fee Income', 'income', 'Direct Income', 'credit'], ['4020', 'Hostel Fee Income', 'income', 'Direct Income', 'credit'], ['4030', 'Mess Fee Income', 'income', 'Direct Income', 'credit'],
  ['4040', 'Transport Fee Income', 'income', 'Direct Income', 'credit'], ['4090', 'Other Fee & Grant Income', 'income', 'Indirect Income', 'credit'],
  ['5010', 'Staff Salaries & Payroll', 'expense', 'Direct Expenses', 'debit'], ['5020', 'Equipment & Lab Assets', 'expense', 'Indirect Expenses', 'debit'], ['5030', 'Utilities & Maintenance', 'expense', 'Indirect Expenses', 'debit'],
  ['5040', 'Supplies & Consumables', 'expense', 'Indirect Expenses', 'debit'], ['5050', 'Events & Travel', 'expense', 'Indirect Expenses', 'debit'], ['5090', 'General Administration Expenses', 'expense', 'Indirect Expenses', 'debit'],
];
const DEFAULT_TYPES: [code: string, label: string, prefix: string][] = [
  ['receipt', 'Receipt', 'RCT'], ['payment', 'Payment', 'PMT'], ['contra', 'Contra', 'CNT'], ['journal', 'Journal', 'JRN'], ['purchase', 'Purchase', 'PUR'], ['sales', 'Sales / Billing', 'SLS'],
];
const FEE_INCOME: Record<string, string> = { tuition: '4010', hostel: '4020', mess: '4030', transport: '4040' };
const EXPENSE_HEAD: Record<string, string> = { salary: '5010', equipment: '5020', utilities: '5030', maintenance: '5030', renovation: '5030', supplies: '5040', events: '5050', travel: '5050' };

const money = z.coerce.number().finite().max(999_999_999_999).transform((n) => Math.round(n * 100) / 100);
const optional = (max: number) => z.string().trim().max(max).optional().transform((s) => s || undefined);
const accountSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,12}$/, 'Code must be 2 to 12 letters or digits'),
  name: z.string().trim().min(2).max(120), groupType: z.enum(GROUPS), subGroup: optional(80),
  openingBalance: money.refine((n) => n >= 0, 'Opening balance cannot be negative').default(0), openingSide: z.enum(['debit', 'credit']).default('debit'),
});
const typeSchema = z.object({ label: z.string().trim().min(2).max(60), prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, 'Prefix must be 2 to 6 letters or digits') });
const voucherSchema = z.object({
  voucherType: z.string().trim().min(2).max(40), voucherDate: z.string().date(), debitAccountId: uuid, creditAccountId: uuid,
  amount: money.refine((n) => n > 0, 'Amount must be more than zero'), reference: optional(80), narration: z.string().trim().min(3).max(400),
});

const dupe = (message: string) => (e: unknown): never => {
  if (typeof e === 'object' && e && 'code' in e && (e as { code?: string }).code === '23505') throw new AcademicsError(message, 'conflict');
  throw e;
};

/** The standard ledgers and voucher types every college starts with. Safe to call again. */
export async function ensureBooks(tx: Tx, collegeId: string): Promise<void> {
  for (const [code, name, group, subGroup, side] of DEFAULT_ACCOUNTS) {
    await tx.query(`insert into fin.accounts(college_id, code, name, group_type, sub_group, opening_side, is_system) values ($1,$2,$3,$4,$5,$6,true) on conflict (college_id, code) do nothing`, [collegeId, code, name, group, subGroup, side]);
  }
  for (const [code, label, prefix] of DEFAULT_TYPES) {
    await tx.query(`insert into fin.voucher_types(college_id, code, label, prefix, is_system) values ($1,$2,$3,$4,true) on conflict (college_id, code) do nothing`, [collegeId, code, label, prefix]);
  }
}

export interface Account { id: string; code: string; name: string; groupType: Group; subGroup: string | null; openingBalance: number; openingSide: 'debit' | 'credit'; system: boolean; entries: number; /** debit balance is positive, credit negative */ balance: number }
export async function listAccounts(tx: Tx): Promise<Account[]> {
  return (await tx.query<Account>(
    `select a.id, a.code, a.name, a.group_type as "groupType", a.sub_group as "subGroup", a.opening_balance::float8 as "openingBalance", a.opening_side as "openingSide", a.is_system as system,
            count(e.id)::int as entries,
            (case when a.opening_side = 'debit' then a.opening_balance else -a.opening_balance end + coalesce(sum(e.debit - e.credit), 0))::float8 as balance
       from fin.accounts a left join fin.voucher_entries e on e.account_id = a.id group by a.id order by a.code`)).rows;
}
export async function createAccount(tx: Tx, collegeId: string, body: unknown): Promise<string> {
  const b = accountSchema.parse(body);
  try {
    return (await tx.query<{ id: string }>(`insert into fin.accounts(college_id, code, name, group_type, sub_group, opening_balance, opening_side) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [collegeId, b.code, b.name, b.groupType, b.subGroup ?? null, b.openingBalance, b.openingSide])).rows[0]!.id;
  } catch (e) { return dupe('A ledger with that code already exists')(e); }
}
export async function updateAccount(tx: Tx, id: string, body: unknown): Promise<void> {
  const b = accountSchema.parse(body);
  // a standard ledger keeps its code and group, because posting from fees and expenses depends on them
  const r = await tx.query(
    `update fin.accounts set name = $2, sub_group = $3, opening_balance = $4, opening_side = $5,
            code = case when is_system then code else $6 end, group_type = case when is_system then group_type else $7 end
      where id = $1 returning id`,
    [uuid.parse(id), b.name, b.subGroup ?? null, b.openingBalance, b.openingSide, b.code, b.groupType]).catch(dupe('Another ledger already uses that code'));
  if (r.rows.length === 0) throw new AcademicsError('Ledger not found', 'not_found');
}
export async function deleteAccount(tx: Tx, id: string): Promise<void> {
  const a = (await tx.query<{ system: boolean; used: boolean }>(`select is_system as system, exists(select 1 from fin.voucher_entries e where e.account_id = a.id) as used from fin.accounts a where id = $1`, [uuid.parse(id)])).rows[0];
  if (!a) throw new AcademicsError('Ledger not found', 'not_found');
  if (a.system) throw new AcademicsError('A standard ledger cannot be deleted', 'conflict');
  if (a.used) throw new AcademicsError('This ledger has entries. Rename it instead.', 'conflict');
  await tx.query('delete from fin.accounts where id = $1', [id]);
}

export interface VoucherType { id: string; code: string; label: string; prefix: string; system: boolean }
export async function listTypes(tx: Tx): Promise<VoucherType[]> {
  return (await tx.query<VoucherType>(`select id, code, label, prefix, is_system as system from fin.voucher_types order by is_system desc, label`)).rows;
}
export async function createType(tx: Tx, collegeId: string, body: unknown): Promise<void> {
  const b = typeSchema.parse(body);
  const code = b.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
  if (code.length < 2) throw new AcademicsError('Enter a clearer voucher type name', 'conflict');
  await tx.query('insert into fin.voucher_types(college_id, code, label, prefix) values ($1,$2,$3,$4)', [collegeId, code, b.label, b.prefix]).catch(dupe('That voucher type already exists'));
}

/** Writes one balanced voucher. The number is the next in its prefix and year, one writer per college at a time. */
async function post(tx: Tx, collegeId: string, v: { type: string; prefix: string; date: string; narration: string; reference: string | null; amount: number; debit: string; credit: string; source: string; sourceId: string | null; by: string }): Promise<string> {
  await tx.query('select pg_advisory_xact_lock(hashtext($1))', [`vouchers:${collegeId}`]);
  const head = `${v.prefix}-${v.date.slice(2, 4)}-`;
  const last = (await tx.query<{ n: number }>(`select coalesce(max(substring(voucher_no from '[0-9]+$')::int), 0) as n from fin.vouchers where voucher_no like $1`, [`${head}%`])).rows[0]!.n;
  const no = `${head}${String(Number(last) + 1).padStart(4, '0')}`;
  const id = (await tx.query<{ id: string }>(
    `insert into fin.vouchers(college_id, voucher_no, voucher_type, voucher_date, reference, narration, source_type, source_id, total_amount, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [collegeId, no, v.type, v.date, v.reference, v.narration, v.source, v.sourceId, v.amount, v.by])).rows[0]!.id;
  await tx.query(`insert into fin.voucher_entries(college_id, voucher_id, account_id, debit, credit) values ($1,$2,$3,$4,0), ($1,$2,$5,0,$4)`, [collegeId, id, v.debit, v.amount, v.credit]);
  return no;
}

export async function createVoucher(tx: Tx, collegeId: string, userId: string, body: unknown): Promise<string> {
  const b = voucherSchema.parse(body);
  if (b.debitAccountId === b.creditAccountId) throw new AcademicsError('Debit and credit ledgers must be different', 'conflict');
  const type = (await tx.query<{ prefix: string }>('select prefix from fin.voucher_types where code = $1', [b.voucherType])).rows[0];
  if (!type) throw new AcademicsError('Voucher type not found', 'not_found');
  const found = (await tx.query('select id from fin.accounts where id in ($1,$2)', [b.debitAccountId, b.creditAccountId])).rows;
  if (found.length < 2) throw new AcademicsError('Ledger not found', 'not_found');
  return post(tx, collegeId, { type: b.voucherType, prefix: type.prefix, date: b.voucherDate, narration: b.narration, reference: b.reference ?? null, amount: b.amount, debit: b.debitAccountId, credit: b.creditAccountId, source: 'manual', sourceId: null, by: userId });
}
/** Only hand-entered vouchers can be removed; posted receipts and payments follow their source records. */
export async function deleteVoucher(tx: Tx, id: string): Promise<void> {
  const r = await tx.query(`delete from fin.vouchers where id = $1 and source_type = 'manual' returning id`, [uuid.parse(id)]);
  if (r.rows.length === 0) throw new AcademicsError('Only a hand-entered voucher can be deleted', 'conflict');
}

export interface Voucher { id: string; no: string; type: string; date: string; reference: string | null; narration: string; source: string | null; amount: number; debit: string; credit: string }
export async function listVouchers(tx: Tx, f: { month?: string; page?: number } = {}): Promise<{ rows: Voucher[]; total: number; page: number; pages: number }> {
  const month = f.month && /^\d{4}-\d{2}$/.test(f.month) ? f.month : null;
  const page = Math.max(1, Math.floor(f.page || 1));
  const where = `where ($1::text is null or to_char(v.voucher_date, 'YYYY-MM') = $1)`;
  const total = Number((await tx.query<{ n: number }>(`select count(*)::int as n from fin.vouchers v ${where}`, [month])).rows[0]!.n);
  const rows = (await tx.query<Voucher>(
    `select v.id, v.voucher_no as no, coalesce(t.label, v.voucher_type) as type, v.voucher_date::text as date, v.reference, v.narration, v.source_type as source, v.total_amount::float8 as amount,
            (select a.name from fin.voucher_entries e join fin.accounts a on a.id = e.account_id where e.voucher_id = v.id and e.debit > 0 limit 1) as debit,
            (select a.name from fin.voucher_entries e join fin.accounts a on a.id = e.account_id where e.voucher_id = v.id and e.credit > 0 limit 1) as credit
       from fin.vouchers v left join fin.voucher_types t on t.college_id = v.college_id and t.code = v.voucher_type
       ${where} order by v.voucher_date desc, v.created_at desc, v.voucher_no desc limit 100 offset $2`, [month, (page - 1) * 100])).rows;
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 100)) };
}

/**
 * Posts settled fee receipts (one voucher per month, fee type and method) and paid expenses (one each).
 * Running it again posts only what is new: for fees, the amount not yet in the books for that month.
 */
export async function syncBooks(tx: Tx, collegeId: string, userId: string): Promise<number> {
  await tx.query('select pg_advisory_xact_lock(hashtext($1))', [`vouchers:${collegeId}`]);
  await ensureBooks(tx, collegeId);
  const ledger = new Map((await tx.query<{ id: string; code: string }>('select id, code from fin.accounts')).rows.map((a) => [a.code, a.id]));
  const paidInto = (method: string | null) => ledger.get(method === 'cash' ? '1010' : '1020')!;
  let posted = 0;

  const fees = (await tx.query<{ month: string; feeType: string; method: string; last: string; receipts: number; fresh: number }>(
    `with received as (
       select to_char(p.paid_at, 'YYYY-MM') as month, coalesce(l.fee_type, 'other') as fee_type, p.method, max(p.paid_at::date)::text as last, count(*)::int as receipts, sum(p.amount) as amount
         from fin.payments p left join fin.fee_ledger l on l.id = p.ledger_id where p.status = 'settled' group by 1,2,3)
     select r.month, r.fee_type as "feeType", r.method, r.last, r.receipts,
            (r.amount - coalesce((select sum(v.total_amount) from fin.vouchers v where v.source_type = 'erp_fees' and v.source_id like r.month || ':' || r.fee_type || ':' || r.method || ':%'), 0))::float8 as fresh
       from received r order by 1,2,3`)).rows;
  for (const g of fees) {
    const amount = Math.round(g.fresh * 100) / 100;
    if (amount <= 0) continue;
    const key = `${g.month}:${g.feeType}:${g.method}`;
    const n = Number((await tx.query<{ n: number }>(`select count(*)::int as n from fin.vouchers where source_type = 'erp_fees' and source_id like $1`, [`${key}:%`])).rows[0]!.n);
    await post(tx, collegeId, { type: 'receipt', prefix: 'RCT', date: g.last, reference: key, amount, debit: paidInto(g.method), credit: ledger.get(FEE_INCOME[g.feeType] ?? '4090')!, source: 'erp_fees', sourceId: `${key}:${n + 1}`, by: userId,
      narration: n === 0 ? `${g.receipts} ${g.feeType} fee receipts, ${g.month}, ${g.method}` : `Further ${g.feeType} fee receipts, ${g.month}, ${g.method}` });
    posted++;
  }

  const expenses = (await tx.query<{ id: string; no: string; title: string; category: string; amount: number; on: string; method: string | null }>(
    `select e.id, e.expense_no as no, e.title, e.category, e.paid_amount::float8 as amount, coalesce(e.paid_on, current_date)::text as on, e.payment_method as method
       from fin.expenses e where e.status = 'paid' and e.paid_amount > 0 and not exists (select 1 from fin.vouchers v where v.source_type = 'erp_expense' and v.source_id = e.id::text)
      order by e.paid_on, e.expense_no`)).rows;
  for (const e of expenses) {
    await post(tx, collegeId, { type: 'payment', prefix: 'PMT', date: e.on, reference: e.no, narration: e.title, amount: e.amount, debit: ledger.get(EXPENSE_HEAD[e.category] ?? '5090')!, credit: paidInto(e.method), source: 'erp_expense', sourceId: e.id, by: userId });
    posted++;
  }
  return posted;
}
