// Submit always counts: whatever a workstation holds when Submit is pressed, even nothing, the server must read it and score it as a miss.
import { beforeAll, describe, expect, it } from "vitest";
import { DATA_ANALYST } from "@/lib/arena-roles/blueprints/data-analyst";
import { DATA_SCIENTIST } from "@/lib/arena-roles/blueprints/data-scientist";
import { toolFor } from "./registry";

beforeAll(() => {
  for (const k of ["LLM_PROVIDER", "LLM_FALLBACK_PROVIDER", "GROQ_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_COMPAT_API_KEY"]) delete process.env[k];
  process.env.ML_AI_GENERATION = "off";
});

/** what each screen sends when the learner has done nothing */
const EMPTY: Record<string, unknown> = {
  sql_workspace: { query: "" }, // was refused before: the grader asked for at least one character
  statistics_workspace: { answers: {} },
  investigation_workspace: { answers: {} },
  cleaning_workspace: { steps: [] },
  spreadsheet_workspace: { cells: {}, pivots: {} },
  ml_workspace: { predictions: [], code: "" },
};

const areas = [DATA_SCIENTIST, DATA_ANALYST].flatMap((role) => role.areas.filter((a) => a.status === "enabled" && a.toolType in EMPTY).map((a) => [role.name, a.areaKey, role, a] as const));

describe("an empty submission is scored, never refused", () => {
  it.each(areas)("%s %s", async (_r, _k, role, area) => {
    const tool = toolFor(area.toolType);
    const t = await tool.generate({ roleName: role.name, parentSkill: area.areaKey, areaName: area.areaKey, areaKey: area.areaKey, roleKey: role.domainRoleKey, difficulty: "easy", avoidTitles: [], worldSeed: 5, ticketSeed: 5, level: "fresher" });
    const parsed = tool.submissionSchema.safeParse(EMPTY[area.toolType]);
    expect(parsed.error?.issues[0]?.message).toBeUndefined();
    const grade = await tool.grade(t.content, t.answer_key, parsed.data!);
    expect(grade.passed).toBe(false);
    expect(grade.message.length).toBeGreaterThan(0);
  }, 90_000);
});
