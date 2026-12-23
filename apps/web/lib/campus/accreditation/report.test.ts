import { expect, it } from "vitest";
import { fill } from "./report";
import { TEMPLATES } from "./templates";
import type { Metrics } from "./metrics";

const m: Metrics = { collegeName: "X", depts: 9, progs: 28, courses: 832, labs: 167, electives: 0, curriculum: 0, faculty: 252, phd: 126, staff: 40, students: 5040, attPct: 79.7, below75: 1854, passPct: 99.8, avgSgpa: 7.44,
  placed: 0, projects: 0, patents: 0, grants: 0, pubs: 0, committees: 0, iqacMeetings: 0, assets: 0, assetsWithProof: 0, books: 0, scholarships: 0, alumni: 0, overdueBooks: 0, openHostel: 0, expiredBus: 0, voucherDr: 0, voucherCr: 0, mentoring: 0 };

it("figures the system holds fill themselves, typed text fills the rest, and empty stays empty", () => {
  const empty = fill("naac", m, new Map());
  const c2 = empty.sections.find((s) => s.id === "c2")!;
  expect(c2.items.find((i) => i.key === "c2_ratio")).toMatchObject({ value: "20.0 : 1", source: "auto" });
  expect(c2.items.find((i) => i.key === "c2_phd")?.value).toBe("126 of 252 (50%)");
  expect(c2.items.find((i) => i.key === "c2_reserved")).toMatchObject({ value: null, source: "empty" });
  expect(empty.sections.find((s) => s.id === "c3")!.items.find((i) => i.key === "c3_pubs")?.value).toBeNull(); // zero is "nothing recorded", not a claim

  const typed = fill("naac", m, new Map([["c2_reserved", { value: " As per the state policy ", evidence: "https://x.test/doc.pdf" }], ["c2_pass", { value: "70%", evidence: null }]]));
  const t2 = typed.sections.find((s) => s.id === "c2")!;
  expect(t2.items.find((i) => i.key === "c2_reserved")).toMatchObject({ value: "As per the state policy", source: "typed", evidence: "https://x.test/doc.pdf" });
  expect(t2.items.find((i) => i.key === "c2_pass")).toMatchObject({ value: "99.8%", source: "auto" }); // the records win over a stale typed number
  expect(typed.done).toBe(empty.done + 1);
  expect(typed.pct).toBe(Math.round((100 * typed.done) / typed.total));
  for (const id of ["naac", "nba", "nirf", "university"] as const) { const keys = TEMPLATES[id].sections.flatMap((s) => s.items.map((i) => i.key)); expect(new Set(keys).size).toBe(keys.length); }
});
