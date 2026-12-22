"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface ProgAttendancePoint {
  name: string;
  short: string;
  pct: number;
  students: number;
}

export interface SemResultsPoint {
  semester: string;
  passPct: number;
  avgSgpa: number;
  records: number;
}

const HEALTHY = "#4361ee";
const HEALTHY_SOFT = "#a9c1e3";
const WARN = "#b7843f";
const BLUE = "#1f3556";
const GRID = "#e8ebf0";
const TICK = "#667085";

function useMounted() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOk(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return ok;
}

function ChartSkeleton({ height }: { height: number }) {
  return (
    <div
      className="flex w-full items-center justify-center rounded-lg border border-dashed border-[var(--m-rule)] bg-[#f8f9fb]"
      style={{ height }}
      aria-busy="true"
      aria-label="Loading chart"
    >
      <span className="cos-mono text-[11px] text-[var(--m-off)]">Loading chart…</span>
    </div>
  );
}

/** Grafana-style Programme Attendance bar chart with a dashed 75% alerting threshold line. */
export function AttendanceByProgrammeChart({ data }: { data: ProgAttendancePoint[] }) {
  const mounted = useMounted();
  if (!data.length) {
    return (
      <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-[var(--m-rule)] text-[13px] text-[var(--m-muted)]">
        No attendance recorded yet.
      </div>
    );
  }
  if (!mounted) return <ChartSkeleton height={260} />;

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 14, right: 16, left: -12, bottom: 8 }} barCategoryGap="24%">
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="short"
            tick={{ fill: TICK, fontSize: 11, fontFamily: "inherit" }}
            axisLine={{ stroke: GRID }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: TICK, fontSize: 11, fontFamily: "inherit" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(39, 68, 107, 0.06)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as ProgAttendancePoint;
              const ok = p.pct >= 75;
              return (
                <div className="rounded-[10px] border border-[#2c3a52] bg-[#16233a] px-3 py-2 text-[12px] text-[#fff] shadow-xl">
                  <p className="font-semibold leading-snug">{p.name}</p>
                  <div className="cos-mono mt-1.5 flex items-center justify-between gap-4 text-[11.5px]">
                    <span className="text-[#fff]/70">Attendance</span>
                    <span style={{ color: ok ? HEALTHY_SOFT : "#fbbf24" }} className="font-semibold">
                      {p.pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="cos-mono mt-0.5 flex items-center justify-between gap-4 text-[11.5px]">
                    <span className="text-[#fff]/70">Students</span>
                    <span className="font-semibold">{p.students.toLocaleString("en-IN")}</span>
                  </div>
                </div>
              );
            }}
          />
          <ReferenceLine
            y={75}
            stroke={WARN}
            strokeDasharray="4 4"
            strokeWidth={1.5}
          />
          <Bar isAnimationActive={false} dataKey="pct" radius={[6, 6, 2, 2]} maxBarSize={42}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.pct >= 75 ? HEALTHY : WARN} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Grafana-style Donut gauge showing students on-track (>=75%) vs below threshold (<75%). */
export function AttendanceSplitDonut({
  onTrack,
  shortage,
  overallPct,
}: {
  onTrack: number;
  shortage: number;
  overallPct: number;
}) {
  const mounted = useMounted();
  const data = [
    { name: "≥75% on track", value: Math.max(0, onTrack), color: HEALTHY },
    { name: "<75% shortage", value: Math.max(0, shortage), color: WARN },
  ];
  const total = onTrack + shortage;
  if (!mounted) return <ChartSkeleton height={184} />;

  return (
    <div className="relative mx-auto h-[184px] w-[184px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            isAnimationActive={false}
            data={total > 0 ? data : [{ name: "No data", value: 1, color: GRID }]}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={82}
            paddingAngle={total > 0 ? 3 : 0}
            stroke="none"
            startAngle={90}
            endAngle={-270}
          >
            {(total > 0 ? data : [{ name: "No data", value: 1, color: GRID }]).map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length || total === 0) return null;
              const p = payload[0].payload as { name: string; value: number; color: string };
              return (
                <div className="rounded-[8px] border border-[#2c3a52] bg-[#16233a] px-2.5 py-1.5 text-[11.5px] text-[#fff] shadow-lg">
                  <p className="font-semibold">{p.name}</p>
                  <p className="cos-mono text-[#fff]/80">
                    {p.value.toLocaleString("en-IN")} ({Math.round((p.value / total) * 100)}%)
                  </p>
                </div>
              );
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="cos-num text-[28px] leading-none text-[var(--m-ink)]">
          {overallPct.toFixed(1)}%
        </span>
        <span className="cos-mono mt-1 text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--m-muted)]">
          Avg att.
        </span>
      </div>
    </div>
  );
}

/** Grafana-style Composed Chart: Pass % (bars) paired with Average SGPA (line) by semester. */
export function SemesterTelemetryChart({ data }: { data: SemResultsPoint[] }) {
  const mounted = useMounted();
  if (!data.length) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed border-[var(--m-rule)] text-[13px] text-[var(--m-muted)]">
        No semester results recorded yet.
      </div>
    );
  }
  if (!mounted) return <ChartSkeleton height={240} />;

  const minPass = Math.min(...data.map((d) => d.passPct));
  const passFloor = minPass >= 90 ? 90 : Math.max(0, Math.floor((minPass - 5) / 10) * 10);
  const minSgpa = Math.min(...data.map((d) => d.avgSgpa));
  const maxSgpa = Math.max(...data.map((d) => d.avgSgpa));
  const sgpaFloor = Math.max(0, Number((minSgpa - 0.5).toFixed(1)));
  const sgpaCeil = Math.min(10, Number((maxSgpa + 0.5).toFixed(1)));

  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 12, right: 8, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis
            dataKey="semester"
            tick={{ fill: TICK, fontSize: 11, fontFamily: "inherit" }}
            axisLine={{ stroke: GRID }}
            tickLine={false}
          />
          <YAxis
            yAxisId="left"
            domain={[passFloor, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: TICK, fontSize: 11, fontFamily: "inherit" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            domain={[sgpaFloor, sgpaCeil]}
            tickFormatter={(v) => Number(v).toFixed(1)}
            tick={{ fill: BLUE, fontSize: 11, fontFamily: "inherit" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as SemResultsPoint;
              return (
                <div className="rounded-[10px] border border-[#2c3a52] bg-[#16233a] px-3 py-2 text-[12px] text-[#fff] shadow-xl">
                  <p className="font-semibold">Semester {p.semester.replace("S", "")}</p>
                  <div className="cos-mono mt-1.5 flex items-center justify-between gap-4 text-[11.5px]">
                    <span className="text-[#fff]/70">Pass rate</span>
                    <span style={{ color: HEALTHY_SOFT }} className="font-semibold">
                      {p.passPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="cos-mono mt-0.5 flex items-center justify-between gap-4 text-[11.5px]">
                    <span className="text-[#fff]/70">Avg SGPA</span>
                    <span className="font-semibold text-[#93c5fd]">{p.avgSgpa.toFixed(2)}</span>
                  </div>
                  <div className="cos-mono mt-0.5 flex items-center justify-between gap-4 text-[11.5px]">
                    <span className="text-[#fff]/70">Results</span>
                    <span className="font-semibold">{p.records.toLocaleString("en-IN")}</span>
                  </div>
                </div>
              );
            }}
          />
          <Bar isAnimationActive={false} yAxisId="left" dataKey="passPct" fill="#c3d1e3" radius={[5, 5, 2, 2]} maxBarSize={36} />
          <Line
            isAnimationActive={false}
            yAxisId="right"
            type="monotone"
            dataKey="avgSgpa"
            stroke={BLUE}
            strokeWidth={2.5}
            dot={{ r: 4, fill: "#fff", stroke: BLUE, strokeWidth: 2 }}
            activeDot={{ r: 6, fill: BLUE, stroke: "#fff", strokeWidth: 2 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
