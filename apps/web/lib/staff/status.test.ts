import { describe, expect, it } from "vitest";
import { canShowAggregates, daysBetween, staffStatus, type StatusInput } from "./status";

const base: StatusInput = { subjects: 2, checksTaken: 2, averageScore: 72, oldestUncheckedDays: null, daysSinceActive: 3, modulesFinished: 1, modulesTotal: 8 };
const with_ = (p: Partial<StatusInput>): StatusInput => ({ ...base, ...p });

describe("staffStatus", () => {
  it("is on track when checks are taken and learning is recent", () => {
    expect(staffStatus(base)).toBe("on_track");
  });

  it("says no subjects when none is assigned", () => {
    expect(staffStatus(with_({ subjects: 0, checksTaken: 0, averageScore: null }))).toBe("no_subjects");
  });

  it("separates just assigned from not started at the 7 day mark", () => {
    const none = { checksTaken: 0, averageScore: null, daysSinceActive: null };
    expect(staffStatus(with_({ ...none, oldestUncheckedDays: 6 }))).toBe("just_assigned");
    expect(staffStatus(with_({ ...none, oldestUncheckedDays: 7 }))).toBe("not_started");
  });

  it("flags low scores before anything else once a check exists", () => {
    expect(staffStatus(with_({ averageScore: 49.9 }))).toBe("needs_support");
    expect(staffStatus(with_({ averageScore: 50 }))).toBe("on_track");
  });

  it("flags a stall only while modules are still open", () => {
    expect(staffStatus(with_({ daysSinceActive: 21 }))).toBe("stalled");
    expect(staffStatus(with_({ daysSinceActive: 20 }))).toBe("on_track");
    expect(staffStatus(with_({ daysSinceActive: 90, modulesFinished: 8 }))).toBe("on_track");
  });

  it("does not call someone on track when a later subject has sat unchecked for two weeks", () => {
    expect(staffStatus(with_({ oldestUncheckedDays: 14 }))).toBe("not_started");
  });
});

describe("daysBetween", () => {
  it("counts whole days", () => {
    expect(daysBetween("2026-11-01T00:00:00Z", new Date("2026-11-08T12:00:00Z"))).toBe(7);
  });
});

describe("canShowAggregates", () => {
  it("needs a group of three, so an average is never one person's own figure", () => {
    expect([0, 1, 2].map(canShowAggregates)).toEqual([false, false, false]);
    expect([3, 4, 20].map(canShowAggregates)).toEqual([true, true, true]);
  });
});
