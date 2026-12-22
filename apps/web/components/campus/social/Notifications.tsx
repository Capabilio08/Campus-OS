"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, X } from "lucide-react";

interface Item { id: string; kind: string; text: string; post_id: string | null; created_at: string }

/** The bell, its list, and a pop-up the moment something new arrives (tagged, commented, followed, mentoring). Checks every 12 seconds. */
export function Notifications() {
  const router = useRouter();
  const [state, setState] = useState<{ items: Item[]; unread: number }>({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Item | null>(null);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/me/notifications", { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (!r) return;
    setState(r);
    if (seen.current === null) { seen.current = new Set((r.items as Item[]).map((i) => i.id)); return; } // what was already waiting is not a pop-up
    const fresh = (r.items as Item[]).find((i) => !seen.current!.has(i.id));
    (r.items as Item[]).forEach((i) => seen.current!.add(i.id));
    if (fresh) { setToast(fresh); router.refresh(); }
  }, [router]);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 12000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 8000); return () => clearTimeout(t); }, [toast]);

  async function read(body: object) {
    await fetch("/api/me/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    load();
  }
  const where = (n: Item) => (n.kind === "follow" ? "/me?show=following" : n.kind === "mentor" ? "/me/mentors" : "/me");

  return (
    <>
      <div className="relative">
        <button type="button" aria-label={`Notifications${state.unread ? `, ${state.unread} new` : ""}`} aria-expanded={open} onClick={() => setOpen(!open)} className="relative grid h-10 w-10 place-items-center rounded-full border border-[var(--m-rule)] bg-[#fff]">
          <Bell size={18} aria-hidden />{state.unread > 0 && <i className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-[#ff5701] px-1 text-center text-[11px] font-bold not-italic leading-[18px]">{state.unread}</i>}
        </button>
        {open && (
          <div className="absolute right-0 top-full z-30 mt-2 w-80 rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between"><b className="text-[14px]">Notifications</b>{state.unread > 0 && <button type="button" className="text-[12px] font-semibold underline" onClick={() => read({ all: true })}>Mark all read</button>}</div>
            {state.items.length === 0 ? <p className="py-4 text-center text-[13px] text-[var(--m-muted)]">You are all caught up.</p> : (
              <ul className="flex flex-col gap-1">{state.items.map((n) => <li key={n.id}><Link href={where(n)} onClick={() => { setOpen(false); read({ id: n.id }); }} className="block rounded-xl px-3 py-2 text-[13px] hover:bg-[#f4f2ec]">{n.text}</Link></li>)}</ul>
            )}
          </div>
        )}
      </div>
      {toast && (
        <div role="status" className="fixed bottom-5 right-5 z-50 flex w-80 items-start gap-3 rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-4 shadow-2xl">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#ffe3d0]"><Bell size={16} aria-hidden /></span>
          <Link href={where(toast)} onClick={() => { read({ id: toast.id }); setToast(null); }} className="min-w-0 flex-1 text-[13px] font-semibold">{toast.text}</Link>
          <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}><X size={15} aria-hidden /></button>
        </div>
      )}
    </>
  );
}
