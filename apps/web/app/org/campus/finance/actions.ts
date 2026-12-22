"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseExtras } from "@/lib/campus/finance/pay";
import { campusMoney as campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { storeUpload } from "@/lib/campus/files";

const raw = (f: FormData) => Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const nul = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
const uuid = z.string().uuid();
const money = z.coerce.number().positive("Enter an amount above zero").max(100_000_000).transform((n) => Math.round(n * 100) / 100);
const optMoney = money.optional().or(z.literal("").transform(() => undefined));
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");
const optDay = day.optional().or(z.literal("").transform(() => undefined));
const zerr = (e: unknown): FormState | null => (e instanceof z.ZodError ? { error: e.issues[0].message } : null);
const refresh = () => revalidatePath("/org/campus/finance", "layout");
const CATEGORIES = ["salary", "equipment", "renovation", "maintenance", "utilities", "supplies", "events", "travel", "other"] as const;
const METHODS = ["bank_transfer", "upi", "cheque", "cash"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const round2 = (n: number) => Math.round(n * 100) / 100;

type Q = { query: <T = Record<string, unknown>>(sql: string, p?: unknown[]) => Promise<{ rows: T[]; rowCount: number | null }> };
const event = (tx: Q, college: string, expense: string, actor: string, action: string, note?: string | null) =>
  tx.query("insert into fin.expense_events (college_id, expense_id, actor, action, note) values ($1,$2,$3,$4,$5)", [college, expense, actor, action, note ?? null]);
async function nextNo(tx: Q, college: string): Promise<string> {
  const year = new Date().getFullYear();
  const r = await tx.query<{ last_no: number }>("insert into fin.expense_counters(college_id, year, last_no) values ($1,$2,1) on conflict (college_id, year) do update set last_no = fin.expense_counters.last_no + 1 returning last_no", [college, year]);
  return `EX${String(year).slice(2)}-${String(r.rows[0].last_no).padStart(4, "0")}`;
}

// ---------------------------------------------------------------- expenses
export async function createExpenseAction(_p: FormState, form: FormData): Promise<FormState> {
  let id: string;
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      requesterId: uuid.catch(undefined as never), title: z.string().trim().min(3, "Give the expense a title").max(160), category: z.enum(CATEGORIES),
      departmentId: uuid.optional().or(z.literal("")), vendorId: uuid.optional().or(z.literal("")), description: z.string().trim().max(2000).optional(), neededBy: optDay, estimatedAmount: money,
    }).refine((v) => v.requesterId, { message: "Choose who needs this", path: ["requesterId"] }).parse(raw(form));
    id = await campusTx(async (tx) => {
      const who = (await tx.query<{ full_name: string }>("select u.full_name from hr.staff h join platform.users u on u.id=h.user_id where h.college_id=$1 and u.id=$2", [collegeId, i.requesterId])).rows[0];
      if (!who) throw new FormError("The person who needs this must be a staff member");
      let vendorName: string | null = null;
      if (i.vendorId) { const v = (await tx.query<{ name: string }>("select name from fin.vendors where id=$1 and college_id=$2 and active", [i.vendorId, collegeId])).rows[0]; if (!v) throw new FormError("That vendor is not in the directory"); vendorName = v.name; }
      const r = await tx.query<{ id: string }>(
        `insert into fin.expenses (college_id, expense_no, title, category, department_id, vendor, vendor_id, description, needed_by, estimated_amount, requested_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
        [collegeId, await nextNo(tx, collegeId), i.title, i.category, nul(i.departmentId), vendorName, nul(i.vendorId), nul(i.description), i.neededBy ?? null, i.estimatedAmount, i.requesterId]);
      await event(tx, collegeId, r.rows[0].id, actorId, "created", actorId === i.requesterId ? null : `Raised for ${who.full_name}`);
      // a first quotation can be uploaded with the request itself
      const first = form.get("file");
      if (first instanceof File && first.size > 0) {
        const q = z.object({ qVendorId: uuid.optional().or(z.literal("")), qVendorName: z.string().trim().max(160).optional(), qAmount: money, qValidUntil: optDay }).parse(raw(form));
        let vname = nul(q.qVendorName);
        if (q.qVendorId) { const v = (await tx.query<{ name: string }>("select name from fin.vendors where id=$1 and college_id=$2", [q.qVendorId, collegeId])).rows[0]; if (!v) throw new FormError("That vendor is not in the directory"); vname = v.name; }
        if (!vname) throw new FormError("Choose or type the vendor for the quotation you uploaded");
        const f = await storeUpload(first, collegeId, `expense/${r.rows[0].id}`);
        await tx.query(`insert into fin.expense_files (college_id, expense_id, kind, vendor_id, vendor_name, amount, valid_until, original_name, mime, size_bytes, sha256, storage_key, uploaded_by) values ($1,$2,'quotation',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [collegeId, r.rows[0].id, nul(q.qVendorId), vname, q.qAmount, q.qValidUntil ?? null, f.name, f.mime, f.size, f.sha256, f.key, actorId]);
        await event(tx, collegeId, r.rows[0].id, actorId, "file_added", `quotation: ${f.name} (${vname})`);
      }
      return r.rows[0].id;
    });
  } catch (e) { return zerr(e) ?? fail(e); }
  refresh();
  redirect(`/org/campus/finance/expenses/${id}`);
}

export async function addFileAction(expenseId: string, kind: "quotation" | "bill" | "payment_proof", _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({ vendorId: uuid.optional().or(z.literal("")), vendorName: z.string().trim().max(160).optional(), amount: kind === "quotation" ? money : optMoney, validUntil: optDay, note: z.string().trim().max(300).optional() }).parse(raw(form));
    if (kind === "quotation" && !i.vendorId && !nul(i.vendorName)) return { error: "Choose the vendor, or type the vendor's name" };
    await campusTx(async (tx) => {
      const e = (await tx.query<{ status: string }>("select status from fin.expenses where id=$1 and college_id=$2 for update", [expenseId, collegeId])).rows[0];
      if (!e) throw new FormError("Expense not found");
      if (["rejected", "cancelled"].includes(e.status)) throw new FormError("Files cannot be added to a rejected or cancelled expense");
      if (kind === "payment_proof" && !["approved", "paid"].includes(e.status)) throw new FormError("Payment proof is added when the expense is approved or paid");
      let vendorName = nul(i.vendorName);
      if (i.vendorId) { const v = (await tx.query<{ name: string }>("select name from fin.vendors where id=$1 and college_id=$2", [i.vendorId, collegeId])).rows[0]; if (!v) throw new FormError("That vendor is not in the directory"); vendorName = v.name; }
      const f = await storeUpload(form.get("file"), collegeId, `expense/${expenseId}`);
      await tx.query(
        `insert into fin.expense_files (college_id, expense_id, kind, vendor_id, vendor_name, amount, valid_until, note, original_name, mime, size_bytes, sha256, storage_key, uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [collegeId, expenseId, kind, nul(i.vendorId), vendorName, i.amount ?? null, i.validUntil ?? null, nul(i.note), f.name, f.mime, f.size, f.sha256, f.key, actorId]);
      await event(tx, collegeId, expenseId, actorId, "file_added", `${kind.replace("_", " ")}: ${f.name}${vendorName ? ` (${vendorName})` : ""}`);
    });
    refresh();
    return { ok: kind === "quotation" ? "Quotation added." : kind === "bill" ? "Bill added." : "Payment proof added." };
  } catch (e) { return zerr(e) ?? fail(e); }
}

export async function selectQuoteAction(expenseId: string, fileId: string): Promise<void> {
  const { collegeId, actorId } = await campusAdmin();
  await campusTx(async (tx) => {
    const q = (await tx.query<{ vendor_name: string | null; amount: string }>("select f.vendor_name, f.amount::text from fin.expense_files f join fin.expenses e on e.id=f.expense_id where f.id=$1 and f.expense_id=$2 and f.college_id=$3 and f.kind='quotation' and e.status in ('draft','submitted')", [fileId, expenseId, collegeId])).rows[0];
    if (!q) throw new FormError("That quotation cannot be selected now");
    await tx.query("update fin.expense_files set is_selected=false where expense_id=$1", [expenseId]);
    await tx.query("update fin.expense_files set is_selected=true where id=$1", [fileId]);
    await event(tx, collegeId, expenseId, actorId, "edited", `Preferred quotation: ${q.vendor_name ?? "vendor"}, ₹${Number(q.amount).toLocaleString("en-IN")}`);
  });
  refresh();
}

export async function moveExpenseAction(expenseId: string, action: "submit" | "approve" | "reject" | "return" | "pay" | "cancel", _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({ note: z.string().trim().max(300).optional(), approvedAmount: optMoney, method: z.enum(METHODS).optional(), reference: z.string().trim().max(80).optional(), paidOn: optDay, paidAmount: optMoney }).parse(raw(form));
    const msg = await campusTx(async (tx) => {
      const e = (await tx.query<{ status: string; requested_by: string; estimated: string; approved: string | null; title: string }>("select status, requested_by, estimated_amount::text estimated, approved_amount::text approved, title from fin.expenses where id=$1 and college_id=$2 for update", [expenseId, collegeId])).rows[0];
      if (!e) throw new FormError("Expense not found");
      const FROM: Record<string, string[]> = { submit: ["draft"], approve: ["submitted"], reject: ["submitted"], return: ["submitted"], pay: ["approved"], cancel: ["draft", "submitted"] };
      if (!FROM[action].includes(e.status)) throw new FormError(`An expense that is ${e.status.replace("_", " ")} cannot do that`);
      if (["approve", "pay"].includes(action) && e.requested_by === actorId) throw new FormError("You cannot approve or pay an expense raised in your own name. Raise it for the person who needs it.");
      if (["reject", "return"].includes(action) && !nul(i.note)) throw new FormError("Say why");
      if (action === "submit") {
        const n = Number((await tx.query<{ n: string }>("select count(*) n from fin.expense_files where expense_id=$1 and kind in ('quotation','bill')", [expenseId])).rows[0].n);
        if (n === 0) throw new FormError("Attach a quotation or a bill before sending it for approval");
        await tx.query("update fin.expenses set status='submitted', updated_at=now() where id=$1", [expenseId]);
        await event(tx, collegeId, expenseId, actorId, "submitted", i.note);
        return "Sent for management approval.";
      }
      if (action === "approve") {
        const sel = (await tx.query<{ vendor_id: string | null; vendor_name: string | null; amount: string }>("select vendor_id, vendor_name, amount::text from fin.expense_files where expense_id=$1 and is_selected", [expenseId])).rows[0];
        const amount = i.approvedAmount ?? (sel ? Number(sel.amount) : Number(e.estimated));
        await tx.query("update fin.expenses set status='approved', approved_amount=$2, vendor_id=coalesce($3, vendor_id), vendor=coalesce($4, vendor), decided_by=$5, decided_at=now(), decision_note=$6, updated_at=now() where id=$1",
          [expenseId, amount, sel?.vendor_id ?? null, sel?.vendor_name ?? null, actorId, nul(i.note)]);
        await event(tx, collegeId, expenseId, actorId, "approved", `₹${amount.toLocaleString("en-IN")}${nul(i.note) ? `. ${i.note}` : ""}`);
        return "Approved. It is now with Finance to release the payment.";
      }
      if (action === "reject" || action === "return") {
        await tx.query("update fin.expenses set status=$2, decided_by=$3, decided_at=now(), decision_note=$4, updated_at=now() where id=$1", [expenseId, action === "reject" ? "rejected" : "draft", actorId, i.note]);
        await event(tx, collegeId, expenseId, actorId, action === "reject" ? "rejected" : "returned", i.note);
        return action === "reject" ? "Rejected." : "Returned to the requester for changes.";
      }
      if (action === "pay") {
        if (!i.method) throw new FormError("Choose how it was paid");
        if (i.method !== "cash" && !nul(i.reference)) throw new FormError("Enter the transaction or cheque number");
        const amount = i.paidAmount ?? Number(e.approved ?? e.estimated);
        await tx.query("update fin.expenses set status='paid', paid_by=$2, paid_on=coalesce($3::date, current_date), paid_amount=$4, payment_method=$5, payment_ref=$6, updated_at=now() where id=$1", [expenseId, actorId, i.paidOn ?? null, amount, i.method, nul(i.reference)]);
        await event(tx, collegeId, expenseId, actorId, "paid", `₹${amount.toLocaleString("en-IN")} by ${i.method.replace("_", " ")}${nul(i.reference) ? `, ref ${i.reference}` : ""}`);
        return "Payment recorded.";
      }
      await tx.query("update fin.expenses set status='cancelled', updated_at=now() where id=$1", [expenseId]);
      await event(tx, collegeId, expenseId, actorId, "cancelled", i.note);
      return "Cancelled.";
    });
    refresh();
    return { ok: msg };
  } catch (e) { return zerr(e) ?? fail(e); }
}

// ---------------------------------------------------------------- vendors
export async function createVendorAction(_p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      name: z.string().trim().min(2, "Enter the vendor's name").max(160), contactPerson: z.string().trim().max(120).optional(), phone: z.string().trim().max(20).optional(),
      email: z.string().trim().max(160).email("Enter a valid email address").optional().or(z.literal("")), address: z.string().trim().max(400).optional(), notes: z.string().trim().max(400).optional(),
      gstin: z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "GSTIN must be 15 characters, like 37ABCDE1234F1Z5").optional().or(z.literal("")),
    }).parse(raw(form));
    await campusTx((tx) => tx.query("insert into fin.vendors (college_id, name, contact_person, phone, email, gstin, address, notes) values ($1,$2,$3,$4,$5,$6,$7,$8)", [collegeId, i.name, nul(i.contactPerson), nul(i.phone), nul(i.email), nul(i.gstin), nul(i.address), nul(i.notes)]));
  } catch (e) {
    if (e instanceof Error && /vendors_name_per_college/.test(e.message)) return { error: "A vendor with that name already exists" };
    return zerr(e) ?? fail(e);
  }
  refresh();
  redirect("/org/campus/finance?v=vendors");
}

export async function toggleVendorAction(vendorId: string, active: boolean): Promise<void> {
  const { collegeId } = await campusAdmin();
  await campusTx((tx) => tx.query("update fin.vendors set active=$3 where id=$1 and college_id=$2", [vendorId, collegeId, active]));
  refresh();
}

// ---------------------------------------------------------------- salaries
export async function saveStructureAction(staffId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const amt = z.coerce.number().min(0).max(100_000_000).transform(round2).default(0);
    const i = z.object({ basic: amt, hra: amt, otherAllowance: amt, pf: amt, esi: amt, professionalTax: amt, tds: amt, otherDeduction: amt }).parse(raw(form));
    if (i.basic <= 0) return { error: "Enter the basic pay" };
    let rawExtras: unknown = []; try { rawExtras = JSON.parse(String(form.get("extras") ?? "[]")); } catch { return { error: "The extra pay fields could not be read." }; }
    const ex = parseExtras(rawExtras); if (!ex.ok) return { error: ex.error };
    await campusTx(async (tx) => {
      if (!(await tx.query("select 1 from hr.staff where id=$1 and college_id=$2", [staffId, collegeId])).rowCount) throw new FormError("Staff member not found");
      await tx.query(`insert into fin.salary_structures (staff_id, college_id, basic, hra, other_allowance, pf, esi, professional_tax, tds, other_deduction, updated_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        on conflict (staff_id) do update set basic=excluded.basic, hra=excluded.hra, other_allowance=excluded.other_allowance, pf=excluded.pf, esi=excluded.esi, professional_tax=excluded.professional_tax, tds=excluded.tds, other_deduction=excluded.other_deduction, updated_by=excluded.updated_by, updated_at=now()`,
        [staffId, collegeId, i.basic, i.hra, i.otherAllowance, i.pf, i.esi, i.professionalTax, i.tds, i.otherDeduction, actorId]);
      await tx.query("delete from fin.salary_extras where college_id=$1 and staff_id=$2", [collegeId, staffId]);
      for (const [n, e] of ex.extras.entries()) await tx.query("insert into fin.salary_extras(college_id, staff_id, name, kind, amount, position) values ($1,$2,$3,$4,$5,$6)", [collegeId, staffId, e.name, e.kind, e.amount, n]);
    });
    refresh();
    return { ok: "Salary saved. It applies from the next payroll run." };
  } catch (e) { return zerr(e) ?? fail(e); }
}

export async function createRunAction(_p: FormState, form: FormData): Promise<FormState> {
  let id: string;
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month") }).parse(raw(form));
    id = await campusTx(async (tx) => {
      if ((await tx.query("select 1 from fin.payroll_runs where college_id=$1 and month=$2", [collegeId, i.month])).rowCount) throw new FormError(`Payroll for ${i.month} already exists`);
      const end = new Date(Date.UTC(Number(i.month.slice(0, 4)), Number(i.month.slice(5, 7)), 0)).toISOString().slice(0, 10);
      const run = (await tx.query<{ id: string }>("insert into fin.payroll_runs (college_id, month, created_by) values ($1,$2,$3) returning id", [collegeId, i.month, actorId])).rows[0].id;
      const ins = await tx.query(
        `insert into fin.payslips (college_id, run_id, staff_id, basic, hra, other_allowance, pf, esi, professional_tax, tds, other_deduction, lop_days)
         select $1, $2, s.id, x.basic, x.hra, x.other_allowance, x.pf, x.esi, x.professional_tax, x.tds, x.other_deduction,
                least(31, coalesce((select count(*) filter (where a.status='absent') + 0.5 * count(*) filter (where a.status='half_day') from hr.staff_attendance a where a.staff_id=s.id and a.day >= ($3 || '-01')::date and a.day <= $4::date), 0))
           from hr.staff s join fin.salary_structures x on x.staff_id=s.id where s.college_id=$1 and s.status<>'resigned' and (s.joined_on is null or s.joined_on <= $4::date) returning id`, [collegeId, run, i.month, end]);
      if (!ins.rowCount) throw new FormError("Set salaries for your staff first, then create the payroll");
      await tx.query("insert into fin.payslip_extras(payslip_id, name, kind, amount, position) select p.id, e.name, e.kind, e.amount, e.position from fin.payslips p join fin.salary_extras e on e.staff_id=p.staff_id and e.college_id=p.college_id where p.run_id=$1", [run]);
      await tx.query("insert into fin.payroll_events (college_id, run_id, actor, action, note) values ($1,$2,$3,'created',$4)", [collegeId, run, actorId, `${ins.rowCount} payslips`]);
      return run;
    });
  } catch (e) { return zerr(e) ?? fail(e); }
  refresh();
  redirect(`/org/campus/finance/payroll/${id}`);
}

export async function moveRunAction(runId: string, action: "send" | "approve" | "return" | "pay", _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({ note: z.string().trim().max(300).optional(), method: z.enum(METHODS).optional(), reference: z.string().trim().max(80).optional(), paidOn: optDay }).parse(raw(form));
    const msg = await campusTx(async (tx) => {
      const r = (await tx.query<{ status: string; month: string; created_by: string; approved_by: string | null }>("select status, month, created_by, approved_by from fin.payroll_runs where id=$1 and college_id=$2 for update", [runId, collegeId])).rows[0];
      if (!r) throw new FormError("Payroll not found");
      const FROM: Record<string, string[]> = { send: ["draft"], approve: ["in_review"], return: ["in_review", "approved"], pay: ["approved"] };
      if (!FROM[action].includes(r.status)) throw new FormError(`A payroll that is ${r.status.replace("_", " ")} cannot do that`);
      if (action === "return" && !nul(i.note)) throw new FormError("Say what needs to change");
      const log = (a: string, note?: string | null) => tx.query("insert into fin.payroll_events (college_id, run_id, actor, action, note) values ($1,$2,$3,$4,$5)", [collegeId, runId, actorId, a, note ?? null]);
      const nets = await tx.query<{ staff_id: string; department_id: string | null; dept: string | null; net: string }>(
        `select p.staff_id, s.department_id, d.name dept, ((p.basic+p.hra+p.other_allowance+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='earning')) - ((p.basic+p.hra+p.other_allowance+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='earning'))/extract(day from (date_trunc('month', ($2||'-01')::date) + interval '1 month - 1 day')) * p.lop_days) - (p.pf+p.esi+p.professional_tax+p.tds+p.other_deduction+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='deduction')))::numeric(12,2)::text net
           from fin.payslips p join hr.staff s on s.id=p.staff_id left join acad.departments d on d.id=s.department_id where p.run_id=$1`, [runId, r.month]);
      if (action === "send") {
        if (nets.rows.some((x) => Number(x.net) < 0)) throw new FormError("Someone's deductions are more than their pay. Fix their salary first.");
        await tx.query("update fin.payroll_runs set status='in_review', updated_at=now() where id=$1", [runId]); await log("sent_for_review", i.note);
        return "Sent for approval.";
      }
      if (action === "approve") {
        await tx.query("update fin.payroll_runs set status='approved', approved_by=$2, updated_at=now() where id=$1", [runId, actorId]);
        await log("approved", r.created_by === actorId ? "Prepared and approved by the same person" : i.note);
        return "Approved. Finance can now release the salaries.";
      }
      if (action === "return") { await tx.query("update fin.payroll_runs set status='draft', updated_at=now() where id=$1", [runId]); await log("returned", i.note); return "Returned for changes."; }
      if (!i.method) throw new FormError("Choose how it was paid");
      if (i.method !== "cash" && !nul(i.reference)) throw new FormError("Enter the transaction or batch number");
      await tx.query("update fin.payroll_runs set status='paid', paid_by=$2, paid_on=coalesce($3::date, current_date), payment_method=$4, payment_ref=$5, updated_at=now() where id=$1", [runId, actorId, i.paidOn ?? null, i.method, nul(i.reference)]);
      // paid salaries are booked as one paid expense per department, so expense totals and reports include them
      const byDept = new Map<string | null, { name: string | null; net: number }>();
      for (const x of nets.rows) { const cur = byDept.get(x.department_id) ?? { name: x.dept, net: 0 }; byDept.set(x.department_id, { name: x.dept, net: round2(cur.net + Number(x.net)) }); }
      const title = `Salaries for ${MONTHS[Number(r.month.slice(5, 7)) - 1]} ${r.month.slice(0, 4)}`;
      for (const [deptId, v] of byDept) {
        if (v.net <= 0) continue;
        const ex = await tx.query<{ id: string }>(
          `insert into fin.expenses (college_id, expense_no, title, category, department_id, vendor, description, estimated_amount, approved_amount, paid_amount, status, requested_by, decided_by, decided_at, paid_by, paid_on, payment_method, payment_ref)
           values ($1,$2,$3,'salary',$4,'Staff payroll','Booked automatically from payroll. Net pay released to staff.',$5,$5,$5,'paid',$6,$7,now(),$8,coalesce($9::date, current_date),$10,$11) returning id`,
          [collegeId, await nextNo(tx, collegeId), v.name ? `${title}, ${v.name}` : title, deptId, v.net, r.created_by, r.approved_by ?? actorId, actorId, i.paidOn ?? null, i.method, nul(i.reference)]);
        await event(tx, collegeId, ex.rows[0].id, actorId, "paid", "Booked from payroll");
      }
      await log("paid", `${i.method.replace("_", " ")}${nul(i.reference) ? `, ref ${i.reference}` : ""}`);
      return "Salaries marked as paid and booked into expenses.";
    });
    refresh();
    return { ok: msg };
  } catch (e) { return zerr(e) ?? fail(e); }
}
