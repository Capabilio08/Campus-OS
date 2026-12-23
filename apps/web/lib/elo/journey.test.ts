import { describe, expect, it } from "vitest";
import { forecast, summarise } from "./journey";

describe("ELO journey", () => {
  it("holds flat through the grace days, then drops 2 a day, never below 400", () => {
    expect(forecast(450, 13, 3)).toEqual([450, 450, 448, 446]);
    expect(forecast(403, 20, 4)).toEqual([403, 401, 400, 400, 400]);
  });
  it("adds up gains, losses and decay, and remembers the best rating", () => {
    const e = (change: number, rating: number, source: "ARENA" | "DECAY" = "ARENA") => ({ at: "2026-12-01", source, change, rating, reason: null });
    expect(summarise([e(8, 458), e(-4, 454), e(-2, 452, "DECAY")], 452)).toEqual({ best: 458, gained: 8, lost: -6, decayed: -2 });
    expect(summarise([], 400).best).toBe(400);
  });
});
