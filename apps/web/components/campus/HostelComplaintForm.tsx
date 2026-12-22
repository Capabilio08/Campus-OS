"use client";

import { useActionState } from "react";
import { MessageSquareWarning } from "lucide-react";
import { logHostelComplaintAction } from "@/app/me/hostel-actions";
import type { FormState } from "@/lib/campus/auth";
import "./hostel-setup.css";

const KINDS = [["room", "My room"], ["maintenance", "Repairs"], ["mess", "Food and mess"], ["other", "Something else"]] as const;
export interface MyComplaint { id: string; category: string; body: string; status: string; at: string }

/** A hostel complaint in a few taps. Shown only to students who stay in the hostel, and to the college office on their profile. */
export function HostelComplaintForm({ studentId, where, recent, compact }: { studentId?: string; where: string; recent: MyComplaint[]; compact?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(logHostelComplaintAction, {});
  return (
    <details className="hc" data-compact={compact} open={!!state.ok || undefined}>
      <summary><MessageSquareWarning size={16} aria-hidden /><span><b>Report a hostel problem</b><small>{where}</small></span></summary>
      <form action={action}>
        {studentId && <input type="hidden" name="studentId" value={studentId} />}
        <fieldset><legend>What is it about?</legend>{KINDS.map(([k, l], i) => <label key={k}><input type="radio" name="category" value={k} defaultChecked={i === 0} /><span>{l}</span></label>)}</fieldset>
        <textarea name="body" rows={3} minLength={5} maxLength={500} required placeholder="Tell the warden what is wrong, and where." aria-label="Describe the problem" />
        <button type="submit" className="o-btn" disabled={pending}>{pending ? "Sending…" : "Send to the warden"}</button>
        {state.error && <p role="alert" className="hx-bad">{state.error}</p>}{state.ok && <p role="status" className="hx-ok">{state.ok}</p>}
      </form>
      {recent.length > 0 && <ul className="hc-recent">{recent.map((c) => <li key={c.id}><span data-s={c.status}>{c.status === "resolved" ? "Fixed" : "Open"}</span><p>{c.body}</p></li>)}</ul>}
    </details>
  );
}
