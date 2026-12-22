"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface Hit { id: string; name: string; sub: string }

/** Tag classmates and teachers: type a name, pick from the list. The ids go to the server in hidden fields. */
export function TagPicker({ initial = [] }: { initial?: { id: string; name: string; sub: string }[] }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [picked, setPicked] = useState<Hit[]>(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function type(v: string) {
    setQ(v);
    if (timer.current) clearTimeout(timer.current);
    if (v.trim().length < 2) { setHits([]); return; }
    timer.current = setTimeout(async () => {
      const r = await fetch(`/api/me/people?q=${encodeURIComponent(v.trim())}`).then((x) => (x.ok ? x.json() : { results: [] })).catch(() => ({ results: [] }));
      setHits((r.results as Hit[]).filter((h) => !picked.some((p) => p.id === h.id)));
    }, 200);
  }
  return (
    <div className="relative flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      {picked.map((p) => (
        <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-[#eef1fb] px-2.5 py-1 text-[12px] font-semibold">
          <input type="hidden" name="tag" value={p.id} />@{p.name}
          <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPicked(picked.filter((x) => x.id !== p.id))}><X size={12} aria-hidden /></button>
        </span>
      ))}
      <input value={q} onChange={(e) => type(e.target.value)} aria-label="Tag people" placeholder={picked.length ? "Tag another…" : "Tag people (@)"} className="min-w-[130px] flex-1 border-0 bg-transparent text-[13px] outline-none" autoComplete="off" />
      {hits.length > 0 && (
        <ul className="absolute left-0 top-full z-20 mt-1 w-72 rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-1.5 shadow-lg">
          {hits.map((h) => <li key={h.id}><button type="button" className="flex w-full flex-col rounded-xl px-3 py-1.5 text-left hover:bg-[#f4f2ec]" onClick={() => { setPicked([...picked, h]); setHits([]); setQ(""); }}><b className="text-[13px]">{h.name}</b><small className="text-[11.5px] text-[var(--m-muted)]">{h.sub}</small></button></li>)}
        </ul>
      )}
    </div>
  );
}
