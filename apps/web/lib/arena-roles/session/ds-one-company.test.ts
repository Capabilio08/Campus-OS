import { describe, expect, it } from "vitest";
import { DATA_SCIENTIST_PATH } from "@/lib/arena-roles/sessions/data-scientist-path";
import { DATA_SCIENTIST } from "@/lib/arena-roles/blueprints/data-scientist";
import { toolFor } from "@/lib/arena-workstations/registry";

const toolOf = (areaKey: string) => DATA_SCIENTIST.areas.find((a) => a.areaKey === areaKey)!.toolType;
const stages = DATA_SCIENTIST_PATH.flatMap((s) => s.stagesFor("fresher").filter((x) => toolOf(x.areaKey) === "ml_workspace").map((x) => [s.key, x.areaKey] as const));

describe("a Data Scientist Proof Session stays at one company", () => {
  it.each(stages)("%s: the %s stage is a BrightCart ticket at every rating", async (_session, areaKey) => {
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      for (const ticketSeed of [3, 99]) {
        const t = await toolFor("ml_workspace").generate({ roleName: "Data Scientist", parentSkill: areaKey, areaName: areaKey, areaKey, roleKey: "data-scientist", difficulty, avoidTitles: [], worldSeed: 1, ticketSeed, level: "fresher", project: "BrightCart" });
        expect((t.content as { company: string }).company).toBe("BrightCart");
      }
    }
  }, 120_000);
});
