import { expect, it } from "vitest";
import { CONCERNS, checkConcern, newCaseNo, parseCaseNo } from "./concern";

it("case numbers are readable and round-trip", () => {
  const n = newCaseNo(2026);
  expect(n).toMatch(/^CC-26-[A-HJ-NP-Z2-9]{6}$/);
  expect(parseCaseNo(` ${n.toLowerCase()} `)).toBe(n);
  expect(parseCaseNo("CC-26-ABC")).toBeNull();
  expect(parseCaseNo("GP-26-A1B2C3")).toBeNull();
  expect(new Set(Array.from({ length: 200 }, () => newCaseNo())).size).toBeGreaterThan(195);
});
it("a concern needs a known type, a title and a real description, and goes to the right committee", () => {
  expect(checkConcern("anti_ragging", "  Seniors   forcing us ", "They made us stand outside the hostel at night.")).toMatchObject({ ok: true, subject: "Seniors forcing us", committee: "anti_ragging" });
  expect(checkConcern("womens_cell", "Stalking", "A person keeps following me after class.")).toMatchObject({ ok: true, committee: "womens_cell" });
  expect(checkConcern("facility", "Broken", "The lab roof leaks badly in rain.")).toMatchObject({ ok: false });
  expect(checkConcern("academic", "Marks", "short")).toMatchObject({ ok: false });
  expect(checkConcern("other", "x", "Long enough description here.")).toMatchObject({ ok: false });
  expect(CONCERNS.every((c) => ["anti_ragging", "womens_cell", "grievance", "discipline"].includes(c.committee))).toBe(true);
});
