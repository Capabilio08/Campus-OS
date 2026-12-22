import { describe, expect, it } from "vitest";
import { sqlTrack } from "./sql";
import { lessonPractice } from "./sql/practice";
import { practiceDone, PRACTICE_PASSES_NEEDED } from "./practice-rules";
import { judgeSqlChallenge } from "./sql-judge";
import type { SqlChallenge } from "./types";

const lessons = sqlTrack.modules.flatMap((m) => m.lessons.map((l) => l.key));
const tasks = Object.entries(lessonPractice).flatMap(([lesson, list]) => list.map((c, i) => [`${lesson} #${i + 1}`, c] as const));

describe("SQL lesson practice", () => {
  it("covers every SQL lesson with exactly three tasks, and no lesson that does not exist", () => {
    expect(Object.keys(lessonPractice).sort()).toEqual([...lessons].sort());
    for (const list of Object.values(lessonPractice)) expect(list).toHaveLength(3);
  });

  it.each(tasks)("%s: the reference passes on every dataset", async (_k, c: SqlChallenge) => {
    const r = await judgeSqlChallenge(c, c.reference, "submit");
    expect(r.rows.map((x) => x.message).filter(Boolean)).toEqual([]);
    expect(r.passed).toBe(true);
  }, 60_000);

  it.each(tasks)("%s: every common mistake is caught", async (_k, c: SqlChallenge) => {
    expect(c.commonMistakes.length).toBeGreaterThanOrEqual(2);
    for (const wrong of c.commonMistakes) expect((await judgeSqlChallenge(c, wrong, "submit")).passed, `slipped through: ${wrong}`).toBe(false);
  }, 60_000);

  it("a lesson's practice is done after two passes (or all of a smaller set)", () => {
    expect(PRACTICE_PASSES_NEEDED).toBe(2);
    expect([practiceDone(0, 3), practiceDone(1, 3), practiceDone(2, 3), practiceDone(1, 1), practiceDone(0, 0)]).toEqual([false, false, true, true, true]);
  });
});
