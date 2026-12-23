import Link from "next/link";
import type { ReactNode } from "react";
import { ModuleViews } from "./ModuleViews";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { ink } from "./people-shared";

export function ProfileHeader({ tint = "students", action, name, avatarUrl, lines, chips, back }: { tint?: string; action?: ReactNode; name: string; avatarUrl?: string | null; lines: string[]; chips?: { label: string; tone?: "ok" | "warn" | "bad" | "info" | "neutral" }[]; back: { href: string; label: string } }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  return (
    <header className="pr-head" style={{ ...tintStyle(tint), "--pr": ink(name) } as React.CSSProperties}>
      <div className="pr-cover">
        <Link href={back.href} className="pr-back">← {back.label}</Link>
        {action && <div>{action}</div>}
      </div>
      <div className="pr-id">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" className="pr-face" />
        ) : (
          <span aria-hidden className="pr-face">{initials || "•"}</span>
        )}
        <div className="min-w-0 flex-1">
          <h1>{name}</h1>
          <ul className="pr-lines">{lines.filter(Boolean).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
        {chips && chips.length > 0 && <div className="flex flex-wrap gap-2 self-center">{chips.map((c) => <Pill key={c.label} tone={c.tone ?? "neutral"}>{c.label}</Pill>)}</div>}
      </div>
    </header>
  );
}

export function ProfileTabs({ base, tabs, active }: { base: string; tabs: { key: string; label: string }[]; active: string }) {
  return (
    <ModuleViews label="Profile" activeKey={active}
      views={tabs.map((tab) => ({ ...tab, href: `${base}?tab=${tab.key}` }))} />
  );
}

export function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="pr-kv">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v === null || v === undefined || v === "" ? <span className="pr-none">Not recorded</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Bar({ label, value, max = 100 }: { label: string; value: number | null; max?: number }) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between font-lp-body text-[13px]"><span className="font-bold text-app-charcoal">{label}</span><span className="tabular-nums text-app-muted">{value ?? "—"}</span></div>
      <div className="pr-bar"><div style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export const Card = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="cos-panel pr-card">{title && <h2>{title}</h2>}{children}</section>
);
