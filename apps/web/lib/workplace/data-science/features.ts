import type { Rng } from "../rng";
import { MlRejected, type MlDraft, type Texts } from "../ml/tickets";
import { csv } from "../ml/world";
import { brief, loadFiles, mean, normal, numbersDraft, round } from "./numbers";

/**
 * Feature-engineering tickets: prepare what a model will be given, from the history only, and meet the problems production brings (a category the model
 * has never seen, a new batch that no longer looks like the history). No starter says how: the brief says what the model needs.
 */

const CITIES = ["pune", "nagpur", "kochi", "indore", "surat", "mysuru", "bhopal"];
const EMPLOYMENT = ["salaried", "self_employed", "student"];

/** Prepare applicant features for a risk model, then meet a city in the new batch that the training data never had. */
export function encodeAndTransform(rng: Rng, texts: Texts): MlDraft {
  const trainCities = rng.shuffle(CITIES).slice(0, rng.int(4, 5));
  const strange = CITIES.filter((c) => !trainCities.includes(c));
  const newCity = rng.pick(strange);
  const applicant = (i: number, cities: readonly string[]) => [
    i,
    rng.int(21, 60),
    Math.round((12000 + 188000 * rng.next() ** 3) / 100) * 100,
    rng.pick(cities),
    rng.weighted(EMPLOYMENT.map((e, j) => [e, [6, 3, 1][j]] as const)),
  ];
  const train = Array.from({ length: 300 }, (_, i) => applicant(i + 1, trainCities));
  const fresh = Array.from({ length: 90 }, (_, i) => applicant(1001 + i, rng.chance(0.15) ? [newCity] : trainCities));
  const incomes = train.map((r) => r[2] as number);
  const dummies = new Set(train.map((r) => r[3])).size + new Set(train.map((r) => r[4])).size;
  const high = incomes.filter((v) => v >= 100000).length;
  const unseen = fresh.filter((r) => !trainCities.includes(r[3] as string)).length;
  if (high === 0 || unseen < 4) throw new MlRejected("the data does not show the problem");
  const header = ["applicant_id", "age", "monthly_income", "city", "employment"];
  return numbersDraft(texts, {
    skillTags: ["Feature engineering", "One-hot encoding", "Unseen categories", "Log transform", "pandas"],
    files: [
      { name: "applicants.csv", text: csv(header, train) },
      { name: "new_applicants.csv", text: csv(header, fresh) },
      brief("What the risk model needs", [
        "The model is a logistic regression: it accepts numbers only, one column per category level.",
        "Monthly income is heavily skewed. Use the log of (1 + income) in the model.",
        "The credit team wants a flag for high earners: monthly income of 100000 or more.",
        "applicants.csv is the history the model is built from. new_applicants.csv is the batch that will be scored next week.",
        "Everything the model learns about the data comes from applicants.csv only.",
      ]),
    ],
    starter: loadFiles("applicants.csv", "new_applicants.csv"),
    fields: [
      { key: "dummy_columns", label: "Columns the category encoding creates for city and employment together", help: "From applicants.csv, one column per level.", value: dummies, tolerance: 0 },
      { key: "mean_log_income", label: "Mean of the log-transformed income in applicants.csv", help: "Three decimals.", value: round(mean(incomes.map(Math.log1p)), 3), tolerance: 0.002 },
      { key: "high_income_rows", label: "High earners in applicants.csv", value: high, tolerance: 0 },
      { key: "unseen_rows", label: "Applicants in the new batch whose city the history never contained", value: unseen, tolerance: 0 },
      { key: "handling", label: "How should those applicants be handled?", options: ["Drop them from scoring", "Give them zeros for every city column, score them and watch how many such cases appear", "Rebuild the encoding from the history plus the new file so every city has a column"], value: 1, tolerance: 0 },
    ],
    deliverable: "Prepare the features, count what production will throw at the model and say how you would handle it.",
    note: { figures: ["unseen_rows"] },
  });
}

/**
 * Scaling and target encoding learnt from train.csv alone. The new batch spends more than the history, so fitting the scaler (or the encoding) on all
 * rows gives numbers that are clearly off: that is the leak the ticket checks for. It also asks what to do about the shift.
 */
export function trainOnlyScaling(rng: Rng, texts: Texts): MlDraft {
  const plans = ["basic", "plus", "pro"] as const;
  const renewP = { basic: 0.45 + rng.next() * 0.1, plus: 0.6 + rng.next() * 0.1, pro: 0.75 + rng.next() * 0.1 };
  const spend = (shift: number) => Math.max(100, round(600 + shift + 150 * normal(rng), 2));
  const train = Array.from({ length: 400 }, (_, i) => {
    const plan = rng.weighted(plans.map((p, j) => [p, [5, 3, 2][j]] as const));
    return [i + 1, plan, spend(0), rng.chance(renewP[plan]) ? 1 : 0];
  });
  const test = Array.from({ length: 150 }, (_, i) => [401 + i, rng.weighted(plans.map((p, j) => [p, [5, 3, 2][j]] as const)), spend(90)]);
  const xs = train.map((r) => r[2] as number);
  const m = mean(xs);
  const sd = Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
  const basic = train.filter((r) => r[1] === "basic");
  if (basic.length < 30) throw new MlRejected("too few basic-plan rows");
  const shift = (mean(test.map((r) => r[2] as number)) / m - 1) * 100;
  return numbersDraft(texts, {
    skillTags: ["Feature engineering", "Feature scaling", "Target encoding", "Data leakage", "Drift"],
    files: [
      { name: "train.csv", text: csv(["customer_id", "plan", "monthly_spend", "renewed"], train) },
      { name: "test.csv", text: csv(["customer_id", "plan", "monthly_spend"], test) },
      brief("How the model will run in production", [
        "train.csv is the history the model is built from (renewed: 1 if the customer renewed). test.csv is the next batch of customers it will score.",
        "monthly_spend is standardised before the model sees it. The plan is replaced by that plan's renewal rate.",
        "In production the model sees one batch at a time and has no access to anything the history did not contain.",
      ]),
    ],
    starter: loadFiles("train.csv", "test.csv"),
    fields: [
      { key: "train_mean", label: "Mean of monthly_spend the scaler should use", help: "Two decimals.", value: round(m, 2), tolerance: 0.01 },
      { key: "train_std", label: "Standard deviation the scaler should use", help: "Divide by n, as StandardScaler does. Two decimals.", value: round(sd, 2), tolerance: 0.01 },
      { key: "first_test_scaled", label: "Scaled monthly_spend of the first customer in test.csv", help: "Three decimals.", value: round(((test[0][2] as number) - m) / sd, 3), tolerance: 0.002 },
      { key: "basic_rate", label: "Renewal rate the encoding gives the basic plan", help: "Three decimals.", value: round(mean(basic.map((r) => r[3] as number)), 3), tolerance: 0.002 },
      { key: "shift_pct", label: "How much higher is the new batch's average monthly_spend than the history's?", help: "In percent, one decimal.", value: round(shift, 1), tolerance: 0.2 },
      { key: "response", label: "The new batch spends more than the history. What do you do?", options: ["Refit the scaler on the new batch so it is centred again", "Keep the scaler from the history, and tell the model owner the customers have shifted", "Refit the scaler on the history plus the new batch"], value: 1, tolerance: 0 },
    ],
    deliverable: "Set up scaling and encoding from the history only, measure how far the new batch has moved, and say what you do about it.",
    note: { figures: ["shift_pct"] },
  });
}
