import type { Rng } from "../rng";
import { MAX_SUBMISSIONS, MlRejected, type MlDraft, type Texts } from "../ml/tickets";
import { ols, rmse } from "../ml/regress";
import { csv } from "../ml/world";
import { brief, mean, normal, numbersDraft, round } from "./numbers";

/**
 * The Data Scientist's work beyond yes/no prediction: forecasting what happens next, predicting a quantity from messy history, and finding the groups
 * in a customer base. Forecasts and quantities are scored on rows the learner never sees (a typical-error band, never the exact score); segmentation is
 * graded on numbers that every sound clustering of well-separated groups agrees on. A ticket is built only if a plain reference model reaches the mark.
 */

const REACH = 0.6; // how far from the lazy answer to the best answer a forecast must get
const median = (v: readonly number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

function regressDraft(texts: Texts, o: { files: { name: string; text: string }[]; starter: string; skillTags: string[]; yTest: number[]; baselineRmse: number; refRmse: number; deliverable: string }): MlDraft {
  if (!(o.baselineRmse - o.refRmse > 0.25 * o.baselineRmse)) throw new MlRejected("the features barely predict the outcome");
  const targetRmse = o.baselineRmse - REACH * (o.baselineRmse - o.refRmse);
  return {
    title: texts.title, requester: texts.requester, scenario: `${texts.scenario}\n\nThe request details are in brief.txt.`, skillTags: o.skillTags,
    content: { company: texts.company, kind: "regress", files: o.files, starter: o.starter, fields: [], expectedPredictions: o.yTest.length, maxSubmissions: MAX_SUBMISSIONS, deliverable: o.deliverable },
    key: { kind: "regress", yTest: o.yTest, baselineRmse: round(o.baselineRmse, 4), targetRmse: round(targetRmse, 4) },
  };
}

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DOW_LIFT = [1, 0.92, 0.95, 1, 1.08, 1.28, 1.35];
const dayLabel = (start: number, i: number) => new Date(start + i * 86_400_000).toISOString().slice(0, 10);

/** Forecast the next 14 days of daily orders from 16 weeks of history: a weekly pattern, a trend and promotion days. The test rows are the LAST fortnight, as in real life. */
export function buildForecast(rng: Rng, texts: Texts): MlDraft {
  const trainDays = 112;
  const total = trainDays + 14;
  const start = Date.UTC(2026, 2, 2); // a Monday
  const base = rng.int(180, 320);
  const trend = 0.3 + rng.next() * 0.6;
  const promo = Array.from({ length: total }, (_, i) => (i > 3 && rng.chance(0.1) ? 1 : 0));
  if (!promo.slice(trainDays).some(Boolean) || promo.slice(0, trainDays).filter(Boolean).length < 6) throw new MlRejected("promotion days are not spread usefully");
  const orders = Array.from({ length: total }, (_, i) => {
    const mu = (base + trend * i) * DOW_LIFT[i % 7] * (promo[i] ? 1.3 : 1);
    return Math.max(1, Math.round(mu + 0.04 * mu * normal(rng)));
  });
  const row = (i: number) => [dayLabel(start, i), DOW[i % 7], promo[i]];
  const features = (i: number) => [1, i, ...DOW.slice(1).map((_, d) => ((i % 7) === d + 1 ? 1 : 0)), promo[i]];
  const trainIdx = Array.from({ length: trainDays }, (_, i) => i);
  const testIdx = Array.from({ length: 14 }, (_, i) => trainDays + i);
  const yTest = testIdx.map((i) => orders[i]);
  const coef = ols(trainIdx.map(features), trainIdx.map((i) => orders[i]));
  const refPred = testIdx.map((i) => features(i).reduce((s, v, j) => s + v * coef[j], 0));
  const baselineRmse = rmse(yTest, testIdx.map(() => mean(trainIdx.map((i) => orders[i]))));
  return regressDraft(texts, {
    files: [
      { name: "train.csv", text: csv(["date", "day_of_week", "promo", "orders"], trainIdx.map((i) => [...row(i), orders[i]])) },
      { name: "test.csv", text: csv(["date", "day_of_week", "promo"], testIdx.map(row)) },
      brief("Forecast request", ["train.csv: 16 weeks of daily orders. promo is 1 on days a marketing promotion ran.", "test.csv: the next 14 days. The promotion calendar for them is already fixed, the orders are what we need.", "Operations rosters riders from your forecast: being far off on the busy days is what costs money.", "Submit one number of orders per row of test.csv, in the same order."]),
    ],
    starter: 'import pandas as pd\n\ntrain = pd.read_csv("train.csv", parse_dates=["date"])\ntest = pd.read_csv("test.csv", parse_dates=["date"])\n\n# predictions = [...]   # one number per row of test.csv, in the same order\n',
    skillTags: ["Forecasting", "Time series", "Regression", "Seasonality"],
    yTest, baselineRmse, refRmse: rmse(yTest, refPred),
    deliverable: "Forecast the orders for each of the next 14 days. You are scored on days you are not shown.",
  });
}

/** Predict how long a delivery takes. A few training rows hold data-entry errors: the history must be looked at before it is trusted. */
export function buildDeliveryTime(rng: Rng, texts: Texts): MlDraft {
  const make = (n: number) => Array.from({ length: n }, () => {
    const distance = round(0.5 + rng.next() * 14.5, 1);
    const items = rng.int(1, 12);
    const prep = rng.int(3, 25);
    const rain = rng.chance(0.3) ? 1 : 0;
    const load = rng.int(0, 6);
    const minutes = Math.max(8, round(10 + 2.6 * distance + 0.7 * items + 0.9 * prep + 7 * rain + 2.2 * load + 3.5 * normal(rng), 1));
    return { x: [distance, items, prep, rain, load], minutes };
  });
  const train = make(320);
  const test = make(120);
  const corrupt = new Set<number>();
  while (corrupt.size < 4) corrupt.add(rng.int(0, train.length - 1));
  const shown = train.map((r, i) => ({ ...r, minutes: corrupt.has(i) ? round(r.minutes * 10, 1) : r.minutes }));
  const clean = shown.filter((r) => r.minutes < 2.5 * median(shown.map((s) => s.minutes)));
  const coef = ols(clean.map((r) => [1, ...r.x]), clean.map((r) => r.minutes));
  const yTest = test.map((r) => r.minutes);
  const ref = test.map((r) => [1, ...r.x].reduce((s, v, j) => s + v * coef[j], 0));
  const cols = ["distance_km", "items", "prep_minutes", "raining", "riders_busy"];
  return regressDraft(texts, {
    files: [
      { name: "train.csv", text: csv(["order_id", ...cols, "delivery_minutes"], shown.map((r, i) => [i + 1, ...r.x, r.minutes])) },
      { name: "test.csv", text: csv(["order_id", ...cols], test.map((r, i) => [1001 + i, ...r.x])) },
      brief("Delivery-time request", ["delivery_minutes: minutes from the order being accepted to the customer receiving it.", "raining: 1 if it was raining. riders_busy: riders already out on a delivery when the order came in.", "The app will show customers the estimate you predict, so a typical error of a few minutes matters.", "Submit one number of minutes per row of test.csv, in the same order."]),
    ],
    starter: 'import pandas as pd\n\ntrain = pd.read_csv("train.csv")\ntest = pd.read_csv("test.csv")\n\n# predictions = [...]   # one number per row of test.csv, in the same order\n',
    skillTags: ["Regression", "Data quality", "Outliers", "scikit-learn"],
    yTest, baselineRmse: rmse(yTest, test.map(() => mean(clean.map((r) => r.minutes)))), refRmse: rmse(yTest, ref),
    deliverable: "Predict the delivery time of every order in test.csv. You are scored on orders you are not shown.",
  });
}

const GROUPS = [
  { name: "Frequent, recent, high spenders", c: [12, 22, 1800], sd: [6, 2, 150] },
  { name: "Frequent, recent, small spenders", c: [25, 14, 450], sd: [8, 2, 60] },
  { name: "Lapsed, high spenders", c: [190, 3, 2100], sd: [14, 0.8, 170] },
  { name: "Lapsed, small spenders", c: [260, 1.5, 400], sd: [16, 0.5, 50] },
] as const;

/** Find the customer groups, then choose the one a win-back offer is worth its cost for. Groups are far apart once the columns are on one scale. */
export function buildSegments(rng: Rng, texts: Texts): MlDraft {
  const sizes = [rng.int(70, 110), rng.int(120, 170), rng.int(45, 70), rng.int(90, 130)];
  const members = GROUPS.flatMap((g, gi) => Array.from({ length: sizes[gi] }, () => ({ gi, v: [Math.max(1, Math.round(g.c[0] + g.sd[0] * normal(rng))), Math.max(1, Math.round(g.c[1] + g.sd[1] * normal(rng))), Math.max(50, Math.round(g.c[2] + g.sd[2] * normal(rng)))] })));
  const shuffled = rng.shuffle(members);
  const lapsedHigh = shuffled.filter((m) => m.gi === 2);
  const order = rng.shuffle(GROUPS.map((g) => g.name));
  return numbersDraft(texts, {
    skillTags: ["Clustering", "Segmentation", "Feature scaling", "Customer analytics"],
    files: [
      { name: "customers.csv", text: csv(["customer_id", "days_since_last_order", "orders_last_year", "avg_order_value"], shuffled.map((m, i) => [i + 1, ...m.v])) },
      brief("Campaign brief", ["Marketing wants to stop sending one offer to everybody and needs the natural customer groups in this file.", "The budget covers ONE win-back offer, which is only worth sending to customers who used to be valuable and have gone quiet.", "days_since_last_order, orders_last_year and avg_order_value (₹) are measured on very different scales."]),
    ],
    starter: 'import pandas as pd\n\ncustomers = pd.read_csv("customers.csv")\ncustomers.describe()\n',
    fields: [
      { key: "segments", label: "How many natural customer groups does the file contain?", value: GROUPS.length, tolerance: 0 },
      { key: "largest", label: "Customers in the largest group", value: Math.max(...sizes), tolerance: 1 },
      { key: "winback_size", label: "Customers in the group the win-back offer is worth sending to", value: lapsedHigh.length, tolerance: 1 },
      { key: "winback_aov", label: "Average order value of that group (₹)", help: "Nearest rupee.", value: Math.round(mean(lapsedHigh.map((m) => m.v[2]))), tolerance: 15 },
      { key: "target", label: "Which group gets the win-back offer?", options: order, value: order.indexOf("Lapsed, high spenders"), tolerance: 0 },
    ],
    deliverable: "Find the customer groups, describe them, and say which one the win-back offer is for and how big it is.",
    note: { figures: ["winback_size", "winback_aov"] },
  });
}
