import type { Rng } from "../rng";
import { confusion, precision, recall, sigmoid } from "../ml/metrics";
import { MlRejected, type MlDraft, type Texts } from "../ml/tickets";
import { csv } from "../ml/world";
import { brief, loadFiles, mean, normal, numbersDraft, round } from "./numbers";

/** Model-evaluation tickets: what a model really delivers at a threshold, the cut-off a business cost implies, whether its scores mean what they say, and over-fitting. */

/** A model's scores (3 decimals, so thresholds are exact) next to what happened. */
function scored(rng: Rng, n: number, prevalence: number): { actual: number[]; score: number[] } {
  const actual = Array.from({ length: n }, () => (rng.chance(prevalence) ? 1 : 0));
  return { actual, score: actual.map((a) => round(sigmoid(-1.4 + 2.4 * a + normal(rng)), 3)) };
}
const flagged = (score: readonly number[], t: number): number[] => score.map((s) => (s >= t ? 1 : 0));
const scoresFile = (actual: number[], score: number[]) => ({ name: "scores.csv", text: csv(["case_id", "actual", "score"], actual.map((a, i) => [i + 1, a, score[i]])) });
const SCORES_NOTE = "scores.csv: actual is what happened (1 = yes); score is the model's probability for that case.";

export function thresholdMetrics(rng: Rng, texts: Texts): MlDraft {
  const { actual, score } = scored(rng, 400, 0.2);
  const c = confusion(actual, flagged(score, 0.5));
  if (c.tp === 0 || c.fp === 0 || c.fn === 0) throw new MlRejected("degenerate scores");
  const low = confusion(actual, flagged(score, 0.3));
  const flaggedLow = low.tp + low.fp;
  const capacity = Math.round(flaggedLow * rng.pick([0.7, 1.3]));
  return numbersDraft(texts, {
    skillTags: ["Model evaluation", "Precision and recall", "Classification threshold", "Capacity planning"],
    files: [scoresFile(actual, score), brief("Review process", [
      "Every case the model scores at or above the cut-off is sent to a human reviewer.",
      "The cut-off is 0.5 today. Operations is asking whether to lower it to 0.3.",
      `The team can review at most ${capacity} cases in the period covered by scores.csv.`,
      SCORES_NOTE,
    ])],
    starter: loadFiles("scores.csv"),
    fields: [
      { key: "precision", label: "Precision at the current cut-off of 0.5", help: "Of the cases flagged, the share that really were 1. Three decimals.", value: round(precision(c), 3), tolerance: 0.002 },
      { key: "recall", label: "Recall at the current cut-off of 0.5", help: "Of the cases that really were 1, the share flagged. Three decimals.", value: round(recall(c), 3), tolerance: 0.002 },
      { key: "flagged_03", label: "Cases flagged if the cut-off is lowered to 0.3", value: flaggedLow, tolerance: 0 },
      { key: "recall_03", label: "Recall at a cut-off of 0.3", help: "Three decimals.", value: round(recall(low), 3), tolerance: 0.002 },
      { key: "lower", label: "Should the cut-off be lowered to 0.3?", options: ["Yes: it catches more and the team can review the extra cases", "No: the extra cases are more than the team can review"], value: flaggedLow <= capacity ? 0 : 1, tolerance: 0 },
    ],
    deliverable: "Say what the model delivers at 0.5, what lowering the cut-off would change, and whether the team can carry it.",
    note: { figures: ["recall_03", "flagged_03"] },
  });
}

const THRESHOLDS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7];

/** The threshold that costs the business least, and whether the model's high scores mean what they say. */
export function costAndCalibration(rng: Rng, texts: Texts): MlDraft {
  const missCost = rng.pick([4000, 5000, 6000]);
  const alarmCost = rng.pick([300, 500, 800]);
  const { actual, score } = scored(rng, 500, 0.18);
  const costs = THRESHOLDS.map((t) => {
    const c = confusion(actual, flagged(score, t));
    return { t, cost: c.fn * missCost + c.fp * alarmCost };
  }).sort((a, b) => a.cost - b.cost);
  if (costs[1].cost - costs[0].cost < alarmCost) throw new MlRejected("no clear cheapest threshold");
  const top = score.map((s, i) => [s, actual[i]]).filter(([s]) => s >= 0.7);
  if (top.length < 15) throw new MlRejected("too few high scores");
  const topMean = mean(top.map(([s]) => s));
  const topRate = mean(top.map(([, a]) => a));
  const gap = topMean - topRate;
  if (Math.abs(gap) > 0.03 && Math.abs(gap) < 0.08) throw new MlRejected("calibration is ambiguous");
  return numbersDraft(texts, {
    skillTags: ["Model evaluation", "Cost-sensitive thresholds", "Calibration"],
    files: [scoresFile(actual, score), brief("Costs", [
      `A missed case (actual 1, not flagged) costs ₹${missCost}.`,
      `A false alarm (actual 0, flagged) costs ₹${alarmCost}.`,
      `The cut-offs under discussion: ${THRESHOLDS.join(", ")}.`,
      "A case is flagged when its score is at or above the cut-off.",
      "Finance also wants to quote the model's scores to customers as probabilities.",
      SCORES_NOTE,
    ])],
    starter: loadFiles("scores.csv"),
    fields: [
      { key: "best_threshold", label: "Cheapest cut-off of those listed", value: costs[0].t, tolerance: 0.001 },
      { key: "best_cost", label: "Total cost at that cut-off (₹)", value: costs[0].cost, tolerance: 1 },
      { key: "top_mean_score", label: "Average score of the cases scored 0.7 or more", help: "Three decimals.", value: round(topMean, 3), tolerance: 0.002 },
      { key: "top_actual_rate", label: "Share of those cases that really were 1", help: "Three decimals.", value: round(topRate, 3), tolerance: 0.002 },
      { key: "calibration", label: "Can finance quote the high scores as probabilities?", options: ["Yes: they match how often those cases really happen", "No: high scores overstate how often the case happens", "No: high scores understate how often the case happens"], value: Math.abs(gap) <= 0.03 ? 0 : gap > 0 ? 1 : 2, tolerance: 0 },
    ],
    deliverable: "Find the cheapest cut-off and its cost, and say whether the scores can be quoted as probabilities.",
    note: { figures: ["best_threshold", "best_cost"] },
  });
}

/** Train and validation accuracy by tree depth: where validation peaks, how far training runs ahead, and the depth to ship within the serving limit. */
export function overfitGap(rng: Rng, texts: Texts): MlDraft {
  const peak = rng.int(4, 7);
  const depths = Array.from({ length: 12 }, (_, i) => i + 1);
  const trainAcc = depths.map((d) => round(Math.min(0.995, 0.7 + 0.027 * d + rng.next() * 0.004), 3));
  const valAcc = depths.map((d) => round(0.79 + 0.01 * rng.next() - 0.004 * (d - peak) ** 2 + (d === peak ? 0.01 : 0), 3));
  const best = valAcc.indexOf(Math.max(...valAcc));
  if (valAcc.filter((v) => v === valAcc[best]).length > 1) throw new MlRejected("tie for the best depth");
  const limit = rng.pick([3, 4, peak, peak + 2]);
  const shipped = valAcc.slice(0, limit).reduce((bi, v, i, a) => (v > a[bi] ? i : bi), 0);
  if (valAcc.slice(0, limit).filter((v) => v === valAcc[shipped]).length > 1) throw new MlRejected("tie within the limit");
  return numbersDraft(texts, {
    skillTags: ["Model evaluation", "Over-fitting", "Model selection", "Serving constraints"],
    files: [{ name: "depth_results.csv", text: csv(["max_depth", "train_accuracy", "validation_accuracy"], depths.map((d, i) => [d, trainAcc[i], valAcc[i]])) }, brief("Serving limit", [
      "depth_results.csv: the same decision tree trained at each max_depth, scored on its own training rows and on rows it never saw.",
      `The production service can only run trees up to max_depth ${limit}: deeper trees miss the response-time budget.`,
    ])],
    starter: loadFiles("depth_results.csv"),
    fields: [
      { key: "best_depth", label: "max_depth with the best validation accuracy, ignoring the serving limit", value: best + 1, tolerance: 0 },
      { key: "gap_deepest", label: "Training minus validation accuracy at max_depth 12", help: "Three decimals.", value: round(trainAcc[11] - valAcc[11], 3), tolerance: 0.001 },
      { key: "shipped_depth", label: "max_depth you would ship, given the serving limit", value: shipped + 1, tolerance: 0 },
      { key: "gap_shipped", label: "Training minus validation accuracy at that depth", help: "Three decimals.", value: round(trainAcc[shipped] - valAcc[shipped], 3), tolerance: 0.001 },
      { key: "fits", label: "Can the service run the tree with the best validation accuracy?", options: ["Yes: it is within the serving limit", "No: it is deeper than the service can run"], value: best + 1 <= limit ? 0 : 1, tolerance: 0 },
    ],
    deliverable: "Find where the model stops generalising, then choose the tree to ship within the serving limit.",
    note: { figures: ["shipped_depth", "gap_deepest"] },
  });
}
