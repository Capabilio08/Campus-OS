import { describe, expect, it } from "vitest";
import { decayStatus, personalStartDay, RELEASE_DAY } from "./decay";

const at = (day: string) => new Date(`${day}T06:00:00Z`);
const run = (lastActive: string | null, now: string, rating = 450, startDay: string | null = "2026-12-01") => decayStatus({ lastActive: lastActive ? at(lastActive) : null, startDay, now: at(now), rating });

describe("skill decay", () => {
  it("keeps 14 idle days free and loses from the 15th", () => {
    expect(run("2026-12-10", "2026-12-24")).toEqual({ state: "warning", idleDays: 14, daysLeft: 1 });
    expect(run("2026-12-10", "2026-12-25")).toEqual({ state: "decaying", idleDays: 15, daysLeft: 0 });
  });
  it("starts counting at the student's own start day, not at older activity", () => {
    expect(run("2026-01-01", "2026-12-10").state).toBe("safe");
    expect(run(null, "2026-12-15").idleDays).toBe(14);
  });
  it("any activity resets the clock, and decay stops at the starting rating", () => {
    expect(run("2026-12-30", "2026-12-31")).toMatchObject({ state: "safe", idleDays: 1 });
    expect(run("2026-12-01", "2027-02-01", 400).state).toBe("floor");
  });
  it("has not started without a role assessment, or before the start day", () => {
    expect(run("2026-12-01", "2027-01-01", 450, null).state).toBe("off");
    expect(run("2026-11-01", "2026-11-30").state).toBe("off");
  });
  it("starts each student at their role assessment; those who assessed before the release start fresh on the release day", () => {
    expect(personalStartDay(at("2026-12-20"), "2026-12-01")).toBe("2026-12-20");
    expect(personalStartDay(at("2026-10-01"), "2026-12-01")).toBe("2026-12-01");
    expect(personalStartDay(null)).toBeNull();
    // an old student idle for months loses nothing for 14 days after the release
    const startDay = personalStartDay(at("2026-10-01"));
    expect(decayStatus({ lastActive: at("2026-10-01"), startDay, now: at(RELEASE_DAY), rating: 450 })).toMatchObject({ state: "safe", idleDays: 0 });
  });
});
