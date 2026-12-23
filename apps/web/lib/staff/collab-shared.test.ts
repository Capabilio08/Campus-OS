import { describe, expect, it } from "vitest";
import { CollabActionSchema, checkPost } from "./collab-shared";

const base = { action: "post", kind: "note", title: "Notes on BFS", body: "A one page summary I use in the second lecture on graphs." };

describe("collaboration rules", () => {
  it("accepts https links only", () => {
    expect(CollabActionSchema.safeParse({ ...base, link: "https://example.org/a.pdf" }).success).toBe(true);
    for (const link of ["http://example.org", "javascript:alert(1)", "data:text/html,x"]) expect(CollabActionSchema.safeParse({ ...base, link }).success).toBe(false);
  });
  it("cannot name an author or a college", () => {
    expect(CollabActionSchema.safeParse({ ...base, membershipId: "x" }).success).toBe(false);
    expect(CollabActionSchema.safeParse({ ...base, institutionId: "x" }).success).toBe(false);
  });
  it("needs a future time for a session", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    expect(checkPost({ kind: "session" }, now)).toMatch("Pick");
    expect(checkPost({ kind: "session", sessionAt: "2026-12-01T10:00:00Z" }, now)).toMatch("past");
    expect(checkPost({ kind: "session", sessionAt: "2026-12-10T10:00:00Z" }, now)).toBeNull();
    expect(checkPost({ kind: "idea" }, now)).toBeNull();
  });
});
