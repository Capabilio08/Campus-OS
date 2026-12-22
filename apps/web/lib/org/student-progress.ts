/** Where a student needs a teacher's attention. Pure, so the rules are testable and the page only draws them. */
export const PROGRESS_VIEWS = ["all", "quiet", "check", "strong"] as const;
export type ProgressView = (typeof PROGRESS_VIEWS)[number];

export interface ProgressRow {
  solved: number;
  signals: number;
  rating: number | null;
}

/** "quiet": nothing solved in the period. "check": exam signals worth a conversation. "strong": solving steadily with no signals. */
export const STRONG_SOLVES = 5;
export function inView(row: ProgressRow, view: ProgressView): boolean {
  if (view === "quiet") return row.solved === 0;
  if (view === "check") return row.signals > 0;
  if (view === "strong") return row.solved >= STRONG_SOLVES && row.signals === 0;
  return true;
}

export const parseView = (v: string | undefined): ProgressView => (PROGRESS_VIEWS as readonly string[]).includes(v ?? "") ? (v as ProgressView) : "all";
