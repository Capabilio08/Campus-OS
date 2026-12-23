import { describe, expect, test } from "vitest";
import { byBranch, countByDay } from "./pulse-data";

describe("college dashboard figures", () => {
  test("every day is present, and a late-evening UTC time counts on the next day in India", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    expect(countByDay(["2026-12-03T20:00:00Z"], 2, now)).toEqual([{ day: "2026-12-03", n: 0 }, { day: "2026-12-04", n: 1 }]);
  });
  test("branches are grouped, and a missing branch is named rather than dropped", () => {
    const rows = byBranch([{ branch: "CSE", solved: 2, signals: 0 }, { branch: "CSE", solved: 0, signals: 1 }, { branch: null, solved: 0, signals: 0 }]);
    expect(rows).toEqual([{ branch: "CSE", students: 2, practising: 1, signals: 1 }, { branch: "Branch not set", students: 1, practising: 0, signals: 0 }]);
  });
});
