import { describe, expect, it } from "vitest";
import { AssignSchema, branchInScope, canAssign } from "./assignments";

const A = "5b3c1d60-1111-4222-8333-444455556666";
const B = "6c4d2e71-2222-4333-8444-555566667777";
const base = { membershipId: A, academicYear: "2026-27", studyYear: 3 };

describe("AssignSchema", () => {
  it("accepts several subjects at once and drops duplicates", () => {
    const r = AssignSchema.parse({ ...base, courseIds: [A, B, A] });
    expect(r.courseIds).toEqual([A, B]);
    expect(r.section).toBe("");
  });

  it("rejects an empty subject list, a bad academic year and unknown keys", () => {
    expect(AssignSchema.safeParse({ ...base, courseIds: [] }).success).toBe(false);
    expect(AssignSchema.safeParse({ ...base, academicYear: "2026", courseIds: [A] }).success).toBe(false);
    expect(AssignSchema.safeParse({ ...base, courseIds: [A], institutionId: "x" }).success).toBe(false);
  });
});

describe("canAssign / branchInScope", () => {
  it("lets a HOD or an admin assign, not plain faculty", () => {
    expect(canAssign({ role: "hod", kind: "staff" })).toBe(true);
    expect(canAssign({ role: "principal", kind: "admin" })).toBe(true);
    expect(canAssign({ role: "faculty", kind: "staff" })).toBe(false);
  });

  it("confines a HOD to their own branch", () => {
    const hod = { role: "hod", kind: "staff" as const, branch: "Artificial Intelligence and Machine Learning (AI/ML)" };
    expect(branchInScope(hod, "Artificial Intelligence and Machine Learning (AI/ML)")).toBe(true);
    expect(branchInScope(hod, "Mechanical Engineering")).toBe(false);
    expect(branchInScope({ role: "principal", kind: "admin", branch: null }, "Mechanical Engineering")).toBe(true);
  });
});
