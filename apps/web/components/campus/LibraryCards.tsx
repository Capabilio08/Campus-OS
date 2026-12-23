"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, BookOpen, CheckCircle2, MapPin, Search, User } from "lucide-react";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { markFinePaidAction } from "@/app/org/campus/library/actions";

export interface BookCardItem {
  id: string;
  title: string;
  author: string;
  category: string;
  kept: string;
  copies: number;
  onShelf: number;
}

export interface LoanCardItem {
  id: string;
  bookId: string;
  studentId: string | null;
  title: string;
  borrower: string;
  issuedOn: string | null;
  dueOn: string | null;
  returnedOn: string | null;
  state: "out" | "overdue" | "returned";
  timing: string;
  condition: string | null;
  fine: number;
}

export interface OverdueCardItem {
  id: string;
  bookId: string;
  studentId: string | null;
  title: string;
  borrower: string;
  dueOn: string | null;
  daysLate: number;
  fine: number;
}

export interface FineCardItem {
  id: string;
  bookId: string;
  studentId: string | null;
  title: string;
  borrower: string;
  returnedOn: string | null;
  lateDays: number;
  fine: number;
  damageCharge: number;
  condition: string | null;
}

const fmt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};
const inr = (v: number) => `₹${v.toLocaleString("en-IN")}`;
const initials = (s: string) =>
  s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "•";

function SearchBar({
  value,
  onChange,
  placeholder,
  countText,
  extra,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  countText: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="cos-card flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex flex-1 flex-wrap items-center gap-2.5">
        <label className="relative min-w-[220px] max-w-sm flex-1">
          <span className="sr-only">Search library</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-off)]" aria-hidden="true" />
          <input
            type="search"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="o-input !w-full !rounded-[10px] !pl-9 !text-[13px]"
          />
        </label>
        {extra}
      </div>
      <p className="cos-mono text-[12px] font-medium text-[var(--m-muted)]" aria-live="polite">
        {countText}
      </p>
    </div>
  );
}

// ------------------------------------------------------------ Catalogue Cards
export function BookCardGrid({ rows, categories }: { rows: BookCardItem[]; categories: string[] }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [visible, setVisible] = useState(48);

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (cat && r.category !== cat) return false;
        if (!needle) return true;
        return (
          r.title.toLowerCase().includes(needle) ||
          r.author.toLowerCase().includes(needle) ||
          r.category.toLowerCase().includes(needle) ||
          r.kept.toLowerCase().includes(needle)
        );
      }),
    [rows, cat, needle]
  );

  return (
    <div className="flex flex-col gap-5" style={tintStyle("library")}>
      <SearchBar
        value={q}
        onChange={(v) => { setQ(v); setVisible(48); }}
        placeholder="Search title, author, shelf…"
        countText={`${filtered.length.toLocaleString("en-IN")} titles`}
        extra={
          categories.length > 0 && (
            <select
              value={cat}
              aria-label="Filter category"
              onChange={(e) => { setCat(e.target.value); setVisible(48); }}
              className="o-input !w-auto min-w-[170px] !rounded-[10px] !text-[13px]"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )
        }
      />

      {filtered.length === 0 ? (
        <div className="cos-card border-dashed px-6 py-12 text-center text-[13.5px] text-[var(--m-muted)]">
          No books match your filter.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.slice(0, visible).map((b) => {
              const availPct = b.copies > 0 ? Math.max(0, Math.min(100, Math.round((b.onShelf / b.copies) * 100))) : 0;
              const tone = b.onShelf === 0 ? "bad" : b.onShelf <= 1 ? "warn" : "ok";
              const barColor = b.onShelf === 0 ? "bg-[#dc2626]" : b.onShelf <= 1 ? "bg-[#d97706]" : "bg-[#4361ee]";
              return (
                <Link
                  key={b.id}
                  href={`/org/campus/library/books/${b.id}`}
                  className="cos-card cos-lift group flex h-full flex-col gap-3.5 p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="cos-chip h-10 w-10 shrink-0 rounded-[11px]">
                      <BookOpen size={17} strokeWidth={2} />
                    </span>
                    <Pill tone={tone}>{b.onShelf > 0 ? `${b.onShelf} on shelf` : "All issued"}</Pill>
                  </div>
                  <div className="min-w-0">
                    <h3 className="line-clamp-2 font-lp-display text-[15.5px] font-semibold leading-snug text-[var(--m-ink)] group-hover:text-[var(--m-accent-ink)]">
                      {b.title}
                    </h3>
                    <p className="mt-1 truncate text-[12.5px] text-[var(--m-muted)]">{b.author}</p>
                  </div>
                  <div className="mt-auto flex flex-col gap-2 border-t border-[var(--m-rule)] pt-3">
                    <div className="flex items-center justify-between text-[11.5px] text-[var(--m-muted)]">
                      <span className="truncate">{b.category}</span>
                      <span className="cos-mono font-semibold text-[var(--m-ink)]">{b.onShelf}/{b.copies}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--m-ground)]">
                      <div className={`cos-bar h-full rounded-full ${barColor}`} style={{ width: `${availPct}%` }} />
                    </div>
                    {b.kept && (
                      <p className="flex items-center gap-1 truncate text-[11.5px] text-[var(--m-muted)]">
                        <MapPin size={12} className="shrink-0 text-[var(--m-off)]" aria-hidden="true" />
                        {b.kept}
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
          {filtered.length > visible && (
            <div className="text-center">
              <button type="button" onClick={() => setVisible((v) => v + 48)} className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-5 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]">
                Show 48 more ({filtered.length - visible} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Loans Log Cards
export function LoanCardGrid({ rows }: { rows: LoanCardItem[] }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState<"all" | "out" | "overdue" | "returned">("all");
  const [visible, setVisible] = useState(48);

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (state !== "all" && r.state !== state) return false;
        if (!needle) return true;
        return r.title.toLowerCase().includes(needle) || r.borrower.toLowerCase().includes(needle);
      }),
    [rows, state, needle]
  );

  return (
    <div className="flex flex-col gap-5" style={tintStyle("library")}>
      <SearchBar
        value={q}
        onChange={(v) => { setQ(v); setVisible(48); }}
        placeholder="Search book or borrower…"
        countText={`${filtered.length.toLocaleString("en-IN")} loans`}
        extra={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "All"],
                ["out", "Out"],
                ["overdue", "Overdue"],
                ["returned", "Returned"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => { setState(k); setVisible(48); }}
                className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                  state === k
                    ? "border-[var(--m-ink)] bg-[var(--m-ink)] text-[#fff]"
                    : "border-[var(--m-rule)] bg-[#fff] text-[var(--m-muted)] hover:border-[var(--m-accent)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {filtered.length === 0 ? (
        <div className="cos-card border-dashed px-6 py-12 text-center text-[13.5px] text-[var(--m-muted)]">
          No loan records match your filter.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, visible).map((r) => {
              const tone = r.state === "overdue" ? "bad" : r.state === "out" ? "info" : "ok";
              return (
                <article key={r.id} className="cos-card flex h-full flex-col gap-3.5 p-5 transition-colors hover:border-[var(--m-accent)]">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/org/campus/library/books/${r.bookId}`} className="line-clamp-2 font-lp-display text-[15.5px] font-semibold leading-snug text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">
                      {r.title}
                    </Link>
                    <Pill tone={tone}>{r.timing}</Pill>
                  </div>

                  <div className="flex items-center gap-2.5 text-[13px]">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] bg-[var(--m-accent-soft)] text-[10.5px] font-bold text-[var(--m-accent-ink)]">
                      {initials(r.borrower)}
                    </span>
                    {r.studentId ? (
                      <Link href={`/org/campus/students/${r.studentId}`} className="truncate font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">
                        {r.borrower}
                      </Link>
                    ) : (
                      <span className="truncate font-medium text-[var(--m-ink)]">{r.borrower}</span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-[var(--m-rule)] rounded-[10px] border border-[var(--m-rule)] bg-[#faf9f5] text-center">
                    <div className="px-1 py-2">
                      <p className="cos-mono text-[10.5px] font-semibold text-[var(--m-ink)]">{fmt(r.issuedOn)}</p>
                      <p className="mt-0.5 text-[10px] text-[var(--m-muted)]">Issued</p>
                    </div>
                    <div className="px-1 py-2">
                      <p className={`cos-mono text-[10.5px] font-semibold ${r.state === "overdue" ? "text-[#b42318]" : "text-[var(--m-ink)]"}`}>{fmt(r.dueOn)}</p>
                      <p className="mt-0.5 text-[10px] text-[var(--m-muted)]">Due</p>
                    </div>
                    <div className="px-1 py-2">
                      <p className="cos-mono text-[10.5px] font-semibold text-[var(--m-ink)]">{fmt(r.returnedOn)}</p>
                      <p className="mt-0.5 text-[10px] text-[var(--m-muted)]">Returned</p>
                    </div>
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-[var(--m-rule)] pt-3 text-[12px]">
                    <span className="capitalize text-[var(--m-muted)]">{r.condition ? `Condition: ${r.condition}` : "Active loan"}</span>
                    <span className={`cos-mono font-semibold ${r.fine > 0 ? "text-[#a14b07]" : "text-[var(--m-muted)]"}`}>
                      {r.fine > 0 ? `Fine ${inr(r.fine)}` : "No fine"}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
          {filtered.length > visible && (
            <div className="text-center">
              <button type="button" onClick={() => setVisible((v) => v + 48)} className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-5 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]">
                Show 48 more ({filtered.length - visible} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Overdue Cards
export function OverdueCardGrid({ rows }: { rows: OverdueCardItem[] }) {
  const [q, setQ] = useState("");
  const [visible, setVisible] = useState(48);
  const needle = q.trim().toLowerCase();
  const filtered = useMemo(
    () => (needle ? rows.filter((r) => r.title.toLowerCase().includes(needle) || r.borrower.toLowerCase().includes(needle)) : rows),
    [rows, needle]
  );
  const totalFine = filtered.reduce((s, r) => s + r.fine, 0);

  return (
    <div className="flex flex-col gap-5" style={tintStyle("library")}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Overdue books</p>
          <p className="cos-num mt-1 text-[26px] text-[#b42318]">{filtered.length.toLocaleString("en-IN")}</p>
        </div>
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Accruing late fees</p>
          <p className="cos-num mt-1 text-[26px] text-[#a14b07]">{inr(totalFine)}</p>
        </div>
        <div className="cos-kpi-panel col-span-2 p-4 sm:col-span-1">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Oldest overdue</p>
          <p className="cos-num mt-1 text-[26px] text-[var(--m-ink)]">
            {filtered.length ? `${Math.max(...filtered.map((r) => r.daysLate))}d` : "0d"}
          </p>
        </div>
      </div>

      <SearchBar
        value={q}
        onChange={(v) => { setQ(v); setVisible(48); }}
        placeholder="Search overdue book or borrower…"
        countText={`${filtered.length} overdue`}
      />

      {filtered.length === 0 ? (
        <div className="cos-card border-dashed px-6 py-12 text-center text-[13.5px] text-[var(--m-muted)]">
          No overdue books match your search.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, visible).map((r) => (
              <article key={r.id} className="cos-card flex h-full flex-col gap-3 p-5 hover:border-[#dc2626]/50">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/org/campus/library/books/${r.bookId}`} className="line-clamp-2 font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[#b42318]">
                    {r.title}
                  </Link>
                  <Pill tone="bad">{r.daysLate}d late</Pill>
                </div>
                <p className="flex items-center gap-2 text-[13px] text-[var(--m-muted)]">
                  <User size={13} className="shrink-0 text-[var(--m-off)]" aria-hidden="true" />
                  {r.studentId ? (
                    <Link href={`/org/campus/students/${r.studentId}`} className="truncate font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">
                      {r.borrower}
                    </Link>
                  ) : (
                    <span className="truncate font-medium text-[var(--m-ink)]">{r.borrower}</span>
                  )}
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-[var(--m-rule)] pt-3 text-[12px]">
                  <span className="inline-flex items-center gap-1 text-[var(--m-muted)]">
                    <AlertTriangle size={12.5} className="text-[#b42318]" aria-hidden="true" />
                    Due {fmt(r.dueOn)}
                  </span>
                  <span className="cos-num rounded-md bg-[#fdeeee] px-2 py-0.5 text-[13.5px] text-[#b42318]">
                    {inr(r.fine)}
                  </span>
                </div>
              </article>
            ))}
          </div>
          {filtered.length > visible && (
            <div className="text-center">
              <button type="button" onClick={() => setVisible((v) => v + 48)} className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-5 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]">
                Show 48 more ({filtered.length - visible} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Fines to Collect Cards
function CollectFineButton({ issueId, canEdit }: { issueId: string; canEdit: boolean }) {
  const [pending, start] = useTransition();
  if (!canEdit) return null;
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => { await markFinePaidAction(issueId); })}
      className="inline-flex items-center gap-1 rounded-lg bg-[var(--m-ink)] px-3 py-1.5 text-[11.5px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent)] disabled:opacity-50"
    >
      <CheckCircle2 size={12.5} aria-hidden="true" />
      {pending ? "Saving…" : "Mark paid"}
    </button>
  );
}

export function FineCardGrid({ rows, canEdit }: { rows: FineCardItem[]; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [visible, setVisible] = useState(48);
  const needle = q.trim().toLowerCase();
  const filtered = useMemo(
    () => (needle ? rows.filter((r) => r.title.toLowerCase().includes(needle) || r.borrower.toLowerCase().includes(needle)) : rows),
    [rows, needle]
  );
  const totalDue = filtered.reduce((s, r) => s + r.fine + r.damageCharge, 0);

  return (
    <div className="flex flex-col gap-5" style={tintStyle("library")}>
      <div className="grid grid-cols-2 gap-3">
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Unpaid fine records</p>
          <p className="cos-num mt-1 text-[26px] text-[var(--m-ink)]">{filtered.length.toLocaleString("en-IN")}</p>
        </div>
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Total to collect</p>
          <p className="cos-num mt-1 text-[26px] text-[#a14b07]">{inr(totalDue)}</p>
        </div>
      </div>

      <SearchBar
        value={q}
        onChange={(v) => { setQ(v); setVisible(48); }}
        placeholder="Search borrower or book…"
        countText={`${filtered.length} unpaid`}
      />

      {filtered.length === 0 ? (
        <div className="cos-card border-dashed px-6 py-12 text-center text-[13.5px] text-[var(--m-muted)]">
          No pending fines to collect.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, visible).map((r) => {
              const total = r.fine + r.damageCharge;
              return (
                <article key={r.id} className="cos-card flex h-full flex-col gap-3.5 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/org/campus/library/books/${r.bookId}`} className="line-clamp-2 font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">
                      {r.title}
                    </Link>
                    <span className="cos-num shrink-0 rounded-lg border border-[#f5d8aa] bg-[#fef4e6] px-2.5 py-1 text-[14px] text-[#a14b07]">
                      {inr(total)}
                    </span>
                  </div>
                  <p className="flex items-center gap-2 text-[13px] text-[var(--m-muted)]">
                    <User size={13} className="shrink-0 text-[var(--m-off)]" aria-hidden="true" />
                    {r.studentId ? (
                      <Link href={`/org/campus/students/${r.studentId}`} className="truncate font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">
                        {r.borrower}
                      </Link>
                    ) : (
                      <span className="truncate font-medium text-[var(--m-ink)]">{r.borrower}</span>
                    )}
                  </p>
                  <div className="grid grid-cols-3 divide-x divide-[var(--m-rule)] rounded-[10px] border border-[var(--m-rule)] bg-[#faf9f5] text-center">
                    <div className="py-2">
                      <p className="cos-num text-[15px] text-[var(--m-ink)]">{inr(r.fine)}</p>
                      <p className="text-[10px] text-[var(--m-muted)]">Late fee</p>
                    </div>
                    <div className="py-2">
                      <p className="cos-num text-[15px] text-[var(--m-ink)]">{inr(r.damageCharge)}</p>
                      <p className="text-[10px] text-[var(--m-muted)]">Damage</p>
                    </div>
                    <div className="py-2">
                      <p className="cos-num text-[15px] text-[var(--m-ink)]">{r.lateDays}d</p>
                      <p className="text-[10px] text-[var(--m-muted)]">Late</p>
                    </div>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3">
                    <span className="cos-mono text-[11px] text-[var(--m-muted)]">
                      Returned {fmt(r.returnedOn)}
                      {r.condition ? ` · ${r.condition}` : ""}
                    </span>
                    <CollectFineButton issueId={r.id} canEdit={canEdit} />
                  </div>
                </article>
              );
            })}
          </div>
          {filtered.length > visible && (
            <div className="text-center">
              <button type="button" onClick={() => setVisible((v) => v + 48)} className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-5 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]">
                Show 48 more ({filtered.length - visible} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
