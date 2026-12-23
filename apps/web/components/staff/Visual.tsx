import { ArrowDown, ArrowRight } from "lucide-react";
import { scalePoints, type Visual } from "@/lib/staff/visual";

const COLORS = ["var(--m-accent)", "#c3213a", "#b7791f"];

function TableVisual({ v }: { v: Extract<Visual, { type: "table" }> }) {
  const last = v.tables.length - 1;
  return (
    <div className="flex flex-wrap items-start gap-3">
      {v.tables.map((t, i) => (
        <div key={t.name} className="flex items-start gap-3">
          {i > 0 && <ArrowRight size={18} className="mt-9 shrink-0 text-[var(--m-off)]" aria-label="gives" />}
          <table className={`border-collapse overflow-hidden rounded-lg text-[13px] ${i === last && v.tables.length > 1 ? "ring-2 ring-[var(--m-accent)]" : "ring-1 ring-[var(--m-rule)]"}`}>
            <caption className="pb-1.5 text-left text-[12.5px] font-extrabold">{t.name}</caption>
            <thead>
              <tr>{t.columns.map((c) => <th key={c} scope="col" className="bg-[var(--m-ground)] px-3 py-1.5 text-left font-bold">{c}</th>)}</tr>
            </thead>
            <tbody>
              {t.rows.map((r, ri) => (
                <tr key={ri} className="border-t border-[var(--m-rule)]">{r.map((c, ci) => <td key={ci} className="px-3 py-1.5 tabular-nums">{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function FlowVisual({ v }: { v: Extract<Visual, { type: "flow" }> }) {
  return (
    <ol className="flex flex-col items-start gap-1 md:flex-row md:flex-wrap md:items-stretch">
      {v.steps.map((s, i) => (
        <li key={`${s.label}-${i}`} className="flex flex-col items-start gap-1 md:flex-row md:items-center">
          <div className="rounded-xl border border-[var(--m-soft)] bg-[var(--m-sheet)] px-3 py-2">
            <p className="text-[13.5px] font-bold leading-tight">{s.label}</p>
            {s.note && <p className="mt-0.5 max-w-[22ch] text-[12px] leading-snug text-[var(--m-muted)]">{s.note}</p>}
          </div>
          {i < v.steps.length - 1 && (
            <>
              <ArrowDown size={16} className="ml-4 text-[var(--m-off)] md:hidden" aria-hidden />
              <ArrowRight size={16} className="hidden text-[var(--m-off)] md:block" aria-hidden />
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

const W = 360;
const H = 190;
const PAD = { l: 44, r: 12, t: 10, b: 36 };

function GraphVisual({ v }: { v: Extract<Visual, { type: "graph" }> }) {
  const pw = W - PAD.l - PAD.r;
  const ph = H - PAD.t - PAD.b;
  const scaled = scalePoints(v.series, pw, ph);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${v.caption}. ${v.yLabel} against ${v.xLabel}. A sketch, not to scale.`} className="h-auto w-full max-w-[460px]">
        <g transform={`translate(${PAD.l} ${PAD.t})`}>
          <line x1="0" y1={ph} x2={pw} y2={ph} stroke="var(--m-ink)" strokeWidth="1.5" />
          <line x1="0" y1="0" x2="0" y2={ph} stroke="var(--m-ink)" strokeWidth="1.5" />
          {scaled.map((pts, i) => (
            <polyline key={v.series[i].name} points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          ))}
        </g>
        <text x={PAD.l + pw / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--m-muted)">{v.xLabel}</text>
        <text x="12" y={PAD.t + ph / 2} textAnchor="middle" fontSize="12" fill="var(--m-muted)" transform={`rotate(-90 12 ${PAD.t + ph / 2})`}>{v.yLabel}</text>
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-4 text-[12px]">
        {v.series.map((s, i) => <li key={s.name} className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} aria-hidden />{s.name}</li>)}
        <li className="text-[var(--m-muted)]">Sketch, not to scale</li>
      </ul>
    </div>
  );
}

/** A diagram drawn from data. Server-safe: no state, so it prints and works inside the slide view. */
export function VisualFigure({ visual }: { visual: Visual }) {
  return (
    <figure className="my-3 rounded-xl border border-[var(--m-rule)] bg-[var(--m-ground)] p-4 print:break-inside-avoid">
      {visual.type === "table" && <TableVisual v={visual} />}
      {visual.type === "flow" && <FlowVisual v={visual} />}
      {visual.type === "graph" && <GraphVisual v={visual} />}
      <figcaption className="mt-3 max-w-[64ch] text-[12.5px] leading-relaxed text-[var(--m-muted)]">
        {visual.caption}
        {visual.type === "table" && <span className="mt-1 block text-[var(--m-off)]">Drawn from the worked example in the text. Check the numbers before class.</span>}
      </figcaption>
    </figure>
  );
}
