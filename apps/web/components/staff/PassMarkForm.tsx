"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

/** The college's learning rules, for the principal and college admin: the pass mark for module assessments and an optional cap on attempts. */
export function PassMarkForm({ passPercent, maxAttempts }: { passPercent: number; maxAttempts: number | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const cap = String(d.get("maxAttempts") ?? "").trim();
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/staff/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passPercent: Number(d.get("passPercent")), maxAttempts: cap === "" ? null : Number(cap) }) });
    const json = (await res.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: "Saved. It applies to attempts from now on." } : { ok: false, text: json?.error ?? "Something went wrong." });
    if (res.ok) router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-4">
      <label className="font-lp-body text-[13px] font-bold">Pass mark for module assessments (%)
        <input name="passPercent" type="number" min={50} max={100} required defaultValue={passPercent} className="o-input mt-1 block w-32 font-normal" />
      </label>
      <label className="font-lp-body text-[13px] font-bold">Attempts allowed per module
        <input name="maxAttempts" type="number" min={1} max={20} defaultValue={maxAttempts ?? ""} placeholder="No limit" className="o-input mt-1 block w-32 font-normal" />
      </label>
      <button type="submit" disabled={busy} className="o-btn">Save rules</button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`font-lp-body text-[13px] ${msg.ok ? "text-app-success" : "text-app-rose"}`}>{msg.text}</p>}
    </form>
  );
}
