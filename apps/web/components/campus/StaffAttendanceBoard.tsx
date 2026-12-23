"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogIn, LogOut, Search } from "lucide-react";
import { staffClockAction, updateStaffAttendanceAction } from "@/app/org/campus/attendance/actions";
import { ink, initials } from "./people-shared";
import "./attendance.css";

export interface StaffAttItem { staffId: string; fullName: string; employeeNo: string | null; designation: string | null; department: string | null; status: string | null; checkInAt: string | null; checkOutAt: string | null; note: string | null }
const fmt = (iso: string | null) => { if (!iso) return "—"; const d = new Date(iso); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }); };
const hours = (a: string | null, b: string | null) => { if (!a || !b) return null; const ms = new Date(b).getTime() - new Date(a).getTime(); return ms > 0 ? `${Math.floor(ms / 3_600_000)}h ${Math.round((ms % 3_600_000) / 60_000)}m` : null; };
const KEYS = [["present", "Present", "p"], ["half_day", "Half day", "l"], ["on_leave", "On leave", "l2"], ["absent", "Absent", "a"], ["unmarked", "Not marked", "u"]] as const;
const keyOf = (s: string | null) => (s === "present" || s === "half_day" || s === "on_leave" || s === "absent" ? s : "unmarked");

function Tile({ row, day, canEdit }: { row: StaffAttItem; day: string; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const k = keyOf(row.status), h = hours(row.checkInAt, row.checkOutAt);
  return (
    <article className="at-staff" data-k={k} aria-busy={pending}>
      <div className="at-sh"><i style={{ background: ink(row.fullName) }} aria-hidden>{initials(row.fullName)}</i>
        <span><Link href={`/org/campus/faculty/${row.staffId}`}>{row.fullName}</Link><small>{row.designation ?? "Staff"}{row.department ? ` · ${row.department}` : ""}</small></span>
        <em data-k={k}>{KEYS.find(([x]) => x === k)![1]}</em></div>
      <div className="at-times"><span><small>In</small><b>{fmt(row.checkInAt)}</b></span><span><small>Out</small><b>{fmt(row.checkOutAt)}</b></span><span><small>Hours</small><b>{h ?? "—"}</b></span></div>
      {canEdit && (
        <div className="at-act">
          <button type="button" disabled={pending} onClick={() => start(async () => { await staffClockAction(row.staffId, day, "in"); })}><LogIn size={13} aria-hidden /> Log in</button>
          <button type="button" disabled={pending} onClick={() => start(async () => { await staffClockAction(row.staffId, day, "out"); })}><LogOut size={13} aria-hidden /> Log out</button>
          <select aria-label={`Status for ${row.fullName}`} disabled={pending} value={row.status ?? ""} onChange={(e) => { const v = e.target.value as "present" | "absent" | "on_leave" | "half_day"; if (v) start(async () => { await updateStaffAttendanceAction(row.staffId, day, v); }); }}>
            <option value="" disabled>Mark…</option><option value="present">Present</option><option value="absent">Absent</option><option value="half_day">Half day</option><option value="on_leave">On leave</option></select>
        </div>)}
    </article>
  );
}

/** The day's staff roster: a status bar across everyone, filters, and one tile per person with their times. */
export function StaffAttendanceBoard({ day, rows, canEdit }: { day: string; rows: StaffAttItem[]; canEdit: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState(""), [status, setStatus] = useState("all"), [dept, setDept] = useState("");
  const counts = useMemo(() => { const c: Record<string, number> = { present: 0, half_day: 0, on_leave: 0, absent: 0, unmarked: 0 }; for (const r of rows) c[keyOf(r.status)]++; return c; }, [rows]);
  const depts = useMemo(() => [...new Set(rows.map((r) => r.department).filter(Boolean) as string[])].sort(), [rows]);
  const shown = useMemo(() => { const t = query.trim().toLowerCase(); return rows.filter((r) => (status === "all" || keyOf(r.status) === status) && (!dept || r.department === dept) && (!t || [r.fullName, r.employeeNo, r.designation, r.department].some((v) => v?.toLowerCase().includes(t)))); }, [rows, query, status, dept]);
  return (
    <div className="flex flex-col gap-5">
      <section className="at-panel"><div className="at-head"><h2>{new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</h2>
        <input type="date" value={day} onChange={(e) => router.push(`/org/campus/attendance?v=staff&date=${e.target.value}`)} className="at-date" aria-label="Date" /></div>
        <div className="at-seg tall" role="img" aria-label="Staff status split">{KEYS.map(([k, , c]) => <i key={k} data-k={c} style={{ flex: counts[k] }} />)}</div>
        <div className="at-chips">{[["all", `Everyone ${rows.length}`], ...KEYS.map(([k, l]) => [k, `${l} ${counts[k]}`])].map(([k, l]) => <button key={k} type="button" data-on={status === k} onClick={() => setStatus(k)}>{l}</button>)}</div></section>
      <div className="at-filter"><label className="grow"><Search size={16} aria-hidden /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, employee number or role" aria-label="Search staff" /></label>
        <select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select></div>
      {shown.length === 0 ? <div className="al-empty"><b>No one matches</b><p>Change the filters or the search.</p></div> : <div className="at-tiles">{shown.map((r) => <Tile key={r.staffId} row={r} day={day} canEdit={canEdit} />)}</div>}
    </div>
  );
}
