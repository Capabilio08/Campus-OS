import type { ReactNode } from 'react';

export const GF = { green: '#19b394', yellow: '#e0a100', orange: '#ff5701', red: '#d93a00', blue: '#4361ee', purple: '#8b5cf6', teal: '#0e9aa7' } as const;
export interface Threshold { at: number; color: string }
const colorFor = (v: number, t: Threshold[]) => [...t].sort((a, b) => b.at - a.at).find((x) => v >= x.at)?.color ?? t[0]?.color ?? GF.green;
/** Red below 75, yellow below 90, green above: the usual attendance and pass-rate reading. */
export const GOOD_HIGH: Threshold[] = [{ at: 0, color: GF.red }, { at: 75, color: GF.yellow }, { at: 90, color: GF.green }];
/** Green until it fills, then yellow, then red. */
export const GOOD_LOW: Threshold[] = [{ at: 0, color: GF.green }, { at: 70, color: GF.yellow }, { at: 90, color: GF.red }];

export function Panel({ title, children, span = 4, hint }: { title: string; children: ReactNode; span?: 3 | 4 | 6 | 8 | 12; hint?: string }) {
  return (
    <section className={`gfp gfp-${span}`} aria-label={title}>
      <header><h3>{title}</h3>{hint && <span title={hint}>ⓘ</span>}</header>
      <div className="gfp-body">{children}</div>
    </section>
  );
}

function sparkPath(values: number[], w: number, h: number): { line: string; area: string } {
  if (values.length < 2) return { line: '', area: '' };
  const max = Math.max(...values, 1); const min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - ((v - min) / (max - min || 1)) * (h - 4) - 2).toFixed(1)}`);
  return { line: `M${pts.join('L')}`, area: `M0,${h}L${pts.join('L')}L${w},${h}Z` };
}

/** One big number, coloured by its thresholds, with an optional sparkline behind it. */
export function Stat({ label, value, unit, color = GF.green, spark, sub }: { label: string; value: ReactNode; unit?: string; color?: string; spark?: number[]; sub?: string }) {
  const sp = spark ? sparkPath(spark, 200, 56) : null;
  return (
    <section className="gfp gfp-3 gf-stat" aria-label={label}>
      <header><h3>{label}</h3></header>
      <div className="gf-stat-v" style={{ color }}>{value}{unit && <small>{unit}</small>}</div>
      {sub && <p className="gf-sub">{sub}</p>}
      {sp && <svg viewBox="0 0 200 56" preserveAspectRatio="none" aria-hidden="true"><path d={sp.area} fill={color} opacity=".15" /><path d={sp.line} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></svg>}
    </section>
  );
}

export interface Series { name: string; color: string; points: { x: string; y: number }[] }

/** Time series with grid lines, filled area and a tooltip on every point. */
/** Short axis numbers in the Indian style: 85K, 2.1L, 1.3Cr, so labels never outgrow the gutter. */
function compact(n: number): string {
  const v = Math.round(n); const a = Math.abs(v);
  const f = (x: number, u: string) => `${Number(x.toFixed(x >= 10 ? 0 : 1))}${u}`;
  return a >= 1e7 ? f(v / 1e7, 'Cr') : a >= 1e5 ? f(v / 1e5, 'L') : a >= 1e3 ? f(v / 1e3, 'K') : String(v);
}

export function TimeSeries({ series, unit = '', height = 220 }: { series: Series[]; unit?: string; height?: number }) {
  const W = 640; const H = height; const L = 50; const B = 26; const T = 10; const R = 18;
  const n = series[0]?.points.length ?? 0;
  const max = Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.y)));
  const top = Math.ceil(max / 4) * 4 || 4;
  const x = (i: number) => L + (n <= 1 ? 0 : (i / (n - 1)) * (W - L - R)); const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const ticks = [0, 1, 2, 3, 4].map((i) => (top / 4) * i);
  const every = Math.max(1, Math.ceil(n / 7));
  if (n === 0 || max === 0 && series.every((s) => s.points.every((p) => p.y === 0))) return <p className="gf-empty">No data in this range</p>;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="gf-ts" overflow="visible" role="img" aria-label={series.map((s) => s.name).join(', ')}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="gf-grid" /><text x={L - 6} y={y(t) + 4} textAnchor="end" className="gf-ax">{compact(t)}</text></g>)}
        {series[0]!.points.map((p, i) => i % every === 0 && <text key={p.x} x={x(i)} y={H - 6} textAnchor="middle" className="gf-ax">{p.x.slice(5)}</text>)}
        {series.map((s) => {
          const pts = s.points.map((p, i) => `${x(i).toFixed(1)},${y(p.y).toFixed(1)}`);
          return (
            <g key={s.name}>
              <path d={`M${x(0)},${y(0)}L${pts.join('L')}L${x(n - 1)},${y(0)}Z`} fill={s.color} opacity=".14" />
              <path d={`M${pts.join('L')}`} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
              {s.points.map((p, i) => <circle key={p.x} cx={x(i)} cy={y(p.y)} r="7" fill="transparent"><title>{`${s.name} · ${p.x}: ${p.y.toLocaleString('en-IN')}${unit}`}</title></circle>)}
            </g>
          );
        })}
      </svg>
      <ul className="gf-legend">{series.map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name}</li>)}</ul>
    </div>
  );
}

/** Horizontal bars coloured by threshold, with the value at the end. */
export function BarGauge({ rows, max = 100, unit = '%', thresholds = GOOD_HIGH, fixed }: { rows: { label: string; value: number }[]; max?: number; unit?: string; thresholds?: Threshold[]; fixed?: string }) {
  if (rows.length === 0) return <p className="gf-empty">No data</p>;
  return (
    <ul className="gf-bars">{rows.map((r) => {
      const c = fixed ?? colorFor((r.value / max) * 100, thresholds);
      return <li key={r.label}><span className="gf-bl">{r.label}</span><span className="gf-bt"><span style={{ width: `${Math.min(100, (r.value / max) * 100)}%`, background: `linear-gradient(90deg, ${c}55, ${c})` }} /></span><b style={{ color: c }}>{r.value.toLocaleString('en-IN')}{unit}</b></li>;
    })}</ul>
  );
}

/** A 270 degree arc gauge. */
export function Gauge({ value, max = 100, label, unit = '%', thresholds = GOOD_HIGH }: { value: number; max?: number; label: string; unit?: string; thresholds?: Threshold[] }) {
  const pct = Math.max(0, Math.min(1, value / (max || 1))); const r = 52; const cx = 70; const cy = 70; const start = 135; const sweep = 270;
  const pt = (deg: number) => { const a = (deg * Math.PI) / 180; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; };
  const arc = (from: number, to: number) => `M${pt(from)}A${r},${r} 0 ${to - from > 180 ? 1 : 0} 1 ${pt(to)}`;
  const c = colorFor(pct * 100, thresholds);
  return (
    <div className="gf-gauge" role="img" aria-label={`${label}: ${value}${unit}`}>
      <svg viewBox="0 0 140 120"><path d={arc(start, start + sweep)} className="gf-gtrack" />{pct > 0 && <path d={arc(start, start + sweep * pct)} fill="none" stroke={c} strokeWidth="12" strokeLinecap="round" />}
        <text x="70" y="74" textAnchor="middle" className="gf-gv" fill={c}>{Math.round(value * 10) / 10}{unit}</text></svg>
      <span>{label}</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) { return <p className="gf-empty">{children}</p>; }
