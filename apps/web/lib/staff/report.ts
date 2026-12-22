import type { StaffRow } from "./overview";
import { STATUS_LABEL, STATUS_NOTE, type StaffStatus } from "./status";

// The monthly faculty development report. Pure helpers: the page, the CSV download and the tests all use these.

/** Pure. "2026-11" into the first instant of that month and of the next, in UTC; null for anything that is not a real month. */
export function monthRange(month: string): { from: Date; to: Date; label: string } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const from = new Date(Date.UTC(y, mo - 1, 1));
  const to = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1));
  return { from, to, label: from.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) };
}

export const currentMonth = (now: Date = new Date()): string => `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

/** Pure. A cell for a CSV file: quoted when it holds a comma, quote or newline; and a leading =, +, - or @ is defused so Excel never runs it as a formula. */
export function csvCell(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (rows: (string | number | null | undefined)[][]): string => rows.map((r) => r.map(csvCell).join(",")).join("\r\n");

/** Supportive next steps for a status. These are offers of help for a person, never a verdict on them. */
export const INTERVENTIONS: Record<StaffStatus, string[]> = {
  no_subjects: ["Assign this person a subject from the published curriculum."],
  just_assigned: ["Nothing yet: they were assigned recently."],
  not_started: ["A short reminder from the HOD with the subject check link.", "Ask whether the subject or the timing is the problem."],
  needs_support: ["Pair with a colleague who is strong in this subject.", "Point to the weakest unit modules in the subject and agree a pace.", "Consider a short workshop if several staff share the same gap."],
  stalled: ["Ask whether workload is the cause and agree a realistic weekly time.", "Offer the next module as a shorter first step."],
  on_track: ["No action needed. Consider asking them to mentor a colleague."],
};

export interface DepartmentRow { branch: string; staff: number; checksTaken: number; averageScore: number | null; modulesInPeriod: number; needAttention: number }

/** Pure. One line per branch: how many staff, how many checks, the average score and how many need support. */
export function departmentRollup(staff: Pick<StaffRow, "branch" | "checksTaken" | "averageScore" | "modulesInPeriod" | "status">[]): DepartmentRow[] {
  const by = new Map<string, typeof staff>();
  for (const s of staff) by.set(s.branch ?? "No branch", [...(by.get(s.branch ?? "No branch") ?? []), s]);
  return [...by.entries()]
    .map(([branch, list]) => {
      const scored = list.filter((s) => s.averageScore !== null);
      return {
        branch,
        staff: list.length,
        checksTaken: list.reduce((n, s) => n + s.checksTaken, 0),
        averageScore: scored.length ? Math.round((scored.reduce((n, s) => n + (s.averageScore ?? 0), 0) / scored.length) * 10) / 10 : null,
        modulesInPeriod: list.reduce((n, s) => n + s.modulesInPeriod, 0),
        needAttention: list.filter((s) => ["not_started", "needs_support", "stalled"].includes(s.status)).length,
      };
    })
    .sort((a, b) => a.branch.localeCompare(b.branch));
}

/** Pure. The CSV of the report: a header, one row per staff member. Check scores are included because only leadership can download it. */
export function reportCsv(period: string, staff: StaffRow[]): string {
  return toCsv([
    ["Period", "Name", "Role", "Branch", "Subjects", "Checks taken", "Average check score (%)", "Modules passed in period", "Module attempts in period", "Modules passed in total", "Modules in assigned subjects", "Branch track modules passed", "Active learning minutes in period", "Last active", "Status", "Why"],
    ...staff.map((s) => [period, s.name, s.role === "hod" ? "Head of Department" : "Faculty", s.branch ?? "", s.subjects.map((x) => x.title).join("; "), s.checksTaken, s.averageScore, s.modulesInPeriod, s.attemptsInPeriod, s.modulesFinished, s.modulesTotal, s.trackModulesPassed, s.minutesInPeriod, s.lastActive ? s.lastActive.slice(0, 10) : "", STATUS_LABEL[s.status], STATUS_NOTE[s.status]]),
  ]);
}
