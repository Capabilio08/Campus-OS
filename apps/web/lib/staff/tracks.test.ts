import { describe, expect, it } from "vitest";
import { ALL_TRACKS, findModule, skillsOf, suggestTrack, tracksFor } from "./tracks";

const keys = (b: string) => tracksFor(b).map((t) => t.key);

describe("tracksFor", () => {
  it("gives each MIC branch its own tracks plus teaching craft", () => {
    expect(keys("Artificial Intelligence and Machine Learning (AI/ML)")[0]).toBe("ai-llm");
    expect(keys("Artificial Intelligence and Data Science (AI & DS)")[0]).toBe("ai-llm");
    expect(keys("Computer Science and Engineering (CSE)")[0]).toBe("cs-cloud");
    expect(keys("Information Technology (IT)")[0]).toBe("cs-cloud");
    expect(keys("Electronics and Communication Engineering (ECE)")[0]).toBe("ec-edge");
    expect(keys("Electrical and Electronics Engineering (EEE)")[0]).toBe("ee-ev");
    expect(keys("Mechanical Engineering")[0]).toBe("me-am");
    expect(keys("Civil Engineering")[0]).toBe("ce-bim");
    for (const b of ["Civil Engineering", "Mechanical Engineering", "Commerce"]) expect(keys(b).at(-1)).toBe("teach");
    expect(keys("Commerce")).toEqual(["teach"]);
  });

  it("keeps module keys unique and URL safe", () => {
    const all = ALL_TRACKS.flatMap((t) => t.modules.map((m) => m.key));
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((k) => /^[a-z]+(-[a-z]+)?-\d$/.test(k))).toBe(true);
  });
});

describe("access, suggestion and skills", () => {
  it("does not let a branch open another branch's module", () => {
    expect(findModule("Civil Engineering", "ai-llm-1")).toBeNull();
    expect(findModule("Civil Engineering", "teach-1")?.index).toBe(0);
  });
  it("suggests the started track before a new one", () => {
    const t = tracksFor("Mechanical Engineering");
    expect(suggestTrack(t, new Set())?.key).toBe("me-am");
    expect(suggestTrack(t, new Set(["me-robot-1"]))?.key).toBe("me-robot");
    expect(suggestTrack(t, new Set(t.flatMap((x) => x.modules.map((m) => m.key))))).toBeNull();
  });
  it("splits skills into gained and still to gain", () => {
    const s = skillsOf(tracksFor("Civil Engineering"), new Set(["ce-bim-1"]));
    expect(s.gained).toEqual(["BIM modelling", "Levels of detail"]);
    expect(s.toGain).not.toContain("BIM modelling");
  });
});
