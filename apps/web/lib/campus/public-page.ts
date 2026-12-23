// The college's public page: what a post is, how it is checked, and small text helpers. No database here, so it is safe anywhere.
import { z } from "zod";

export const POST_KINDS = ["update", "news", "achievement", "event", "admission", "placement", "campus", "insight"] as const;
export type PostKind = (typeof POST_KINDS)[number];

/** Each kind has one colour, used for its label and its filter. The public page promotes the college, so there are no exam or circular kinds. */
export const KIND_META: Record<PostKind, { label: string; plural: string; color: string; soft: string; hint: string }> = {
  update: { label: "Update", plural: "Updates", color: "#7048e8", soft: "#efe9fd", hint: "Anything worth sharing" },
  news: { label: "News", plural: "News", color: "#4361ee", soft: "#eaedff", hint: "Coverage and happenings at the college" },
  achievement: { label: "Achievement", plural: "Achievements", color: "#d9480f", soft: "#fff0e0", hint: "Awards, rankings and student wins" },
  event: { label: "Event", plural: "Events", color: "#d6336c", soft: "#fde8f0", hint: "Fests, workshops, talks and visits on a date" },
  admission: { label: "Admissions", plural: "Admissions", color: "#ff5701", soft: "#fff0e6", hint: "Admissions open, courses and deadlines" },
  placement: { label: "Placement", plural: "Placements", color: "#0f9d8a", soft: "#e3f6f2", hint: "Companies, offers and placed students" },
  campus: { label: "Campus life", plural: "Campus life", color: "#1098ad", soft: "#e0f4f8", hint: "Labs, sports, clubs and student life" },
  insight: { label: "Insight", plural: "Insights", color: "#0c1020", soft: "#ececf0", hint: "Ideas and learnings from faculty and students" },
};

export const isKind = (v: unknown): v is PostKind => typeof v === "string" && (POST_KINDS as readonly string[]).includes(v);

/** Vercel accepts a request body of 4.5 MB, so a whole post (all photos and the file) must fit in 4 MB. The browser shrinks photos first. */
export const MAX_POST_BYTES = 4_000_000;
export const MAX_IMAGES = 6;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const ATTACHMENT_TYPES = ["application/pdf", ...IMAGE_TYPES];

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
  collegeType: z.string().trim().max(60, "The college type is too long").transform((v) => v || null),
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

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. */
export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} d ago`;
  return dateParts(iso).long;
}

/** A short number: 1.2K, 3.4M. */
export const compact = (n: number): string => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n));
