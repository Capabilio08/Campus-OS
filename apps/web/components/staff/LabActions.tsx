"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";

async function post(body: unknown): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch("/api/staff/lab-kit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  return { ok: res.ok, error: json?.error };
}

export function PrepareLabKit({ experimentId }: { experimentId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const r = await post({ action: "prepare", experimentId });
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
        {busy ? "Preparing the lab kit, about 40 seconds…" : "Prepare this lab kit"}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-[var(--app-rose)]">{error}</p>}
    </div>
  );
}

export function MarkLabPrepared({ experimentId, done }: { experimentId: string; done: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    await post({ action: "mark", experimentId, done: !done });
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
