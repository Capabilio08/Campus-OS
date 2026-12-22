import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { tintStyle } from "./Cards";

export interface HeroNumber { label: string; value: number | null }

export function formatModuleStat({ label, value }: HeroNumber) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (label.includes("(₹)")) {
    const amount = Math.abs(value);
    if (amount >= 1e7) return `₹${(value / 1e7).toFixed(2)} crore`;
    if (amount >= 1e5) return `₹${(value / 1e5).toFixed(2)} lakh`;
    return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  }
  if (label.includes("%")) return `${value.toFixed(1)}%`;
  if (label.includes("SGPA")) return value.toFixed(2);
  return value.toLocaleString("en-IN");
}

export function ModuleHero({ tint, icon: Icon, title, intro, stats, children }: { tint: string; icon?: LucideIcon; title: string; intro: string; stats?: HeroNumber[]; children?: ReactNode }) {
  return (
    <header className="module-heading" style={tintStyle(tint)}>
      <div className="module-title">
        {Icon && <span className="cos-chip"><Icon size={23} aria-hidden /></span>}
        <div>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
      </div>
      {stats && stats.length > 0 && (
        <dl className="module-stats">
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label.replace(/ (?:\(₹\)|%)$/, "")}</dt>
              <dd>{formatModuleStat(stat)}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </header>
  );
}
