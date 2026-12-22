// The rules of subject confirmation and module assessments. Pure: the API routes enforce them on the server, the pages use the same
// functions to show the same answer, and the tests pin them down. Nothing here trusts the browser.

export const DEFAULT_PASS_PERCENT = 80;
export const MIN_PASS_PERCENT = 50;

/** Pure. Whole-question score as a percentage with two decimals; an empty assessment scores 0 rather than NaN. */
export function percentOf(correct: number, total: number): number {
  return total <= 0 ? 0 : Math.round((correct / total) * 10_000) / 100;
}

/** Pure. A pass is the pass mark or more: 79.99 does not pass an 80 mark, 80 does. */
export const hasPassed = (percentage: number, passMark: number = DEFAULT_PASS_PERCENT): boolean => percentage >= passMark;

/**
 * Pure. Modules open one after another in syllabus order: the first is always open, each later one opens once the one before it is passed.
 * `orderedUnitIds` must already be in syllabus order; `passed` holds the unit ids the person has passed.
 */
export function isUnlocked(orderedUnitIds: readonly string[], passed: ReadonlySet<string>, unitId: string): boolean {
  const i = orderedUnitIds.indexOf(unitId);
  if (i < 0) return false;
  return i === 0 || passed.has(orderedUnitIds[i - 1]);
}

/** Pure. The unit that is next to study: the first one not yet passed; null when every module is passed. */
export function nextUnit(orderedUnitIds: readonly string[], passed: ReadonlySet<string>): string | null {
  return orderedUnitIds.find((id) => !passed.has(id)) ?? null;
}

/** Pure. How many attempts remain; null means no limit. */
export const attemptsLeft = (maxAttempts: number | null, used: number): number | null => (maxAttempts === null ? null : Math.max(0, maxAttempts - used));

/**
 * Pure. Whether a subject check may start. A subject must be confirmed first. When the database has no confirmation column yet
 * (`available` false) nothing is blocked, so the portal keeps working until the migration is applied.
 */
export const confirmationAllows = (confirmedAt: string | null, available: boolean): boolean => !available || confirmedAt !== null;
