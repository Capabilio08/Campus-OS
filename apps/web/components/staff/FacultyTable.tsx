"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Pill } from "@/components/org/ui";
import type { StaffRow } from "@/lib/staff/overview";

type Tone = "ok" | "warn" | "info" | "neutral";
const ago = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "No activity yet");

/** The "Everyone who teaches" table with a search box: matches name, branch, role and subject titles as you type. */
export function FacultyTable({ staff, initialQuery = "", tones, labels }: { staff: StaffRow[]; initialQuery?: string; tones: Record<string, Tone>; labels: Record<string, string> }) {
  const [query, setQuery] = useState(initialQuery);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? staff.filter((s) => [s.name, s.branch ?? "", s.role === "hod" ? "head of department hod" : "faculty", ...s.subjects.map((x) => x.title)].some((t) => t.toLowerCase().includes(needle)))
    : staff;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="relative">
          <span className="sr-only">Search faculty</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-app-muted" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, subject or branch" className="o-input !w-72 !rounded-full !pl-9" />
        </label>
        <p className="font-lp-body text-[12.5px] text-app-muted" aria-live="polite">{needle ? `${shown.length} of ${staff.length} staff` : `${staff.length} staff`}</p>
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-center font-lp-body text-[13.5px] text-app-muted">No staff match &ldquo;{query.trim()}&rdquo;.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left font-lp-body text-[13.5px]">
            <thead>
              <tr className="text-[12px] text-app-muted">
                <th scope="col" className="pb-2 pr-3 font-bold">Name</th>
                <th scope="col" className="pb-2 pr-3 font-bold">Subjects</th>
                <th scope="col" className="pb-2 pr-3 font-bold">Check score</th>
                <th scope="col" className="pb-2 pr-3 font-bold">Modules</th>
                <th scope="col" className="pb-2 pr-3 font-bold">Kits prepared</th>
                <th scope="col" className="pb-2 pr-3 font-bold">Last active</th>
                <th scope="col" className="pb-2 font-bold">Status</th>
              </tr>
            </thead>
            <tbody className="ws-rows">
              {shown.map((s) => (
                <tr key={s.membershipId} className="align-top">
                  <td className="py-3 pr-3">
                    <Link href={`/org/faculty/${s.membershipId}`} className="font-bold text-app-charcoal hover:underline">{s.name}</Link>
                    <p className="text-[12px] text-app-muted">{s.role === "hod" ? "Head of Department" : "Faculty"}{s.branch ? `, ${s.branch}` : ""}</p>
                  </td>
                  <td className="py-3 pr-3">{s.subjects.length === 0 ? <span className="text-app-muted">None</span> : s.subjects.map((x) => x.title).join(", ")}</td>
                  <td className="py-3 pr-3">{s.averageScore === null ? <span className="text-app-muted">Not taken</span> : `${s.averageScore}%`}</td>
                  <td className="py-3 pr-3">{s.modulesTotal === 0 ? "None" : `${s.modulesFinished} of ${s.modulesTotal}`}</td>
                  <td className="py-3 pr-3">{s.kitsTotal === 0 ? "None" : `${s.kitsPrepared} of ${s.kitsTotal}`}</td>
                  <td className="py-3 pr-3">{ago(s.lastActive)}</td>
                  <td className="py-3"><Pill tone={tones[s.status]}>{labels[s.status]}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
