"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Printer } from "lucide-react";

async function post(body: unknown): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch("/api/staff/kit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  return { ok: res.ok, error: json?.error };
}

/** Prepares the kit for a topic (one model call, 20 to 40 seconds the first time; later opens are instant). */
export function PrepareKit({ topicId }: { topicId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const r = await post({ action: "prepare", topicId });
    if (!r.ok) {
      setError(r.error ?? "Something went wrong.");
      setBusy(false);
      return;
    }
    router.refresh();
  }
  return (
    <div>
      <button type="button" onClick={go} disabled={busy} className="o-btn inline-flex items-center gap-2">
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
        {busy ? "Preparing the kit, about 30 seconds…" : "Prepare this kit"}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-[var(--app-rose)]">{error}</p>}
    </div>
  );
}

/** Rewrites a kit that was written before diagrams existed, so it gains them. */
export function RefreshKit({ topicId }: { topicId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const r = await post({ action: "refresh", topicId });
    if (!r.ok) {
      setError(r.error ?? "Something went wrong.");
      setBusy(false);
      return;
    }
    router.refresh();
  }
  return (
    <div>
      <button type="button" onClick={go} disabled={busy} className="o-btn-ghost inline-flex items-center gap-2">
        {busy && <Loader2 size={15} className="animate-spin" aria-hidden />}
        {busy ? "Redrawing with diagrams, about 40 seconds…" : "Add diagrams to this kit"}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-[var(--app-rose)]">{error}</p>}
    </div>
  );
}

export function MarkPrepared({ topicId, done }: { topicId: string; done: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    await post({ action: "mark", topicId, done: !done });
    setBusy(false);
    router.refresh();
  }
  return (
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={done} className="o-btn-ghost inline-flex items-center gap-2">
      <Check size={15} aria-hidden className={done ? "text-[var(--m-accent)]" : "opacity-40"} />
      {done ? "Marked as prepared" : "Mark as prepared"}
    </button>
  );
}

/** The browser's print dialog: choose "Save as PDF". The page is styled for print (staff.css). */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="o-btn inline-flex items-center gap-2 print:hidden">
      <Printer size={16} aria-hidden />
      {label}
    </button>
  );
}
