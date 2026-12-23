"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

async function post(body: unknown): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch("/api/staff/module", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  return { ok: res.ok, error: json?.error };
}

/** Writes the module for a unit (one model call, 30 to 50 seconds the first time; saved for everyone who teaches the subject). */
export function PrepareModule({ unitId }: { unitId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const r = await post({ action: "prepare", unitId });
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
        {busy ? "Writing your module, about 40 seconds…" : "Start this module"}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-[var(--app-rose)]">{error}</p>}
    </div>
  );
}

/** Rewrites a module that was written before diagrams existed, so it gains them. */
export function RefreshModule({ unitId }: { unitId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const r = await post({ action: "refresh", unitId });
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
        {busy ? "Redrawing with diagrams, about 40 seconds…" : "Add diagrams to this module"}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-[var(--app-rose)]">{error}</p>}
    </div>
  );
}

/** Writes a branch-track module the first time anyone opens it. */
export function PrepareTrackModule({ moduleKey }: { moduleKey: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/staff/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "prepare", moduleKey }) });
    if (!res.ok) {
      setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Something went wrong.");
      setBusy(false);
      return;
    }
    router.refresh();
  }
  return (
    <div>
      <button type="button" onClick={go} disabled={busy} className="o-btn inline-flex items-center gap-2">
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
        {busy ? "Writing your module, about 30 seconds…" : "Start this module"}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-[var(--app-rose)]">{error}</p>}
    </div>
  );
}
