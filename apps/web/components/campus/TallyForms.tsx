"use client";

import { useActionState, useState, useTransition } from "react";
import { BookPlus, Calculator, PlayCircle, Plus, RefreshCw, Tags, Trash2, X } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import { createRunAction } from "@/app/org/campus/finance/actions";
import {
  createAccountAction,
  createVoucherAction,
  createVoucherTypeAction,
  deleteBudgetAction,
  deleteVoucherAction,
  deleteVoucherTypeAction,
  saveBudgetAction,
  syncErpToTallyAction,
} from "@/app/org/campus/finance/tally-actions";

export interface LedgerOpt {
  id: string;
  code: string;
  name: string;
  group_type: string;
}

export interface VoucherTypeOpt {
  id: string;
  code: string;
  label: string;
  prefix: string;
  hint: string | null;
  tone: string;
  is_system: boolean;
}

export function SyncErpButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => { const r = await syncErpToTallyAction(); setMsg(r.ok ?? r.error ?? null); })}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#cfd6f7] bg-[#eef1fb] px-4 py-2 text-[12.5px] font-semibold text-[#0c1020] hover:bg-[#4361ee] hover:text-[#fff] disabled:opacity-50"
      >
        <RefreshCw size={13.5} className={pending ? "animate-spin" : ""} aria-hidden="true" />
        {pending ? "Posting…" : "Post fees and expenses to the books"}
      </button>
      {msg && <span className="max-w-xs text-right text-[11px] font-medium text-[#0c1020]">{msg}</span>}
    </div>
  );
}

export function NewVoucherForm({ accounts, voucherTypes }: { accounts: LedgerOpt[]; voucherTypes: VoucherTypeOpt[] }) {
  const [open, setOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [state, action, pending] = useActionState<FormState, FormData>(createVoucherAction, {});
  const [vtState, vtAction, vtPending] = useActionState<FormState, FormData>(createVoucherTypeAction, {});
  const [vtDeleting, startVtDel] = useTransition();
  const numAmt = Number(amount) || 0;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">Post double-entry voucher</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Every voucher posts an equal debit (Dr) and credit (Cr), so the trial balance always stays balanced.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SyncErpButton />
          <button
            type="button"
            onClick={() => { setTypesOpen((v) => !v); setOpen(false); }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
          >
            {typesOpen ? <X size={14} /> : <Tags size={14} />}
            {typesOpen ? "Close types" : "Voucher types"}
          </button>
          <button
            type="button"
            onClick={() => { setOpen((v) => !v); setTypesOpen(false); }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
          >
            {open ? <X size={14} /> : <Calculator size={14} />}
            {open ? "Close" : "New voucher"}
          </button>
        </div>
      </div>

      {typesOpen && (
        <div className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="flex flex-wrap gap-2">
            {voucherTypes.map((vt) => (
              <span key={vt.id} className="inline-flex items-center gap-2 rounded-full border border-[var(--m-rule)] bg-[#faf9f5] px-3 py-1.5 text-[12px] font-medium text-[var(--m-ink)]">
                <span className="cos-mono font-bold text-[#0c1020]">{vt.prefix}</span>
                {vt.label}
                {vt.hint && <span className="text-[11px] text-[var(--m-muted)]">({vt.hint})</span>}
                {!vt.is_system && (
                  <button
                    type="button"
                    disabled={vtDeleting}
                    aria-label={`Delete ${vt.label}`}
                    onClick={() => startVtDel(async () => { await deleteVoucherTypeAction(vt.id); })}
                    className="ml-0.5 text-[var(--m-muted)] hover:text-[#b42318]"
                  >
                    <X size={12} />
                  </button>
                )}
              </span>
            ))}
          </div>
          <form action={vtAction} className="grid gap-3 rounded-xl border border-[var(--m-rule)] bg-[#faf9f5] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="New voucher type *"><input name="label" required placeholder="Scholarship / Refund" className="o-input" /></Field>
            <Field label="Code prefix *"><input name="prefix" required maxLength={6} placeholder="SCH" className="o-input uppercase" /></Field>
            <Field label="Short note"><input name="hint" placeholder="Award payout" className="o-input" /></Field>
            <Field label="Color badge">
              <select name="tone" defaultValue="info" className="o-input">
                <option value="ok">Green (IN)</option>
                <option value="warn">Amber (OUT)</option>
                <option value="info">Blue (Transfer / Adjust)</option>
                <option value="neutral">Neutral</option>
              </select>
            </Field>
            <div className="sm:col-span-2 lg:col-span-4"><FormMessage state={vtState} /></div>
            <div><SubmitButton pending={vtPending}>Add voucher type</SubmitButton></div>
          </form>
        </div>
      )}

      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Voucher type *">
              <select name="voucherType" defaultValue="payment" className="o-input">
                {voucherTypes.map((vt) => (
                  <option key={vt.id} value={vt.code}>
                    {vt.label}{vt.hint ? ` (${vt.hint})` : ""} — {vt.prefix}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date *">
              <input name="voucherDate" type="date" defaultValue={today} required className="o-input" />
            </Field>
            <Field label="Amount (₹) *">
              <input name="amount" type="number" min={0.01} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="15000" className="o-input" />
            </Field>
            <Field label="Debit ledger (Dr) *">
              <select name="debitAccountId" required defaultValue="" className="o-input">
                <option value="" disabled>Choose Dr ledger…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name} ({a.group_type})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Credit ledger (Cr) *">
              <select name="creditAccountId" required defaultValue="" className="o-input">
                <option value="" disabled>Choose Cr ledger…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name} ({a.group_type})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Reference / cheque / UTR">
              <input name="reference" placeholder="UTR / Bill #104" className="o-input" />
            </Field>
            <Field label="Narration *" wide>
              <input name="narration" required placeholder="Electricity bill paid for Main Block — Dec 2026" className="o-input" />
            </Field>
          </div>
          {numAmt > 0 && (
            <div className="cos-mono rounded-xl border border-[#cfd6f7] bg-[#eef1fb] px-4 py-2 text-[12px] font-semibold text-[#0c1020]">
              Total Dr ₹{numAmt.toLocaleString("en-IN")} = Total Cr ₹{numAmt.toLocaleString("en-IN")} · Balanced ✓
            </div>
          )}
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Post voucher</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function NewAccountForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createAccountAction, {});
  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">Add ledger account</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">Add custom bank accounts, funds, scholarships, lab expenses, or creditor ledgers.</p>
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]">
          {open ? <X size={14} /> : <BookPlus size={14} />}
          {open ? "Close" : "Add ledger"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Account code *"><input name="code" required placeholder="1025" className="o-input uppercase" /></Field>
            <Field label="Ledger name *"><input name="name" required placeholder="HDFC Scholarship Account" className="o-input" /></Field>
            <Field label="Group *">
              <select name="groupType" defaultValue="expense" className="o-input">
                <option value="asset">Asset</option>
                <option value="liability">Liability</option>
                <option value="equity">Capital / Equity</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </select>
            </Field>
            <Field label="Sub-group"><input name="subGroup" placeholder="Bank Accounts / Lab Costs" className="o-input" /></Field>
            <Field label="Opening balance (₹)"><input name="openingBalance" type="number" min={0} step="0.01" defaultValue={0} className="o-input" /></Field>
            <Field label="Opening side">
              <select name="openingSide" defaultValue="debit" className="o-input">
                <option value="debit">Debit (Dr)</option>
                <option value="credit">Credit (Cr)</option>
              </select>
            </Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Create ledger</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function NewPayrollRunForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createRunAction, {});
  const curMonth = new Date().toISOString().slice(0, 7);
  return (
    <form action={action} className="cos-card flex flex-wrap items-end justify-between gap-4 p-5">
      <div className="min-w-0 flex-1">
        <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">Create monthly salary run</h3>
        <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
          Generates payslips for every active staff member who has a salary set (automatically deducts LOP days from staff attendance).
        </p>
        <div className="mt-2"><FormMessage state={state} /></div>
      </div>
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[var(--m-muted)]">
          Payroll month
          <input name="month" type="month" defaultValue={curMonth} required className="o-input !py-2 !text-[13px]" />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-5 py-2.5 text-[13px] font-semibold text-[#fff] hover:bg-[var(--m-accent)] disabled:opacity-50"
        >
          <PlayCircle size={15} aria-hidden="true" />
          {pending ? "Creating…" : "Run payroll"}
        </button>
      </div>
    </form>
  );
}

export function NewBudgetForm({ departments }: { departments: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(saveBudgetAction, {});
  const curMonth = new Date().toISOString().slice(0, 7);

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">Set department or category budget</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Track monthly spending caps against approved &amp; paid expenses (including salaries) automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <Plus size={14} />}
          {open ? "Close" : "Set budget"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Month *"><input name="period" type="month" defaultValue={curMonth} required className="o-input" /></Field>
            <Field label="Department">
              <select name="departmentId" defaultValue="" className="o-input">
                <option value="">All college</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select name="category" defaultValue="" className="o-input">
                <option value="">All categories</option>
                {["salary", "equipment", "renovation", "maintenance", "utilities", "supplies", "events", "travel", "other"].map((c) => (
                  <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
                ))}
              </select>
            </Field>
            <Field label="Budget amount (₹) *"><input name="amount" type="number" min={1} step="0.01" required placeholder="500000" className="o-input" /></Field>
            <Field label="Note" wide><input name="note" placeholder="Q4 Lab upgrade allocation" className="o-input" /></Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Save budget</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function DeleteVoucherButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label="Delete voucher" onClick={() => start(async () => { await deleteVoucherAction(id); })} className="rounded-lg p-1.5 text-[var(--m-muted)] hover:bg-[#fdeeee] hover:text-[#b42318] disabled:opacity-50">
      <Trash2 size={14} aria-hidden="true" />
    </button>
  );
}

export function DeleteBudgetButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label="Delete budget" onClick={() => start(async () => { await deleteBudgetAction(id); })} className="rounded-lg p-1.5 text-[var(--m-muted)] hover:bg-[#fdeeee] hover:text-[#b42318] disabled:opacity-50">
      <Trash2 size={14} aria-hidden="true" />
    </button>
  );
}
