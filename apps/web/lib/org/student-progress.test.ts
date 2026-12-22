import { describe, expect, test } from "vitest";
import { inView, parseView } from "./student-progress";
import { can } from "./roles";

describe("student progress views", () => {
  test("a student who solved nothing is quiet, not strong", () => {
    const row = { solved: 0, signals: 0, rating: null };
    expect([inView(row, "quiet"), inView(row, "strong"), inView(row, "check")]).toEqual([true, false, false]);
  });
  test("signals keep a busy student out of 'strong' and put them in 'check'", () => {
    const row = { solved: 9, signals: 2, rating: 1200 };
    expect([inView(row, "strong"), inView(row, "check")]).toEqual([false, true]);
  });
  test("an unknown view falls back to everyone", () => {
    expect(parseView("nonsense")).toBe("all");
  });
});

describe("who may post college announcements", () => {
  test("not faculty, even with the posts permission ticked; the HOD may", () => {
    const permissions = new Set(["posts"]) as never;
    expect(can({ kind: "staff", role: "faculty", permissions }, "publishPost")).toBe(false);
    expect(can({ kind: "staff", role: "hod", permissions }, "publishPost")).toBe(true);
  });
});
