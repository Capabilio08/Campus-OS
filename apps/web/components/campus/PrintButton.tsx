"use client";

import { Printer } from "lucide-react";

/** Opens the browser's print dialog, where "Save as PDF" gives a file to send. */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return <button type="button" onClick={() => window.print()} className="o-btn"><Printer size={15} aria-hidden /> {label}</button>;
}
