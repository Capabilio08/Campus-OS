import { describe, expect, it } from "vitest";
import { htmlTrack } from "./html";
import { lessonPractice } from "./html/practice";
import { judgePage } from "./html-judge";
import type { HtmlChallenge } from "./types";

const lessons = htmlTrack.modules.flatMap((m) => m.lessons.map((l) => l.key));
const tasks = Object.entries(lessonPractice).flatMap(([lesson, list]) => list.map((c, i) => [`${lesson} #${i + 1}`, c] as const));

describe("HTML and CSS lesson practice", () => {
  it("covers every lesson with exactly three tasks, and no lesson that does not exist", () => {
    expect(Object.keys(lessonPractice).sort()).toEqual([...lessons].sort());
    for (const list of Object.values(lessonPractice)) expect(list).toHaveLength(3);
  });

  it.each(tasks)("%s: the reference page meets every requirement and the starter does not", (_k, c: HtmlChallenge) => {
    const r = judgePage(c, c.reference);
    expect(r.results.filter((x) => !x.passed).map((x) => x.text)).toEqual([]);
    expect(r.note).toBeNull();
    expect(judgePage(c, c.starter).passed).toBe(false);
  });

  it.each(tasks)("%s: every common mistake fails a requirement, and every requirement is failed by some mistake", (_k, c: HtmlChallenge) => {
    expect(c.commonMistakes.length).toBeGreaterThanOrEqual(3);
    const failed = new Set<number>();
    for (const wrong of c.commonMistakes) {
      const r = judgePage(c, wrong);
      expect(r.passed, `this page passed but should not:\n${wrong.slice(0, 300)}`).toBe(false);
      for (const x of r.results) if (!x.passed) failed.add(x.index);
    }
    expect(c.requirements.filter((_, i) => !failed.has(i)).map((r) => r.text)).toEqual([]);
  });
});
