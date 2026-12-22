import { describe, expect, it } from "vitest";
import { attemptsLeft, confirmationAllows, hasPassed, isUnlocked, nextUnit, percentOf } from "./assess-rules";

describe("hasPassed", () => {
  it("fails 79 percent and passes 80 percent on the default mark", () => {
    expect(hasPassed(79)).toBe(false);
    expect(hasPassed(79.99)).toBe(false);
    expect(hasPassed(80)).toBe(true);
    expect(hasPassed(100)).toBe(true);
  });
  it("follows a changed pass mark", () => {
    expect(hasPassed(70, 70)).toBe(true);
    expect(hasPassed(85, 90)).toBe(false);
  });
});

describe("percentOf", () => {
  it("scores and rounds to two decimals, and handles an empty test", () => {
    expect(percentOf(8, 10)).toBe(80);
    expect(percentOf(7, 9)).toBe(77.78);
    expect(percentOf(0, 0)).toBe(0);
  });
  it("makes 8 of 10 a pass and 7 of 10 not", () => {
    expect(hasPassed(percentOf(8, 10))).toBe(true);
    expect(hasPassed(percentOf(7, 10))).toBe(false);
  });
});

describe("isUnlocked / nextUnit", () => {
  const order = ["u1", "u2", "u3"];
  it("opens the first module always and each later one only after the one before it is passed", () => {
    expect(isUnlocked(order, new Set(), "u1")).toBe(true);
    expect(isUnlocked(order, new Set(), "u2")).toBe(false);
    expect(isUnlocked(order, new Set(["u1"]), "u2")).toBe(true);
    expect(isUnlocked(order, new Set(["u1"]), "u3")).toBe(false);
  });
  it("does not let passing a later module open an earlier gap", () => {
    expect(isUnlocked(order, new Set(["u3"]), "u2")).toBe(false);
  });
  it("treats an unknown unit as locked", () => {
    expect(isUnlocked(order, new Set(["u1", "u2"]), "other")).toBe(false);
  });
  it("names the next unit to study", () => {
    expect(nextUnit(order, new Set(["u1"]))).toBe("u2");
    expect(nextUnit(order, new Set(order))).toBeNull();
  });
});

describe("attemptsLeft / confirmationAllows", () => {
  it("counts down and never goes below zero; no cap means unlimited", () => {
    expect(attemptsLeft(null, 5)).toBeNull();
    expect(attemptsLeft(3, 1)).toBe(2);
    expect(attemptsLeft(3, 7)).toBe(0);
  });
  it("blocks an unconfirmed subject only when confirmation exists in the database", () => {
    expect(confirmationAllows(null, true)).toBe(false);
    expect(confirmationAllows("2026-12-03T00:00:00Z", true)).toBe(true);
    expect(confirmationAllows(null, false)).toBe(true);
  });
});
