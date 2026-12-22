"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bus, MapPin, Phone, Search, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";

export interface RouteCardItem {
  id: string;
  name: string;
  vehicleNo: string | null;
  makeModel: string | null;
  fuelType: string | null;
  driverName: string | null;
  driverPhone: string | null;
  capacity: number;
  stopsCount: number;
  studentRiders: number;
  staffRiders: number;
  insuranceExpiry: string | null;
  fitnessExpiry: string | null;
}

function paperStatus(iso: string | null): { label: string; tone: "ok" | "warn" | "bad" | "neutral" } {
  if (!iso) return { label: "Not set", tone: "neutral" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { label: "Not set", tone: "neutral" };
  const days = Math.ceil((d.getTime() - Date.now()) / 86_400_000);
  const short = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  if (days < 0) return { label: `Expired (${short})`, tone: "bad" };
  if (days <= 30) return { label: `${days}d left`, tone: "warn" };
  return { label: short, tone: "ok" };
}

/** Searchable card grid of campus bus routes & vehicles. Clicking a route reveals its stops and riders. */
export function RouteCardGrid({ routes }: { routes: RouteCardItem[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "alerts" | "full">("all");

  const enriched = useMemo(
    () =>
      routes.map((r) => {
        const total = r.studentRiders + r.staffRiders;
        const pct = r.capacity > 0 ? Math.min(100, Math.round((total / r.capacity) * 100)) : 0;
        const ins = paperStatus(r.insuranceExpiry);
        const fit = paperStatus(r.fitnessExpiry);
        const hasAlert = ins.tone === "bad" || ins.tone === "warn" || fit.tone === "bad" || fit.tone === "warn";
        const isFull = total >= r.capacity && r.capacity > 0;
        return { ...r, total, pct, ins, fit, hasAlert, isFull };
      }),
    [routes]
  );

  const alertCount = enriched.filter((r) => r.hasAlert).length;
  const fullCount = enriched.filter((r) => r.isFull).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched.filter((r) => {
      if (filter === "alerts" && !r.hasAlert) return false;
      if (filter === "full" && !r.isFull) return false;
      if (!q) return true;
      return [r.name, r.vehicleNo, r.driverName, r.driverPhone, r.makeModel]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [enriched, query, filter]);

  return (
    <div className="flex flex-col gap-4" style={tintStyle("transport")}>
      <div className="cos-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-muted)]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search route, bus number, or driver…"
            className="o-input !py-2 !pl-9 !text-[13px]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "all" as const, label: `All (${routes.length})` },
            { key: "full" as const, label: `At capacity (${fullCount})` },
            { key: "alerts" as const, label: `Paper alerts (${alertCount})` },
          ].map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setFilter(b.key)}
              className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                filter === b.key
                  ? "border-[var(--m-ink)] bg-[var(--m-ink)] text-[#fff]"
                  : "border-[var(--m-rule)] bg-[#fff] text-[var(--m-muted)] hover:border-[var(--m-accent)] hover:text-[var(--m-ink)]"
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="cos-card p-10 text-center text-[13.5px] text-[var(--m-muted)]">
          No routes match your search or filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((r) => {
            const vacant = Math.max(0, r.capacity - r.total);
            return (
              <Link
                key={r.id}
                href={`/org/campus/transport/routes/${r.id}`}
                className="cos-card cos-lift group flex h-full flex-col gap-4 p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="cos-chip h-11 w-11 shrink-0 rounded-[12px]">
                      <Bus size={20} strokeWidth={2} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate font-lp-display text-[16.5px] font-semibold leading-snug text-[var(--m-ink)] group-hover:text-[var(--m-accent-ink)]">
                        {r.name}
                      </h3>
                      <p className="cos-mono mt-0.5 truncate text-[12px] font-semibold text-[var(--t-fg)]">
                        {r.vehicleNo ?? "Bus no. not set"}
                      </p>
                      {(r.makeModel || r.fuelType) && (
                        <p className="truncate text-[11.5px] capitalize text-[var(--m-muted)]">
                          {[r.makeModel, r.fuelType].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>
                  {r.total > r.capacity ? (
                    <Pill tone="bad">Over by {r.total - r.capacity}</Pill>
                  ) : r.hasAlert ? (
                    <Pill tone={r.ins.tone === "bad" || r.fit.tone === "bad" ? "bad" : "warn"}>Paper alert</Pill>
                  ) : (
                    <Pill tone="ok">Active</Pill>
                  )}
                </div>

                {/* Driver info strip */}
                <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--m-rule)] bg-[#faf9f5] px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="cos-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--m-off)]">Driver</p>
                    <p className="truncate text-[13.5px] font-semibold text-[var(--m-ink)]">
                      {r.driverName ?? "Not assigned"}
                    </p>
                  </div>
                  {r.driverPhone && (
                    <span className="cos-mono inline-flex shrink-0 items-center gap-1 rounded-md bg-[#fff] px-2 py-1 text-[11px] font-semibold text-[#4361ee] ring-1 ring-[var(--m-rule)]">
                      <Phone size={11} aria-hidden="true" />
                      {r.driverPhone}
                    </span>
                  )}
                </div>

                {/* Metrics row */}
                <div className="grid grid-cols-3 divide-x divide-[var(--m-rule)] rounded-[12px] border border-[var(--m-rule)] text-center">
                  <div className="py-2">
                    <p className="cos-num text-[17px] leading-none text-[var(--m-ink)]">{r.stopsCount}</p>
                    <p className="mt-1 inline-flex items-center gap-0.5 text-[10.5px] text-[var(--m-muted)]">
                      <MapPin size={10} aria-hidden="true" /> Stops
                    </p>
                  </div>
                  <div className="py-2">
                    <p className="cos-num text-[17px] leading-none text-[var(--m-ink)]">{r.total}</p>
                    <p className="mt-1 inline-flex items-center gap-0.5 text-[10.5px] text-[var(--m-muted)]">
                      <Users size={10} aria-hidden="true" /> Riders
                    </p>
                  </div>
                  <div className="py-2">
                    <p className={`cos-num text-[17px] leading-none ${vacant === 0 ? "text-[#b42318]" : "text-[#4361ee]"}`}>
                      {vacant}
                    </p>
                    <p className="mt-1 text-[10.5px] text-[var(--m-muted)]">Vacant</p>
                  </div>
                </div>

                {/* Occupancy bar */}
                <div>
                  <div className="flex items-center justify-between text-[11.5px] font-medium text-[var(--m-muted)]">
                    <span>
                      Seats filled ({r.studentRiders} stu{r.staffRiders > 0 ? ` · ${r.staffRiders} staff` : ""})
                    </span>
                    <span className="cos-mono font-semibold text-[var(--m-ink)]">
                      {r.total}/{r.capacity} ({r.pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--m-ground)]">
                    <div
                      className={`cos-bar h-full rounded-full ${
                        r.total > r.capacity ? "bg-[#dc2626]" : r.pct >= 90 ? "bg-[#d97706]" : "bg-[#4361ee]"
                      }`}
                      style={{ width: `${r.pct}%` }}
                    />
                  </div>
                </div>

                {/* Compliance papers */}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3 text-[11.5px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1 font-medium ${r.ins.tone === "bad" ? "text-[#b42318]" : r.ins.tone === "warn" ? "text-[#a14b07]" : "text-[var(--m-muted)]"}`}>
                      {r.ins.tone === "bad" || r.ins.tone === "warn" ? <ShieldAlert size={12} aria-hidden="true" /> : <ShieldCheck size={12} aria-hidden="true" />}
                      Ins: {r.ins.label}
                    </span>
                    <span className="text-[var(--m-off)]">·</span>
                    <span className={`font-medium ${r.fit.tone === "bad" ? "text-[#b42318]" : r.fit.tone === "warn" ? "text-[#a14b07]" : "text-[var(--m-muted)]"}`}>
                      Fit: {r.fit.label}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--m-accent-ink)] group-hover:text-[var(--m-ink)]">
                    Stops &amp; riders <ArrowRight size={12.5} aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
