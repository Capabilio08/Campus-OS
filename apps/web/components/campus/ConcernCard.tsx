"use client";

import { useActionState, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { fileConcernAction, trackConcernAction } from "@/app/me/concern-actions";
import { CONCERNS, SENSITIVE, type ConcernKey } from "@/lib/campus/concern";
import type { FormState } from "@/lib/campus/auth";
import "./hostel-setup.css";
import "./concern.css";

const STATUS: Record<string, string> = { open: "Received. Waiting for the committee.", under_review: "The committee is looking into it.", action_taken: "Action has been taken.", resolved: "Resolved.", dismissed: "Closed by the committee." };

/** Where a student or staff member raises ragging, harassment, grievance or discipline concerns, with the option to stay anonymous. */
export function ConcernCard({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [state, action, pending] = useActionState<FormState & { caseNo?: string }, FormData>(fileConcernAction, {});
  const [track, trackAction, tracking] = useActionState<FormState & { found?: { status: string; category: string; note: string | null; filed: string } }, FormData>(trackConcernAction, {});
  const [cat, setCat] = useState<ConcernKey>("grievance"), [anon, setAnon] = useState(false);
  const sensitive = SENSITIVE.includes(cat);
  return (
    <details className="cn" open={defaultOpen || undefined}>
      <summary><ShieldCheck size={16} aria-hidden /><span><b>Raise a concern</b><small>Ragging, harassment, grievances. You can stay anonymous.</small></span></summary>
      {state.caseNo && !state.error ? (
        <div className="cn-done"><p>{state.ok}</p><b className="cn-no">{state.caseNo}</b><p>Keep this case number. It is the only way to check progress{anon ? ", because your name was not stored" : ""}.</p><button type="button" className="o-btn o-btn-ghost" onClick={() => window.location.reload()}>Raise another</button></div>
      ) : (
        <form action={action}>
          <fieldset><legend>What is it about?</legend>{CONCERNS.map((c) => <label key={c.key} data-on={cat === c.key}><input type="radio" name="category" value={c.key} checked={cat === c.key} onChange={() => { setCat(c.key); if (SENSITIVE.includes(c.key)) setAnon(true); }} /><span><b>{c.label}</b><small>{c.hint}</small></span></label>)}</fieldset>
          <input name="subject" required minLength={3} maxLength={160} placeholder="A short title" aria-label="Title" />
          <textarea name="details" required minLength={10} maxLength={2000} rows={4} placeholder="What happened, where and when. Include names only if you are comfortable." aria-label="What happened" />
          <label className="cn-anon"><input type="checkbox" name="anonymous" checked={anon} onChange={(e) => setAnon(e.target.checked)} /><span><b>Keep my name private</b><small>{sensitive ? "Recommended for this kind of case. Your name is not saved, and you can still follow progress with the case number." : "Your name is not saved. You can still follow progress with the case number."}</small></span></label>
          <button type="submit" className="o-btn" disabled={pending}>{pending ? "Sending…" : "Send to the committee"}</button>
          {state.error && <p role="alert" className="hx-bad">{state.error}</p>}
        </form>
      )}
      <form action={trackAction} className="cn-track"><label>Check a case<input name="caseNo" placeholder="CC-26-ABC234" aria-label="Case number" /></label><button type="submit" className="o-btn o-btn-ghost" disabled={tracking}>Check</button>
        {track.error && <p role="alert" className="hx-bad">{track.error}</p>}{track.found && <p className="cn-found"><b>{STATUS[track.found.status] ?? track.found.status}</b><small>Filed {track.found.filed}{track.found.note ? ` · Committee note: ${track.found.note}` : ""}</small></p>}</form>
    </details>
  );
}
