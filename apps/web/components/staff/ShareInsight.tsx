"use client";

import { useState } from "react";
import { InsightForm } from "./ProfileForms";
import { Avatar } from "./Avatar";

/** The "start a post" box at the top of Pulse: one line until someone wants to write. */
export function ShareInsight({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="o-card p-4">
      <div className="flex items-center gap-3">
        <Avatar name={name} />
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="o-input flex-1 text-left font-lp-body text-[13.5px] text-app-muted">
          {open ? "Close" : "Share something you learned or tried in class"}
        </button>
      </div>
      {open && <InsightForm />}
    </section>
  );
}
