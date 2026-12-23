'use client';

import { useEffect, useState } from 'react';

interface P { label: string; startsAt: string; endsAt: string }
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const istNow = () => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { h: g('hour') % 24, m: g('minute'), s: g('second') };
};
const pad = (n: number) => String(n).padStart(2, '0');

/** The time, ticking every second, and the college day as a ribbon with a marker for now. */
export function LiveClock({ periods }: { periods: P[] }) {
  // the clock starts empty so the server and browser render the same HTML, then ticks once mounted
  const [t, setT] = useState<ReturnType<typeof istNow> | null>(null);
  useEffect(() => { setT(istNow()); const id = setInterval(() => setT(istNow()), 1000); return () => clearInterval(id); }, []);
  const now = t ? t.h * 60 + t.m + t.s / 60 : -1;
  const start = periods.length ? mins(periods[0]!.startsAt) : 540; const end = periods.length ? mins(periods[periods.length - 1]!.endsAt) : 1020; const span = end - start;
  const at = (m: number) => `${((m - start) / span) * 100}%`;
  const current = periods.find((p) => now >= mins(p.startsAt) && now < mins(p.endsAt));
  const next = periods.find((p) => mins(p.startsAt) > now);
  const line = current ? `${current.label} is on · ${current.startsAt}–${current.endsAt}` : next ? `Next: ${next.label} at ${next.startsAt}` : periods.length ? 'The college day is over' : '';
  return (
    <div className="lc">
      <div className="lc-time" aria-label="Current time">{t ? <>{pad(t.h)}:{pad(t.m)}<small>:{pad(t.s)}</small></> : <>--:--<small>:--</small></>}</div>
      {periods.length > 0 && (
        <>
          <div className="lc-ribbon" role="img" aria-label={line}>
            {periods.map((p) => <i key={p.label} className={now >= mins(p.endsAt) ? 'done' : current === p ? 'now' : ''} style={{ left: at(mins(p.startsAt)), width: `calc(${at(mins(p.endsAt))} - ${at(mins(p.startsAt))} - 3px)` }} title={`${p.label} ${p.startsAt}–${p.endsAt}`} />)}
            {now >= start && now <= end && <b style={{ left: at(now) }} />}
          </div>
          <p className="lc-line">{line}</p>
        </>
      )}
    </div>
  );
}

/** "Starts in 12:34", counting down. */
export function Countdown({ startsAt }: { startsAt: string }) {
  const [t, setT] = useState(istNow);
  useEffect(() => { const id = setInterval(() => setT(istNow()), 1000); return () => clearInterval(id); }, []);
  const left = Math.round(mins(startsAt) * 60 - (t.h * 3600 + t.m * 60 + t.s));
  if (left <= 0) return <span>starting now</span>;
  const h = Math.floor(left / 3600); const m = Math.floor((left % 3600) / 60); const s = left % 60;
  return <span>{h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`}</span>;
}
