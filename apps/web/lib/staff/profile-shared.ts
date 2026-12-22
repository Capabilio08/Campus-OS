import { z } from "zod";

// Pure values and rules for the faculty profile. No server imports: the browser bundle uses this file too.

export const OPEN_TO_OPTIONS = ["Mentoring a student project group", "Guest lectures", "Co-authoring a paper", "Reviewing papers", "Peer classroom visits"] as const;

export const QualificationSchema = z.object({ degree: z.string().trim().min(2).max(120), detail: z.string().trim().max(160).optional().default(""), year: z.number().int().min(1960).max(2100).optional() }).strict();
export type Qualification = z.infer<typeof QualificationSchema>;

export const ProfileSaveSchema = z
  .object({
    action: z.literal("save"),
    headline: z.string().trim().max(120).default(""),
    about: z.string().trim().max(1500).default(""),
    experienceYears: z.number().int().min(0).max(60).nullable().default(null),
    qualifications: z.array(QualificationSchema).max(6).default([]),
    researchInterests: z.array(z.string().trim().min(2).max(60)).max(8).default([]),
    openTo: z.array(z.enum(OPEN_TO_OPTIONS)).max(6).default([]),
    pursuing: z.string().trim().max(120).default(""),
  })
  .strict();

export const ProfileActionSchema = z.discriminatedUnion("action", [
  ProfileSaveSchema,
  z.object({ action: z.literal("insight_add"), title: z.string().trim().min(3).max(140), body: z.string().trim().min(20).max(1200) }).strict(),
  z.object({ action: z.literal("insight_delete"), id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("mentor_apply"), topics: z.array(z.string().trim().min(2).max(60)).min(1, "Add at least one topic.").max(6), statement: z.string().trim().min(20, "Tell the HOD a little more, at least a couple of sentences.").max(600) }).strict(),
  z.object({ action: z.literal("mentor_withdraw") }).strict(),
  // the Head of Department (or an admin) decides; the applicant's branch is checked on the server
  z.object({ action: z.literal("mentor_decide"), id: z.string().uuid(), decision: z.enum(["approve", "decline", "revoke"]), note: z.string().trim().max(300).optional() }).strict(),
]);
export type ProfileAction = z.infer<typeof ProfileActionSchema>;

export type MentorStatus = "pending" | "approved" | "declined" | "withdrawn" | "revoked";

export interface ProfileData {
  headline: string;
  about: string;
  experienceYears: number | null;
  qualifications: Qualification[];
  researchInterests: string[];
  openTo: string[];
  pursuing: string;
}

/** Pure. How much of the profile is filled in, as a whole percent. Six things count, each worth the same. */
export function profileCompleteness(p: ProfileData): number {
  const done = [p.headline.trim() !== "", p.about.trim().length >= 40, p.experienceYears !== null, p.qualifications.length > 0, p.researchInterests.length > 0, p.openTo.length > 0].filter(Boolean).length;
  return Math.round((done / 6) * 100);
}

/** Pure. What is still missing, in plain words, for the prompt under the completeness ring. */
export function missingFromProfile(p: ProfileData): string[] {
  const out: string[] = [];
  if (p.headline.trim() === "") out.push("a one-line headline");
  if (p.about.trim().length < 40) out.push("a short about");
  if (p.experienceYears === null) out.push("your years of experience");
  if (p.qualifications.length === 0) out.push("a qualification");
  if (p.researchInterests.length === 0) out.push("a research interest");
  if (p.openTo.length === 0) out.push("what you are open to");
  return out;
}

export const EMPTY_PROFILE: ProfileData = { headline: "", about: "", experienceYears: null, qualifications: [], researchInterests: [], openTo: [], pursuing: "" };

/** Pure. The first letters for the initials tile. */
export const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w) && !/^(dr|prof|mr|mrs|ms)\.?$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "•";

/** Pure. "ai, ML ,  data" into ["ai", "ML", "data"]: trimmed, empty ones dropped, duplicates removed (case-insensitive), at most `max`. */
export function parseTags(text: string, max = 8): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const t = raw.trim();
    const k = t.toLowerCase();
    if (t.length < 2 || seen.has(k)) continue;
    seen.add(k);
    out.push(t.slice(0, 60));
    if (out.length === max) break;
  }
  return out;
}
