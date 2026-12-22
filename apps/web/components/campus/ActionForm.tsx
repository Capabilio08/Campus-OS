"use client";

import { useActionState, type ReactNode } from "react";
import { FormMessage } from "./Form";
import type { FormState } from "@/lib/campus/auth";

/** A server-action form: runs the server action and shows what happened under it. */
export function ActionForm({ action, className, children }: { action: (s: FormState, f: FormData) => Promise<FormState>; className?: string; children: ReactNode }) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form action={run} className={className}>
      <fieldset disabled={pending} className="contents">{children}</fieldset>
      <div className="col-span-full basis-full"><FormMessage state={state} /></div>
    </form>
  );
}
