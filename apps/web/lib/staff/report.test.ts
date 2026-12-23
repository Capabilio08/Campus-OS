import { describe, expect, it } from "vitest";
import { csvCell, currentMonth, departmentRollup, monthRange, toCsv } from "./report";

describe("monthRange", () => {
  it("covers one calendar month and rolls December into January", () => {
    const r = monthRange("2026-11")!;
    expect(r.from.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(monthRange("2026-12")!.to.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(r.label).toBe("November 2026");
  });
  it("rejects anything that is not a month", () => {
    for (const bad of ["2026-13", "2026-00", "26-11", "2026-1", "", "2026-11-01", "abc"]) expect(monthRange(bad)).toBeNull();
  });
  it("names the current month", () => {
    expect(currentMonth(new Date("2026-12-03T10:00:00Z"))).toBe("2026-12");
  });
});

describe("csvCell / toCsv", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
  });
  it("defuses spreadsheet formulas but leaves real numbers alone", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell("+91 98765")).toBe("'+91 98765");
    expect(csvCell("-12.5")).toBe("-12.5");
    expect(csvCell(72)).toBe("72");
    expect(csvCell(null)).toBe("");
  });
  it("joins rows with CRLF", () => {
    expect(toCsv([["a", "b"], [1, null]])).toBe("a,b\r\n1,");
  });
});

describe("departmentRollup", () => {
  const row = (branch: string | null, checksTaken: number, averageScore: number | null, modulesInPeriod: number, status: "on_track" | "needs_support") => ({ branch, checksTaken, averageScore, modulesInPeriod, status });
  it("groups by branch, averages scores of people who took a check, and counts who needs support", () => {
    const out = departmentRollup([row("AI/ML", 2, 80, 3, "on_track"), row("AI/ML", 1, 40, 0, "needs_support"), row("AI/ML", 0, null, 0, "on_track"), row(null, 1, 60, 1, "on_track")]);
    expect(out).toEqual([
      { branch: "AI/ML", staff: 3, checksTaken: 3, averageScore: 60, modulesInPeriod: 3, needAttention: 1 },
      { branch: "No branch", staff: 1, checksTaken: 1, averageScore: 60, modulesInPeriod: 1, needAttention: 0 },
    ]);
  });
});
