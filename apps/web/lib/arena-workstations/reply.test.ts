import { describe, expect, it } from "vitest";
import { colleagueReply } from "./reply";

const checks = [{ label: "Right city", passed: true }, { label: "Right amount", passed: false }];

describe("the colleague's reply", () => {
  it("names what failed and says whether the request is still open", () => {
    expect(colleagueReply({ passed: false, checks })).toBe("I can't use this yet. 1 of 2 points held up. Please look again at: Right amount. The request is still open, so send it again when you're ready.");
    expect(colleagueReply({ passed: false, final: true, checks })).toContain("I've closed this request");
  });
  it("accepts a pass, and says nothing about quality when nothing arrived", () => {
    expect(colleagueReply({ passed: true, checks })).toContain("holds up");
    expect(colleagueReply({ passed: false, final: true, timedOut: true, checks: [] })).toContain("didn't get anything");
  });
});
