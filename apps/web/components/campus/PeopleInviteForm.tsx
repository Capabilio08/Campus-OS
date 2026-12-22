"use client";

import { useActionState } from "react";
import { invitePersonAction, type InviteActionState } from "@/app/org/campus/people/actions";
import { Field, FormMessage, SubmitButton } from "./Form";

export function PeopleInviteForm({ roles }: { roles: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState<InviteActionState, FormData>(invitePersonAction, {});
  return (
    <details className="o-card p-5">
      <summary className="cursor-pointer font-lp-display text-[16px] font-bold">Invite someone by email</summary>
      <form action={action} className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Full name"><input name="fullName" className="o-input" required /></Field>
        <Field label="Email"><input name="email" type="email" className="o-input" required /></Field>
        <Field label="Phone"><input name="phone" className="o-input" inputMode="tel" /></Field>
        <Field label="Role"><select name="roleCode" className="o-input" required>{roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></Field>
        <div><SubmitButton pending={pending}>Send invitation</SubmitButton></div>
        <div className="sm:col-span-2"><FormMessage state={state} />{state.inviteLink && <p className="mt-2 break-all text-[12.5px]">Setup link to share: {state.inviteLink}</p>}</div>
      </form>
    </details>
  );
}
