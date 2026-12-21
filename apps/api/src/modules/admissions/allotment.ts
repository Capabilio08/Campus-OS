export interface AllotmentResult {
  /** Candidate ids that get a seat, in merit order. */
  allotted: string[];
  waitlist: string[];
}

/**
 * Walks candidates in merit order. The first `seats` get a seat; the rest join the waitlist.
 * Inputs are not modified.
 */
export function allot(candidateIds: readonly string[], seats: number): AllotmentResult {
  const room = Math.max(0, Math.floor(seats));
  return { allotted: candidateIds.slice(0, room), waitlist: candidateIds.slice(room) };
}
