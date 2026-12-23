import { z } from "zod";

// Staff collaboration: ideas looking for collaborators, shared notes, sessions colleagues can join, and peer mentoring. Pure and client-safe.

export const KIND_LABEL = { idea: "Idea or project", note: "Shared notes", session: "Session" } as const;
export type PostKind = keyof typeof KIND_LABEL;
export const STAGE_LABEL = { idea: "Just an idea", prototype: "Prototype", running: "Running" } as const;

const httpsLink = z.string().trim().max(500).regex(/^https:\/\/\S+$/, "Links must start with https://").optional();

export const CollabActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("post"), kind: z.enum(["idea", "note", "session"]), title: z.string().trim().min(3).max(140), body: z.string().trim().min(20, "Say a little more, at least a sentence.").max(2000), stage: z.enum(["idea", "prototype", "running"]).optional(), link: httpsLink, sessionAt: z.string().datetime({ offset: true }).optional() }).strict(),
  z.object({ action: z.literal("remove"), id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("join"), id: z.string().uuid(), join: z.boolean() }).strict(),
  z.object({ action: z.literal("ask_mentor"), toMembershipId: z.string().uuid(), topic: z.string().trim().min(3).max(140), message: z.string().trim().min(10).max(600) }).strict(),
  z.object({ action: z.literal("answer"), id: z.string().uuid(), decision: z.enum(["accept", "decline", "close"]), reply: z.string().trim().max(300).optional() }).strict(),
]);

/** Pure. What a post of each kind must have beyond its title and text; returns the complaint or null. */
export function checkPost(p: { kind: PostKind; sessionAt?: string }, now: Date = new Date()): string | null {
  if (p.kind === "session") {
    if (!p.sessionAt) return "Pick the date and time of the session.";
    if (new Date(p.sessionAt).getTime() < now.getTime()) return "The session time is in the past.";
  }
  return null;
}

export interface CollabPost { id: string; kind: PostKind; title: string; body: string; stage: keyof typeof STAGE_LABEL | null; link: string | null; sessionAt: string | null; createdAt: string; authorName: string; mine: boolean; joined: boolean; joinedNames: string[] }
export interface PeerRequest { id: string; topic: string; message: string; status: "pending" | "accepted" | "declined" | "closed"; reply: string | null; otherName: string; incoming: boolean; createdAt: string }
