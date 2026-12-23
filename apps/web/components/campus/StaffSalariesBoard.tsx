"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Search } from "lucide-react";
import { Pill } from "@/components/org/ui";

export interface StaffSalaryCardItem {
  id: string;
  fullName: string;
  employeeNo: string | null;
  designation: string | null;
  department: string | null;
  isSet: boolean;
  gross: number;
  deductions: number;
}

const inr = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Filterable Staff Salaries board: defaults to "Needs salary" so completed staff move cleanly out of the pending queue. */
export function StaffSalariesBoard({ rows }: { rows: StaffSalaryCardItem[] }) {
  const unsetCount = useMemo(() => rows.filter((r) => !r.isSet).length, [rows]);
  const setCount = rows.length - unsetCount;
  const [filter, setFilter] = useState<"unset" | "set" | "all">(unsetCount > 0 ? "unset" : "all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "unset" && r.isSet) return false;
      if (filter === "set" && !r.isSet) return false;
      if (!q) return true;
      return [r.fullName, r.employeeNo, r.designation, r.department]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, filter, query]);

  return (
    <div className="flex flex-col gap-4">
      <div className="cos-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[13px]">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="ok">{setCount} configured</Pill>
          <Pill tone={unsetCount > 0 ? "warn" : "neutral"}>{unsetCount} pending</Pill>
          <span className="text-[var(--m-muted)]">
            Once you save a staff member&apos;s salary, they move out of <strong>Needs salary</strong> into <strong>Salary set</strong>.
          </span>
        </div>
        <Link href="/org/campus/finance?v=payroll" className="inline-flex items-center gap-1 font-semibold text-[var(--m-accent-ink)] hover:text-[var(--m-ink)]">
          Go to Salary runs <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>

      <div className="cos-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="relative min-w-[220px] max-w-sm flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-muted)]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search staff name, emp. no., or dept…"
            className="o-input !py-2 !pl-9 !text-[13px]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "unset" as const, label: `Needs salary (${unsetCount})` },
            { key: "set" as const, label: `Salary set (${setCount})` },
            { key: "all" as const, label: `All staff (${rows.length})` },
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
        <div className="cos-card flex flex-col items-center gap-2 border-dashed p-10 text-center">
          <CheckCircle2 size={22} className="text-[#4361ee]" aria-hidden="true" />
          <p className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">
            {filter === "unset" && unsetCount === 0
              ? "Every active staff member has a salary configured"
              : "No staff members match your search or filter"}
          </p>
          <p className="text-[12.5px] text-[var(--m-muted)]">
            {filter === "unset" && unsetCount === 0
              ? "You can switch to 'Salary set' to edit anyone or run payroll under Salary runs."
              : "Try clearing the search box or switching tabs above."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((r) => {
            const net = Math.max(0, r.gross - r.deductions);
            return (
              <Link
                key={r.id}
                href={`/org/campus/finance/salary/${r.id}`}
                className="cos-card cos-lift flex h-full flex-col gap-3 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{r.fullName}</h3>
                    <p className="truncate text-[12px] text-[var(--m-muted)]">
                      {r.designation ?? "Staff"}{r.department ? ` · ${r.department}` : ""}
                    </p>
                    {r.employeeNo && <p className="cos-mono text-[10.5px] text-[var(--m-off)]">{r.employeeNo}</p>}
                  </div>
                  <Pill tone={r.isSet ? "ok" : "warn"}>{r.isSet ? "Set" : "Not set"}</Pill>
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-[var(--m-rule)] pt-2.5">
                  <div>
                    <p className="cos-num text-[17px] leading-none text-[var(--m-ink)]">{inr(r.gross)}</p>
                    <p className="mt-0.5 text-[10.5px] text-[var(--m-muted)]">
                      {r.isSet ? `Net est. ${inr(net)}/mo` : "Gross / month"}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#eef1fb] px-2.5 py-1 text-[11.5px] font-semibold text-[#0c1020]">
                    {r.isSet ? "Edit salary" : "Set salary"} <ArrowRight size={12} aria-hidden="true" />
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
