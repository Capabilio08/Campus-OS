"use client";

import { useActionState, useState, useTransition } from "react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import { addStaffAction, rehireStaffAction, removeStaffAction } from "@/app/org/campus/people/actions";

export function AddStaffForm({ departments, roles }: { departments: { id: string; name: string }[]; roles: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addStaffAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="First name"><input name="firstName" className="o-input" required /></Field>
      <Field label="Surname"><input name="surname" className="o-input" required /></Field>
      <Field label="Email address" hint="They sign in with this address."><input name="email" type="email" className="o-input" required /></Field>
      <Field label="Mobile number"><input name="mobile" inputMode="tel" className="o-input" /></Field>
      <Field label="Teaching or non-teaching"><select name="kind" className="o-input" defaultValue="teaching"><option value="teaching">Teaching staff</option><option value="non_teaching">Non-teaching staff</option></select></Field>
      <Field label="Designation"><input name="designation" className="o-input" placeholder="Assistant Professor, Accountant, Driver" required /></Field>
      <Field label="Department"><select name="departmentId" className="o-input" defaultValue=""><option value="">None</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
      <Field label="Role in Campus OS" hint="Decides what they can open."><select name="roleCode" className="o-input" defaultValue="" required><option value="" disabled>Choose a role</option>{roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></Field>
      <Field label="Qualification"><input name="qualification" className="o-input" /></Field>
      <Field label="Joined on"><input name="joinedOn" type="date" className="o-input" /></Field>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
      <div><SubmitButton pending={pending}>Add to the college</SubmitButton></div>
    </form>
  );
}

export function StaffStatusActions({ staffId, left }: { staffId: string; left: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(removeStaffAction.bind(null, staffId), {});
  const [rehiring, start] = useTransition();
  if (left) return <button type="button" disabled={rehiring} onClick={() => start(() => rehireStaffAction(staffId))} className="rounded-full border border-[var(--m-rule)] px-4 py-2 font-lp-body text-[13px] font-bold text-app-charcoal hover:border-[var(--m-ink)] disabled:opacity-50">{rehiring ? "Restoring…" : "Bring back to the college"}</button>;
  return (
    <div className="flex flex-col items-end gap-3">
      <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-full border border-[#e8b4b8] px-4 py-2 font-lp-body text-[13px] font-bold text-[#b4141f] hover:bg-[#fde8ea]">{open ? "Cancel" : "Remove from the college"}</button>
      {open && (
        <form action={action} className="cos-panel grid w-[min(92vw,420px)] gap-3 p-4">
          <Field label="Last working day"><input name="leftOn" type="date" className="o-input" required /></Field>
          <Field label="Reason"><input name="reason" className="o-input" maxLength={300} required /></Field>
          <label className="flex items-center gap-2 font-lp-body text-[13px] text-app-charcoal"><input type="checkbox" name="clear" /> Also delete their profile and publications</label>
          <p className="font-lp-body text-[12px] text-app-muted">Their login is suspended. Attendance, classes and salary history stay on record.</p>
          <FormMessage state={state} />
          <SubmitButton pending={pending}>Remove</SubmitButton>
        </form>
      )}
    </div>
  );
}
