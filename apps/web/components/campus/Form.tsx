"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FormState } from "@/lib/campus/auth";

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="font-lp-body text-[13px] font-bold text-app-charcoal">{label}</span>
      {children}
      {hint && <span className="font-lp-body text-[12px] text-app-muted">{hint}</span>}
    </label>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="rounded-xl border border-[#e8b4b8] bg-[#fde8ea] px-4 py-3 font-lp-body text-[13.5px] font-bold text-[#b4141f]">{state.error}</p>;
  if (state.ok) return <p role="status" className="rounded-xl border border-[#a9d8b8] bg-[#e1f3e7] px-4 py-3 font-lp-body text-[13.5px] font-bold text-[#1f6b3a]">{state.ok}</p>;
  return null;
}

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return <button type="submit" disabled={pending} className="o-btn">{pending ? "Saving…" : children}</button>;
}

/** Search-as-you-type for a student or staff member. Puts the chosen id in a hidden input named `name`. */
export function PersonPicker({ kind, name, label, required }: { kind: "student" | "staff" | "book"; name: string; label: string; required?: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; sub: string }[]>([]);
  const [picked, setPicked] = useState<{ id: string; name: string; sub: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function handleQueryChange(next: string) {
    setQ(next);
    if (timer.current) clearTimeout(timer.current);
    const trimmed = next.trim();
    if (trimmed.length < 1) {
      setResults([]);
      setLoading(false);
      setSearched(false);
      return;
    }
    setLoading(true);
    setSearched(false);
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/campus/people?kind=${kind}&q=${encodeURIComponent(trimmed)}`);
        const data = r.ok ? ((await r.json()) as { results: typeof results }).results : [];
        setResults(data);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
        setSearched(true);
      }
    }, 200);
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-[var(--m-ink)]">{label}</span>
      <input type="hidden" name={name} value={picked?.id ?? ""} required={required} />
      {picked ? (
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--m-accent)]/45 bg-[var(--m-accent-soft)]/55 px-3.5 py-2.5 text-[13.5px]">
          <span className="min-w-0 truncate">
            <span className="font-semibold text-[var(--m-ink)]">{picked.name}</span>{" "}
            <span className="cos-mono text-[12px] text-[var(--m-muted)]">{picked.sub}</span>
          </span>
          <button
            type="button"
            onClick={() => { setPicked(null); setQ(""); setSearched(false); }}
            className="shrink-0 text-[12px] font-semibold text-[var(--m-accent-ink)] underline"
          >
            Change
          </button>
        </div>
      ) : (
        <div className="relative">
          <input
            value={q}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") { setResults([]); setSearched(false); }
            }}
            placeholder={
              kind === "student"
                ? "Type a student name, roll number, admission number, or email"
                : kind === "book"
                  ? "Type a title, author or ISBN"
                  : "Type a name or employee number"
            }
            className="o-input w-full"
            autoComplete="off"
          />
          {(loading || results.length > 0 || (searched && q.trim().length > 0)) && (
            <div className="absolute left-0 right-0 z-40 mt-1.5 max-h-72 overflow-auto rounded-[12px] border border-[var(--m-rule)] bg-[#fff] p-1.5 shadow-[0_18px_40px_-14px_rgba(13,27,30,0.28)]">
              {loading ? (
                <p className="px-3 py-2.5 text-[12.5px] text-[var(--m-muted)]">Searching…</p>
              ) : results.length > 0 ? (
                <ul role="listbox" aria-label={`Matching ${kind}s`}>
                  {results.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => { setPicked(r); setResults([]); setSearched(false); }}
                        className="flex w-full flex-col rounded-[9px] px-3 py-2 text-left transition-colors hover:bg-[var(--m-accent-soft)]"
                      >
                        <span className="text-[13.5px] font-semibold text-[var(--m-ink)]">{r.name}</span>
                        <span className="cos-mono truncate text-[11.5px] text-[var(--m-muted)]">{r.sub}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3 py-2.5 text-[12.5px] text-[var(--m-muted)]">
                  No matching {kind} found for “{q.trim()}”.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
