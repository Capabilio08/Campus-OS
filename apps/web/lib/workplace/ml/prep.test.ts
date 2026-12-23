import { describe, expect, it } from "vitest";
import { makeRng } from "../rng";
import { buildPrep } from "./tickets";
import { CHURN_SPEC } from "./spec";

const texts = { company: "Acme", title: "t", scenario: "s", requester: { name: "A", title: "B" } };
const rows = (text: string) => text.trim().split("\n").map((l) => l.split(","));

describe("the data-audit ticket", () => {
  it.each([1, 7, 42])("seed %i: the expected numbers match an independent read of raw.csv", (seed) => {
    const d = buildPrep(CHURN_SPEC, makeRng(seed), texts);
    const [head, ...body] = rows(d.content.files.find((f) => f.name === "raw.csv")!.text);
    const col = (n: string) => head.indexOf(n);
    const unique = [...new Map(body.map((r) => [r[0], r])).values()];
    const key = d.key as Extract<typeof d.key, { kind: "numbers" }>;
    const dict = d.content.files.find((f) => f.name === "data_dictionary.txt")!.text;

    expect(unique.length).toBe(key.expected.rows);
    expect(body.length).toBeGreaterThan(unique.length); // duplicates really are there
    expect(new Set(unique.map((r) => r[col("plan")])).size).toBe(key.expected.categories);
    expect(key.expected.categories).toBeGreaterThan(3); // spelling variants really are there

    const sentinel = Number(/or (-?\d+): all three/.exec(dict)![1]);
    const spend = unique.map((r) => r[col("tenure_months")]);
    const known = spend.filter((v) => v !== "" && v !== "NA" && Number(v) !== sentinel).map(Number).sort((a, b) => a - b);
    const m = Math.floor(known.length / 2);
    const median = known.length % 2 ? known[m] : (known[m - 1] + known[m]) / 2;
    expect(Math.abs(median - key.expected.median)).toBeLessThanOrEqual(0.01);
    const filled = spend.map((v) => (v === "" || v === "NA" || Number(v) === sentinel ? median : Number(v)));
    expect(Math.abs(filled.reduce((a, b) => a + b, 0) / filled.length - key.expected.mean)).toBeLessThanOrEqual(0.02);

    const [lo, hi] = /between (-?[\d.]+) and (-?[\d.]+)/.exec(dict)!.slice(1).map(Number);
    const bad = unique.filter((r) => r[col("monthly_spend")] !== "" && (Number(r[col("monthly_spend")]) < lo || Number(r[col("monthly_spend")]) > hi));
    expect(bad.length).toBe(key.expected.invalid);
    expect(bad.length).toBeGreaterThan(0);
  });

  it("hands over the data and the rules but not a recipe", () => {
    const d = buildPrep(CHURN_SPEC, makeRng(3), texts);
    expect(d.content.starter).not.toMatch(/#\s*\d\./);
    expect(d.content.files.map((f) => f.name)).toEqual(["raw.csv", "data_dictionary.txt"]);
  });
});
