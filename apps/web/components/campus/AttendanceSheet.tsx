"use client";

import { useActionState, useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import type { FormState } from "@/lib/campus/auth";
import { takeAttendanceAction } from "@/app/me/teach/actions";

interface Student { id: string; name: string; admissionNo: string; pct: number | null }
const initials = (n: string) => n.split(" ").map((w) => w[0]).slice(0, 2).join("");

/** Tap a student to mark them absent. Everyone starts present, so a full class is one tap: Submit. */
export function AttendanceSheet({ offeringId, date, period, students, absentAtStart, taken }: { offeringId: string; date: string; period: number; students: Student[]; absentAtStart: string[]; taken: boolean }) {
  const [state, action, pending] = useActionState<FormState & { summary?: string }, FormData>(takeAttendanceAction, {});
  const [absent, setAbsent] = useState<Set<string>>(new Set(absentAtStart));
  const [q, setQ] = useState("");
  const shown = useMemo(() => students.filter((s) => !q.trim() || s.name.toLowerCase().includes(q.toLowerCase()) || s.admissionNo.toLowerCase().includes(q.toLowerCase())), [students, q]);
  const toggle = (id: string) => setAbsent((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const present = students.length - absent.size;

  return (
    <form action={action} className="att">
      <input type="hidden" name="offeringId" value={offeringId} /><input type="hidden" name="date" value={date} /><input type="hidden" name="period" value={period} />
      {[...absent].map((id) => <input key={id} type="hidden" name="absent" value={id} />)}
      <div className="att-bar">
        <div className="att-count"><b className="text-[#1f6b3a]">{present}</b><small>present</small></div>
        <div className="att-count"><b className="text-[#b4141f]">{absent.size}</b><small>absent</small></div>
        <div className="att-count"><b>{students.length}</b><small>in class</small></div>
        <div className="att-meter" aria-hidden><i style={{ width: `${students.length ? (100 * present) / students.length : 0}%` }} /></div>
        <label className="att-search"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a student" aria-label="Find a student" /></label>
        <button type="button" onClick={() => setAbsent(new Set())} className="o-btn o-btn-ghost">All present</button>
        <button type="button" onClick={() => setAbsent(new Set(students.map((s) => s.id)))} className="o-btn o-btn-ghost">All absent</button>
      </div>
      <ul className="att-grid">
        {shown.map((s) => { const off = absent.has(s.id); return (
          <li key={s.id}>
            <button type="button" onClick={() => toggle(s.id)} aria-pressed={off} className={off ? "att-card out" : "att-card"}>
              <span className="att-face" aria-hidden>{off ? <X size={20} /> : initials(s.name)}</span>
              <span className="att-name"><b>{s.name}</b><small>{s.admissionNo}{s.pct != null ? ` · ${s.pct}% overall` : ""}</small></span>
              <span className="att-state">{off ? "Absent" : <Check size={16} aria-label="Present" />}</span>
            </button>
          </li>); })}
      </ul>
      <div className="att-submit">
        <p>{taken ? "Attendance was already taken for this class. Submitting again corrects it." : "Not taken yet."}</p>
        <button type="submit" disabled={pending} className="o-btn">{pending ? "Saving…" : taken ? "Update attendance" : "Submit attendance"} · {present} present, {absent.size} absent</button>
      </div>
      {state.error && <p role="alert" className="rounded-xl border border-[#e8b4b8] bg-[#fde8ea] px-4 py-3 text-[13.5px] font-bold text-[#b4141f]">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-xl border border-[#a9d8b8] bg-[#e1f3e7] px-4 py-3 text-[13.5px] font-bold text-[#1f6b3a]">{state.summary ?? state.ok}</p>}
    </form>
  );
}
