import type { ReactNode } from "react";

/** A signboard: a coloured route bullet, the heading, and one plain sentence saying what the panel means. */
export function Panel({ id, code, title, explain, color = "var(--m-ink)", className = "", children }: { id: string; code: string; title: string; explain: string; color?: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`flex flex-col rounded-3xl border-2 border-[var(--m-ink)]! bg-white p-5 sm:p-6 ${className}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-lp-display text-[15px] font-bold text-white" style={{ background: color }}>{code}</span>
        <div className="min-w-0">
          <h2 id={id} className="font-lp-display text-[20px] font-bold leading-tight text-[var(--m-ink)]">{title}</h2>
          <p className="mt-1 max-w-[70ch] text-[13px] leading-snug text-[var(--m-muted)]">{explain}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
