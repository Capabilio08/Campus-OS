import { normalCdf, twoProportionTest } from "@/lib/arena-workstations/engines/stats";
import type { Rng } from "../rng";
import { MlRejected, type MlDraft, type Texts } from "../ml/tickets";
import { csv } from "../ml/world";
import { brief, loadFiles, numbersDraft, round } from "./numbers";

/**
 * Experiment-design tickets, the way a product team really asks for them: read a finished test (and notice when it cannot be trusted), size one before it
 * runs against a deadline, decide what several comparisons really show, and see through Simpson's paradox. Every answer is computed here from exact counts.
 * Nothing in a starter says how to do the analysis: choosing the method is the work.
 */

const Z_975 = 1.959964; // norm.ppf(0.975)
const Z_80 = 0.841621; // norm.ppf(0.80)

interface Cell { variant: string; segment?: string; n: number; conversions: number }

/** One row per user with exactly the given conversions per cell, shuffled so the order says nothing. */
function userRows(rng: Rng, cells: readonly Cell[], withSegment: boolean): string {
  const rows = cells.flatMap((c) => Array.from({ length: c.n }, (_, i) => [...(withSegment ? [c.segment!] : []), c.variant, i < c.conversions ? 1 : 0]));
  const shuffled = rng.shuffle(rows).map((r, i) => [i + 1, ...r]);
  return csv(["user_id", ...(withSegment ? ["device"] : []), "variant", "converted"], shuffled);
}

/** Is a 50/50 split off by more than chance? The standard sample-ratio check; only a gross mismatch counts. */
export const splitIsOff = (nA: number, nB: number): { off: boolean; p: number } => {
  const z = Math.abs(nA - nB) / Math.sqrt(nA + nB);
  const p = 2 * (1 - normalCdf(z));
  return { off: p < 0.001, p };
};

/**
 * Read a finished A/B test. In some draws traffic did not split 50/50 as planned (a sample-ratio mismatch): the result cannot be trusted whatever the
 * rates say, and the right call is to investigate. Otherwise the call follows the pooled two-proportion test at 5%.
 */
export function abSignificance(rng: Rng, texts: Texts): MlDraft {
  const broken = rng.chance(0.4);
  const total = rng.int(4200, 5200);
  const shareA = broken ? 0.5 + rng.pick([-1, 1]) * (0.06 + rng.next() * 0.03) : 0.5 + (rng.next() - 0.5) * 0.02;
  const nA = Math.round(total * shareA);
  const nB = total - nA;
  const split = splitIsOff(nA, nB);
  if (split.off !== broken || (!broken && split.p < 0.1)) throw new MlRejected("the split does not read clearly");
  const base = 0.08 + rng.next() * 0.06;
  const lift = rng.chance(0.5) ? 0.024 + rng.next() * 0.016 : rng.next() * 0.006 - 0.003;
  const cA = Math.round(nA * base);
  const cB = Math.round(nB * (base + lift));
  const { pValue } = twoProportionTest(cA, nA, cB, nB);
  if (pValue > 0.03 && pValue < 0.08) throw new MlRejected("the p-value is too close to 5% for a fair yes/no");
  const rA = cA / nA;
  const rB = cB / nB;
  const decision = broken ? 2 : pValue < 0.05 && rB > rA ? 0 : 1;
  return numbersDraft(texts, {
    skillTags: ["A/B testing", "Hypothesis testing", "Sample ratio mismatch", "Decision making"],
    files: [
      { name: "ab_test.csv", text: userRows(rng, [{ variant: "A", n: nA, conversions: cA }, { variant: "B", n: nB, conversions: cB }], false) },
      brief("Experiment plan, filed before launch", [
        "A is the current version, B the new one. Each user was meant to be assigned to one of them at random, 50 / 50.",
        "Primary metric: converted (1 if the user ordered in the session, otherwise 0).",
        "Decision rule agreed in advance: two-sided test at the 5% level; ship B only if it is significantly better.",
        "Run length: 14 days, results read once at the end.",
      ]),
    ],
    starter: loadFiles("ab_test.csv"),
    fields: [
      { key: "rate_a", label: "Conversion rate of A", help: "As a proportion, four decimals.", value: round(rA, 4), tolerance: 0.0005 },
      { key: "rate_b", label: "Conversion rate of B", help: "Four decimals.", value: round(rB, 4), tolerance: 0.0005 },
      { key: "uplift_pp", label: "Uplift of B over A, in percentage points", help: "Two decimals.", value: round((rB - rA) * 100, 2), tolerance: 0.02 },
      { key: "p_value", label: "Two-sided p-value of the difference", help: "Four decimals.", value: round(pValue, 4), tolerance: 0.002 },
      { key: "split", label: "Did the traffic split as planned?", options: ["Yes: close to 50 / 50", "No: the split is clearly off"], value: broken ? 1 : 0, tolerance: 0 },
      { key: "decision", label: "Your call", options: ["Ship B", "Keep A: no proven lift", "Do not decide: the test cannot be trusted, investigate first"], value: decision, tolerance: 0 },
    ],
    deliverable: "Read the test, check that it was run as planned, and give your call with the figures behind it.",
    note: { figures: ["uplift_pp", "p_value"] },
  });
}

/** How many users the test needs before it starts, how many days of traffic that is, and whether it fits the deadline leadership gave. */
export function sampleSize(rng: Rng, texts: Texts): MlDraft {
  const p1 = rng.pick([0.04, 0.05, 0.06, 0.08, 0.1, 0.12]);
  const relative = rng.pick([0.1, 0.15, 0.2, 0.25]);
  const p2 = round(p1 * (1 + relative), 4);
  const daily = rng.pick([1500, 2000, 2500, 3000, 4000]);
  const pBar = (p1 + p2) / 2;
  const n = Math.ceil((Z_975 * Math.sqrt(2 * pBar * (1 - pBar)) + Z_80 * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p2 - p1) ** 2);
  const days = Math.ceil((2 * n) / daily);
  const deadline = Math.max(3, days + rng.pick([-5, -3, 3, 5]));
  const pct = (v: number) => `${round(v * 100, 2)}%`;
  return numbersDraft(texts, {
    skillTags: ["Experiment design", "Statistical power", "Sample size", "Planning"],
    files: [brief("Test request", [
      `Today's conversion rate: ${pct(p1)}.`,
      `Smallest change worth acting on: a ${Math.round(relative * 100)}% relative lift, to ${pct(p2)}.`,
      "Standards: two-sided test at the 5% level, 80% power, equal split between the two variants.",
      `Traffic: ${daily.toLocaleString("en-IN")} visitors a day in total, all of them enrolled.`,
      `Leadership wants the result on day ${deadline}.`,
    ])],
    starter: "import numpy as np\nfrom scipy import stats\n\n# the request is in brief.txt\n",
    fields: [
      { key: "difference_pp", label: "Absolute difference the test must be able to detect, in percentage points", help: "Two decimals.", value: round((p2 - p1) * 100, 2), tolerance: 0.01 },
      { key: "n_per_group", label: "Users needed in EACH variant", help: "Rounded up to a whole user.", value: n, tolerance: Math.max(2, Math.ceil(n * 0.01)) },
      { key: "days", label: "Days the test must run", help: "At the traffic given; rounded up.", value: days, tolerance: 1 },
      { key: "fits", label: "Can the test answer the question by leadership's date?", options: ["Yes: it finishes in time", "No: it needs longer than that"], value: days <= deadline ? 0 : 1, tolerance: 0 },
    ],
    deliverable: "Size the test, say how long it takes and whether it fits the deadline.",
    note: { figures: ["n_per_group", "days"] },
  });
}

/** Five variants against one control: how many look like winners at 5%, how many survive the correction, and what to roll out. */
export function multipleComparisons(rng: Rng, texts: Texts): MlDraft {
  for (let attempt = 0; attempt < 60; attempt++) {
    const base = 0.09 + rng.next() * 0.03;
    const nC = rng.int(3500, 4500);
    const control = { variant: "control", n: nC, conversions: Math.round(nC * base) };
    const variants = Array.from({ length: 5 }, (_, i) => {
      const n = rng.int(3500, 4500);
      return { variant: `v${i + 1}`, n, conversions: Math.round(n * (base + rng.next() * 0.03 - 0.004)) };
    });
    const ps = variants.map((v) => twoProportionTest(control.conversions, control.n, v.conversions, v.n).pValue);
    const near = (p: number, cut: number) => Math.abs(p - cut) < cut * 0.25;
    if (ps.some((p) => near(p, 0.05) || near(p, 0.01))) continue;
    const raw = ps.filter((p) => p < 0.05).length;
    const corrected = ps.filter((p) => p < 0.01).length;
    if (raw < 2 || corrected >= raw) continue;
    return numbersDraft(texts, {
      skillTags: ["Experiment design", "Multiple comparisons", "Bonferroni correction", "Decision making"],
      files: [
        { name: "variants.csv", text: csv(["variant", "visitors", "conversions"], [control, ...variants].map((v) => [v.variant, v.n, v.conversions])) },
        brief("Banner test", ["One control and five new variants ran at the same time on equal shares of traffic.", "Each variant is judged against the control: two-sided test, 5% level before any correction.", "Rolling out a banner that only looked good by chance costs the team a quarter of design work."]),
      ],
      starter: loadFiles("variants.csv"),
      fields: [
        { key: "significant_raw", label: "Variants that look significant at 5%, judged one by one", value: raw, tolerance: 0 },
        { key: "bonferroni_alpha", label: "The significance level each comparison should use once you correct for five comparisons", help: "Four decimals.", value: 0.01, tolerance: 0.0001 },
        { key: "significant_bonferroni", label: "Variants still significant after the correction", value: corrected, tolerance: 0 },
        { key: "rollout", label: "What do you recommend?", options: ["Roll out every variant that was significant at 5%", "Roll out only the variants that survive the correction", "Roll out none: the evidence is too weak, retest"], value: corrected >= 1 ? 1 : 2, tolerance: 0 },
      ],
      deliverable: "Say how many banners look like winners, how many hold up once five comparisons are accounted for, and what to roll out.",
    });
  }
  throw new MlRejected("no unambiguous set of variants");
}

/** Traffic was split unevenly across devices: B wins inside every device, yet loses when the devices are pooled. */
export function simpsons(rng: Rng, texts: Texts): MlDraft {
  const big = () => rng.int(1500, 1800);
  const small = () => rng.int(300, 450);
  const desktopRate = 0.15 + rng.next() * 0.05;
  const mobileRate = 0.04 + rng.next() * 0.02;
  const lift = 0.015 + rng.next() * 0.01;
  const cell = (variant: string, segment: string, n: number, rate: number): Cell => ({ variant, segment, n, conversions: Math.round(n * rate) });
  const cells = [cell("A", "desktop", big(), desktopRate), cell("B", "desktop", small(), desktopRate + lift), cell("A", "mobile", small(), mobileRate), cell("B", "mobile", big(), mobileRate + lift)];
  const rate = (keep: (c: Cell) => boolean) => {
    const picked = cells.filter(keep);
    return picked.reduce((s, c) => s + c.conversions, 0) / picked.reduce((s, c) => s + c.n, 0);
  };
  const pooledA = rate((c) => c.variant === "A");
  const pooledB = rate((c) => c.variant === "B");
  const seg = (s: string, v: string) => rate((c) => c.segment === s && c.variant === v);
  const wins = ["desktop", "mobile"].filter((s) => seg(s, "B") > seg(s, "A")).length;
  if (!(pooledA > pooledB + 0.005) || wins !== 2) throw new MlRejected("the paradox did not appear");
  const users = cells.reduce((s, c) => s + c.n, 0);
  const adjusted = ["desktop", "mobile"].reduce((s, d) => s + (cells.filter((c) => c.segment === d).reduce((t, c) => t + c.n, 0) / users) * (seg(d, "B") - seg(d, "A")), 0);
  return numbersDraft(texts, {
    skillTags: ["Experiment design", "Simpson's paradox", "Segmentation", "Confounding", "Decision making"],
    files: [
      { name: "ab_test.csv", text: userRows(rng, cells, true) },
      brief("How the test was run", ["A is the current page, B the new one.", "Within each device, users were assigned to A or B at random. A routing rule sent most desktop visitors to A and most mobile visitors to B.", "The effect of B that the business should expect is the within-device difference, weighting each device by its share of all users."]),
    ],
    starter: loadFiles("ab_test.csv"),
    fields: [
      { key: "pooled_a", label: "Conversion rate of A, all devices together", help: "Four decimals.", value: round(pooledA, 4), tolerance: 0.0005 },
      { key: "pooled_b", label: "Conversion rate of B, all devices together", help: "Four decimals.", value: round(pooledB, 4), tolerance: 0.0005 },
      { key: "adjusted_uplift_pp", label: "Effect of B once device mix is accounted for, in percentage points", help: "Two decimals.", value: round(adjusted * 100, 2), tolerance: 0.05 },
      { key: "decision", label: "Your call", options: ["Ship B: it wins inside every device, the overall dip comes from the traffic mix", "Keep A: B converts worse overall", "Rerun with an even split before deciding anything"], value: 0, tolerance: 0 },
    ],
    deliverable: "Report the pooled rates, the effect adjusted for device mix and your call.",
    note: { figures: ["adjusted_uplift_pp"] },
  });
}
