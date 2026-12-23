// What a careful analyst checks before handing work over. Uses only what the learner can already see, so it never hints at the hidden answers. Pure.
export interface SelfCheck { label: string; ok: boolean; detail: string }

/** The share of 1s in the training answers: the column train.csv has and test.csv does not. null when that cannot be told. */
export function trainingShare(files: readonly { name: string; text: string }[], profile: (text: string) => { columns: { name: string; mean?: number }[] }): number | null {
  const [train, test] = ["train.csv", "test.csv"].map((n) => files.find((f) => f.name === n));
  if (!train || !test) return null;
  const inTest = new Set(profile(test.text).columns.map((c) => c.name));
  const target = profile(train.text).columns.filter((c) => !inTest.has(c.name));
  return target.length === 1 ? (target[0].mean ?? null) : null;
}

export function selfCheck(predictions: readonly number[] | null, expected: number, share: number | null): SelfCheck[] {
  if (!predictions) return [{ label: "A predictions list exists", ok: false, detail: "Set predictions to a list of 0 and 1, then check again." }];
  const ones = predictions.filter((p) => p === 1).length;
  const binary = predictions.every((p) => p === 0 || p === 1);
  const mine = predictions.length ? ones / predictions.length : 0;
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  return [
    { label: "One prediction for every test row", ok: predictions.length === expected, detail: `${predictions.length} of ${expected}` },
    { label: "Only 0 and 1", ok: binary, detail: binary ? "Yes" : "Some values are something else" },
    { label: "Not the same answer for everyone", ok: ones > 0 && ones < predictions.length, detail: `${ones} are 1, ${predictions.length - ones} are 0` },
    ...(share === null ? [] : [{ label: "Share of 1s is close to what happened before", ok: Math.abs(mine - share) <= 0.15, detail: `yours ${pct(mine)}, training data ${pct(share)}` }]),
  ];
}

/** The same pre-hand-over review for a list of numbers: the right length, real numbers, and not one value repeated. */
export function selfCheckNumbers(predictions: readonly number[] | null, expected: number): SelfCheck[] {
  if (!predictions) return [{ label: "A predictions list exists", ok: false, detail: "Set predictions to a list of numbers, then check again." }];
  const finite = predictions.every((p) => Number.isFinite(p));
  const spread = new Set(predictions.map((p) => Math.round(p * 1000))).size;
  return [
    { label: "One prediction for every test row", ok: predictions.length === expected, detail: `${predictions.length} of ${expected}` },
    { label: "Every prediction is a real number", ok: finite, detail: finite ? "Yes" : "Some values are missing or infinite" },
    { label: "Not the same answer for everyone", ok: spread > 3, detail: `${spread} different values` },
  ];
}
