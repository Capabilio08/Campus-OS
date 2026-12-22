/**
 * Which model route the staff generators use: the "staff" route, which follows the app's own model (LLM_PROVIDER/LLM_MODEL, currently OpenAI gpt-oss
 * on Amazon Bedrock) with the app's fallback. STAFF_PROVIDER/STAFF_MODEL move only the staff generators. gpt-oss sometimes damages its JSON (a doubled
 * brace); lib/ai/llm/loose-json.ts repairs that before the schema check.
 */
export const STAFF_LLM_TASK = "staff" as const;

/** One more try for a generation that failed: in testing about one reply in eight was unusable even after repair. */
export const retryOnce = <T>(ask: () => Promise<T>): Promise<T> => ask().catch(() => ask());
