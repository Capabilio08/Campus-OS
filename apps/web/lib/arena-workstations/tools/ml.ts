import { z } from "zod";
import type { Json } from "@/lib/supabase/types";
import { GenerationRejected, TIME_LIMIT_MINUTES, type GenerationContext, type GeneratedChallenge, type GradeResult, type ToolDefinition } from "../types";
import { hashSeed, makeRng } from "@/lib/workplace/rng";
import { templateTiers } from "@/lib/workplace/tickets/pick";
import { score } from "@/lib/workplace/ml/metrics";
import { gradeNote } from "@/lib/workplace/findings-note";
import { rmse } from "@/lib/workplace/ml/regress";
import { ML_TEMPLATES, type MlContent, type MlDraft, type MlKey } from "@/lib/workplace/ml/tickets";
import { generateAiMl } from "@/lib/workplace/ml/ai";
import { ML_ENGINEER_TEMPLATES } from "@/lib/workplace/ml-engineer/tickets";
import { DATA_SCIENCE_ML_TEMPLATES } from "@/lib/workplace/data-science/ml-templates";
import { ANALYST_PYTHON_TEMPLATES } from "@/lib/workplace/analyst-python/templates";
import { isTemplateOnlyArea } from "../template-only";
import { logArenaEvent } from "../log";

/** The user works in a notebook in the browser and submits what it produced: predictions for the hidden test rows, or numbers. No user code runs on the server. */
const SubmissionSchema = z.object({
  predictions: z.array(z.number().finite()).max(5000).optional(),
  answers: z.record(z.string().max(40), z.string().max(40)).optional(),
  /** the notebook source, kept so the explain-your-work interview can ask about it; it is never run or graded */
  code: z.string().max(20000).optional(),
  /** the message to the requester, for tickets that ask for one; graded on its figures, what it names and whether it says what to do next */
  note: z.string().max(2000).optional(),
});
export type MlSubmission = z.infer<typeof SubmissionSchema>;

const AI_TRIES = 2;

const challenge = (ctx: GenerationContext, draft: MlDraft, model: string, provider: string): GeneratedChallenge => ({
  title: draft.title,
  category: ctx.areaName,
  requester: `${draft.requester.name} · ${draft.requester.title}`,
  scenario: draft.scenario,
  objective: draft.content.deliverable,
  skill_tags: draft.skillTags,
  time_limit_minutes: TIME_LIMIT_MINUTES[ctx.difficulty] + 15,
  content: draft.content as unknown as Json,
  answer_key: draft.key as unknown as Json,
  origin: { provider, model },
});

function fromTemplates(ctx: GenerationContext): GeneratedChallenge {
  const areaKey = ctx.areaKey ?? "model-training";
  const all = [...ML_TEMPLATES, ...ML_ENGINEER_TEMPLATES, ...DATA_SCIENCE_ML_TEMPLATES, ...ANALYST_PYTHON_TEMPLATES];
  // inside a connected project, keep to the project's company whenever it has a ticket for this area
  const theirs = ctx.project ? all.filter((t) => t.company === ctx.project && t.areas.includes(areaKey)) : [];
  // a project whose area has a ticket built from the shared data uses that one, so the stages connect
  const connected = theirs.filter((t) => t.shared);
  for (const tier of templateTiers(connected.length ? connected : theirs.length ? theirs : all, { difficulty: ctx.difficulty, level: ctx.level ?? "fresher", areaKey })) {
    const fresh = tier.filter((t) => !ctx.avoidTitles.includes(t.title));
    const pool = fresh.length ? fresh : tier;
    const rng = makeRng(ctx.ticketSeed ?? hashSeed("ml"));
    const template = pool[rng.int(0, pool.length - 1)];
    return challenge(ctx, template.build(rng, ctx.worldSeed), `ml.${template.id}.v1`, "template");
  }
  throw new GenerationRejected("no machine-learning ticket exists for this area");
}

/**
 * A fresh scenario for this user's area and level, described by the AI and accepted only if a plain model can reach the target on the data built from
 * it (lib/workplace/ml/ai.ts). The fixed churn tickets are the safety net so a user is never left without a task.
 */
async function generate(ctx: GenerationContext): Promise<GeneratedChallenge> {
  if (process.env.ML_AI_GENERATION !== "off" && !isTemplateOnlyArea(ctx.areaKey)) {
    let problem: string | undefined;
    for (let attempt = 1; attempt <= AI_TRIES; attempt++) {
      try {
        return challenge(ctx, await generateAiMl(ctx, undefined, problem), "ml.ai.v1", "ai");
      } catch (e) {
        problem = (e as Error).message.slice(0, 200);
        logArenaEvent(e instanceof GenerationRejected ? "generation.validation_failed" : "generation.failed", { area: ctx.areaKey ?? "", tool: "ml_workspace", attempt, reason: (e as Error).message.slice(0, 200) });
      }
    }
  }
  return fromTemplates(ctx);
}

/** A rough band only, never the number: the exact score would let someone recover the hidden labels by trial and error. */
function gradePredictions(key: Extract<MlKey, { kind: "predict" }>, predictions: number[] | undefined, expected: number): GradeResult {
  if (!predictions || predictions.length !== expected) return { passed: false, message: `Submit exactly ${expected} predictions, one per row of test.csv, in the same order.`, checks: [{ label: "One prediction per test row", passed: false }] };
  if (predictions.some((p) => p !== 0 && p !== 1)) return { passed: false, message: "Every prediction must be 0 or 1.", checks: [{ label: "Predictions are 0 or 1", passed: false }] };
  const reached = score(key.metric, key.yTest, predictions);
  const progress = (reached - key.baseline) / (key.threshold - key.baseline);
  const passed = reached >= key.threshold;
  const message = passed ? "Your predictions meet the target on customers you were not shown." : progress >= 0.7 ? "Close: your model is near the target on unseen customers, but not there yet." : "Not there yet: on unseen customers your model is well below the target. Check how you prepared the data and what the model can see.";
  return { passed, message, checks: [{ label: "Predictions reach the target on unseen customers", passed }] };
}

/** For a forecast or any number to predict: the typical error, never the exact score (it would let someone recover the hidden values by trial and error). */
function gradeRegression(key: Extract<MlKey, { kind: "regress" }>, predictions: number[] | undefined, expected: number): GradeResult {
  if (!predictions || predictions.length !== expected) return { passed: false, message: `Submit exactly ${expected} predictions, one per row of test.csv, in the same order.`, checks: [{ label: "One prediction per test row", passed: false }] };
  const error = rmse(key.yTest, predictions);
  const progress = (key.baselineRmse - error) / (key.baselineRmse - key.targetRmse);
  const passed = error <= key.targetRmse;
  const message = passed ? "Your predictions are close enough on rows you were not shown." : progress >= 0.7 ? "Close: your predictions are nearly accurate enough on unseen rows, but not there yet." : progress > 0 ? "Not there yet: you beat the simple guess, but by too little. Look at which columns carry the signal and how the rows are ordered in time." : "Not there yet: these predictions are no better than guessing the average. Check how you prepared the data and what the model can see.";
  return { passed, message, checks: [{ label: "Predictions are accurate enough on unseen rows", passed }] };
}

function gradeNumbers(content: MlContent, key: Extract<MlKey, { kind: "numbers" }>, answers: Record<string, string> | undefined, note?: string): GradeResult {
  const checks = content.fields.map((f) => {
    const given = Number((answers?.[f.key] ?? "").replace(/[₹,\s]/g, ""));
    return { label: f.label, passed: Number.isFinite(given) && (answers?.[f.key] ?? "").trim() !== "" && Math.abs(given - key.expected[f.key]) <= key.tolerance[f.key] };
  });
  const written = content.note && key.note ? gradeNote(note, key.note) : null;
  const all = written ? [...checks, ...written.checks.map((n) => ({ label: `Message to ${content.note!.to}: ${n.label.charAt(0).toLowerCase()}${n.label.slice(1)}`, passed: n.passed }))] : checks;
  const passed = all.every((c) => c.passed);
  const message = passed ? (written ? "Every finding and your message hold up." : "Every number matches.") : checks.every((c) => c.passed) ? `Your findings are right. Now fix the message to ${content.note!.to}: it must state the key figures, name what it is about and say what to do next.` : "Some findings are off: check the method, the data issues and the rounding for the failed items.";
  return { passed, message, checks: all };
}

export const mlTool: ToolDefinition<MlSubmission> = {
  toolType: "ml_workspace",
  generationVersion: "ml.gen.v1",
  gradingVersion: "ml.grade.v1",
  generate,
  submissionSchema: SubmissionSchema,
  async grade(content, answerKey, submission) {
    const c = content as unknown as MlContent;
    const key = answerKey as unknown as MlKey;
    if (key.kind === "regress") return gradeRegression(key, submission.predictions, c.expectedPredictions ?? 0);
    return key.kind === "predict" ? gradePredictions(key, submission.predictions, c.expectedPredictions ?? 0) : gradeNumbers(c, key, submission.answers, submission.note);
  },
};
