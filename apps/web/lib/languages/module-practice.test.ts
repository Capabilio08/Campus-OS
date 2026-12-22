import { describe, expect, it } from "vitest";
import { sqlTrack } from "./sql";
import { htmlTrack } from "./html";
import { modulePractice as sqlChallenges } from "./sql/module-practice";
import { modulePractice as htmlChallenges } from "./html/module-practice";
import { judgeSqlChallenge } from "./sql-judge";
import { judgePage } from "./html-judge";

const cases = <T,>(byKey: Record<string, T[]>) => Object.entries(byKey).flatMap(([k, list]) => list.map((c, i) => [`${k} #${i + 1}`, c] as const));

describe.each([["SQL", sqlTrack, sqlChallenges], ["HTML", htmlTrack, htmlChallenges]] as const)("%s module challenges", (_n, track, byKey) => {
  // not every module has challenges yet (the page shows the section only where they exist), so this checks the ones that do
  it("gives each covered module exactly three, under keys no lesson uses", () => {
    const modules = new Set(track.modules.map((m) => m.key));
    expect(Object.keys(byKey).filter((k) => !modules.has(k))).toEqual([]);
    expect(Object.keys(byKey).length).toBeGreaterThan(0);
    for (const list of Object.values(byKey)) expect(list).toHaveLength(3);
    const lessons = new Set(track.modules.flatMap((m) => m.lessons.map((l) => l.key)));
    expect(Object.keys(byKey).filter((k) => lessons.has(k))).toEqual([]);
  });
});

describe("module challenges are solvable and catch mistakes", () => {
  it.each(cases(sqlChallenges))("SQL %s", async (_k, c) => {
    expect((await judgeSqlChallenge(c, c.reference, "submit")).passed).toBe(true);
    for (const wrong of c.commonMistakes) expect((await judgeSqlChallenge(c, wrong, "submit")).passed, `slipped through: ${wrong}`).toBe(false);
  }, 60_000);
  it.each(cases(htmlChallenges))("HTML %s", (_k, c) => {
    expect(judgePage(c, c.reference).passed).toBe(true);
    expect(judgePage(c, c.starter).passed).toBe(false);
    for (const wrong of c.commonMistakes) expect(judgePage(c, wrong).passed).toBe(false);
  });
});
