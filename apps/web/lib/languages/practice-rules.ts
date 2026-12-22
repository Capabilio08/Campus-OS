/** Tasks a learner must pass before a lesson's practice counts as done: the easy one and the medium one, or any two. */
export const PRACTICE_PASSES_NEEDED = 2;

/** Pure. Whether these passes are enough for a lesson with this many tasks. */
export const practiceDone = (passed: number, tasks: number): boolean => tasks === 0 || passed >= Math.min(PRACTICE_PASSES_NEEDED, tasks);

/** Courses whose lessons carry graded practice tasks written ahead of time, instead of exercises written on demand. */
export const PRACTICE_TRACKS: readonly string[] = ["sql", "html"];
