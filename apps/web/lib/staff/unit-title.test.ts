import { describe, expect, it } from "vitest";
import { displayUnitTitle, isGenericUnitTitle } from "./unit-title";

describe("isGenericUnitTitle", () => {
  it("catches the placeholders found in uploaded syllabi", () => {
    for (const t of ["Unit 3", "UNIT-IV", "Lesson", "Unit - 2", "Module 1", " chapter 5 ", ""]) expect(isGenericUnitTitle(t)).toBe(true);
  });
  it("leaves real titles alone", () => {
    for (const t of ["Greedy Method", "Unit 3 Operators", "Correlation and Regression"]) expect(isGenericUnitTitle(t)).toBe(false);
  });
});

describe("displayUnitTitle", () => {
  const topics = ["Bayes Theorem Representation;", "Brute force Concept Learning", "Naïve Bayes Classifier (NBC)"];
  it("keeps a real title", () => expect(displayUnitTitle("Greedy Method", topics)).toBe("Greedy Method"));
  it("builds a title from the first topics when the title is generic", () => {
    expect(displayUnitTitle("Unit 3", topics)).toBe("Bayes Theorem Representation, Brute force Concept Learning and more");
    expect(displayUnitTitle("Unit 3", topics.slice(0, 2))).toBe("Bayes Theorem Representation, Brute force Concept Learning");
  });
  it("falls back to the original when there are no topics", () => expect(displayUnitTitle("Unit 3", [])).toBe("Unit 3"));
  it("clips a very long topic", () => expect(displayUnitTitle("Lesson", ["x".repeat(120)]).length).toBeLessThanOrEqual(60));
});
