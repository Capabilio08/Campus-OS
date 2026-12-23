// Production readiness of a role's Arena: every skill area can build a ticket without any AI provider, its correct answer passes and a wrong one fails.
import { beforeAll, describe, expect, it } from "vitest";
import { DATA_ANALYST } from "@/lib/arena-roles/blueprints/data-analyst";
import { DATA_SCIENTIST } from "@/lib/arena-roles/blueprints/data-scientist";
import { referenceSubmission } from "./reference-submission";
import { toolFor } from "./registry";

// a wider sweep: COVERAGE_SEEDS=25 npx vitest run lib/arena-workstations/role-coverage.test.ts
const SEEDS = Array.from({ length: Number(process.env.COVERAGE_SEEDS) || 3 }, (_, i) => i * 13 + 1);
const LEVELS = ["easy", "medium", "hard"] as const;
// no provider is reachable: a ticket must still be served, from the built-in templates
beforeAll(() => {
  for (const k of ["LLM_PROVIDER", "LLM_FALLBACK_PROVIDER", "LLM_FALLBACK2_PROVIDER", "GROQ_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_COMPAT_API_KEY"]) delete process.env[k];
  process.env.ML_AI_GENERATION = "off";
});

type Key = { kind?: string; yTest?: number[]; expected?: Record<string, number>; note?: { figures: { value: number }[]; names: string[] } };
/** what a learner who has read the figures would write: the figures, what they are about, and what to do next */
const noteFor = (key: Key) => (key.note ? `The key figures are ${key.note.figures.map((f) => f.value).join(" and ")} ${key.note.names.join(" ")}. I recommend we act on this next week, because the evidence in the data supports it.` : undefined);
const correct = (tool: string, content: unknown, key: Key) =>
  tool !== "ml_workspace" ? referenceSubmission(tool, content, key) : key.kind === "predict" || key.kind === "regress" ? { predictions: key.yTest } : { answers: Object.fromEntries(Object.entries(key.expected!).map(([k, v]) => [k, String(v)])), note: noteFor(key) };
const WRONG: Record<string, unknown> = {
  sql_workspace: { query: "SELECT 1 AS nothing" },
  statistics_workspace: { answers: {} },
  investigation_workspace: { answers: {} },
  cleaning_workspace: { steps: [] },
  spreadsheet_workspace: { cells: {}, pivots: {} },
  dashboard_workspace: { spec: { charts: [] } },
  ml_workspace: { predictions: [], answers: {} },
};

for (const role of [DATA_SCIENTIST, DATA_ANALYST]) {
  describe(`${role.name}: every skill area is playable`, () => {
    for (const area of role.areas.filter((a) => a.status === "enabled")) {
      it.each(SEEDS.flatMap((seed) => LEVELS.map((difficulty) => [difficulty, seed] as const)))(`${area.areaKey} (%s, seed %i)`, async (difficulty, seed) => {
        const tool = toolFor(area.toolType);
        const ticket = await tool.generate({ roleName: role.name, parentSkill: area.areaKey, areaName: area.areaKey, areaKey: area.areaKey, roleKey: role.domainRoleKey, difficulty, avoidTitles: [], worldSeed: seed, ticketSeed: seed, level: "fresher" });
        expect(ticket.title.length).toBeGreaterThan(3);
        expect(ticket.scenario.length).toBeGreaterThan(20);
        const right = await tool.grade(ticket.content, ticket.answer_key, tool.submissionSchema.parse(correct(area.toolType, ticket.content, ticket.answer_key as Key)));
        expect(right.checks.filter((c) => !c.passed).map((c) => c.label), right.message).toEqual([]);
        expect(right.passed).toBe(true);
        const wrong = tool.submissionSchema.safeParse(WRONG[area.toolType]);
        if (wrong.success) expect((await tool.grade(ticket.content, ticket.answer_key, wrong.data)).passed).toBe(false);
      }, 90_000);
    }
  });
}
