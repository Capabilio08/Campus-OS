import { describe, expect, it } from "vitest";
import { makeRng } from "../rng";
import { DATA_SCIENCE_ML_TEMPLATES } from "./ml-templates";

const building = DATA_SCIENCE_ML_TEMPLATES.filter((t) => t.areas.includes("model-building"));
const OTHER_KINDS: Record<string, string> = { "ds-bc-forecast": "regress", "ds-food-delivery-time": "regress", "ds-bc-segments": "numbers" };

describe("model-building scenarios", () => {
  it("offers several different stories at both fresher levels", () => {
    for (const level of ["easy", "medium"]) expect(building.filter((t) => t.difficulty === level && t.minLevel === "fresher").length).toBeGreaterThanOrEqual(3);
    expect(new Set(building.map((t) => t.title)).size).toBe(building.length);
  });
  // every scenario must build for many students: buildPredict throws when a plain model cannot reach the pass mark
  it.each(building.map((t) => [t.id, t] as const))("%s builds a winnable ticket on 15 seeds", (_id, t) => {
    for (let seed = 1; seed <= 15; seed++) {
      const draft = t.build(makeRng(seed * 7919));
      const kind = OTHER_KINDS[t.id] ?? "predict";
      expect(draft.key.kind).toBe(kind);
      expect(draft.content.files.map((f) => f.name).filter((n) => n !== "brief.txt")).toEqual(kind === "numbers" ? ["customers.csv"] : ["train.csv", "test.csv"]);
    }
  }, 120_000);
});

describe("every notebook area has several stories", () => {
  it.each(["experiment-design", "model-evaluation", "feature-engineering", "model-building"])("%s", (area) => {
    const list = DATA_SCIENCE_ML_TEMPLATES.filter((t) => t.areas.includes(area) && t.minLevel === "fresher");
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(new Set(list.map((t) => t.title)).size).toBe(list.length);
    for (const t of list) for (const seed of [11, 222, 3333]) expect(t.build(makeRng(seed)).title).toBe(t.title);
  }, 120_000);
});
