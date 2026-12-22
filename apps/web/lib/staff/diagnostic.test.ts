import { describe, expect, it } from "vitest";
import { gradeDiagnostic, levelFor, pickQuestions, shuffleOptions, stemHash, toPublic, type BankQuestion } from "./diagnostic";

const q = (id: string, unitId: string | null, correctKey = "A"): BankQuestion => ({
  id,
  unitId,
  stem: `Question ${id} about something`,
  options: [{ key: "A", text: "one" }, { key: "B", text: "two" }],
  correctKey,
  difficulty: 2,
});

describe("pickQuestions", () => {
  const bank = [q("a1", "u1"), q("a2", "u1"), q("a3", "u1"), q("b1", "u2"), q("b2", "u2"), q("c1", "u3")];

  it("never returns a question the person has already seen", () => {
    const out = pickQuestions(bank, new Set(["a1", "a2", "b1"]), 6);
    expect(out.map((x) => x.id).sort()).toEqual(["a3", "b2", "c1"]);
  });

  it("spreads across units instead of exhausting one", () => {
    const out = pickQuestions(bank, new Set(), 3);
    expect(new Set(out.map((x) => x.unitId)).size).toBe(3);
  });

  it("returns fewer than asked when the bank has run dry", () => {
    expect(pickQuestions(bank, new Set(bank.map((x) => x.id)), 5)).toEqual([]);
  });
});

describe("shuffleOptions", () => {
  it("keeps the right answer pointing at the same text", () => {
    const opts = [{ key: "A", text: "wrong" }, { key: "B", text: "right" }, { key: "C", text: "also wrong" }];
    for (let i = 0; i < 20; i++) {
      const out = shuffleOptions(opts, "B")!;
      expect(out.options.find((o) => o.key === out.correctKey)?.text).toBe("right");
      expect(out.options.map((o) => o.key)).toEqual(["A", "B", "C"]);
    }
  });

  it("rejects a correct key that is not an option", () => {
    expect(shuffleOptions([{ key: "A", text: "x" }, { key: "B", text: "y" }], "Z")).toBeNull();
  });
});

describe("gradeDiagnostic", () => {
  const qs = [q("1", "u1"), q("2", "u1"), q("3", "u2"), q("4", "u2")];

  it("scores, levels and breaks down by unit; blanks count as wrong", () => {
    const r = gradeDiagnostic(qs, { "1": "A", "2": "B", "3": "A" });
    expect(r.correct).toBe(2);
    expect(r.score).toBe(50);
    expect(r.level).toBe("developing");
    expect(r.unitScores).toEqual({ u1: { correct: 1, total: 2 }, u2: { correct: 1, total: 2 } });
  });

  it("scores an empty test as zero, not NaN", () => {
    expect(gradeDiagnostic([], {}).score).toBe(0);
  });
});

describe("levelFor", () => {
  it("places the boundaries", () => {
    expect([0, 39.9, 40, 64.9, 65, 84.9, 85, 100].map(levelFor)).toEqual(["foundation", "foundation", "developing", "developing", "proficient", "proficient", "expert", "expert"]);
  });
});

describe("toPublic / stemHash", () => {
  it("never leaks the correct key", () => {
    expect("correctKey" in toPublic(q("1", "u1"))).toBe(false);
  });

  it("hashes the same stem the same way regardless of case and punctuation", () => {
    expect(stemHash("What is a Pointer?")).toBe(stemHash("what is a pointer"));
  });
});
