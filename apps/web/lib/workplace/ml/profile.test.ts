import { describe, expect, it } from "vitest";
import { profileCsv } from "./profile";

describe("profileCsv", () => {
  it("reports type, gaps, distinct values and range per column", () => {
    const p = profileCsv('city,hours\n"Guntur, AP",4\nVizag,\nVizag,10\n');
    expect(p.rows).toHaveLength(3);
    expect(p.columns).toEqual([
      { name: "city", kind: "text", missing: 0, distinct: 2 },
      { name: "hours", kind: "number", missing: 1, distinct: 2, min: 4, max: 10, mean: 7 },
    ]);
  });
  it("is empty for an empty file", () => expect(profileCsv("")).toEqual({ columns: [], rows: [] }));
});
