import { describe, expect, it } from "vitest";
import { profileCsv } from "./profile";
import { selfCheck, trainingShare } from "./self-check";

describe("self check before submitting", () => {
  it("finds the training share from the column test.csv lacks", () => {
    expect(trainingShare([{ name: "train.csv", text: "a,done\n1,1\n2,0\n3,1\n4,1\n" }, { name: "test.csv", text: "a\n5\n" }], profileCsv)).toBe(0.75);
  });
  it("flags a wrong length and a same-answer list, and passes a sensible one", () => {
    expect(selfCheck([1, 1], 3, null).map((c) => c.ok)).toEqual([false, true, false]);
    expect(selfCheck([1, 0, 1, 1], 4, 0.7).every((c) => c.ok)).toBe(true);
    expect(selfCheck(null, 4, 0.7)[0].ok).toBe(false);
  });
});
