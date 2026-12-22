import Link from "next/link";
/** A week laid out like a calendar: blocks sit on a real time axis, and every subject keeps its own colour. */
export interface CalSlot { weekday: number; period: number; code: string | null; title?: string | null; detail?: string | null; /** Opens the class in full when set. */ href?: string }
export interface CalPeriod { period: number; label: string; starts_at: string; ends_at: string; is_break: boolean }

export const COLOURS = [["#e8edff", "#4361ee"], ["#ffeadd", "#e8590c"], ["#e0f5ee", "#0f9d8a"], ["#f1eafd", "#7c4ddb"], ["#fde7ef", "#d6336c"], ["#fdf2d0", "#a87400"],
  ["#e2f2fb", "#1c7ed6"], ["#e9f5dc", "#5c940d"], ["#f6e9e0", "#9c5b2e"], ["#e6f7f9", "#0b7285"], ["#f9e6fa", "#ae3ec9"], ["#eceef2", "#495057"]];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PX = 1.5; // pixels per minute
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** `monday` is the first day of the week shown (YYYY-MM-DD); by default the current week in India. */
export function WeekCalendar({ slots, periods, monday }: { slots: CalSlot[]; periods: CalPeriod[]; monday?: string }) {
  const now = new Date(Date.now() + 5.5 * 3600_000);
  const today = now.toISOString().slice(0, 10);
  const start = new Date(`${monday ?? today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const dates = DAYS.map((_, i) => new Date(start.getTime() + i * 86_400_000));

  // periods without configured timings are assumed to be 50-minute hours from 9:00
  const timing = new Map(periods.map((p) => [p.period, p]));
  for (const s of slots) if (!timing.has(s.period)) timing.set(s.period, { period: s.period, label: `Period ${s.period}`, starts_at: hhmm(480 + s.period * 60), ends_at: hhmm(530 + s.period * 60), is_break: false });
  const rows = [...timing.values()].sort((a, b) => mins(a.starts_at) - mins(b.starts_at));
  if (!rows.length) return null;
  const first = mins(rows[0].starts_at), height = (Math.max(...rows.map((r) => mins(r.ends_at))) - first) * PX;
  const box = (p: CalPeriod) => ({ top: (mins(p.starts_at) - first) * PX, height: Math.max(34, (mins(p.ends_at) - mins(p.starts_at)) * PX - 4) });

  const names = [...new Map(slots.map((s) => [s.code ?? "Class", s.title ?? ""])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const colour = new Map(names.map(([code], i) => [code, COLOURS[i % COLOURS.length]]));
  const clock = now.getUTCHours() * 60 + now.getUTCMinutes();
  const line = clock >= first && (clock - first) * PX <= height ? (clock - first) * PX : null;

  return (
    <div className="wc">
      <ul className="wc-key" aria-label="Subjects">
        {names.map(([code, title]) => <li key={code} style={{ "--fg": colour.get(code)![1], "--bg": colour.get(code)![0] } as React.CSSProperties}><b>{code}</b>{title && <span>{title}</span>}<small>{slots.filter((s) => (s.code ?? "Class") === code).length} a week</small></li>)}
      </ul>
      <div className="wc-scroll">
        <div className="wc-grid">
          <span />
          {dates.map((d, i) => { const is = d.toISOString().slice(0, 10) === today; return <div key={i} className={is ? "wc-day on" : "wc-day"}><small>{DAYS[i]}</small><b>{d.getUTCDate()}</b></div>; })}
          <div className="wc-times" style={{ height }}>
            {rows.map((r) => <p key={r.period} style={{ top: box(r).top }}><b>{r.starts_at}</b><small>{r.label}</small></p>)}
          </div>
          {dates.map((d, i) => (
            <div key={i} className={d.toISOString().slice(0, 10) === today ? "wc-col on" : "wc-col"} style={{ height }}>
              {rows.map((r) => r.is_break
                ? <div key={r.period} className="wc-break" style={box(r)}>{r.label}</div>
                : <div key={r.period} className="wc-cell" style={box(r)}>
                    {slots.filter((s) => s.weekday === i + 1 && s.period === r.period).map((s, n) => (
                      <article key={n} style={{ "--fg": colour.get(s.code ?? "Class")![1], "--bg": colour.get(s.code ?? "Class")![0] } as React.CSSProperties} title={`${s.code ?? "Class"} ${s.title ?? ""} · ${r.starts_at}–${r.ends_at} · ${s.detail ?? ""}`}>
                        {s.href ? <Link href={s.href} className="wc-a"><b>{s.code ?? "Class"}</b>{s.title && <span>{s.title}</span>}{s.detail && <small>{s.detail}</small>}</Link> : <><b>{s.code ?? "Class"}</b>{s.title && <span>{s.title}</span>}{s.detail && <small>{s.detail}</small>}</>}
                      </article>
                    ))}
                  </div>)}
              {line !== null && d.toISOString().slice(0, 10) === today && <i className="wc-now" style={{ top: line }} aria-label="Now" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
