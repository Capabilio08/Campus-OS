"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bus, GraduationCap, LayoutGrid, Search, UserCog, X } from "lucide-react";
import type { OmniHit } from "@/app/api/campus/search/route";

const GROUP_ICON = {
  Modules: LayoutGrid,
  Students: GraduationCap,
  "Staff & Faculty": UserCog,
  "Drivers & Routes": Bus,
} as const;

/** Live global omni-search across Students, Staff/Faculty, Drivers/Routes, and Campus OS Modules. */
export function OrgHeaderSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<OmniHit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onChange = (val: string) => {
    setQuery(val);
    if (timer.current) clearTimeout(timer.current);
    const trimmed = val.trim();
    if (!trimmed) {
      setHits([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    setOpen(true);
    setLoading(true);
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/campus/search?q=${encodeURIComponent(trimmed)}`);
        const json = (await res.json()) as { results?: OmniHit[] };
        setHits(json.results ?? []);
      } catch {
        setHits([]);
      } finally {
        setLoading(false);
      }
    }, 160);
  };

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    setHits([]);
    router.push(href);
  };

  const grouped = (["Modules", "Students", "Staff & Faculty", "Drivers & Routes"] as const)
    .map((g) => ({ group: g, items: hits.filter((h) => h.group === g) }))
    .filter((x) => x.items.length > 0);

  return (
    <div className="relative hidden min-w-0 lg:block">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (hits.length > 0) go(hits[0].href);
          else if (query.trim()) go(`/org/campus/students?q=${encodeURIComponent(query.trim())}`);
        }}
      >
        <span className="sr-only">Search students, staff, drivers, or modules</span>
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-muted)]" aria-hidden="true" />
        <input
          name="q"
          type="text"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => { if (query.trim()) setOpen(true); }}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          autoComplete="off"
          aria-label="Search students, staff, drivers, or modules"
          placeholder="Search students, staff, drivers, modules…"
          className="ws-pill h-9 w-56 rounded-[10px] border border-[var(--m-rule)] bg-[#fff] pl-9 pr-8 text-[13px] font-medium text-[var(--m-ink)] outline-none transition-[border-color,box-shadow,width] placeholder:text-[var(--m-muted)] focus-visible:border-[var(--m-accent)] focus-visible:ring-2 focus-visible:ring-[var(--m-accent)]/20 xl:w-72"
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(""); setHits([]); setOpen(false); }}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-[var(--m-muted)] hover:text-[var(--m-ink)]"
          >
            <X size={13} />
          </button>
        )}
      </form>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-[44px] z-50 max-h-[420px] w-[360px] max-w-[90vw] overflow-y-auto rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-2 shadow-[0_20px_44px_-12px_rgba(13,27,30,0.22)]"
        >
          {loading ? (
            <p className="px-3 py-4 text-center text-[12.5px] text-[var(--m-muted)]">Searching Campus OS…</p>
          ) : grouped.length === 0 ? (
            <p className="px-3 py-4 text-center text-[12.5px] text-[var(--m-muted)]">
              No matches for &ldquo;{query.trim()}&rdquo;
            </p>
          ) : (
            grouped.map(({ group, items }) => {
              const Icon = GROUP_ICON[group];
              return (
                <div key={group} className="mb-2 last:mb-0">
                  <p className="px-2.5 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--m-off)]">
                    {group}
                  </p>
                  {items.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        go(h.href);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[#eef1fb]"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--m-ground)] text-[#4361ee]">
                        <Icon size={14} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-[var(--m-ink)]">{h.title}</p>
                        <p className="truncate text-[11px] text-[var(--m-muted)]">{h.sub}</p>
                      </div>
                    </button>
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
