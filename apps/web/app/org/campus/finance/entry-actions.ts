"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { checkVoucher } from "@/lib/campus/finance/voucher";
import { allocate, incomeCode, type Due } from "@/lib/campus/finance/receipt";

type Tx = { query: <T = Record<string, unknown>>(sql: string, p?: unknown[]) => Promise<{ rows: T[]; rowCount?: number | null }> };
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");
const refresh = () => { revalidatePath("/org/campus/finance", "layout"); revalidatePath("/org/campus"); };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Next number for a voucher type, such as RCT-26-0042. Counted inside the transaction under a lock so two clerks never get the same number. */
async function nextNo(tx: Tx, collegeId: string, prefix: string, date: string): Promise<string> {
  const yy = date.slice(2, 4);
  await tx.query("select pg_advisory_xact_lock(hashtext($1))", [`vno:${collegeId}:${prefix}:${yy}`]);
  const [r] = (await tx.query<{ n: number }>("select coalesce(max(substring(voucher_no from '[0-9]+$')::int), 0) n from fin.vouchers where college_id=$1 and voucher_no like $2", [collegeId, `${prefix}-${yy}-%`])).rows;
  return `${prefix}-${yy}-${String(r.n + 1).padStart(4, "0")}`;
}

/** A voucher with as many lines as it needs, always balanced. */
export async function postVoucherAction(_: FormState, f: FormData): Promise<FormState & { no?: string }> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      type: z.string().trim().min(2).max(40), date: DATE, reference: z.string().trim().max(80).optional(), narration: z.string().trim().min(3, "Add a short narration").max(400),
      lines: z.string().transform((s, ctx) => { try { return JSON.parse(s) as unknown; } catch { ctx.addIssue({ code: "custom", message: "The voucher lines could not be read." }); return z.NEVER; } }),
    }).parse(Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""])));
    const lines = z.array(z.object({ accountId: z.string().uuid("Choose a ledger on every line"), debit: z.coerce.number(), credit: z.coerce.number(), note: z.string().max(200).optional() })).parse(i.lines);
    const checked = checkVoucher(lines);
    if (!checked.ok) throw new FormError(checked.error);
    const no = await campusTx(async (raw) => {
      const tx = raw as unknown as Tx;
      const ids = [...new Set(checked.lines.map((l) => l.accountId))];
      const known = (await tx.query("select id from fin.accounts where college_id=$1 and id = any($2::uuid[])", [collegeId, ids])).rows.length;
      if (known !== ids.length) throw new FormError("One of the ledgers does not exist in this college.");
      const [vt] = (await tx.query<{ prefix: string }>("select prefix from fin.voucher_types where college_id=$1 and code=$2", [collegeId, i.type])).rows;
      if (!vt) throw new FormError("Unknown voucher type.");
      const no = await nextNo(tx, collegeId, vt.prefix, i.date);
      const [v] = (await tx.query<{ id: string }>("insert into fin.vouchers(college_id, voucher_no, voucher_type, voucher_date, reference, narration, source_type, total_amount, created_by) values ($1,$2,$3,$4,$5,$6,'manual',$7,$8) returning id", [collegeId, no, i.type, i.date, i.reference || null, i.narration, checked.total, actorId])).rows;
      for (const l of checked.lines) await tx.query("insert into fin.voucher_entries(college_id, voucher_id, account_id, debit, credit, line_note) values ($1,$2,$3,$4,$5,$6)", [collegeId, v.id, l.accountId, l.debit, l.credit, l.note ?? null]);
      return no;
    });
    refresh();
    return { ok: `Voucher ${no} posted. Debit equals credit at ₹${checked.total.toLocaleString("en-IN")}.`, no };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

/**
 * A fee receipt from a student: clears their dues oldest first, records the payments, gives a receipt number
 * and posts the matching voucher (money in, fee income by type) in one step.
 */
export async function postFeeReceiptAction(_: FormState, f: FormData): Promise<FormState & { no?: string }> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      studentId: z.string().uuid("Choose a student"), amount: z.coerce.number().positive("Enter the amount received"), method: z.enum(["cash", "upi", "card", "netbanking", "cheque"]), date: DATE, reference: z.string().trim().max(60).optional(), only: z.string().optional(),
    }).parse(Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""])));
    if (i.date > today()) throw new FormError("A receipt cannot be dated in the future.");
    const only = i.only ? z.array(z.string().uuid()).parse(JSON.parse(i.only)) : undefined;
    const out = await campusTx(async (raw) => {
      const tx = raw as unknown as Tx;
      const [st] = (await tx.query<{ name: string; roll: string | null }>("select full_name name, coalesce(roll_no, admission_no) roll from sis.students where id=$1 and college_id=$2", [i.studentId, collegeId])).rows;
      if (!st) throw new FormError("Student not found.");
      const rows = (await tx.query<{ id: string; fee_type: string; description: string; due_on: Date | null; amount_due: string; amount_paid: string }>("select id, fee_type, description, due_on, amount_due, amount_paid from fin.fee_ledger where college_id=$1 and student_id=$2 and status in ('due','partial') for update", [collegeId, i.studentId])).rows;
      const dues: Due[] = rows.map((r) => ({ ledgerId: r.id, feeType: r.fee_type, description: r.description, dueOn: r.due_on ? r.due_on.toISOString().slice(0, 10) : null, due: Number(r.amount_due), paid: Number(r.amount_paid) }));
      const { allocations, left } = allocate(dues, i.amount, only);
      if (allocations.length === 0) throw new FormError("This student has nothing outstanding to pay.");
      if (left > 0.005) throw new FormError(`That is ₹${left.toLocaleString("en-IN")} more than is outstanding. Reduce the amount, or select more dues.`);
      const acc = new Map((await tx.query<{ id: string; code: string }>("select id, code from fin.accounts where college_id=$1", [collegeId])).rows.map((a) => [a.code, a.id]));
      const money = acc.get(i.method === "cash" ? "1010" : "1020");
      if (!money) throw new FormError("The cash and bank ledgers are missing. Open Chart of accounts once to create them.");
      const [vt] = (await tx.query<{ prefix: string }>("select prefix from fin.voucher_types where college_id=$1 and code='receipt'", [collegeId])).rows;
      const no = await nextNo(tx, collegeId, vt?.prefix ?? "RCT", i.date);
      const byType = new Map<string, number>();
      for (const a of allocations) {
        await tx.query("update fin.fee_ledger set amount_paid=$2, status=$3, paid_on=$4, receipt_no=$5 where id=$1", [a.ledgerId, a.newPaid, a.status, i.date, no]);
        await tx.query("insert into fin.payments(college_id, student_id, ledger_id, amount, method, reference, status, paid_at) values ($1,$2,$3,$4,$5,$6,'settled',$7)", [collegeId, i.studentId, a.ledgerId, a.apply, i.method, i.reference ? `${no} / ${i.reference}` : no, i.date]);
        byType.set(a.feeType, Math.round(((byType.get(a.feeType) ?? 0) + a.apply) * 100) / 100);
      }
      const narration = `Fee received from ${st.name} (${st.roll ?? "no roll"}): ${[...byType].map(([t, v]) => `${t} ₹${v.toLocaleString("en-IN")}`).join(", ")}`;
      const [v] = (await tx.query<{ id: string }>("insert into fin.vouchers(college_id, voucher_no, voucher_type, voucher_date, reference, narration, source_type, source_id, total_amount, created_by) values ($1,$2,'receipt',$3,$4,$5,'fee_receipt',$2,$6,$7) returning id", [collegeId, no, i.date, i.reference || null, narration, i.amount, actorId])).rows;
      await tx.query("insert into fin.voucher_entries(college_id, voucher_id, account_id, debit, credit, line_note) values ($1,$2,$3,$4,0,$5)", [collegeId, v.id, money, i.amount, narration]);
      for (const [t, amt] of byType) {
        const income = acc.get(incomeCode(t)) ?? acc.get("4090");
        if (!income) throw new FormError("The fee income ledgers are missing. Open Chart of accounts once to create them.");
        await tx.query("insert into fin.voucher_entries(college_id, voucher_id, account_id, debit, credit, line_note) values ($1,$2,$3,0,$4,$5)", [collegeId, v.id, income, amt, `${t} fee`]);
      }
      return { no, name: st.name };
    });
    refresh(); revalidatePath(`/org/campus/students/${i.studentId}`);
    return { ok: `Receipt ${out.no} issued to ${out.name} for ₹${i.amount.toLocaleString("en-IN")}. The fee ledger and the books are both updated.`, no: out.no };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}
