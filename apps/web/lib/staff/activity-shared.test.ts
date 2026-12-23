import { describe, expect, it } from "vitest";
import { countsNow, dayInIndia, nextMinutes } from "./activity-shared";

const now = new Date("2026-12-04T10:00:00Z");
const ago = (s: number) => new Date(now.getTime() - s * 1000).toISOString();

describe("active time", () => {
  it("counts only a visible page that is being used", () => {
    expect(countsNow(true, 5)).toBe(true);
    expect(countsNow(false, 5)).toBe(false);
    expect(countsNow(true, 600)).toBe(false);
  });
  it("ignores a second ping within the gap, so two tabs cannot double the time", () => {
    expect(nextMinutes(null, now)).toBe(1);
    expect(nextMinutes({ minutes: 4, lastPingAt: ago(10) }, now)).toBeNull();
    expect(nextMinutes({ minutes: 4, lastPingAt: ago(60) }, now)).toBe(5);
  });
  it("stops at the daily cap", () => expect(nextMinutes({ minutes: 600, lastPingAt: ago(120) }, now)).toBeNull());
  it("uses the day in India, not UTC", () => expect(dayInIndia(new Date("2026-12-03T20:00:00Z"))).toBe("2026-12-04"));
});
