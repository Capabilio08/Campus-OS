import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface CalEvent { date: string; label: string; sub?: string; tone?: number }
export interface CalRange { start: string; end: string; label: string; tone?: number }

const TONES = [["#ffe6d6", "#9a3a07"], ["#e4edfb", "#1f4f99"], ["#e1f3e7", "#1f6b3a"], ["#fdf0cc", "#8a5a00"], ["#efe6fb", "#5b2d99"], ["#fbe2e9", "#9b1f45"], ["#dcf3ef", "#12665c"]];
const tone = (i = 0) => TONES[((i % TONES.length) + TONES.length) % TONES.length];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (m: string, by: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };
export const hashTone = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % TONES.length; };

/** A real month calendar: days in a grid, events as pills on their date, date ranges as bars across the days they cover. */
export function MonthGrid({ month, navHref, events, ranges = [] }: { month: string; navHref: (m: string) => string; events: CalEvent[]; ranges?: CalRange[] }) {
  const first = new Date(`${month}-01T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  const today = iso(new Date());
  const byDate = new Map<string, CalEvent[]>();
  for (const e of events) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const title = first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <section className="cos-card overflow-hidden" aria-label={`Calendar for ${title}`}>
      <div className="flex items-center justify-between border-b border-[var(--m-rule)] px-5 py-3.5">
        <h2 className="font-lp-display text-[22px] font-bold text-[var(--m-ink)]">{title}</h2>
        <nav className="flex items-center gap-1.5" aria-label="Change month">
          <Link href={navHref(shift(month, -1))} aria-label="Previous month" className="rounded-full border border-[var(--m-rule)] p-2 hover:border-[var(--m-ink)]"><ChevronLeft size={16} /></Link>
          <Link href={navHref(today.slice(0, 7))} className="rounded-full border border-[var(--m-rule)] px-3.5 py-1.5 font-lp-body text-[13px] font-bold hover:border-[var(--m-ink)]">Today</Link>
          <Link href={navHref(shift(month, 1))} aria-label="Next month" className="rounded-full border border-[var(--m-rule)] p-2 hover:border-[var(--m-ink)]"><ChevronRight size={16} /></Link>
        </nav>
      </div>
      <div className="overflow-x-auto"><div className="min-w-[760px]">
        <div className="grid grid-cols-7 border-b border-[var(--m-rule)] bg-[var(--m-ground)]">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="px-3 py-2 font-lp-body text-[12px] font-bold text-[var(--m-muted)]">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            const evs = d ? byDate.get(d) ?? [] : [];
            const rs = d ? ranges.filter((r) => r.start <= d && d <= r.end) : [];
            return (
              <div key={i} className={`min-h-[104px] border-b border-r border-[var(--m-rule)]/70 p-1.5 ${d ? "" : "bg-[var(--m-ground)]/50"} ${i % 7 === 6 ? "border-r-0" : ""}`}>
                {d && <>
                  <p className={`mb-1 inline-grid h-6 min-w-6 place-items-center rounded-full px-1 font-lp-body text-[12px] font-bold ${d === today ? "bg-[var(--m-ink)] text-[#fff]" : "text-[var(--m-muted)]"}`}>{Number(d.slice(8))}</p>
                  <div className="flex flex-col gap-1">
                    {rs.slice(0, 2).map((r) => { const [bg, fg] = tone(r.tone); const edge = d === r.start || i % 7 === 0; return <span key={r.label + r.start} title={r.label} className="block truncate rounded px-1.5 py-0.5 font-lp-body text-[10.5px] font-bold" style={{ background: bg, color: fg }}>{edge ? r.label : "\u00a0"}</span>; })}
                    {evs.slice(0, 3).map((e, k) => { const [bg, fg] = tone(e.tone); return <span key={k} title={`${e.label}${e.sub ? ` · ${e.sub}` : ""}`} className="block truncate rounded-md border px-1.5 py-0.5 font-lp-body text-[11px] font-bold" style={{ background: "#fff", borderColor: fg, color: fg }}><span aria-hidden className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ background: bg === "#fff" ? fg : fg }} />{e.label}</span>; })}
                    {evs.length > 3 && <span className="px-1 font-lp-body text-[11px] font-bold text-[var(--m-muted)]">+{evs.length - 3} more</span>}
                  </div>
                </>}
              </div>
            );
          })}
        </div>
      </div></div>
    </section>
  );
}
