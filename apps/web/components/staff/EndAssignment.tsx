"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Ends an assignment. It stays in the history; the staff member just stops seeing it. */
export function EndAssignment({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function end() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/staff/assignments", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignmentId }) });
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(json?.error ?? "Something went wrong.");
      setBusy(false);
      return;
    }
    router.refresh();
  }

  return (
    <div className="text-right">
      <button type="button" onClick={end} disabled={busy} className="o-btn-ghost">
        {busy ? "Ending…" : "End"}
      </button>
      {error && (
        <p role="alert" className="mt-1 font-lp-body text-[12px] text-app-rose">
          {error}
        </p>
      )}
    </div>
  );
}
