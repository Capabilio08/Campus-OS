"use client";

import { useActionState, useState, useTransition } from "react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import { addFileAction, createExpenseAction, createRunAction, createVendorAction, moveExpenseAction, moveRunAction, saveStructureAction, selectQuoteAction, toggleVendorAction } from "@/app/org/campus/finance/actions";

type Opt = { id: string; name: string };
const CATS = ["equipment", "renovation", "maintenance", "utilities", "supplies", "events", "travel", "other"];
const METHODS: [string, string][] = [["bank_transfer", "Bank transfer"], ["upi", "UPI"], ["cheque", "Cheque"], ["cash", "Cash"]];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function NewExpenseForm({ staff, departments, vendors }: { staff: (Opt & { sub: string })[]; departments: Opt[]; vendors: Opt[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createExpenseAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="What is needed" wide><input name="title" className="o-input" placeholder="30 laptops for the CSE lab" required /></Field>
      <Field label="Who needs it" hint="The expense is raised in their name. You approve it, so it cannot be your own."><select name="requesterId" className="o-input" defaultValue="" required><option value="" disabled>Choose a staff member</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.sub}</option>)}</select></Field>
      <Field label="Department"><select name="departmentId" className="o-input" defaultValue=""><option value="">Not for one department</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
      <Field label="Category"><select name="category" className="o-input" defaultValue="supplies">{CATS.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select></Field>
      <Field label="Estimated cost (₹)"><input name="estimatedAmount" type="number" min={1} step="0.01" className="o-input" required /></Field>
      <Field label="Preferred vendor (optional)" hint="Vendors are chosen by quotation on the next page."><select name="vendorId" className="o-input" defaultValue=""><option value="">Decide from quotations</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
      <Field label="Needed by"><input name="neededBy" type="date" className="o-input" /></Field>
      <Field label="Why it is needed" wide><textarea name="description" rows={3} maxLength={2000} className="o-input" /></Field>
      <fieldset className="rounded-2xl border-2 border-dashed border-[var(--m-soft)] bg-[var(--m-ground)]/60 p-4 sm:col-span-2">
        <legend className="px-2 font-lp-body text-[13.5px] font-extrabold text-app-charcoal">Upload a vendor quotation now (optional)</legend>
        <p className="mb-3 font-lp-body text-[12.5px] text-app-muted">Take a photo or choose the PDF the vendor sent. You can add more quotations on the next page.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vendor"><select name="qVendorId" className="o-input" defaultValue=""><option value="">Not in the directory, type below</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label="Or vendor name"><input name="qVendorName" className="o-input" /></Field>
          <Field label="Quoted amount (₹)"><input name="qAmount" type="number" min={1} step="0.01" className="o-input" /></Field>
          <Field label="Valid until"><input name="qValidUntil" type="date" className="o-input" /></Field>
          <Field label="Quotation file" hint="PDF, JPEG or PNG, up to 5 MB." wide><input name="file" type="file" accept="application/pdf,image/jpeg,image/png" capture="environment" className="o-input" /></Field>
        </div>
      </fieldset>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
      <div><SubmitButton pending={pending}>Create expense</SubmitButton></div>
    </form>
  );
}

export function FileForm({ expenseId, kind, vendors }: { expenseId: string; kind: "quotation" | "bill" | "payment_proof"; vendors: Opt[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addFileAction.bind(null, expenseId, kind), {});
  const [vendorId, setVendorId] = useState("");
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {kind === "quotation" && (<>
        <Field label="Vendor"><select name="vendorId" value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="o-input"><option value="">Not in the directory, type below</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
        {!vendorId && <Field label="Vendor name"><input name="vendorName" className="o-input" /></Field>}
        <Field label="Quoted amount (₹)"><input name="amount" type="number" min={1} step="0.01" className="o-input" required /></Field>
        <Field label="Quotation valid until"><input name="validUntil" type="date" className="o-input" /></Field>
      </>)}
      {kind === "bill" && <Field label="Bill amount (₹)"><input name="amount" type="number" min={1} step="0.01" className="o-input" /></Field>}
      <Field label="File" hint="PDF, JPEG or PNG, up to 5 MB."><input name="file" type="file" accept="application/pdf,image/jpeg,image/png" capture="environment" className="o-input" required /></Field>
      <Field label="Note" wide><input name="note" maxLength={300} className="o-input" /></Field>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
      <div><SubmitButton pending={pending}>{kind === "quotation" ? "Add quotation" : kind === "bill" ? "Add bill" : "Add proof"}</SubmitButton></div>
    </form>
  );
}

export function SelectQuoteButton({ expenseId, fileId }: { expenseId: string; fileId: string }) {
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} onClick={() => start(() => selectQuoteAction(expenseId, fileId))} className="rounded-full border border-[var(--m-rule)] px-3 py-1 font-lp-body text-[12px] font-bold text-app-charcoal hover:border-[var(--m-ink)] disabled:opacity-50">{pending ? "Selecting…" : "Choose this one"}</button>;
}

type Act = "submit" | "approve" | "reject" | "return" | "pay" | "cancel";
function ActionForm({ expenseId, act, label, defaults, tone }: { expenseId: string; act: Act; label: string; defaults: { amount: number }; tone?: "danger" }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(moveExpenseAction.bind(null, expenseId, act), {});
  const needsNote = act === "reject" || act === "return";
  const quick = act === "submit" || act === "cancel";
  return (
    <div className="flex flex-col gap-3">
      {state.ok ? <FormMessage state={state} /> : quick ? (
        <form action={action}><button disabled={pending} className={`rounded-full px-5 py-2.5 font-lp-body text-[13.5px] font-extrabold ${tone === "danger" ? "border border-[#e8b4b8] text-[#b4141f] hover:bg-[#fde8ea]" : "bg-[var(--m-ink)] text-[#fff]"} disabled:opacity-60`}>{pending ? "Working…" : label}</button></form>
      ) : (
        <button type="button" onClick={() => setOpen((o) => !o)} className={`self-start rounded-full px-5 py-2.5 font-lp-body text-[13.5px] font-extrabold ${act === "approve" || act === "pay" ? "bg-[var(--m-accent)] text-[#fff]" : "border border-[var(--m-rule)] text-app-charcoal hover:border-[var(--m-ink)]"}`}>{open ? "Cancel" : label}</button>
      )}
      {!state.ok && state.error && quick && <FormMessage state={state} />}
      {open && !state.ok && !quick && (
        <form action={action} className="cos-panel grid gap-3 p-4 sm:grid-cols-2">
          {act === "approve" && <Field label="Amount approved (₹)" hint="Starts at the chosen quotation."><input name="approvedAmount" type="number" step="0.01" defaultValue={defaults.amount} className="o-input" /></Field>}
          {act === "pay" && (<>
            <Field label="Amount paid (₹)"><input name="paidAmount" type="number" step="0.01" defaultValue={defaults.amount} className="o-input" /></Field>
            <Field label="Paid by"><select name="method" className="o-input" defaultValue="bank_transfer">{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Transaction or cheque number"><input name="reference" className="o-input" /></Field>
            <Field label="Paid on"><input name="paidOn" type="date" className="o-input" /></Field>
          </>)}
          <Field label={needsNote ? "Reason" : "Note (optional)"} wide><input name="note" maxLength={300} className="o-input" required={needsNote} /></Field>
          <div className="sm:col-span-2"><FormMessage state={state} /></div>
          <div><SubmitButton pending={pending}>{label}</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function ExpenseActions({ expenseId, status, amount }: { expenseId: string; status: string; amount: number }) {
  const d = { amount };
  return (
    <div className="flex flex-wrap items-start gap-3">
      {status === "draft" && <><ActionForm expenseId={expenseId} act="submit" label="Send for management approval" defaults={d} /><ActionForm expenseId={expenseId} act="cancel" label="Cancel expense" defaults={d} tone="danger" /></>}
      {status === "submitted" && <><ActionForm expenseId={expenseId} act="approve" label="Approve" defaults={d} /><ActionForm expenseId={expenseId} act="return" label="Return for changes" defaults={d} /><ActionForm expenseId={expenseId} act="reject" label="Reject" defaults={d} tone="danger" /></>}
      {status === "approved" && <ActionForm expenseId={expenseId} act="pay" label="Release payment" defaults={d} />}
    </div>
  );
}

export function VendorForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createVendorAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="Vendor name" wide><input name="name" className="o-input" required /></Field>
      <Field label="Contact person"><input name="contactPerson" className="o-input" /></Field>
      <Field label="Phone"><input name="phone" inputMode="tel" className="o-input" /></Field>
      <Field label="Email"><input name="email" type="email" className="o-input" /></Field>
      <Field label="GSTIN" hint="15 characters, like 37ABCDE1234F1Z5"><input name="gstin" className="o-input" /></Field>
      <Field label="Address" wide><input name="address" className="o-input" /></Field>
      <Field label="Notes" wide><input name="notes" className="o-input" /></Field>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
      <div><SubmitButton pending={pending}>Add vendor</SubmitButton></div>
    </form>
  );
}

export function ToggleVendor({ vendorId, active }: { vendorId: string; active: boolean }) {
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} onClick={() => start(() => toggleVendorAction(vendorId, !active))} className="rounded-full border border-[var(--m-rule)] px-3 py-1 font-lp-body text-[12px] font-bold hover:border-[var(--m-ink)] disabled:opacity-50">{active ? "Make inactive" : "Make active"}</button>;
}

interface PayField { key: string; label: string; kind: "earning" | "deduction"; locked?: boolean }
const STANDARD: PayField[] = [
  { key: "basic", label: "Basic pay", kind: "earning", locked: true }, { key: "hra", label: "House rent allowance", kind: "earning" }, { key: "otherAllowance", label: "Other allowances", kind: "earning" },
  { key: "pf", label: "Provident fund", kind: "deduction" }, { key: "esi", label: "ESI", kind: "deduction" }, { key: "professionalTax", label: "Professional tax", kind: "deduction" }, { key: "tds", label: "TDS", kind: "deduction" }, { key: "otherDeduction", label: "Other deductions", kind: "deduction" },
];
interface Custom { id: number; kind: "earning" | "deduction"; name: string; amount: string }
const money = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** A pay structure the college shapes itself: keep or remove the standard fields, and add any earning or deduction of its own. */
export function StructureForm({ staffId, d, extras }: { staffId: string; d: Record<string, number>; extras: { name: string; kind: "earning" | "deduction"; amount: number }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveStructureAction.bind(null, staffId), {});
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(STANDARD.map((f) => [f.key, d[f.key] ? String(d[f.key]) : ""])));
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(d.basic ? STANDARD.filter((f) => !f.locked && !d[f.key]).map((f) => f.key) : []));
  const [custom, setCustom] = useState<Custom[]>(() => extras.map((e, i) => ({ id: i, kind: e.kind, name: e.name, amount: String(e.amount) })));
  const [next, setNext] = useState(extras.length);
  const total = (kind: "earning" | "deduction") => STANDARD.filter((f) => f.kind === kind && !hidden.has(f.key)).reduce((a, f) => a + (Number(amounts[f.key]) || 0), 0) + custom.filter((c) => c.kind === kind).reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const gross = total("earning"), ded = total("deduction");
  const add = (kind: "earning" | "deduction") => { setCustom((c) => [...c, { id: next, kind, name: "", amount: "" }]); setNext((n) => n + 1); };
  const section = (kind: "earning" | "deduction", title: string) => (
    <div>
      <div className="mb-3 flex items-center justify-between"><p className="font-lp-body text-[13px] font-extrabold text-app-charcoal">{title}</p><b className="font-lp-display text-[15px]">{money(kind === "earning" ? gross : ded)}</b></div>
      <div className="grid gap-4 sm:grid-cols-3">
        {STANDARD.filter((f) => f.kind === kind && !hidden.has(f.key)).map((f) => (
          <Field label={f.label} key={f.key}><span className="sf-wrap"><input name={f.key} type="number" min={0} step="0.01" value={amounts[f.key]} onChange={(e) => setAmounts({ ...amounts, [f.key]: e.target.value })} className="o-input" />{!f.locked && <button type="button" className="sf-x" aria-label={`Remove ${f.label}`} onClick={() => { setHidden(new Set(hidden).add(f.key)); setAmounts({ ...amounts, [f.key]: "" }); }}>×</button>}</span></Field>))}
        {STANDARD.filter((f) => f.kind === kind && hidden.has(f.key)).map((f) => <input key={f.key} type="hidden" name={f.key} value="" />)}
        {custom.filter((c) => c.kind === kind).map((c) => (
          <div key={c.id} className="sf-custom"><input value={c.name} placeholder={kind === "earning" ? "Name, e.g. Conveyance" : "Name, e.g. Loan recovery"} maxLength={40} aria-label="Field name" onChange={(e) => setCustom(custom.map((x) => x.id === c.id ? { ...x, name: e.target.value } : x))} className="o-input sf-name" />
            <span className="sf-wrap"><input type="number" min={0} step="0.01" value={c.amount} aria-label={`${c.name || "Custom field"} amount`} onChange={(e) => setCustom(custom.map((x) => x.id === c.id ? { ...x, amount: e.target.value } : x))} className="o-input" /><button type="button" className="sf-x" aria-label={`Remove ${c.name || "this field"}`} onClick={() => setCustom(custom.filter((x) => x.id !== c.id))}>×</button></span></div>))}
      </div>
      <div className="sf-add">
        <button type="button" onClick={() => add(kind)}>+ Add your own {kind === "earning" ? "earning" : "deduction"}</button>
        {STANDARD.filter((f) => f.kind === kind && hidden.has(f.key)).map((f) => <button key={f.key} type="button" onClick={() => { const n = new Set(hidden); n.delete(f.key); setHidden(n); }}>+ {f.label}</button>)}
      </div>
    </div>
  );
  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="extras" value={JSON.stringify(custom.filter((c) => c.name.trim()).map((c) => ({ name: c.name, kind: c.kind, amount: Number(c.amount) || 0 })))} />
      {section("earning", "Monthly earnings (₹)")}{section("deduction", "Monthly deductions (₹)")}
      <div className="sf-net"><span>Gross <b>{money(gross)}</b></span><span>Deductions <b>{money(ded)}</b></span><span>Take-home before loss of pay <b>{money(gross - ded)}</b></span></div>
      <FormMessage state={state} />
      <div><SubmitButton pending={pending}>Save salary</SubmitButton></div>
    </form>
  );
}

export function NewRunForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createRunAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field label="Month"><input name="month" type="month" className="o-input" required /></Field>
      <SubmitButton pending={pending}>Create payroll</SubmitButton>
      <div className="basis-full"><FormMessage state={state} /></div>
    </form>
  );
}

type RunAct = "send" | "approve" | "return" | "pay";
function RunAction({ runId, act, label }: { runId: string; act: RunAct; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(moveRunAction.bind(null, runId, act), {});
  if (state.ok) return <FormMessage state={state} />;
  const simple = act === "send" || act === "approve";
  return (
    <div className="flex flex-col gap-3">
      {simple ? <form action={action}><button disabled={pending} className="rounded-full bg-[var(--m-ink)] px-5 py-2.5 font-lp-body text-[13.5px] font-extrabold text-[#fff] disabled:opacity-60">{pending ? "Working…" : label}</button></form>
        : <button type="button" onClick={() => setOpen((o) => !o)} className={`self-start rounded-full px-5 py-2.5 font-lp-body text-[13.5px] font-extrabold ${act === "pay" ? "bg-[var(--m-accent)] text-[#fff]" : "border border-[var(--m-rule)] text-app-charcoal"}`}>{open ? "Cancel" : label}</button>}
      {simple && state.error && <FormMessage state={state} />}
      {open && !simple && (
        <form action={action} className="cos-panel grid gap-3 p-4 sm:grid-cols-2">
          {act === "pay" ? (<>
            <Field label="Paid by"><select name="method" className="o-input" defaultValue="bank_transfer">{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Transaction or batch number"><input name="reference" className="o-input" /></Field>
            <Field label="Paid on"><input name="paidOn" type="date" className="o-input" /></Field>
          </>) : <Field label="What needs to change" wide><input name="note" maxLength={300} className="o-input" required /></Field>}
          <div className="sm:col-span-2"><FormMessage state={state} /></div>
          <div><SubmitButton pending={pending}>{label}</SubmitButton></div>
        </form>
      )}
    </div>
  );
}
export function RunActions({ runId, status }: { runId: string; status: string }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      {status === "draft" && <RunAction runId={runId} act="send" label="Send for approval" />}
      {status === "in_review" && <><RunAction runId={runId} act="approve" label="Approve payroll" /><RunAction runId={runId} act="return" label="Return for changes" /></>}
      {status === "approved" && <><RunAction runId={runId} act="pay" label="Release salaries" /><RunAction runId={runId} act="return" label="Return for changes" /></>}
    </div>
  );
}
