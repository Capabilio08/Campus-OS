import { describe, expect, it } from "vitest";
import { POST_KINDS, PageInput, PostInput, compact, dateParts, excerpt, isFresh, linkify, paragraphs, readingMinutes, safeFileName, timeAgo } from "./public-page";

const post = { kind: "news", title: "Open day on Saturday", body: "Everyone is welcome.", important: false, pinned: false, eventOn: "", publish: true };

describe("public page posts", () => {
  it("accepts a normal post and turns an empty event date into null", () => {
    const r = PostInput.parse(post);
    expect(r.eventOn).toBeNull();
  });
  it("needs a date for an event, and a real one", () => {
    expect(PostInput.safeParse({ ...post, kind: "event" }).success).toBe(false);
    expect(PostInput.safeParse({ ...post, kind: "event", eventOn: "not a date" }).success).toBe(false);
    expect(PostInput.safeParse({ ...post, kind: "event", eventOn: "2026-12-30T10:00" }).success).toBe(true);
  });
  it("has no exam or circular kinds on the public page", () => {
    expect(POST_KINDS).not.toContain("circular");
    expect(POST_KINDS).not.toContain("notice");
    expect(PostInput.safeParse({ ...post, kind: "notice" }).success).toBe(false);
  });
  it("rejects a short title, an unknown kind and an empty text", () => {
    expect(PostInput.safeParse({ ...post, title: "Hi" }).success).toBe(false);
    expect(PostInput.safeParse({ ...post, kind: "circular" }).success).toBe(false);
    expect(PostInput.safeParse({ ...post, body: "   " }).success).toBe(false);
  });
});

describe("page settings", () => {
  const base = { isPublic: true, collegeType: "", tagline: "", about: "", website: "", email: "", phone: "", address: "", established: "" };
  it("turns blanks into null and the year into a number", () => {
    expect(PageInput.parse({ ...base, established: "2002", website: "https://mictech.edu.in" })).toMatchObject({ established: 2002, tagline: null, website: "https://mictech.edu.in" });
  });
  it("rejects a website without http and a bad email or year", () => {
    expect(PageInput.safeParse({ ...base, website: "mictech.edu.in" }).success).toBe(false);
    expect(PageInput.safeParse({ ...base, email: "nope" }).success).toBe(false);
    expect(PageInput.safeParse({ ...base, established: "20" }).success).toBe(false);
  });
});

describe("text helpers", () => {
  it("cuts a long text at a word and keeps a short one", () => {
    expect(excerpt("short text")).toBe("short text");
    const long = `${"word ".repeat(100)}`;
    expect(excerpt(long, 50).endsWith("…")).toBe(true);
    expect(excerpt(long, 50).length).toBeLessThanOrEqual(51);
  });
  it("counts reading time with a floor of one minute", () => {
    expect(readingMinutes("a few words")).toBe(1);
    expect(readingMinutes("word ".repeat(600))).toBe(3);
  });
  it("splits paragraphs on blank lines", () => {
    expect(paragraphs("one\n\ntwo\n\n\nthree")).toEqual(["one", "two", "three"]);
  });
  it("makes web links clickable without touching other text, and trims the full stop", () => {
    expect(linkify("See https://a.in/x. Thanks")).toEqual([{ text: "See " }, { text: "https://a.in/x", href: "https://a.in/x" }, { text: ". Thanks" }]);
    expect(linkify("<script>alert(1)</script>")).toEqual([{ text: "<script>alert(1)</script>" }]);
  });
  it("makes a safe file name", () => {
    expect(safeFileName("Fee Circular (Final).pdf")).toBe("Fee-Circular-Final-.pdf");
    expect(safeFileName("../../etc/passwd")).not.toContain("/");
  });
  it("marks a post fresh for three days", () => {
    const now = Date.parse("2026-12-23T10:00:00Z");
    expect(isFresh("2026-12-22T10:00:00Z", now)).toBe(true);
    expect(isFresh("2026-12-10T10:00:00Z", now)).toBe(false);
    expect(isFresh(null, now)).toBe(false);
  });
  it("formats dates in Indian time", () => {
    expect(dateParts("2026-12-23T20:00:00Z")).toMatchObject({ day: "24", month: "DEC" });
  });
  it("says how long ago a post was made", () => {
    const now = Date.parse("2026-12-23T10:00:00Z");
    expect(timeAgo("2026-12-23T09:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-12-23T09:30:00Z", now)).toBe("30 min ago");
    expect(timeAgo("2026-12-23T04:00:00Z", now)).toBe("6 h ago");
    expect(timeAgo("2026-12-21T10:00:00Z", now)).toBe("2 d ago");
    expect(timeAgo(null, now)).toBe("");
  });
  it("shortens big numbers", () => {
    expect(compact(950)).toBe("950");
    expect(compact(1200)).toBe("1.2K");
    expect(compact(3_000_000)).toBe("3M");
  });
});
