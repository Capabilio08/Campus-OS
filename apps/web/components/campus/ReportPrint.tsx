"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { logPrintAction } from "@/app/org/campus/finance/print-actions";

/** Wraps a report. Printing first records who printed it and when, then stamps that on the paper as "copy no. N". */
export function ReportPrint({ report, asOn, children }: { report: string; asOn: string | null; children: ReactNode }) {
  const [stamp, setStamp] = useState<{ copy: number; by: string; at: string } | null>(null), [err, setErr] = useState<string | null>(null), [pending, start] = useTransition();
  const print = () => start(async () => {
    setErr(null);
    const r = await logPrintAction(report, asOn);
    if (r.error || !r.copy || !r.by || !r.at) { setErr(r.error ?? "The print could not be recorded."); return; }
    setStamp({ copy: r.copy, by: r.by, at: r.at });
    setTimeout(() => window.print(), 150); // let the stamp render before the dialog opens
  });
  const when = stamp ? new Date(stamp.at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "";
  return (
    <div className="fb-pr">
      <div className="fb-prbar"><button type="button" className="o-btn" onClick={print} disabled={pending}><Printer size={15} aria-hidden /> {pending ? "Recording…" : "Print or save as PDF"}</button><small>Each print is recorded with your name and the time.</small>{err && <em role="alert">{err}</em>}</div>
      {children}
      {stamp && <p className="fb-stamp">Printed copy no. {stamp.copy} by {stamp.by} on {when}</p>}
    </div>
  );
}
