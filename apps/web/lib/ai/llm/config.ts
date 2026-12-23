import type { LlmTask, ModelRoute } from "./types";

type Env = Record<string, string | undefined>;

const TASK_PREFIX: Record<LlmTask, string> = {
  question: "QUESTION",
  question_verify: "QUESTION",
  feedback: "FEEDBACK",
  role_profile: "ROLE_PROFILE",
  role_resolve: "ROLE_PROFILE",
  challenge: "CHALLENGE",
  challenge_verify: "CHALLENGE",
  general: "GENERAL",
  arena_task: "ARENA",
  resume: "RESUME",
  syllabus: "SYLLABUS",
  roadmap: "ROADMAP",
  lesson: "LESSON",
  staff: "STAFF",
};

// openai/gpt-oss-120b is the largest chat model this account's Groq key can reach (see lib/ai/groq.ts).
const DEFAULT_MODEL = "openai/gpt-oss-120b";

/**
 * Env-only routing. Precedence for a task: <TASK>_PROVIDER/<TASK>_MODEL, then LLM_PROVIDER/LLM_MODEL (GROQ_MODEL still honoured as
 * the legacy name), then groq + the default model. The fallback route follows the same shape with *_FALLBACK_* names.
 */
export function routeFor(task: LlmTask, env: Env = process.env): { primary: ModelRoute; fallback: ModelRoute | null } {
  const p = TASK_PREFIX[task];
  // Reading a syllabus is many large calls per upload, so it runs on Groq by default whatever the rest of the app uses; SYLLABUS_PROVIDER/SYLLABUS_MODEL override.
  // If Groq is rate limited or down, the app-wide route (LLM_PROVIDER/LLM_MODEL) takes over as the fallback.
  if (task === "syllabus" && !env.SYLLABUS_PROVIDER) {
    const primary = { provider: "groq", model: (env.SYLLABUS_MODEL || env.GROQ_MODEL || DEFAULT_MODEL).trim() };
    const fb = (env.SYLLABUS_FALLBACK_PROVIDER || env.LLM_PROVIDER || "").trim().toLowerCase();
    const fbModel = (env.SYLLABUS_FALLBACK_MODEL || env.LLM_MODEL || "").trim();
    return { primary, fallback: fb && fbModel && (fb !== primary.provider || fbModel !== primary.model) ? { provider: fb, model: fbModel } : null };
  }
  const provider = (env[`${p}_PROVIDER`] || env.LLM_PROVIDER || "groq").trim().toLowerCase();
  const model = (env[`${p}_MODEL`] || env.LLM_MODEL || (provider === "groq" ? env.GROQ_MODEL : "") || (provider === "groq" ? DEFAULT_MODEL : "")).trim();
  const fbProvider = (env[`${p}_FALLBACK_PROVIDER`] || env.LLM_FALLBACK_PROVIDER || (env.GROQ_FALLBACK_MODEL ? "groq" : "")).trim().toLowerCase();
  const fbModel = (env[`${p}_FALLBACK_MODEL`] || env.LLM_FALLBACK_MODEL || env.GROQ_FALLBACK_MODEL || "").trim();
  const primary = { provider, model };
  const fallback = fbProvider && fbModel && (fbProvider !== provider || fbModel !== model) ? { provider: fbProvider, model: fbModel } : null;
  return { primary, fallback };
}

/** Used when the second fallback is Gemini and no model is named. Name one explicitly (GEMINI_MODEL or LLM_FALLBACK2_MODEL) to choose another. */
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

/**
 * Every route to try for a task, in order: the primary, the fallback, then an optional second fallback (<TASK>_FALLBACK2_* or LLM_FALLBACK2_*).
 * A route that repeats an earlier one is dropped, so the same model is never tried twice.
 */
export function routesFor(task: LlmTask, env: Env = process.env): ModelRoute[] {
  const { primary, fallback } = routeFor(task, env);
  const p = TASK_PREFIX[task];
  const provider = (env[`${p}_FALLBACK2_PROVIDER`] || env.LLM_FALLBACK2_PROVIDER || "").trim().toLowerCase();
  const model = (env[`${p}_FALLBACK2_MODEL`] || env.LLM_FALLBACK2_MODEL || (provider === "gemini" ? env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL : "")).trim();
  const routes: ModelRoute[] = [primary, ...(fallback ? [fallback] : [])];
  if (provider && model && !routes.some((r) => r.provider === provider && r.model === model)) routes.push({ provider, model });
  return routes;
}
