import { describe, expect, it } from "vitest";
import { toolFor } from "@/lib/arena-workstations/registry";

const ticket = async (areaKey: string, worldSeed: number, ticketSeed: number) => (await toolFor("ml_workspace").generate({ roleName: "Data Scientist", parentSkill: areaKey, areaName: areaKey, areaKey, roleKey: "data-scientist", difficulty: "easy", avoidTitles: [], worldSeed, ticketSeed, level: "fresher", project: "BrightCart" })).content as unknown as { files: { name: string; text: string }[] };
const table = (c: { files: { name: string; text: string }[] }, name: string) => {
  const [head, ...rows] = c.files.find((f) => f.name === name)!.text.split("\n").map((l) => l.split(","));
  return { head, byId: new Map(rows.map((r) => [r[0], r])) };
};

describe("a Proof Session's preparation and model stages share one customer table", () => {
  it.each([1, 99, 12345])("student %i: the customers cleaned are the customers modelled", async (worldSeed) => {
    const raw = table(await ticket("feature-engineering", worldSeed, 5), "raw.csv");
    const train = table(await ticket("model-building", worldSeed, 77), "train.csv");
    const column = "orders_last_90_days";
    let compared = 0;
    for (const [id, row] of raw.byId) {
      const a = row[raw.head.indexOf(column)], b = train.byId.get(id)?.[train.head.indexOf(column)];
      // the column carries no deliberate blanking in both files only when present in both
      if (a && b && a !== "NA" && Number(a) >= 0) { expect(`${id}:${b}`).toBe(`${id}:${a}`); compared++; }
    }
    expect(compared).toBeGreaterThan(150);
  }, 120_000);

  it("gives different students different customers", async () => {
    const [a, b] = [await ticket("feature-engineering", 1, 5), await ticket("feature-engineering", 2, 5)];
    expect(a.files[0].text).not.toBe(b.files[0].text);
  }, 120_000);
});
