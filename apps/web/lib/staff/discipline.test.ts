import { describe, expect, it } from "vitest";
import { audienceOf, disciplineOf, isPostgraduate, styleGuide } from "./discipline";

describe("disciplineOf", () => {
  it("reads the MIC branch names", () => {
    expect(disciplineOf("Computer Science and Engineering (CSE)")).toBe("computing");
    expect(disciplineOf("Information Technology (IT)")).toBe("computing");
    expect(disciplineOf("Artificial Intelligence and Machine Learning (AI/ML)")).toBe("computing");
    expect(disciplineOf("Artificial Intelligence and Data Science (AI & DS)")).toBe("computing");
    expect(disciplineOf("Electrical and Electronics Engineering (EEE)")).toBe("electrical");
    expect(disciplineOf("Electronics and Communication Engineering (ECE)")).toBe("electrical");
    expect(disciplineOf("Mechanical Engineering")).toBe("mechanical");
    expect(disciplineOf("Civil Engineering")).toBe("civil");
  });

  it("falls back to general", () => {
    expect(disciplineOf("Commerce")).toBe("general");
    expect(disciplineOf(null)).toBe("general");
  });
});

describe("programme level", () => {
  it("treats M.Tech, MBA and MCA as postgraduate and B.Tech as undergraduate", () => {
    for (const p of ["M.Tech", "MTech", "MBA", "MCA", "M.Sc"]) expect(isPostgraduate(p)).toBe(true);
    for (const p of ["B.Tech", "B.E", "BCA", null]) expect(isPostgraduate(p)).toBe(false);
    expect(audienceOf("B.Tech")).toBe("undergraduates");
    expect(audienceOf("M.Tech")).toBe("postgraduate students");
  });

  it("gives each discipline its own guidance", () => {
    expect(styleGuide("Mechanical Engineering")).toContain("SI units");
    expect(styleGuide("Electronics and Communication Engineering (ECE)")).toContain("circuits");
    expect(styleGuide("Computer Science and Engineering (CSE)")).toContain("trace");
  });
});
