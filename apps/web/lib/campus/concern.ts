import { randomInt } from "node:crypto";

/** What a student or staff member can raise with the college's committees, and which committee receives it. */
export const CONCERNS = [
  { key: "anti_ragging", label: "Ragging", hint: "Being bullied, forced or humiliated by seniors or others.", committee: "anti_ragging" },
  { key: "womens_cell", label: "Harassment or women's safety", hint: "Sexual harassment, stalking, or feeling unsafe.", committee: "womens_cell" },
  { key: "grievance", label: "A complaint about the college", hint: "Fees, staff behaviour, facilities, anything unfair.", committee: "grievance" },
  { key: "discipline", label: "Misconduct by someone", hint: "Cheating, violence, damage or breaking rules.", committee: "discipline" },
  { key: "academic", label: "An academic problem", hint: "Marks, attendance or teaching.", committee: "grievance" },
  { key: "other", label: "Something else", hint: "Anything that does not fit above.", committee: "grievance" },
] as const;
export type ConcernKey = (typeof CONCERNS)[number]["key"];
/** Cases that most need privacy. The form suggests staying anonymous for these. */
export const SENSITIVE: ConcernKey[] = ["anti_ragging", "womens_cell"];

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0, O, 1, I: easy to read out over the phone
export const newCaseNo = (year = new Date().getFullYear()) => `CC-${String(year).slice(-2)}-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;
export const parseCaseNo = (raw: string) => { const m = raw.trim().toUpperCase().match(/^CC-\d{2}-[A-Z2-9]{6}$/); return m ? m[0] : null; };

export function checkConcern(category: string, subject: string, details: string): { ok: true; category: ConcernKey; subject: string; details: string; committee: string } | { ok: false; error: string } {
  const c = CONCERNS.find((x) => x.key === category);
  if (!c) return { ok: false, error: "Choose what this is about." };
  const s = subject.trim().replace(/\s+/g, " "), d = details.trim();
  if (s.length < 3) return { ok: false, error: "Give it a short title." };
  if (s.length > 160) return { ok: false, error: "Keep the title under 160 characters." };
  if (d.length < 10) return { ok: false, error: "Describe what happened, in a few sentences." };
  if (d.length > 2000) return { ok: false, error: "Keep the description under 2,000 characters." };
  return { ok: true, category: c.key, subject: s, details: d, committee: c.committee };
}
