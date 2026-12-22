"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

/** Opens (or resumes) the subject check. Preparing fresh questions can take a few seconds, so say so. */
export function StartCheck({ assignmentId, label }: { assignmentId: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/staff/diagnostic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start", assignmentId }) });
    const json = (await res.json().catch(() => null)) as { diagnosticId?: string; error?: string } | null;
    if (!res.ok || !json?.diagnosticId) {
      setError(json?.error ?? "Something went wrong.");
      setBusy(false);
      return;
    }
    router.push(`/staff/check/${json.diagnosticId}`);
  }

  return (
    <div>
      <button type="button" onClick={start} disabled={busy} className="o-btn inline-flex items-center gap-2">
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {busy ? "Preparing your questions…" : label}
      </button>
      {error && (
        <p role="alert" className="mt-2 font-lp-body text-[13px] text-app-rose">
          {error}
        </p>
      )}
    </div>
  );
}
