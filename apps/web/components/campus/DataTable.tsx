"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from "lucide-react";
import { Pill } from "@/components/org/ui";

export interface TableCol { key: string; label: string }
type Cell = string | number | boolean | null;
export type TableRow = Record<string, Cell>;

const MONEY = new Set(["gross", "deductions", "net", "spent", "total", "damage_charge", "amount_due", "amount_paid", "amount", "fine", "net", "estimated_amount", "approved_amount", "beds_cost"]);
const NUMERIC = new Set(["lop_days", "expenses", "on_shelf", "days_late", "late_days", "sgpa", "credits_earned", "pct", "held", "attended", "present", "other", "days", "rooms", "beds", "members", "permissions", "students", "registered", "seats", "enrolled", "copies", "capacity", "seq", "semester", "period", "score", "merit_rank", "ctc_lpa", "payslips", "duration_years", "credits"]);
const OK = /^(active|paid|pass|passed|enrolled|admitted|resolved|completed|present|verified|accepted|approved|yes)/i;
const WARN = /^(due|open|pending|submitted|ongoing|offered|waitlisted|registration|planned|invited|draft|partial)/i;
const BAD = /^(fail|failed|rejected|overdue|absent|cancelled|declined|withdrawn|suspended|no$|left)/i;
const tone = (v: string) => (OK.test(v) ? "ok" : BAD.test(v) ? "bad" : WARN.test(v) ? "warn" : "neutral");
const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const dateish = /^\d{4}-\d{2}-\d{2}(T|$)/;

function fmtDate(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function Cellv({ k, v }: { k: string; v: Cell }) {
  if (v === null || v === "") return <span className="text-app-muted">—</span>;
  if (typeof v === "boolean") return <>{v ? "Yes" : "No"}</>;
  if (MONEY.has(k)) return <>₹{Number(v).toLocaleString("en-IN")}</>;
  if (k === "pct") return <>{v}%</>;
  if (k === "status" || k === "result" || k === "residence" || k === "state") return <Pill tone={tone(String(v))}>{pretty(String(v))}</Pill>;
  if (typeof v === "string" && dateish.test(v)) return <>{fmtDate(v)}</>;
  return <>{typeof v === "number" ? v.toLocaleString("en-IN") : String(v)}</>;
}

export function DataTable({ columns, rows, noun = "rows" }: { columns: TableCol[]; rows: TableRow[]; noun?: string }) {
  const [q, setQ] = useState("");
  const [visible, setVisible] = useState(100);
  const needle = q.trim().toLowerCase();
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const filtered = useMemo(() => (needle ? rows.filter((r) => columns.some((c) => String(r[c.key] ?? "").toLowerCase().includes(needle))) : rows), [rows, columns, needle]);

  const shown = useMemo(() => {
    if (!sort) return filtered;
    const { key, desc } = sort;
    const numeric = NUMERIC.has(key) || MONEY.has(key);
    const compare = new Intl.Collator("en-IN", { numeric: true, sensitivity: "base" }).compare;
    return [...filtered].sort((a, b) => {
      const x = a[key], y = b[key];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      const order = numeric ? Number(x) - Number(y) : compare(String(x), String(y));
      return desc ? -order : order;
    });
  }, [filtered, sort]);

  return (
    <div className="cos-panel campus-records overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] bg-[#fff] px-4 py-3">
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search this table</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-off)]" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setVisible(100); }} placeholder="Search records…" className="o-input !w-full !rounded-[10px] !pl-9 !text-[13px]" />
        </label>
        <label className="record-sort">
          <span className="sr-only">Sort records by</span>
          <select value={sort?.key ?? ""} onChange={(event) => {
            setSort(event.target.value ? { key: event.target.value, desc: false } : null);
            setVisible(100);
          }}>
            <option value="">Sort by</option>
            {columns.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {sort && <button type="button" className="record-sort" aria-label={sort.desc ? "Sort ascending" : "Sort descending"}
          onClick={() => { setSort({ ...sort, desc: !sort.desc }); setVisible(100); }}>
          {sort.desc ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
        </button>}
        <p className="cos-mono text-[12px] font-medium text-[var(--m-muted)]" aria-live="polite">{needle ? `${shown.length} of ${rows.length} ${noun}` : `${rows.length.toLocaleString("en-IN")} ${noun}`}</p>
      </div>
      {shown.length === 0 ? (
        <div role="status" className="px-4 py-10 text-center text-sm text-app-muted">
          {needle ? <>
            <p>No matching records</p>
            <button type="button" className="mt-2 font-semibold text-[var(--m-accent-ink)] underline" onClick={() => setQ("")}>Clear search</button>
          </> : "No records in this view."}
        </div>
      ) : (
        <div className="sm:max-h-[68vh] overflow-auto">
          <table className="w-full min-w-[680px] text-left text-[13px]">
            <thead className="sticky top-0 z-10 border-b border-[var(--m-rule)] bg-[#faf9f5]">
              <tr className="text-[var(--m-muted)]">
                {columns.map(({ key, label }) => {
                  const active = sort?.key === key;
                  const Icon = active ? (sort.desc ? ArrowDown : ArrowUp) : ChevronsUpDown;
                  return (
                    <th key={key} scope="col" aria-sort={active ? (sort.desc ? "descending" : "ascending") : undefined}>
                      <button type="button" className={NUMERIC.has(key) || MONEY.has(key) ? "justify-end" : ""}
                        onClick={() => {
                          setSort({ key, desc: active ? !sort.desc : false });
                          setVisible(100);
                        }}>
                        {label}<Icon size={14} aria-hidden />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, visible).map((r, i) => {
                const person = r.sid ? `/org/campus/students/${r.sid}` : r.stid ? `/org/campus/faculty/${r.stid}` : null;
                const hrefFor = (k: string): string | null => (k === "full_name" && r.sal ? `/org/campus/finance/salary/${r.sal}` : (k === "title" || k === "expense_no") && r.xid ? `/org/campus/finance/expenses/${r.xid}` : k === "month" && r.pid ? `/org/campus/finance/payroll/${r.pid}` : k === "full_name" || k === "student" ? person : k === "title" ? (r.bid ? `/org/campus/library/books/${r.bid}` : null) : k === "name" || k === "route" ? (r.rid ? `/org/campus/transport/routes/${r.rid}` : null) : null);
                return (
                  <tr key={i} className="border-t border-[var(--m-rule)]/65 transition-colors hover:bg-[var(--m-accent-soft)]/45">
                    {columns.map((c) => {
                      const right = NUMERIC.has(c.key) || MONEY.has(c.key) || c.key === "pct";
                      const href = hrefFor(c.key);
                      const monoCol = c.key === "roll_no" || c.key === "admission_no" || c.key === "employee_no" || c.key === "expense_no" || c.key === "application_no" || c.key === "code";
                      return (
                        <td key={c.key} data-label={c.label} className={`px-4 py-2.5 text-[var(--m-ink)] ${right ? "text-right tabular-nums" : ""} ${monoCol ? "cos-mono text-[12px] text-[var(--m-muted)]" : ""}`}>
                          <div className="record-value">
                          {href ? (
                            <Link href={href} className="inline-flex items-center gap-2.5 whitespace-nowrap font-semibold transition-colors hover:text-[var(--m-accent-ink)]">
                              <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] bg-[var(--m-accent-soft)] text-[11px] font-bold text-[var(--m-accent-ink)]">{String(r[c.key] ?? "?").trim().charAt(0).toUpperCase()}</span>
                              {String(r[c.key] ?? "")}
                            </Link>
                          ) : (
                            <Cellv k={c.key} v={r[c.key] ?? null} />
                          )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {shown.length > visible && (
        <div className="border-t border-[var(--m-rule)] bg-[#faf9f5]/60 px-4 py-3 text-center">
          <button type="button" onClick={() => setVisible((v) => v + 100)} className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-5 py-1.5 text-[12.5px] font-semibold text-[var(--m-ink)] transition-colors hover:border-[var(--m-accent)] hover:text-[var(--m-accent-ink)]">Show {Math.min(100, shown.length - visible)} more ({shown.length - visible} left)</button>
        </div>
      )}
    </div>
  );
}
