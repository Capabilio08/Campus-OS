"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { STAGE_LABEL, type PostKind } from "@/lib/staff/collab-shared";
import { Avatar } from "./Avatar";

function useCollab() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(body: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/staff/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!res.ok) {
      setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Something went wrong.");
      return false;
    }
    router.refresh();
    return true;
  }
  return { run, busy, error };
}

const Err = ({ text }: { text: string | null }) => (text ? <p role="alert" className="mt-2 font-lp-body text-[13px] text-app-rose">{text}</p> : null);
const field = "o-input mt-1 w-full font-normal";
const label = "block font-lp-body text-[13px] font-bold";

export function NewPost({ kinds }: { kinds: PostKind[] }) {
  const { run, busy, error } = useCollab();
  const [kind, setKind] = useState<PostKind>(kinds[0]);
  const [open, setOpen] = useState(false);
  const names: Record<PostKind, string> = { idea: "an idea or project", note: "notes", session: "a session" };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const link = String(d.get("link") ?? "").trim();
    const at = String(d.get("sessionAt") ?? "");
    const ok = await run({ action: "post", kind, title: String(d.get("title") ?? ""), body: String(d.get("body") ?? ""), ...(kind === "idea" ? { stage: d.get("stage") } : {}), ...(link ? { link } : {}), ...(kind === "session" && at ? { sessionAt: new Date(at).toISOString() } : {}) });
    if (ok) {
      form.reset();
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <div className="o-card flex flex-wrap items-center gap-2 p-3">
        <span className="px-2 font-lp-body text-[13.5px] font-bold text-app-muted">Share with colleagues</span>
        {kinds.map((k) => (
          <button key={k} type="button" onClick={() => { setKind(k); setOpen(true); }} className="o-btn-ghost">
            {names[k].replace(/^an? /, "").replace(/^./, (c) => c.toUpperCase())}
          </button>
        ))}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="o-card space-y-3 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-lp-body text-[13px] font-extrabold">Share</span>
        {kinds.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={kind === k ? "o-btn" : "o-btn-ghost"}>{names[k]}</button>)}
      </div>
      <label className={label}>Title<input name="title" required minLength={3} maxLength={140} className={field} /></label>
      <label className={label}>{kind === "idea" ? "What it is and who you are looking for" : kind === "session" ? "What you will cover and who should come" : "What these notes are and how you use them"}
        <textarea name="body" required minLength={20} maxLength={2000} rows={4} className={field} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {kind === "idea" && <label className={label}>Where it stands<select name="stage" className={field}>{Object.entries(STAGE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        {kind === "session" && <label className={label}>Date and time<input name="sessionAt" type="datetime-local" required className={field} /></label>}
        <label className={label}>Link (optional)<input name="link" type="url" maxLength={500} placeholder="https://" className={field} /></label>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="o-btn">{busy ? "Sharing…" : "Share with colleagues"}</button>
        <button type="button" onClick={() => setOpen(false)} className="o-btn-ghost">Cancel</button>
      </div>
      <Err text={error} />
    </form>
  );
}

export function JoinButton({ id, joined, kind }: { id: string; joined: boolean; kind: PostKind }) {
  const { run, busy, error } = useCollab();
  const join = kind === "session" ? "Join session" : "I'm interested";
  return (
    <span>
      <button type="button" disabled={busy} aria-pressed={joined} onClick={() => run({ action: "join", id, join: !joined })} className={joined ? "o-btn-ghost" : "o-btn"}>{joined ? (kind === "session" ? "Leave session" : "Withdraw interest") : join}</button>
      <Err text={error} />
    </span>
  );
}

export function RemovePost({ id, label: text }: { id: string; label: string }) {
  const { run, busy, error } = useCollab();
  return (
    <span>
      <button type="button" disabled={busy} onClick={() => run({ action: "remove", id })} className="o-btn-ghost">{text}</button>
      <Err text={error} />
    </span>
  );
}

export interface Colleague { membershipId: string; name: string; branch: string | null; role: string; teaches: string[] }

/** Find a mentor by what they teach, then ask. */
export function MentorDirectory({ colleagues }: { colleagues: Colleague[] }) {
  const { run, busy, error } = useCollab();
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const q = query.trim().toLowerCase();
  const shown = colleagues.filter((c) => !q || [c.name, c.branch ?? "", ...c.teaches].join(" ").toLowerCase().includes(q));

  async function onSubmit(e: FormEvent<HTMLFormElement>, to: string) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    if (await run({ action: "ask_mentor", toMembershipId: to, topic: String(d.get("topic") ?? ""), message: String(d.get("message") ?? "") })) {
      setSent((v) => [...v, to]);
      setAsking(null);
    }
  }

  return (
    <section aria-label="Find a mentor" className="space-y-3">
      <label className={label}>Find a mentor by name, branch or subject<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={field} placeholder="Databases" /></label>
      {shown.length === 0 && <p className="font-lp-body text-[13.5px] text-app-muted">Nobody matches that.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((c) => (
          <li key={c.membershipId} className={`o-card p-4 ${asking === c.membershipId ? "sm:col-span-2" : ""}`}>
            <div className="flex items-start gap-3">
              <Avatar name={c.name} />
              <div className="min-w-0 flex-1">
                <p className="font-lp-body text-[14px] font-bold text-app-charcoal">{c.name}</p>
                <p className="font-lp-body text-[12px] text-app-muted">{c.role === "hod" ? "Head of Department" : "Faculty"}{c.branch ? `, ${c.branch}` : ""}</p>
                <p className="mt-1.5 font-lp-body text-[12.5px] text-app-muted">{c.teaches.length ? `Teaches ${c.teaches.slice(0, 3).join(", ")}` : "No subject assigned yet"}</p>
              </div>
              {sent.includes(c.membershipId) ? <span role="status" className="font-lp-body text-[12.5px] font-bold text-app-muted">Request sent</span> : (
                <button type="button" aria-expanded={asking === c.membershipId} onClick={() => setAsking(asking === c.membershipId ? null : c.membershipId)} className="o-btn-ghost">{asking === c.membershipId ? "Cancel" : "Ask"}</button>
              )}
            </div>
            {asking === c.membershipId && (
              <form onSubmit={(e) => onSubmit(e, c.membershipId)} className="mt-3 space-y-3">
                <label className={label}>Topic<input name="topic" required minLength={3} maxLength={140} className={field} placeholder={c.teaches[0] ? `Teaching ${c.teaches[0]}` : "Designing a lab"} /></label>
                <label className={label}>What you would like help with<textarea name="message" required minLength={10} maxLength={600} rows={3} className={field} /></label>
                <button type="submit" disabled={busy} className="o-btn">Send request</button>
                <Err text={error} />
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AnswerRequest({ id, mode }: { id: string; mode: "decide" | "close" }) {
  const { run, busy, error } = useCollab();
  const [reply, setReply] = useState("");
  return (
    <div className="mt-2 space-y-2">
      <label className={label}>Reply (optional)<input value={reply} onChange={(e) => setReply(e.target.value)} maxLength={300} className={field} /></label>
      <div className="flex gap-2">
        {mode === "decide" ? (
          <>
            <button type="button" disabled={busy} className="o-btn" onClick={() => run({ action: "answer", id, decision: "accept", reply: reply || undefined })}>Accept</button>
            <button type="button" disabled={busy} className="o-btn-ghost" onClick={() => run({ action: "answer", id, decision: "decline", reply: reply || undefined })}>Decline</button>
          </>
        ) : (
          <button type="button" disabled={busy} className="o-btn-ghost" onClick={() => run({ action: "answer", id, decision: "close", reply: reply || undefined })}>Close this mentoring</button>
        )}
      </div>
      <Err text={error} />
    </div>
  );
}
