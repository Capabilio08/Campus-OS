import type { ExperienceLevel } from "../level";
import type { NoteKey } from "../findings-note";
import type { Rng } from "../rng";
import type { Difficulty } from "@/lib/arena-workstations/types";
import { accuracy, confusion, f1, precision, recall, score, sigmoid, type MlMetric } from "./metrics";
import { referencePredict } from "./reference";
import { CHURN_SPEC, isNumeric, makeRows, type DatasetSpec } from "./spec";
import { csv, makeSplit } from "./world";

export interface FieldSpec {
  key: string;
  label: string;
  help?: string;
  /** a decision the learner picks from a list; the answer is the position of the chosen option (0 for the first) */
  options?: string[];
}

/** What the user sees. Never the test labels or the expected numbers. */
export interface MlContent {
  company: string;
  /** "regress": predict a number for every test row (forecasts included); scored by how far off the predictions are */
  kind: "predict" | "numbers" | "regress";
  metric?: MlMetric;
  /** a short message to the requester is part of the work: it must state the key figures, name what it is about and say what to do next */
  note?: { to: string };
  /** files the notebook can read, for example train.csv and test.csv */
  files: { name: string; text: string }[];
  starter: string;
  fields: FieldSpec[];
  expectedPredictions?: number;
  maxSubmissions: number;
  deliverable: string;
}

export type MlKey =
  | { kind: "predict"; metric: MlMetric; yTest: number[]; threshold: number; baseline: number }
  | { kind: "regress"; yTest: number[]; /** error of the lazy answer */ baselineRmse: number; /** the error a sound model must beat */ targetRmse: number }
  | { kind: "numbers"; expected: Record<string, number>; tolerance: Record<string, number>; note?: NoteKey };

export interface MlDraft {
  title: string;
  requester: { name: string; title: string };
  scenario: string;
  skillTags: string[];
  content: MlContent;
  key: MlKey;
}

/** The words of a ticket; the AI writes them for its scenario, or the fixed text below stands in for the fallback. */
export interface Texts {
  company: string;
  title: string;
  scenario: string;
  requester: { name: string; title: string };
}

export interface MlTemplate {
  id: string;
  /** the fixed title, so a template need not be built (and a model trained) just to compare titles */
  title: string;
  areas: string[];
  /** set when the ticket is told as one company's, so a connected project can ask for it */
  company?: string;
  /** built from the student's own company-wide data (the second argument), so stages of one project see the same records */
  shared?: boolean;
  difficulty: Difficulty;
  minLevel: ExperienceLevel;
  build(rng: Rng, worldSeed?: number): MlDraft;
}

export class MlRejected extends Error {}

export const MAX_SUBMISSIONS = 5;
/** Fraction of the way from the lazy answer to the best possible one that a model must reach. */
const REACH: Record<Difficulty, number> = { easy: 0.45, medium: 0.55, hard: 0.65 };
const MIN_GAP: Record<MlMetric, number> = { accuracy: 0.06, f1: 0.12 };
const SPLIT_TRIES = 3;
export const MATH_OPS = ["linear_step", "logistic_step", "softmax", "z_scores"] as const;
export type MathOp = (typeof MATH_OPS)[number];

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function predictStarter(spec: DatasetSpec, leak: boolean): string {
  if (!leak) {
    return `import pandas as pd

train = pd.read_csv("train.csv")
test = pd.read_csv("test.csv")

# the answer column in train.csv is "${spec.target.name}"; test.csv does not have it
# predictions = [...]   # a list of 0 / 1, one per row of test.csv, in the same order
`;
  }
  const numeric = spec.features.filter(isNumeric).map((f) => `"${f.name}"`);
  return `import pandas as pd
from sklearn.linear_model import LogisticRegression

train = pd.read_csv("train.csv")
test = pd.read_csv("test.csv")

features = [${numeric.join(", ")}, "${spec.leak!.name}"]
X = train[features].fillna(0)
model = LogisticRegression(max_iter=1000).fit(X, train["${spec.target.name}"])
print("training accuracy:", model.score(X, train["${spec.target.name}"]))   # looks great...

predictions = list(model.predict(test[features].fillna(0)))   # ...but the results on new rows are poor
`;
}

/**
 * A prediction ticket on this scenario. It is only built if a plain model, which sees what the learner sees, reaches the pass mark on these very test
 * rows, and (for a leakage task) a model that trusts the leaked column does not. Otherwise MlRejected.
 */
export function buildPredict(spec: DatasetSpec, rng: Rng, difficulty: Difficulty, texts: Texts, opts: { leak?: boolean } = {}): MlDraft {
  const leak = !!opts.leak;
  if (leak && !spec.leak) throw new MlRejected("a leakage task needs a leaked column");
  let why = "";
  for (let i = 0; i < SPLIT_TRIES; i++) {
    const split = makeSplit(spec, rng, { leak });
    if (split.ceiling - split.baseline < MIN_GAP[split.metric]) { why = "the features barely predict the outcome"; continue; }
    const threshold = split.baseline + REACH[difficulty] * (split.ceiling - split.baseline);
    const honest = score(split.metric, split.yTest, referencePredict(spec, split.metric, split.train, split.test, split.leakTrain, false));
    if (honest < threshold) { why = "a plain model cannot reach the target"; continue; }
    if (leak && score(split.metric, split.yTest, referencePredict(spec, split.metric, split.train, split.test, split.leakTrain, true)) >= threshold) { why = "the leaked column does not mislead a model"; continue; }
    const meaning = spec.target.positive_meaning;
    return {
      title: texts.title, requester: texts.requester, scenario: texts.scenario,
      skillTags: leak ? ["Data leakage", "Debugging", "scikit-learn"] : ["scikit-learn", "Classification", split.metric === "f1" ? "Imbalanced data" : "Logistic regression"],
      content: {
        company: texts.company, kind: "predict", metric: split.metric, files: split.files, starter: predictStarter(spec, leak), fields: [], expectedPredictions: split.testRows, maxSubmissions: MAX_SUBMISSIONS,
        deliverable: `${leak ? "Fix the pipeline and predict" : "Predict"} 1 (${meaning}) or 0 (not) for every row of test.csv. ${split.metric === "f1" ? `Scoring is by F1 on the rows where ${meaning}, so accuracy alone will mislead you.` : "Your predictions are scored on rows whose outcome you are not shown."}`,
      },
      key: { kind: "predict", metric: split.metric, yTest: split.yTest, threshold, baseline: split.baseline },
    };
  }
  throw new MlRejected(why);
}

/** Spellings a real export carries for one category value: case, padding, and the longer name another system uses. */
const SYNONYMS: Record<string, string[]> = { app: ["mobile app"], web: ["website"] };
const MISSING_TEXT = "NA";
const BAD_VALUE_ROWS = 6;

/**
 * A messy customer export and the data dictionary that goes with it, the way a data team really receives one. Nothing says what to do: the learner profiles the
 * file, finds the duplicates, the spelling variants, the coded gaps and the impossible values, applies the dictionary's rules and reports what they found.
 * Every expected number is computed from the generated rows.
 */
export function buildPrep(spec: DatasetSpec, rng: Rng, texts: Texts): MlDraft {
  const num = spec.features.filter(isNumeric);
  const n1 = num[0];
  const n2 = num[1];
  const c1 = spec.features.find((f) => f.kind === "category")!;
  if (c1.kind !== "category") throw new MlRejected("no category feature");
  const sentinel = n1.min - 1;
  const rows = makeRows(spec, rng, 240);
  const spellings = (v: string) => rng.pick([v, v.toUpperCase(), ` ${v} `, ...(SYNONYMS[v] ?? [])]);
  const cells = rows.map((r) => [r.id, ...spec.features.map((f) => {
    const v = r.values[f.name];
    if (f.name === n1.name) return rng.chance(0.1) ? rng.pick([null, MISSING_TEXT, sentinel]) : v;
    if (f.name === c1.name) return spellings(v as string);
    return rng.chance(f.missing) ? null : v;
  })]);
  const col = (name: string) => 1 + spec.features.findIndex((f) => f.name === name);
  // keying errors: a few order values far outside the range the dictionary allows
  const clash = new Set<number>();
  while (clash.size < BAD_VALUE_ROWS) clash.add(rng.int(0, cells.length - 1));
  for (const i of clash) cells[i][col(n2.name)] = round(n2.max * 10, 2);
  const raw = [...cells, ...rng.shuffle(cells).slice(0, 8)];
  const isGap = (v: unknown) => v === null || v === MISSING_TEXT || v === sentinel;
  const known = cells.map((r) => r[col(n1.name)]).filter((v): v is number => !isGap(v) && typeof v === "number");
  if (known.length < 100) throw new MlRejected("too few known values");
  const med = median(known);
  const mean = (known.reduce((s, v) => s + v, 0) + med * (cells.length - known.length)) / cells.length;
  const outOfRange = cells.filter((r) => typeof r[col(n2.name)] === "number" && ((r[col(n2.name)] as number) > n2.max || (r[col(n2.name)] as number) < n2.min)).length;
  const names = c1.categories.map((c) => c.value);
  const dictionary = `BrightCart customer export: data dictionary
(kept by the Data Platform team; applies to every file we send you)

${spec.id_column}  one row per customer. An export can list the same customer twice.
${c1.name}  allowed values: ${names.join(", ")}. All lower case, no spaces around the value. Other systems write them differently; they mean the same thing.
${n1.name}  whole number, ${n1.min} or more. A gap is written as an empty cell, "${MISSING_TEXT}" or ${sentinel}: all three mean "not recorded".
${n2.name}  between ${n2.min} and ${n2.max}. Anything outside that range is a keying error, not a real order value.

Team standard before any model sees the data:
- one row per customer
- values written the allowed way
- a gap in ${n1.name} is filled with the MEDIAN of the recorded values (after duplicates are removed)
- impossible values are reported, never silently fixed
`;
  return {
    title: texts.title, requester: texts.requester, scenario: texts.scenario,
    skillTags: ["pandas", "Data quality", "Missing values", "Deduplication", "Data dictionary"],
    content: {
      company: texts.company, kind: "numbers",
      files: [
        { name: "raw.csv", text: csv([spec.id_column, ...spec.features.map((f) => f.name)], rng.shuffle(raw)) },
        { name: "data_dictionary.txt", text: dictionary },
      ],
      starter: `import pandas as pd

df = pd.read_csv("raw.csv")
df.head()
`,
      fields: [
        { key: "rows", label: "Customers in the export", help: "Count each customer once." },
        { key: "categories", label: `Different ${c1.name} values the export really contains`, help: "As the file stores them, before you tidy anything." },
        { key: "median", label: `${n1.name}: the median you used to fill gaps`, help: "Two decimals." },
        { key: "mean", label: `${n1.name}: the average once the gaps are filled`, help: "Two decimals." },
        { key: "invalid", label: `Customers with an impossible ${n2.name}`, help: "Count each customer once." },
        { key: "action", label: "What do you do with those customers?", options: ["Replace their value with the median and say nothing", "Leave them in and say nothing", "Keep them out of the model and report them to the data platform team"] },
      ],
      note: { to: texts.requester.name },
      maxSubmissions: MAX_SUBMISSIONS, deliverable: "Audit the export against the data dictionary, prepare it to the team standard, and report what you found.",
    },
    key: { kind: "numbers", expected: { rows: cells.length, categories: new Set(cells.map((r) => r[col(c1.name)])).size, median: round(med, 2), mean: round(mean, 2), invalid: outOfRange, action: 2 }, tolerance: { rows: 0, categories: 0, median: 0.02, mean: 0.05, invalid: 0, action: 0 }, note: { figures: [{ value: cells.length, tolerance: 0 }, { value: outOfRange, tolerance: 0 }], names: [] } },
  };
}

/** A model's predictions next to what happened, on a rare outcome: the accuracy looks fine and the model is not. */
export function buildEval(spec: DatasetSpec, rng: Rng, texts: Texts): MlDraft {
  const n = 400;
  const rate = Math.min(0.25, Math.max(0.06, spec.target.prevalence));
  const actual = Array.from({ length: n }, () => (rng.chance(rate) ? 1 : 0));
  const predicted = actual.map((a) => (a === 1 ? (rng.chance(0.6) ? 1 : 0) : rng.chance(0.05) ? 1 : 0));
  const c = confusion(actual, predicted);
  const alwaysNo = actual.filter((a) => a === 0).length / n;
  if (c.tp === 0 || c.fp === 0) throw new MlRejected("degenerate predictions");
  return {
    title: texts.title, requester: texts.requester,
    scenario: `${texts.scenario} The model team says it is ${Math.round(accuracy(c) * 100)}% accurate and wants to ship it. Below are its calls on ${n} cases next to what really happened ("${spec.target.positive_meaning}" is the 1). Tell me what it really achieves.`,
    skillTags: ["Evaluation", "Precision and recall", "Class imbalance"],
    content: {
      company: texts.company, kind: "numbers",
      files: [{ name: "results.csv", text: csv(["actual", "predicted"], actual.map((a, i) => [a, predicted[i]])) }],
      starter: `import pandas as pd

r = pd.read_csv("results.csv")   # actual: 1 = ${spec.target.positive_meaning};  predicted: the model's call
# count true positives, false positives, false negatives, true negatives
`,
      fields: [
        { key: "accuracy", label: "Accuracy of the model", help: "Three decimals." },
        { key: "precision", label: "Precision", help: "Of the cases it flagged, the share that really were 1. Three decimals." },
        { key: "recall", label: "Recall", help: "Of the cases that really were 1, the share it flagged. Three decimals." },
        { key: "f1", label: "F1 score", help: "Three decimals." },
        { key: "always_no", label: "Accuracy of a model that always predicts 0", help: "Three decimals." },
      ],
      maxSubmissions: MAX_SUBMISSIONS, deliverable: "Report the five numbers.",
    },
    key: { kind: "numbers", expected: { accuracy: round(accuracy(c), 3), precision: round(precision(c), 3), recall: round(recall(c), 3), f1: round(f1(c), 3), always_no: round(alwaysNo, 3) }, tolerance: { accuracy: 0.002, precision: 0.002, recall: 0.002, f1: 0.002, always_no: 0.002 } },
  };
}

/** A small piece of the maths under training, worked by hand with numbers made for this user. */
export function buildMath(op: MathOp, rng: Rng, texts: Texts): MlDraft {
  const base = { title: texts.title, requester: texts.requester, scenario: texts.scenario };
  const common = { company: texts.company, kind: "numbers" as const, files: [], maxSubmissions: MAX_SUBMISSIONS };
  const dp = (key: string, label: string, help: string, tol = 0.0005) => ({ field: { key, label, help }, tol: { [key]: tol } });
  if (op === "softmax") {
    const scores = Array.from({ length: 4 }, () => rng.int(-3, 5));
    const exps = scores.map(Math.exp);
    const sum = exps.reduce((a, b) => a + b, 0);
    const fields = scores.map((_, i) => dp(`p${i + 1}`, `probability of class ${i + 1}`, "Four decimals."));
    return { ...base, skillTags: ["NumPy", "Softmax", "Probabilities"], content: { ...common, starter: `import numpy as np\n\nscores = np.array(${JSON.stringify(scores)})\n# softmax: exp(score) divided by the sum of exp over all scores\n`, fields: fields.map((f) => f.field), deliverable: "Report the four probabilities the model assigns." }, key: { kind: "numbers", expected: Object.fromEntries(exps.map((e, i) => [`p${i + 1}`, round(e / sum, 4)])), tolerance: Object.assign({}, ...fields.map((f) => f.tol)) } };
  }
  if (op === "z_scores") {
    const values = Array.from({ length: 6 }, () => rng.int(10, 90));
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    const fields = [dp("mean", "mean", "Four decimals."), dp("std", "population standard deviation", "Divide by n, as np.std does. Four decimals."), dp("z_first", "z-score of the first value", "Four decimals.")];
    return { ...base, skillTags: ["NumPy", "Standardisation", "Feature scaling"], content: { ...common, starter: `import numpy as np\n\nvalues = np.array(${JSON.stringify(values)})\n# z-score = (value - mean) / standard deviation\n`, fields: fields.map((f) => f.field), deliverable: "Report the mean, the standard deviation and the z-score of the first value." }, key: { kind: "numbers", expected: { mean: round(mean, 4), std: round(sd, 4), z_first: round((values[0] - mean) / sd, 4) }, tolerance: Object.assign({}, ...fields.map((f) => f.tol)) } };
  }
  const xs = Array.from({ length: 5 }, () => [round(rng.int(1, 9) + rng.next(), 1), round(rng.int(1, 9) + rng.next(), 1)]);
  const logistic = op === "logistic_step";
  const ys = logistic ? xs.map((x) => (x[0] + rng.next() * 4 > x[1] + 2 ? 1 : 0)) : xs.map((x) => round(2 * x[0] - x[1] + 3 + (rng.next() - 0.5), 1));
  const w = [round(rng.next(), 2), round(rng.next(), 2)];
  const b = round(rng.next(), 2);
  const lr = rng.pick([0.01, 0.02, 0.05, 0.1]);
  const out = xs.map((x) => w[0] * x[0] + w[1] * x[1] + b);
  const err = logistic ? out.map((z, i) => sigmoid(z) - ys[i]) : out.map((z, i) => 2 * (z - ys[i]));
  const grad = (j: number) => xs.reduce((s, x, i) => s + err[i] * x[j], 0) / xs.length;
  const gb = err.reduce((s, e) => s + e, 0) / xs.length;
  const fields = [dp("w1", "new w[0]", "Four decimals."), dp("w2", "new w[1]", "Four decimals."), dp("b", "new b", "Four decimals.")];
  return {
    ...base, skillTags: ["NumPy", "Gradient descent", logistic ? "Logistic regression" : "Linear regression"],
    content: { ...common, starter: `import numpy as np\n\nX = np.array(${JSON.stringify(xs)})\ny = np.array(${JSON.stringify(ys)})\nw = np.array(${JSON.stringify(w)})\nb = ${b}\nlr = ${lr}\n${logistic ? "# p = 1 / (1 + exp(-(X @ w + b)));  loss = log loss;  dloss/dw = X.T @ (p - y) / n;  dloss/db = mean(p - y)" : "# prediction = X @ w + b ;  loss = mean((prediction - y) ** 2)"}\n# new_w = w - lr * dloss/dw ;  new_b = b - lr * dloss/db\n`, fields: fields.map((f) => f.field), deliverable: "Report the weights after ONE gradient descent step." },
    key: { kind: "numbers", expected: { w1: round(w[0] - lr * grad(0), 4), w2: round(w[1] - lr * grad(1), 4), b: round(b - lr * gb, 4) }, tolerance: Object.assign({}, ...fields.map((f) => f.tol)) },
  };
}

// ---- the fixed fallback: the same builders on the original subscription-churn scenario ----
const RETENTION = { name: "Divya Sethi", title: "Customer Retention Lead" };
const withRate = (prevalence: number): DatasetSpec => ({ ...CHURN_SPEC, target: { ...CHURN_SPEC.target, prevalence } });
const fixed = (title: string, scenario: string, requester = RETENTION): Texts => ({ company: "Nimbus Telecom", title, scenario, requester });

/** The fallback must always produce a ticket: when a scenario cannot be proven fair, try again with fresh data. */
const persist = (build: (rng: Rng) => MlDraft) => (rng: Rng): MlDraft => {
  let last: unknown;
  for (let i = 0; i < 4; i++) {
    try {
      return build(rng);
    } catch (e) {
      if (!(e instanceof MlRejected)) throw e;
      last = e;
    }
  }
  throw last;
};

export const ML_TEMPLATES: MlTemplate[] = [
  { id: "ml-churn-accuracy", title: "Predict which customers will leave", areas: ["model-training"], difficulty: "easy", minLevel: "fresher", build: persist((rng) => buildPredict(withRate(0.42), rng, "easy", fixed("Predict which customers will leave", "Hi, we lose too many subscribers and find out too late. Using the history of past customers, build a model that predicts who will leave, and give me its call for each customer in the new batch.")) ) },
  { id: "ml-churn-imbalanced", title: "Find the few customers about to leave", areas: ["model-training"], difficulty: "medium", minLevel: "junior", build: persist((rng) => buildPredict(withRate(0.12), rng, "medium", fixed("Find the few customers about to leave", "Hello, only about one customer in eight leaves each quarter, so 'everyone stays' is right most of the time and useless to us. I need the model to actually catch the leavers without flagging half the base.")) ) },
  { id: "ml-churn-hard", title: "Catch the leavers on a tight retention budget", areas: ["model-training"], difficulty: "hard", minLevel: "mid", build: persist((rng) => buildPredict(withRate(0.1), rng, "hard", fixed("Catch the leavers on a tight retention budget", "Hi, each retention call costs money, so I can only afford to call people who are likely to leave, but missing a leaver costs far more. Tune the model so the balance between the two is right.", { name: "Arvind Nair", title: "Finance Analytics Manager" })) ) },
  { id: "ml-leakage-refund", title: "Fix: the churn model is perfect in training and useless in production", areas: ["pipeline-debugging"], difficulty: "medium", minLevel: "junior", build: persist((rng) => buildPredict(withRate(0.15), rng, "medium", fixed("Fix: the churn model is perfect in training and useless in production", "Hi, a colleague's churn model scored almost 100% on the history but did badly when we used it on new customers. The code is below. Find out what is wrong and give me predictions I can trust."), { leak: true }) ) },
  { id: "ml-prep-clean", title: "Get the customer export ready for modelling", areas: ["data-preparation"], difficulty: "easy", minLevel: "fresher", build: (rng) => buildPrep(CHURN_SPEC, rng, fixed("Get the customer export ready for modelling", "Hi, the churn export came out of three different systems and is a mess: some rows appear twice, numbers have gaps and the category names are typed every way possible. The data dictionary is attached. Before anyone builds a model, check the export against it, prepare it to the team standard and tell me what is wrong with it.")) },
  { id: "ml-eval-imbalance", title: "Is the churn model as good as its accuracy says?", areas: ["evaluation"], difficulty: "medium", minLevel: "junior", build: (rng) => buildEval(CHURN_SPEC, rng, fixed("Is the churn model as good as its accuracy says?", "Hello, only a small share of customers actually leave, so I don't trust a headline accuracy number.", { name: "Mehul Shah", title: "Head of Product" })) },
  { id: "ml-fundamentals-gradient", title: "Take one gradient descent step by hand", areas: ["ml-fundamentals"], difficulty: "medium", minLevel: "junior", build: (rng) => buildMath("linear_step", rng, fixed("Take one gradient descent step by hand", "Hi, I want to be sure our new hire understands what training actually does, not only how to call fit(). Starting from the weights below, take ONE gradient descent step and report the new weights.", { name: "Mehul Shah", title: "Head of Product" })) },
];
