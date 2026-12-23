"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

async function send(body: unknown): Promise<string | null> {
  const res = await fetch("/api/staff/subject", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return null;
  return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Something went wrong.";
}

/** Accept an assigned subject, which opens its subject check, or ask the HOD what is unclear. */
export function SubjectConfirm({ assignmentId, asked }: { assignmentId: string; asked: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  async function run(body: unknown) {
    setBusy(true);
    setError(null);
    const err = await send(body);
    setBusy(false);
    if (err) setError(err);
    else {
      setAsking(false);
      router.refresh();
    }
  }

  async function clarify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await run({ action: "clarify", assignmentId, note: String(new FormData(e.currentTarget).get("note") ?? "") });
  }

  return (
    <div className="space-y-3">
      <p className="font-lp-body text-[13px] leading-relaxed text-app-muted">Your Head of Department assigned you this subject. Confirm it to open the subject check, or ask what is unclear.</p>
      {asked && <p className="rounded-lg bg-[var(--m-accent-soft)] px-3 py-2 font-lp-body text-[13px]">You asked: &ldquo;{asked}&rdquo;. Your HOD has been told. You can still confirm when you are ready.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => run({ action: "confirm", assignmentId })} className="o-btn inline-flex items-center gap-2">{busy && <Loader2 size={15} className="animate-spin" aria-hidden />}Confirm this subject</button>
        {!asking && <button type="button" disabled={busy} onClick={() => setAsking(true)} className="o-btn-ghost">Request clarification</button>}
      </div>
      {asking && (
        <form onSubmit={clarify} className="space-y-2">
          <label className="block font-lp-body text-[13px] font-bold">What is unclear?
            <textarea name="note" required minLength={5} maxLength={500} rows={3} className="o-input mt-1 w-full font-normal" placeholder="For example: is this for Section A only, or both sections?" />
          </label>
          <button type="submit" disabled={busy} className="o-btn">Send to my HOD</button>
        </form>
      )}
      {error && <p role="alert" className="font-lp-body text-[13px] text-app-rose">{error}</p>}
    </div>
  );
}
