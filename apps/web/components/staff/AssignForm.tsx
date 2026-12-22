"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

interface StaffOpt { membershipId: string; name: string; branch: string | null }
interface CourseOpt { id: string; title: string; code: string | null; year: number; semester: number | null; branch: string }

/** One person, several subjects: a staff member usually teaches two or three subjects of the stream, so the HOD ticks them all and assigns once. */
export function AssignForm({ staff, courses, defaultAcademicYear }: { staff: StaffOpt[]; courses: CourseOpt[]; defaultAcademicYear: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const shown = courses.filter((c) => !q || c.title.toLowerCase().includes(q) || (c.code ?? "").toLowerCase().includes(q));
    const byKey = new Map<string, CourseOpt[]>();
    for (const c of shown) {
      const k = `Year ${c.year}${c.semester ? `, semester ${c.semester}` : ""}`;
      byKey.set(k, [...(byKey.get(k) ?? []), c]);
    }
    return [...byKey.entries()];
  }, [courses, filter]);

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setBusy(true);
    setMessage(null);
    const res = await fetch("/api/staff/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ membershipId: d.get("membershipId"), courseIds: [...picked], academicYear: String(d.get("academicYear") ?? "").trim(), studyYear: Number(d.get("studyYear")), section: String(d.get("section") ?? "").trim() }),
    });
    const json = (await res.json().catch(() => null)) as { error?: string; assigned?: number; skipped?: number } | null;
    setBusy(false);
    if (!res.ok) {
      setMessage({ ok: false, text: json?.error ?? "Something went wrong." });
      return;
    }
    setMessage({ ok: true, text: `Assigned ${json?.assigned ?? picked.size} subject${(json?.assigned ?? picked.size) === 1 ? "" : "s"}${json?.skipped ? `, ${json.skipped} already assigned` : ""}. The staff member has been notified.` });
    setPicked(new Set());
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-4">
        <label className="text-[13px] font-bold sm:col-span-2">Staff member
          <select name="membershipId" required className="o-input mt-1 w-full">
            <option value="">Choose a person</option>
            {staff.map((s) => <option key={s.membershipId} value={s.membershipId}>{s.name}{s.branch ? `, ${s.branch}` : ""}</option>)}
          </select>
        </label>
        <label className="text-[13px] font-bold">Academic year
          <input name="academicYear" required defaultValue={defaultAcademicYear} pattern="[0-9]{4}-[0-9]{2}" title="Like 2026-27" className="o-input mt-1 w-full" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[13px] font-bold">Students&apos; year
            <input name="studyYear" type="number" min={1} max={6} required defaultValue={1} className="o-input mt-1 w-full" />
          </label>
          <label className="text-[13px] font-bold">Section
            <input name="section" maxLength={10} className="o-input mt-1 w-full" placeholder="A" />
          </label>
        </div>
      </div>

      <fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <legend className="text-[13px] font-bold">Subjects <span className="font-normal text-[var(--m-muted)]">({picked.size} chosen)</span></legend>
          <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search subjects" aria-label="Search subjects" className="o-input w-56" />
        </div>
        <div className="mt-3 max-h-[360px] space-y-4 overflow-y-auto rounded-xl border border-[var(--m-rule)] p-4">
          {groups.length === 0 && <p className="text-[13px] text-[var(--m-muted)]">No subject matches that search.</p>}
          {groups.map(([label, list]) => (
            <div key={label}>
              <p className="text-[12.5px] font-extrabold text-[var(--m-muted)]">{label}</p>
              <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
                {list.map((c) => (
                  <li key={c.id}>
                    <label className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-[13.5px] leading-snug ${picked.has(c.id) ? "border-[var(--m-accent)] bg-[var(--m-accent-soft)]" : "border-transparent hover:bg-[var(--m-ground)]"}`}>
                      <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} className="mt-0.5" />
                      <span>{c.title}{c.code ? <span className="text-[var(--m-muted)]"> ({c.code})</span> : null}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || picked.size === 0} className="o-btn inline-flex items-center gap-2">
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
          Assign {picked.size > 0 ? `${picked.size} subject${picked.size === 1 ? "" : "s"}` : "subjects"}
        </button>
        {message && <p role={message.ok ? "status" : "alert"} className={`text-[13.5px] ${message.ok ? "text-[var(--m-accent-ink)]" : "text-[var(--app-rose)]"}`}>{message.text}</p>}
      </div>
    </form>
  );
}
