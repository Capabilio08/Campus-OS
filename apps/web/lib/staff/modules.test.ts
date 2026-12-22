import { describe, expect, it } from "vitest";
import { isWeak } from "./modules";

describe("isWeak", () => {
  it("is weak under 70 percent of the check, and not when there was no check", () => {
    expect(isWeak(3, 5)).toBe(true);
    expect(isWeak(4, 5)).toBe(false);
    expect(isWeak(7, 10)).toBe(false);
    expect(isWeak(6, 10)).toBe(true);
    expect(isWeak(null, null)).toBe(false);
    expect(isWeak(0, 0)).toBe(false);
  });
});
