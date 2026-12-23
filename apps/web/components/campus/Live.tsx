"use client";

import { useEffect, useState } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A figure that counts up to its value when the page opens. */
export function CountUp({ value, decimals = 0, prefix = "", suffix = "" }: { value: number; decimals?: number; prefix?: string; suffix?: string }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (reduced() || !Number.isFinite(value)) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 800);
      setShown(value * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    setShown(0);
    raf = requestAnimationFrame(step);
    // animation frames pause in a background tab; the real value must always land
    const done = setTimeout(() => setShown(value), 950);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [value]);
  return <>{prefix}{shown.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</>;
}

/** A progress ring that draws itself. */
export function Ring({
  pct,
  size = 132,
  stroke = 12,
  label,
  sub,
  tone = "light",
}: {
  pct: number;
  size?: number;
  stroke?: number;
  label?: string;
  sub?: string;
  tone?: "light" | "dark";
}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const [go, setGo] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setGo(true)); return () => cancelAnimationFrame(id); }, []);
  const clamped = Math.max(0, Math.min(100, pct));
  const dark = tone === "dark";
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={dark ? "rgba(255,255,255,0.12)" : "var(--m-rule)"}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={dark ? "#2dd4bf" : "var(--t-fg, var(--m-accent))"}
          strokeWidth={stroke}
          strokeLinecap="round"
          className="cos-ring"
          strokeDasharray={c}
          strokeDashoffset={go ? c * (1 - clamped / 100) : c}
        />
      </svg>
      <div className="absolute text-center">
        <p className={`cos-num leading-none ${dark ? "text-[22px] text-[#fff]" : "text-[26px] text-[var(--m-ink)]"}`}>
          {label ?? `${Number.isInteger(clamped) ? clamped : clamped.toFixed(1)}%`}
        </p>
        {sub && (
          <p className={`mt-1 font-lp-body text-[11px] font-medium ${dark ? "text-[#fff]/65" : "text-[var(--m-muted)]"}`}>
            {sub}
          </p>
        )}
      </div>
    </div>
  );
}
