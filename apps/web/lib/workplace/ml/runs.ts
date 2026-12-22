// Experiment tracking for a notebook ticket: what was tried and what came out, so a student can compare attempts and go back to the best one. Pure.
export interface Run {
  n: number;
  at: string;
  /** the notebook cells as they were */
  cells: string[];
  /** the last line the run printed, for example a validation score the learner chose to print */
  result: string;
  /** share of 1s in the predictions; null when the run made none */
  ones: number | null;
}

export const MAX_RUNS = 20;

export const lastLine = (text: string): string => (text.trim().split("\n").at(-1) ?? "").slice(0, 120);

/** Adds a run, newest first, keeping at most MAX_RUNS. A run identical to the newest one (same code, same outcome) is not repeated. */
export function addRun(runs: readonly Run[], next: Omit<Run, "n">): Run[] {
  const [head] = runs;
  if (head && head.result === next.result && head.ones === next.ones && head.cells.join("\n") === next.cells.join("\n")) return [...runs];
  return [{ ...next, n: (head?.n ?? 0) + 1 }, ...runs].slice(0, MAX_RUNS);
}
