"use client";

import { useActionState } from "react";
import { applyScholarshipAction } from "@/app/(app)/services/campus-life-actions";
import type { FormState } from "@/lib/campus/auth";

export function ScholarshipForm() {
  const [s, action, pending] = useActionState<FormState, FormData>(applyScholarshipAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 rounded-2xl border border-app-border bg-[#fff] p-4">
      <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-[12px] font-semibold text-app-muted">Scheme<input name="scheme" required minLength={3} maxLength={120} placeholder="e.g. Post-matric scholarship" className="rounded-xl border border-app-border px-3 py-2 text-[14px] font-normal text-app-charcoal" /></label>
      <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-[12px] font-semibold text-app-muted">Who gives it (optional)<input name="provider" maxLength={120} placeholder="State government" className="rounded-xl border border-app-border px-3 py-2 text-[14px] font-normal text-app-charcoal" /></label>
      <button type="submit" disabled={pending} className="rounded-full bg-[#0c1020] px-5 py-2.5 text-[13px] font-semibold text-[#fff]">{pending ? "Applying…" : "Apply"}</button>
      {s.error && <p role="alert" className="w-full text-[12.5px] text-red-700">{s.error}</p>}{s.ok && <p className="w-full text-[12.5px] text-green-700">{s.ok}</p>}
    </form>
  );
}
