"use client";

import { useActionState, useState, useTransition } from "react";
import { Field, FormMessage, PersonPicker, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import { addBookAction, issueBookAction, markFinePaidAction, returnBookAction, saveLibrarySettingsAction } from "@/app/org/campus/library/actions";

export function AddBookForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addBookAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="Title" wide><input name="title" className="o-input" required /></Field>
      <Field label="Author"><input name="author" className="o-input" /></Field>
      <Field label="ISBN" hint="Leave blank to give it a library code. An ISBN already in the library gets the copies added."><input name="isbn" className="o-input" /></Field>
      <Field label="Category"><input name="category" className="o-input" placeholder="Computer Science" /></Field>
      <Field label="Publisher"><input name="publisher" className="o-input" /></Field>
      <Field label="Copies bought"><input name="copies" type="number" min={1} defaultValue={1} className="o-input" required /></Field>
      <Field label="Price per copy (₹)"><input name="price" type="number" min={0} step="0.01" className="o-input" /></Field>
      <Field label="Purchased on"><input name="purchasedOn" type="date" className="o-input" /></Field>
      <Field label="Bought from"><input name="vendor" className="o-input" placeholder="Vendor or publisher" /></Field>
      <Field label="Where it is kept" hint="Room, almirah or rack"><input name="location" className="o-input" placeholder="Main library, Rack C" required /></Field>
      <Field label="Shelf"><input name="shelf" className="o-input" placeholder="C-12" /></Field>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
      <div><SubmitButton pending={pending}>Add to the library</SubmitButton></div>
    </form>
  );
}

export function IssueForm({ loanDays }: { loanDays: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(issueBookAction, {});
  const [kind, setKind] = useState<"student" | "staff">("student");
  return (
    <form action={action} className="flex flex-col gap-4">
      <PersonPicker kind="book" name="bookId" label="Book" required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Borrower"><select name="kind" value={kind} onChange={(e) => setKind(e.target.value as "student" | "staff")} className="o-input"><option value="student">A student</option><option value="staff">A staff member</option></select></Field>
        <Field label="Return by" hint={`Leave blank for ${loanDays} days from today.`}><input name="dueOn" type="date" className="o-input" /></Field>
      </div>
      <PersonPicker key={kind} kind={kind} name="personId" label={kind === "student" ? "Student" : "Staff member"} required />
      <FormMessage state={state} />
      <div><SubmitButton pending={pending}>Issue book</SubmitButton></div>
    </form>
  );
}

/** One open issue: a Return button that opens the condition check. */
export function ReturnRow({ issueId, title, borrower, due, lateDays, estFine }: { issueId: string; title: string; borrower: string; due: string; lateDays: number; estFine: number }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(returnBookAction.bind(null, issueId), {});
  const [cond, setCond] = useState("good");
  return (
    <li className="cos-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 font-lp-body">
          <p className="text-[14.5px] font-extrabold text-app-charcoal">{title}</p>
          <p className="text-[13px] text-app-muted">{borrower}, due {due}{lateDays > 0 ? `, ${lateDays} days late (₹${estFine.toLocaleString("en-IN")} so far)` : ""}</p>
        </div>
        {!state.ok && <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-full border border-[var(--m-rule)] px-4 py-1.5 font-lp-body text-[13px] font-bold text-app-charcoal hover:border-[var(--m-ink)]">{open ? "Cancel" : "Return"}</button>}
      </div>
      {state.ok && <div className="mt-3"><FormMessage state={state} /></div>}
      {open && !state.ok && (
        <form action={action} className="mt-4 grid gap-4 border-t border-[var(--m-rule)] pt-4 sm:grid-cols-3">
          <Field label="Condition of the book"><select name="condition" value={cond} onChange={(e) => setCond(e.target.value)} className="o-input"><option value="good">Good</option><option value="damaged">Damaged</option><option value="lost">Lost</option></select></Field>
          {cond !== "good" && <Field label={cond === "lost" ? "Charge for the lost book (₹)" : "Damage charge (₹)"} hint={cond === "lost" ? "Blank uses the book's purchase price." : undefined}><input name="damageCharge" type="number" min={0} step="0.01" className="o-input" /></Field>}
          {cond !== "good" && <Field label="What happened" wide><input name="note" className="o-input" maxLength={500} required /></Field>}
          {cond === "good" && <Field label="Note (optional)" wide><input name="note" className="o-input" maxLength={500} /></Field>}
          <label className="flex items-center gap-2 font-lp-body text-[13.5px] text-app-charcoal"><input type="checkbox" name="finePaid" /> Fine collected now</label>
          <div className="sm:col-span-3"><FormMessage state={state} /></div>
          <div><SubmitButton pending={pending}>Confirm return</SubmitButton></div>
        </form>
      )}
    </li>
  );
}

export function SettingsForm({ fine, days, max }: { fine: number; days: number; max: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveLibrarySettingsAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-4">
      <Field label="Late fee per day (₹)"><input name="finePerDay" type="number" min={0} step="0.5" defaultValue={fine} className="o-input" /></Field>
      <Field label="Days a book can be kept"><input name="loanDays" type="number" min={1} defaultValue={days} className="o-input" /></Field>
      <Field label="Books per person"><input name="maxBooks" type="number" min={1} defaultValue={max} className="o-input" /></Field>
      <div className="flex items-end"><SubmitButton pending={pending}>Save rules</SubmitButton></div>
      <div className="sm:col-span-4"><FormMessage state={state} /></div>
    </form>
  );
}

export function MarkPaid({ issueId }: { issueId: string }) {
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} onClick={() => start(() => markFinePaidAction(issueId))} className="rounded-full border border-[var(--m-rule)] px-3 py-1 font-lp-body text-[12px] font-bold text-app-charcoal hover:border-[var(--m-ink)] disabled:opacity-50">Mark paid</button>;
}
