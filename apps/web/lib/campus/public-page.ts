// The college's public page: what a post is, how it is checked, and small text helpers. No database here, so it is safe anywhere.
import { z } from "zod";

export const POST_KINDS = ["circular", "news", "insight", "event", "notice", "update"] as const;
export type PostKind = (typeof POST_KINDS)[number];

/** Each kind has one colour, used for its date block, its label and its filter. */
export const KIND_META: Record<PostKind, { label: string; plural: string; color: string; soft: string; hint: string }> = {
  circular: { label: "Circular", plural: "Circulars", color: "#ff5701", soft: "#fff0e6", hint: "Official orders and instructions" },
  news: { label: "News", plural: "News", color: "#4361ee", soft: "#eaedff", hint: "What happened at the college" },
  insight: { label: "Insight", plural: "Insights", color: "#0f9d8a", soft: "#e3f6f2", hint: "Results, trends and learnings" },
  event: { label: "Event", plural: "Events", color: "#d6336c", soft: "#fde8f0", hint: "Things happening on a date" },
  notice: { label: "Notice", plural: "Notices", color: "#0c1020", soft: "#ececf0", hint: "Short notices for students and staff" },
  update: { label: "Update", plural: "Updates", color: "#7048e8", soft: "#efe9fd", hint: "Anything else worth knowing" },
};

export const isKind = (v: unknown): v is PostKind => typeof v === "string" && (POST_KINDS as readonly string[]).includes(v);

export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const ATTACHMENT_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

const text = (min: number, max: number, what: string) => z.string().trim().min(min, `${what} is too short`).max(max, `${what} is too long`);

export const PostInput = z.object({
  kind: z.enum(POST_KINDS),
  title: text(3, 160, "The title"),
  body: text(1, 8000, "The text"),
  important: z.boolean(),
  pinned: z.boolean(),
  eventOn: z.string().trim().optional().transform((v) => (v ? v : null)),
  publish: z.boolean(),
}).superRefine((v, ctx) => {
  if (v.kind === "event" && !v.eventOn) ctx.addIssue({ code: "custom", path: ["eventOn"], message: "Choose the date and time of the event" });
  if (v.eventOn && Number.isNaN(Date.parse(v.eventOn))) ctx.addIssue({ code: "custom", path: ["eventOn"], message: "That date is not valid" });
});

export const PageInput = z.object({
  isPublic: z.boolean(),
  tagline: z.string().trim().max(140, "The tagline is too long").transform((v) => v || null),
  about: z.string().trim().max(2000, "The about text is too long").transform((v) => v || null),
  website: z.string().trim().max(200).refine((v) => v === "" || /^https?:\/\/[^\s]+$/i.test(v), "The website must start with http:// or https://").transform((v) => v || null),
  email: z.string().trim().max(120).refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "That email is not valid").transform((v) => v || null),
  phone: z.string().trim().max(40).transform((v) => v || null),
  address: z.string().trim().max(200).transform((v) => v || null),
  established: z.string().trim().refine((v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1800 && Number(v) <= 2100), "Enter a four-digit year").transform((v) => (v ? Number(v) : null)),
});

/** A safe file name for storage: letters, digits, dots and dashes only. */
export const safeFileName = (name: string): string => name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file";

export const paragraphs = (body: string): string[] => body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export function excerpt(body: string, max = 220): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30))}…`;
}

/** About 200 words a minute; never less than one. */
export const readingMinutes = (body: string): number => Math.max(1, Math.round(body.trim().split(/\s+/).filter(Boolean).length / 200));

/** True for a post made in the last three days. */
export const isFresh = (publishedAt: string | Date | null, now = Date.now()): boolean => Boolean(publishedAt) && now - new Date(publishedAt as string).getTime() < 3 * 86_400_000;

export const dateParts = (iso: string) => {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-IN", { day: "2-digit", timeZone: "Asia/Kolkata" }),
    month: d.toLocaleDateString("en-IN", { month: "short", timeZone: "Asia/Kolkata" }).toUpperCase(),
    year: d.toLocaleDateString("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" }),
    long: d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
    time: d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }),
  };
};

/** Splits plain text into plain strings and web links, so links can be made clickable without ever injecting HTML. */
export function linkify(line: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let last = 0;
  for (const m of line.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const start = m.index ?? 0;
    if (start > last) out.push({ text: line.slice(last, start) });
    const url = m[0].replace(/[.,;:!?)]+$/, "");
    out.push({ text: url, href: url });
    last = start + url.length;
  }
  if (last < line.length) out.push({ text: line.slice(last) });
  return out;
}
