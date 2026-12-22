// How a staff member is doing, as the HOD and leadership see it. Pure: the thresholds live here so the page, the tests and the
// explanation on screen all say the same thing.

/**
 * The smallest group an aggregate may describe. An average or a count over one or two people is their own figure in disguise, so a HOD's department
 * summary shows averages and per-status counts only for a department of at least this many faculty.
 */
export const MIN_GROUP_FOR_AGGREGATES = 3;
export const canShowAggregates = (people: number): boolean => people >= MIN_GROUP_FOR_AGGREGATES;

export const NOT_STARTED_AFTER_DAYS = 7;
export const STALLED_AFTER_DAYS = 21;
export const NEEDS_SUPPORT_BELOW = 50;

export type StaffStatus = "no_subjects" | "just_assigned" | "not_started" | "needs_support" | "stalled" | "on_track";

export interface StatusInput {
  subjects: number;
  checksTaken: number;
  /** average subject-check score across the checks taken, 0 to 100; null when none */
  averageScore: number | null;
  /** days since the oldest assignment that has no submitted check; null when every subject has one */
  oldestUncheckedDays: number | null;
  /** days since the last learning action (check, module, kit); null when there has been none */
  daysSinceActive: number | null;
  modulesFinished: number;
  modulesTotal: number;
}

export function staffStatus(i: StatusInput): StaffStatus {
  if (i.subjects === 0) return "no_subjects";
  if (i.checksTaken === 0) return (i.oldestUncheckedDays ?? 0) >= NOT_STARTED_AFTER_DAYS ? "not_started" : "just_assigned";
  if (i.averageScore !== null && i.averageScore < NEEDS_SUPPORT_BELOW) return "needs_support";
  if (i.modulesFinished < i.modulesTotal && (i.daysSinceActive ?? Infinity) >= STALLED_AFTER_DAYS) return "stalled";
  // a subject that was assigned later and never checked also counts: the person is not "on track" for it
  if (i.oldestUncheckedDays !== null && i.oldestUncheckedDays >= NOT_STARTED_AFTER_DAYS * 2) return "not_started";
  return "on_track";
}

export const STATUS_LABEL: Record<StaffStatus, string> = {
  no_subjects: "No subjects yet",
  just_assigned: "Just assigned",
  not_started: "Has not started",
  needs_support: "Needs support",
  stalled: "Stalled",
  on_track: "On track",
};

export const STATUS_NOTE: Record<StaffStatus, string> = {
  no_subjects: "The HOD has not assigned a subject.",
  just_assigned: `Assigned in the last ${NOT_STARTED_AFTER_DAYS} days, no check taken yet.`,
  not_started: `Assigned more than ${NOT_STARTED_AFTER_DAYS} days ago and the subject check is not taken.`,
  needs_support: `Average subject-check score is under ${NEEDS_SUPPORT_BELOW}%.`,
  stalled: `No learning activity for ${STALLED_AFTER_DAYS} days with modules still open.`,
  on_track: "Checks taken and learning is moving.",
};

/** The statuses that should reach the HOD's attention. */
export const NEEDS_ATTENTION: readonly StaffStatus[] = ["not_started", "needs_support", "stalled"];

export const daysBetween = (from: string | Date, now: Date = new Date()): number => Math.floor((now.getTime() - new Date(from).getTime()) / 86_400_000);
