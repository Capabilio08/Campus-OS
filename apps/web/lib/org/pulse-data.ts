/** Pure helpers for the college dashboard's live figures. */

const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export interface DayCount { day: string; n: number }

/** One entry per day for the last `days` days (India time), oldest first, zeros included. */
export function countByDay(times: readonly string[], days: number, now: Date = new Date()): DayCount[] {
  const counts = new Map<string, number>();
  for (const t of times) {
    const k = dayKey(new Date(t));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, i) => {
    const day = dayKey(new Date(now.getTime() - (days - 1 - i) * 86_400_000));
    return { day, n: counts.get(day) ?? 0 };
  });
}

export interface BranchRow { branch: string; students: number; practising: number; signals: number }

/** Students grouped by branch, biggest first. */
export function byBranch(rows: readonly { branch: string | null; solved: number; signals: number }[]): BranchRow[] {
  const out = new Map<string, BranchRow>();
  for (const r of rows) {
    const branch = r.branch?.trim() || "Branch not set";
    const b = out.get(branch) ?? { branch, students: 0, practising: 0, signals: 0 };
    out.set(branch, { branch, students: b.students + 1, practising: b.practising + (r.solved > 0 ? 1 : 0), signals: b.signals + (r.signals > 0 ? 1 : 0) });
  }
  return [...out.values()].sort((a, b) => b.students - a.students || a.branch.localeCompare(b.branch));
}
