import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { tintOf } from "@/lib/campus/tints";

export const tintStyle = (key: string): CSSProperties => {
  const t = tintOf(key);
  return { ["--t-bg" as string]: t.bg, ["--t-fg" as string]: t.fg, ["--t-edge" as string]: t.edge };
};

/** A headline figure: clean white card, tinted icon chip, crisp tabular numeral. */
export function StatCard({ tint, icon: Icon, label, value, hint }: { tint: string; icon?: LucideIcon; label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="cos-card min-w-0 p-4 sm:p-5" style={tintStyle(tint)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12.5px] font-semibold text-[var(--t-fg)]">{label}</p>
        {Icon && <span className="cos-chip h-9 w-9"><Icon size={17} strokeWidth={2} /></span>}
      </div>
      <p className="cos-num mt-3 text-[28px] leading-none text-app-charcoal">{value}</p>
      {hint && <p className="mt-2 text-[12px] text-app-muted">{hint}</p>}
    </div>
  );
}

/** A content card with a crisp hairline border and an optional title row. */
export function Surface({ tint, title, action, children, className = "" }: { tint: string; title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`cos-card min-w-0 p-4 sm:p-5 ${className}`} style={tintStyle(tint)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="font-lp-display text-[16px] font-semibold tracking-[-0.01em] text-app-charcoal">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
