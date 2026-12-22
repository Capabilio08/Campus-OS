"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, MessageSquareWarning, X } from "lucide-react";

const POLL_MS = 30_000;
const SEEN_KEY = "cos:dismissed-hostel-complaint";

interface LatestComplaint {
  id: string;
  fullName: string;
  block: string | null;
  roomNo: string | null;
  category: string;
  body: string;
  createdAt: string;
}

/** Floating live popup alert across Campus OS whenever a student files a new open hostel complaint. */
export function HostelComplaintPopup() {
  const [data, setData] = useState<{ openCount: number; latest: LatestComplaint } | null>(null);

  useEffect(() => {
    let stopped = false;

    async function load() {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/campus/hostel/complaints-summary", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as { openCount?: number; latest?: LatestComplaint | null };
        if (stopped) return;
        const latest = json.latest;
        if (!latest || !json.openCount) {
          setData(null);
          return;
        }
        let dismissedId: string | null = null;
        try {
          dismissedId = sessionStorage.getItem(SEEN_KEY);
        } catch {
          dismissedId = null;
        }
        if (dismissedId === latest.id) {
          setData(null);
          return;
        }
        setData({ openCount: json.openCount, latest });
      } catch {
        // ignore transient network errors
      }
    }

    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("focus", load);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("focus", load);
    };
  }, []);

  if (!data) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(SEEN_KEY, data.latest.id);
    } catch {
      // ignore storage errors
    }
    setData(null);
  };

  const { latest, openCount } = data;
  const loc = [latest.block ? `Block ${latest.block}` : null, latest.roomNo ? `Room ${latest.roomNo}` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <aside
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-40 w-[360px] max-w-[calc(100vw-2.5rem)] rounded-2xl border border-[#f5d8aa] bg-[#fff] p-4 shadow-[0_18px_40px_-14px_rgba(13,27,30,0.28)]"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#fef4e6] text-[#b45309]">
          <MessageSquareWarning size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="cos-mono rounded-full bg-[#fef4e6] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#a14b07]">
              {openCount} open hostel {openCount === 1 ? "complaint" : "complaints"}
            </span>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss complaint alert"
              className="grid h-6 w-6 place-items-center rounded-md text-[var(--m-muted)] hover:bg-[var(--m-ground)] hover:text-[var(--m-ink)]"
            >
              <X size={14} />
            </button>
          </div>
          <p className="mt-1.5 truncate text-[13.5px] font-semibold text-[var(--m-ink)]">
            {latest.fullName}
            <span className="ml-1.5 text-[11px] font-medium uppercase text-[#4361ee]">· {latest.category}</span>
          </p>
          {loc && <p className="cos-mono text-[11px] text-[var(--m-muted)]">{loc}</p>}
          <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-[var(--m-muted)]">{latest.body}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Link
              href="/org/campus/hostel?v=complaints"
              onClick={dismiss}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0c1020] px-3 py-1.5 text-[12px] font-semibold text-[#fff] transition-colors hover:bg-[#4361ee]"
            >
              Open complaints <ArrowRight size={12.5} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={dismiss}
              className="text-[11.5px] font-medium text-[var(--m-muted)] hover:text-[var(--m-ink)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
