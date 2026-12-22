import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE, ProfileActionSchema, initialsOf, missingFromProfile, parseTags, profileCompleteness } from "./profile-shared";

const full = { ...EMPTY_PROFILE, headline: "Teaches ML", about: "x".repeat(50), experienceYears: 11, qualifications: [{ degree: "Ph.D.", detail: "", year: 2018 }], researchInterests: ["Weak supervision"], openTo: ["Guest lectures"] };

describe("profileCompleteness", () => {
  it("is 0 when empty and 100 when everything is filled", () => {
    expect(profileCompleteness(EMPTY_PROFILE)).toBe(0);
    expect(profileCompleteness(full)).toBe(100);
  });
  it("counts each of the six parts equally and wants a real about, not one word", () => {
    expect(profileCompleteness({ ...full, about: "short" })).toBe(83);
    expect(profileCompleteness({ ...EMPTY_PROFILE, headline: "Hi", experienceYears: 0 })).toBe(33);
  });
  it("lists what is missing in plain words", () => {
    expect(missingFromProfile(EMPTY_PROFILE)).toHaveLength(6);
    expect(missingFromProfile(full)).toEqual([]);
  });
});

describe("parseTags / initialsOf", () => {
  it("trims, drops empties and duplicates, and caps the count", () => {
    expect(parseTags("AI, ml ,  AI, , x, data science")).toEqual(["AI", "ml", "data science"]);
    expect(parseTags("a1,b2,c3,d4,e5,f6,g7,h8,i9,j0", 8)).toHaveLength(8);
  });
  it("ignores titles when making initials", () => {
    expect(initialsOf("Dr. Ananya Rao")).toBe("AR");
    expect(initialsOf("Prof. Arjun Nair (Faculty, demo)")).toBe("AN");
  });
});

describe("ProfileActionSchema", () => {
  it("rejects an unknown open-to option and extra keys such as another person's id", () => {
    expect(ProfileActionSchema.safeParse({ action: "save", openTo: ["Free holidays"] }).success).toBe(false);
    expect(ProfileActionSchema.safeParse({ action: "save", membershipId: "x" }).success).toBe(false);
  });
  it("needs a topic and a real statement to apply as a mentor", () => {
    expect(ProfileActionSchema.safeParse({ action: "mentor_apply", topics: [], statement: "I would like to mentor students." }).success).toBe(false);
    expect(ProfileActionSchema.safeParse({ action: "mentor_apply", topics: ["ML"], statement: "too short" }).success).toBe(false);
    expect(ProfileActionSchema.safeParse({ action: "mentor_apply", topics: ["ML"], statement: "I have supervised two M.Tech theses and run the ML lab." }).success).toBe(true);
  });
  it("accepts an empty save with defaults", () => {
    const r = ProfileActionSchema.parse({ action: "save" });
    expect(r.action === "save" && r.openTo).toEqual([]);
  });
});
