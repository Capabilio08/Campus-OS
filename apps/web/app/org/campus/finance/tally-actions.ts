"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";

const raw = (f: FormData) =>
  Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const opt = (v?: string) => (v && v.trim() ? v.trim() : null);
const round2 = (n: number) => Math.round(n * 100) / 100;

function refreshFinance() {
  revalidatePath("/org/campus/finance", "layout");
  revalidatePath("/org/campus");
}

const DEFAULT_ACCOUNTS = [
  { code: "1010", name: "Cash in Hand", group_type: "asset", sub_group: "Current Assets", opening_side: "debit" },
  { code: "1020", name: "Bank Account (Main)", group_type: "asset", sub_group: "Current Assets", opening_side: "debit" },
  { code: "1030", name: "Fee Receivables", group_type: "asset", sub_group: "Current Assets", opening_side: "debit" },
  { code: "2010", name: "Vendor Payables", group_type: "liability", sub_group: "Current Liabilities", opening_side: "credit" },
  { code: "2020", name: "Statutory Dues (PF / ESI / TDS)", group_type: "liability", sub_group: "Current Liabilities", opening_side: "credit" },
  { code: "3010", name: "Corpus & Capital Fund", group_type: "equity", sub_group: "Capital Account", opening_side: "credit" },
  { code: "4010", name: "Tuition Fee Income", group_type: "income", sub_group: "Direct Income", opening_side: "credit" },
  { code: "4020", name: "Hostel Fee Income", group_type: "income", sub_group: "Direct Income", opening_side: "credit" },
  { code: "4030", name: "Mess Fee Income", group_type: "income", sub_group: "Direct Income", opening_side: "credit" },
  { code: "4040", name: "Transport Fee Income", group_type: "income", sub_group: "Direct Income", opening_side: "credit" },
  { code: "4090", name: "Other Fee & Grant Income", group_type: "income", sub_group: "Indirect Income", opening_side: "credit" },
  { code: "5010", name: "Staff Salaries & Payroll", group_type: "expense", sub_group: "Direct Expenses", opening_side: "debit" },
  { code: "5020", name: "Equipment & Lab Assets", group_type: "expense", sub_group: "Indirect Expenses", opening_side: "debit" },
  { code: "5030", name: "Utilities & Maintenance", group_type: "expense", sub_group: "Indirect Expenses", opening_side: "debit" },
  { code: "5040", name: "Supplies & Consumables", group_type: "expense", sub_group: "Indirect Expenses", opening_side: "debit" },
  { code: "5050", name: "Events & Travel", group_type: "expense", sub_group: "Indirect Expenses", opening_side: "debit" },
  { code: "5090", name: "General Administration Expenses", group_type: "expense", sub_group: "Indirect Expenses", opening_side: "debit" },
] as const;

export async function ensureDefaultAccounts(collegeId: string): Promise<void> {
  await campusTx(async (tx) => {
    for (const a of DEFAULT_ACCOUNTS) {
      await tx.query(
        `insert into fin.accounts (college_id, code, name, group_type, sub_group, opening_balance, opening_side, is_system)
         values ($1,$2,$3,$4,$5,0,$6,true)
         on conflict (college_id, code) do nothing`,
        [collegeId, a.code, a.name, a.group_type, a.sub_group, a.opening_side]
      );
    }
  });
}

const DEFAULT_VOUCHER_TYPES = [
  { code: "receipt", label: "Receipt", prefix: "RCT", hint: "Money IN", tone: "ok" },
  { code: "payment", label: "Payment", prefix: "PMT", hint: "Money OUT", tone: "warn" },
  { code: "contra", label: "Contra", prefix: "CNT", hint: "Cash ↔ Bank", tone: "info" },
  { code: "journal", label: "Journal", prefix: "JRN", hint: "Adjustment", tone: "info" },
  { code: "purchase", label: "Purchase", prefix: "PUR", hint: "Vendor Bill", tone: "warn" },
  { code: "sales", label: "Sales / Billing", prefix: "SLS", hint: "Fee Billing", tone: "ok" },
] as const;

export async function ensureDefaultVoucherTypes(collegeId: string): Promise<void> {
  await campusTx(async (tx) => {
    for (const vt of DEFAULT_VOUCHER_TYPES) {
      await tx.query(
        `insert into fin.voucher_types (college_id, code, label, prefix, hint, tone, is_system)
         values ($1,$2,$3,$4,$5,$6,true)
         on conflict (college_id, code) do nothing`,
        [collegeId, vt.code, vt.label, vt.prefix, vt.hint, vt.tone]
      );
    }
  });
}

export async function createVoucherTypeAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      label: z.string().trim().min(2, "Enter voucher type name").max(60),
      prefix: z.string().trim().regex(/^[A-Z0-9]{2,6}$/i, "Prefix must be 2-6 letters/digits"),
      hint: z.string().trim().max(60).optional(),
      tone: z.enum(["ok", "warn", "info", "neutral", "bad"]).default("info"),
    }).parse(raw(f));

    const code = i.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
    if (code.length < 2) return { error: "Enter a clearer voucher type name." };

    await campusQueryParams(
      `insert into fin.voucher_types (college_id, code, label, prefix, hint, tone, is_system)
       values ($1,$2,$3,$4,$5,$6,false)`,
      [collegeId, code, i.label, i.prefix.toUpperCase(), opt(i.hint), i.tone]
    );
    refreshFinance();
    return { ok: `Voucher type "${i.label}" (${i.prefix.toUpperCase()}) added.` };
  } catch (e) {
    if (e instanceof Error && /voucher_types_college_id_code_key|duplicate key/i.test(e.message)) {
      return { error: "A voucher type with that name already exists." };
    }
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function deleteVoucherTypeAction(id: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const res = await campusQueryParams<{ is_system: boolean }>(
      "delete from fin.voucher_types where id=$1 and college_id=$2 and not is_system returning is_system",
      [z.string().uuid().parse(id), collegeId]
    );
    if (res.length === 0) return { error: "The built-in voucher types cannot be deleted." };
    refreshFinance();
    return { ok: "Custom voucher type removed." };
  } catch (e) {
    return fail(e);
  }
}

function vNo(prefix: string): string {
  const yy = new Date().getFullYear().toString().slice(-2);
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${yy}-${rand}`;
}

const TYPE_PREFIX: Record<string, string> = {
  receipt: "RCT",
  payment: "PMT",
  contra: "CNT",
  journal: "JRN",
  purchase: "PUR",
  sales: "SLS",
};

// ------------------------------------------------------------------ Chart of Accounts
export async function createAccountAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      code: z.string().trim().regex(/^[A-Z0-9-]{2,12}$/i, "Code must be 2-12 letters/digits"),
      name: z.string().trim().min(2, "Enter ledger name").max(120),
      groupType: z.enum(["asset", "liability", "income", "expense", "equity"]),
      subGroup: z.string().trim().max(80).optional(),
      openingBalance: z.coerce.number().min(0).default(0),
      openingSide: z.enum(["debit", "credit"]).default("debit"),
    }).parse(raw(f));

    await campusQueryParams(
      `insert into fin.accounts (college_id, code, name, group_type, sub_group, opening_balance, opening_side, is_system)
       values ($1,$2,$3,$4,$5,$6,$7,false)`,
      [collegeId, i.code.toUpperCase(), i.name, i.groupType, opt(i.subGroup), round2(i.openingBalance), i.openingSide]
    );
    refreshFinance();
    return { ok: `Ledger ${i.code.toUpperCase()} — ${i.name} created.` };
  } catch (e) {
    if (e instanceof Error && /accounts_college_id_code_key|duplicate key/i.test(e.message)) {
      return { error: "A ledger with that code already exists." };
    }
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function updateAccountAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      id: z.string().uuid(),
      code: z.string().trim().regex(/^[A-Z0-9-]{2,12}$/i, "Code must be 2-12 letters/digits"),
      name: z.string().trim().min(2, "Enter ledger name").max(120),
      groupType: z.enum(["asset", "liability", "income", "expense", "equity"]),
      subGroup: z.string().trim().max(80).optional(),
      openingBalance: z.coerce.number().min(0).default(0),
      openingSide: z.enum(["debit", "credit"]).default("debit"),
    }).parse(raw(f));

    const res = await campusQueryParams<{ id: string }>(
      `update fin.accounts
          set code=$3, name=$4, group_type=$5, sub_group=$6, opening_balance=$7, opening_side=$8
        where id=$1 and college_id=$2
        returning id`,
      [i.id, collegeId, i.code.toUpperCase(), i.name, i.groupType, opt(i.subGroup), round2(i.openingBalance), i.openingSide]
    );
    if (res.length === 0) return { error: "Ledger account not found." };
    refreshFinance();
    return { ok: `Ledger ${i.code.toUpperCase()} — ${i.name} updated.` };
  } catch (e) {
    if (e instanceof Error && /accounts_college_id_code_key|duplicate key/i.test(e.message)) {
      return { error: "Another ledger already uses that code." };
    }
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function deleteAccountAction(accountId: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const okId = z.string().uuid().parse(accountId);
    const [used] = await campusQueryParams<{ n: string }>(
      "select count(*)::text n from fin.voucher_entries where college_id=$1 and account_id=$2",
      [collegeId, okId]
    );
    if (Number(used?.n ?? 0) > 0) {
      return { error: `Cannot delete: ${used.n} voucher ${Number(used.n) === 1 ? "entry uses" : "entries use"} this ledger. Edit its name instead.` };
    }
    const res = await campusQueryParams<{ id: string }>(
      "delete from fin.accounts where id=$1 and college_id=$2 returning id",
      [okId, collegeId]
    );
    if (res.length === 0) return { error: "Ledger account not found." };
    refreshFinance();
    return { ok: "Ledger deleted." };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Double-Entry Voucher Creation (Debit ALWAYS equals Credit)
export async function createVoucherAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      voucherType: z.string().trim().min(2, "Choose voucher type").max(40),
      voucherDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter valid date"),
      debitAccountId: z.string().uuid("Choose Debit (Dr) ledger"),
      creditAccountId: z.string().uuid("Choose Credit (Cr) ledger"),
      amount: z.coerce.number().positive("Amount must be greater than 0"),
      reference: z.string().trim().max(80).optional(),
      narration: z.string().trim().min(3, "Enter a short narration").max(400),
    }).parse(raw(f));

    if (i.debitAccountId === i.creditAccountId) {
      return { error: "Debit (Dr) and Credit (Cr) ledgers must be different." };
    }

    const [vt] = await campusQueryParams<{ prefix: string }>(
      "select prefix from fin.voucher_types where college_id=$1 and code=$2 limit 1",
      [collegeId, i.voucherType]
    );
    const amt = round2(i.amount);
    const voucherNo = vNo(vt?.prefix ?? TYPE_PREFIX[i.voucherType] ?? "VCH");

    await campusTx(async (tx) => {
      const ok = await tx.query(
        "select id from fin.accounts where college_id=$1 and id in ($2,$3)",
        [collegeId, i.debitAccountId, i.creditAccountId]
      );
      if ((ok.rowCount ?? 0) < 2) throw new FormError("One or both ledger accounts were not found.");

      const v = (
        await tx.query<{ id: string }>(
          `insert into fin.vouchers (college_id, voucher_no, voucher_type, voucher_date, reference, narration, source_type, total_amount, created_by)
           values ($1,$2,$3,$4,$5,$6,'manual',$7,$8) returning id`,
          [collegeId, voucherNo, i.voucherType, i.voucherDate, opt(i.reference), i.narration, amt, actorId]
        )
      ).rows[0];

      await tx.query(
        `insert into fin.voucher_entries (college_id, voucher_id, account_id, debit, credit, line_note)
         values ($1,$2,$3,$4,0,$6), ($1,$2,$5,0,$4,$6)`,
        [collegeId, v.id, i.debitAccountId, amt, i.creditAccountId, i.narration]
      );
    });

    refreshFinance();
    return { ok: `Balanced voucher ${voucherNo} posted (Dr ₹${amt.toLocaleString("en-IN")} = Cr ₹${amt.toLocaleString("en-IN")}).` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function deleteVoucherAction(voucherId: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams("delete from fin.vouchers where id=$1 and college_id=$2", [
      z.string().uuid().parse(voucherId),
      collegeId,
    ]);
    refreshFinance();
    return { ok: "Voucher deleted." };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Idempotent ERP -> Tally Sync
export async function syncErpToTallyAction(): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    await ensureDefaultAccounts(collegeId);

    const posted = await campusTx(async (tx) => {
      const accRows = (
        await tx.query<{ id: string; code: string }>(
          "select id, code from fin.accounts where college_id=$1",
          [collegeId]
        )
      ).rows;
      const byCode = new Map(accRows.map((a) => [a.code, a.id]));
      const bankId = byCode.get("1020")!;
      const cashId = byCode.get("1010")!;

      const feeIncomeCode = (ft: string) =>
        ft === "hostel" ? "4020" : ft === "mess" ? "4030" : ft === "transport" ? "4040" : ft === "tuition" ? "4010" : "4090";
      const expCode = (cat: string) =>
        cat === "salary" ? "5010" : cat === "equipment" ? "5020" : cat === "utilities" || cat === "maintenance" || cat === "renovation" ? "5030" : cat === "supplies" ? "5040" : cat === "events" || cat === "travel" ? "5050" : "5090";

      let count = 0;

      // 1. Sync student fee payments grouped by month + fee type + method (keeps Daybook super clean & fast)
      const feeGroups = (
        await tx.query<{
          ym: string;
          fee_type: string;
          method: string;
          amt: string;
          last_day: string;
          cnt: string;
        }>(
          `select to_char(p.paid_at, 'YYYY-MM') ym,
                  coalesce(l.fee_type, 'other') fee_type,
                  coalesce(p.method, 'bank') method,
                  sum(p.amount)::numeric(14,2)::text amt,
                  max(p.paid_at::date)::text last_day,
                  count(*)::text cnt
             from fin.payments p
             left join fin.fee_ledger l on l.id=p.ledger_id
            where p.college_id=$1 and p.amount > 0 and coalesce(p.reference, '') not like 'RCT-%'
            group by 1,2,3
            order by 1,2,3`,
          [collegeId]
        )
      ).rows;

      for (const g of feeGroups) {
        const srcId = `${g.ym}:${g.fee_type}:${g.method}`;
        const exists = await tx.query(
          "select 1 from fin.vouchers where college_id=$1 and source_type='erp_fees' and source_id=$2",
          [collegeId, srcId]
        );
        if (exists.rowCount) continue;
        const amt = round2(Number(g.amt));
        if (amt <= 0) continue;
        const drId = g.method === "cash" ? cashId : bankId;
        const crId = byCode.get(feeIncomeCode(g.fee_type)) ?? byCode.get("4090")!;
        const vno = `RCT-F-${g.ym.replace("-", "")}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
        const narr = `${g.cnt} student ${g.fee_type} fee receipts (${g.ym}, ${g.method})`;
        const v = (
          await tx.query<{ id: string }>(
            `insert into fin.vouchers (college_id, voucher_no, voucher_type, voucher_date, reference, narration, source_type, source_id, total_amount, created_by)
             values ($1,$2,'receipt',$3,$4,$5,'erp_fees',$6,$7,$8) returning id`,
            [collegeId, vno, g.last_day, srcId, narr, srcId, amt, actorId]
          )
        ).rows[0];
        await tx.query(
          `insert into fin.voucher_entries (college_id, voucher_id, account_id, debit, credit, line_note)
           values ($1,$2,$3,$4,0,$6), ($1,$2,$5,0,$4,$6)`,
          [collegeId, v.id, drId, amt, crId, narr]
        );
        count++;
      }

      // 2. Sync paid expenses (including booked payroll expenses!)
      const paidExpenses = (
        await tx.query<{
          id: string;
          expense_no: string;
          title: string;
          category: string;
          paid_amount: string;
          paid_on: string | null;
          payment_method: string | null;
        }>(
          `select id, expense_no, title, category, paid_amount::text, paid_on::text, payment_method
             from fin.expenses
            where college_id=$1 and status='paid' and paid_amount > 0`,
          [collegeId]
        )
      ).rows;

      for (const e of paidExpenses) {
        const exists = await tx.query(
          "select 1 from fin.vouchers where college_id=$1 and source_type='erp_expense' and source_id=$2",
          [collegeId, e.id]
        );
        if (exists.rowCount) continue;
        const amt = round2(Number(e.paid_amount));
        if (amt <= 0) continue;
        const drId = byCode.get(expCode(e.category)) ?? byCode.get("5090")!;
        const crId = e.payment_method === "cash" ? cashId : bankId;
        const vno = `PMT-${e.expense_no}`;
        const v = (
          await tx.query<{ id: string }>(
            `insert into fin.vouchers (college_id, voucher_no, voucher_type, voucher_date, reference, narration, source_type, source_id, total_amount, created_by)
             values ($1,$2,'payment',coalesce($3::date,current_date),$4,$5,'erp_expense',$6,$7,$8) returning id`,
            [collegeId, vno, e.paid_on, e.expense_no, e.title, e.id, amt, actorId]
          )
        ).rows[0];
        await tx.query(
          `insert into fin.voucher_entries (college_id, voucher_id, account_id, debit, credit, line_note)
           values ($1,$2,$3,$4,0,$6), ($1,$2,$5,0,$4,$6)`,
          [collegeId, v.id, drId, amt, crId, e.title]
        );
        count++;
      }

      return count;
    });

    refreshFinance();
    return {
      ok: posted > 0
        ? `Posted ${posted} balanced voucher${posted === 1 ? "" : "s"} from fee receipts and paid expenses to the daybook.`
        : "The daybook already has every fee receipt and paid expense.",
    };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Interactive Budgets CRUD
export async function saveBudgetAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose month as YYYY-MM"),
      departmentId: z.string().uuid().or(z.literal("")).optional(),
      category: z.string().trim().max(60).optional(),
      amount: z.coerce.number().positive("Enter budget amount greater than 0"),
      note: z.string().trim().max(240).optional(),
    }).parse(raw(f));

    await campusQueryParams(
      `insert into fin.budgets (college_id, period, department_id, category, amount, note, updated_by, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,now())`,
      [collegeId, i.period, opt(i.departmentId), opt(i.category), round2(i.amount), opt(i.note), actorId]
    );
    refreshFinance();
    return { ok: `Budget of ₹${round2(i.amount).toLocaleString("en-IN")} set for ${i.period}.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function deleteBudgetAction(budgetId: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams("delete from fin.budgets where id=$1 and college_id=$2", [
      z.string().uuid().parse(budgetId),
      collegeId,
    ]);
    refreshFinance();
    return { ok: "Budget removed." };
  } catch (e) {
    return fail(e);
  }
}
