import { describe, expect, it } from "vitest";
import { addRun, lastLine, MAX_RUNS, type Run } from "./runs";

const run = (code: string, result = "0.7") => ({ at: "2026-12-05T10:00:00Z", cells: [code], result, ones: 0.4 });

describe("experiment runs", () => {
  it("numbers runs newest first and does not repeat an identical one", () => {
    const a = addRun([], run("a"));
    expect(addRun(a, run("a"))).toEqual(a);
    expect(addRun(a, run("b")).map((r) => r.n)).toEqual([2, 1]);
    expect(addRun(a, run("a", "0.8"))).toHaveLength(2);
  });
  it("keeps the newest ones only, and takes the last printed line", () => {
    let list: Run[] = [];
    for (let i = 0; i < MAX_RUNS + 5; i++) list = addRun(list, run(String(i)));
    expect([list.length, list[0].n]).toEqual([MAX_RUNS, MAX_RUNS + 5]);
    expect(lastLine("loading\nvalidation accuracy: 0.81\n")).toBe("validation accuracy: 0.81");
    expect(lastLine("")).toBe("");
  });
});
