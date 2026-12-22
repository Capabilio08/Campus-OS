import { describe, expect, it } from "vitest";
import { hashSeed, makeRng } from "../rng";
import { mean } from "./numbers";
import { rmse } from "../ml/regress";
import type { MlDraft } from "../ml/tickets";
import { mlTool } from "@/lib/arena-workstations/tools/ml";
import { DATA_SCIENCE_ML_TEMPLATES } from "./ml-templates";
import { buildSegments } from "./predict-more";

type NumbersKey = Extract<MlDraft["key"], { kind: "numbers" }>;
type RegressKey = Extract<MlDraft["key"], { kind: "regress" }>;
const build = (id: string, i = 0) => DATA_SCIENCE_ML_TEMPLATES.find((t) => t.id === id)!.build(makeRng(hashSeed("ds-pro", id, i)));
const rows = (d: MlDraft, name: string) => d.content.files.find((f) => f.name === name)!.text.trim().split("\n").map((l) => l.split(","));

describe("every Data Scientist notebook ticket is professional work, not a recipe", () => {
  const all = DATA_SCIENCE_ML_TEMPLATES.map((t) => ({ id: t.id, area: t.areas[0], d: t.build(makeRng(7)) }));

  it.each(all.map((t) => [t.id, t] as const))("%s: no step-by-step comments, no formulas in the starter", (_id, t) => {
    const starter = t.d.content.starter.replace(/^# predictions = .*$/m, "");
    expect(starter).not.toMatch(/#\s*\d[.)]/);
    expect(starter).not.toMatch(/#.*(=|sqrt|pooled|formula|\*\s*\()/);
  });

  it.each(all.filter((t) => t.d.content.kind === "numbers").map((t) => [t.id, t] as const))("%s: ends in a decision a person must make, with a trap to catch", (_id, t) => {
    expect(t.d.content.fields.some((f) => f.options && f.options.length >= 2), "a graded decision").toBe(true);
    const key = t.d.key as NumbersKey;
    for (const f of t.d.content.fields.filter((x) => x.options)) expect(key.expected[f.key]).toBeLessThan(f.options!.length);
  });

  it("the ticket asks for a written message wherever a stakeholder acts on the answer", () => {
    for (const id of ["ds-ab-significance", "ds-sample-size", "ds-simpsons-paradox", "ds-threshold-metrics", "ds-cost-calibration", "ds-overfit-gap", "ds-encode-transform", "ds-train-only-scaling", "ds-bc-segments", "ds-bc-prep"]) {
      const d = build(id);
      expect(d.content.note?.to, id).toBeTruthy();
      expect((d.key as NumbersKey).note?.figures.length, id).toBeGreaterThan(0);
    }
  });

  it("a message that omits the figures or the recommendation does not pass, even with every number right", async () => {
    const d = build("ds-threshold-metrics");
    const key = d.key as NumbersKey;
    const answers = Object.fromEntries(Object.entries(key.expected).map(([k, v]) => [k, String(v)]));
    const bare = await mlTool.grade(d.content as never, key as never, { answers, note: "Looks fine to me, nothing much to say about this at all really, thanks for asking me about it today." });
    expect(bare.passed).toBe(false);
    expect(bare.checks.filter((c) => !c.passed).map((c) => c.label).join(" ")).toMatch(/message/i);
    const none = await mlTool.grade(d.content as never, key as never, { answers });
    expect(none.passed).toBe(false);
  });
});

describe("regression and forecasting tickets", () => {
  for (const id of ["ds-bc-forecast", "ds-food-delivery-time"]) {
    it(`${id}: the hidden values stay on the server; the true values pass; the average and noise fail`, async () => {
      for (let i = 0; i < 4; i++) {
        const d = build(id, i);
        const key = d.key as RegressKey;
        expect(d.content.kind).toBe("regress");
        expect(JSON.stringify(d.content)).not.toContain("yTest");
        expect(rows(d, "test.csv").length - 1).toBe(d.content.expectedPredictions);
        expect(rows(d, "test.csv")[0]).not.toContain(id === "ds-bc-forecast" ? "orders" : "delivery_minutes");
        expect(key.targetRmse).toBeLessThan(key.baselineRmse);
        expect((await mlTool.grade(d.content as never, key as never, { predictions: key.yTest })).passed).toBe(true);
        const average = key.yTest.map(() => mean(key.yTest));
        expect(rmse(key.yTest, average)).toBeGreaterThan(key.targetRmse);
        const verdict = await mlTool.grade(d.content as never, key as never, { predictions: average });
        expect(verdict.passed).toBe(false);
        expect(verdict.message).not.toMatch(/\d\.\d/);
        expect((await mlTool.grade(d.content as never, key as never, { predictions: [1, 2, 3] })).passed).toBe(false);
      }
    }, 60_000);
  }

  it("the forecast test rows are the LAST fortnight, in date order", () => {
    const d = build("ds-bc-forecast");
    const train = rows(d, "train.csv").slice(1).map((r) => r[0]);
    const test = rows(d, "test.csv").slice(1).map((r) => r[0]);
    expect([...train, ...test]).toEqual([...train, ...test].sort());
    expect(test[0] > train[train.length - 1]).toBe(true);
  });

  it("the delivery history really contains entry errors a learner must find", () => {
    const d = build("ds-food-delivery-time");
    const minutes = rows(d, "train.csv").slice(1).map((r) => Number(r[r.length - 1]));
    const typical = [...minutes].sort((a, b) => a - b)[Math.floor(minutes.length / 2)];
    expect(minutes.filter((m) => m > 2.5 * typical).length).toBeGreaterThanOrEqual(3);
  });
});

/** a plain k-means on standardised columns: what any competent learner would run */
function kmeans(points: number[][], k: number): number[] {
  const dims = points[0].length;
  const mu = Array.from({ length: dims }, (_, j) => mean(points.map((p) => p[j])));
  const sd = Array.from({ length: dims }, (_, j) => Math.sqrt(mean(points.map((p) => (p[j] - mu[j]) ** 2))));
  const z = points.map((p) => p.map((v, j) => (v - mu[j]) / sd[j]));
  const dist = (a: number[], b: number[]) => a.reduce((s, v, j) => s + (v - b[j]) ** 2, 0);
  const centres = [z[0]];
  while (centres.length < k) centres.push(z.reduce((best, p) => (Math.min(...centres.map((c) => dist(p, c))) > Math.min(...centres.map((c) => dist(best, c))) ? p : best)));
  let label = z.map(() => 0);
  for (let it = 0; it < 30; it++) {
    label = z.map((p) => centres.reduce((bi, c, i) => (dist(p, c) < dist(p, centres[bi]) ? i : bi), 0));
    centres.forEach((_, i) => {
      const mine = z.filter((_, n) => label[n] === i);
      if (mine.length) centres[i] = Array.from({ length: dims }, (_, j) => mean(mine.map((p) => p[j])));
    });
  }
  return label;
}

describe("customer segmentation ticket", () => {
  it("a standard k-means on standardised columns reproduces every expected number, so the key is fair", () => {
    for (let i = 0; i < 6; i++) {
      const d = buildSegments(makeRng(hashSeed("seg", i)), { company: "X", title: "t", scenario: "s", requester: { name: "A", title: "B" } });
      const key = d.key as NumbersKey;
      const data = rows(d, "customers.csv").slice(1).map((r) => r.slice(1).map(Number));
      const label = kmeans(data, 4);
      const sizes = [0, 1, 2, 3].map((c) => label.filter((l) => l === c).length);
      expect(Math.max(...sizes)).toBe(key.expected.largest);
      const lapsedHigh = [0, 1, 2, 3].map((c) => data.filter((_, n) => label[n] === c)).find((g) => mean(g.map((p) => p[0])) > 120 && mean(g.map((p) => p[2])) > 1000)!;
      expect(lapsedHigh.length).toBe(key.expected.winback_size);
      expect(Math.abs(mean(lapsedHigh.map((p) => p[2])) - key.expected.winback_aov)).toBeLessThanOrEqual(key.tolerance.winback_aov);
      expect(d.content.fields.find((f) => f.key === "target")!.options![key.expected.target]).toBe("Lapsed, high spenders");
    }
  });
});
