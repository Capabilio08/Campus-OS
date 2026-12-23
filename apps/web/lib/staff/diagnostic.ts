import { createHash } from "node:crypto";

export const DIAGNOSTIC_LENGTH = 15;
export const QUESTIONS_PER_UNIT = 6;

export type StaffLevel = "foundation" | "developing" | "proficient" | "expert";
/** Score (percent) at or above which a staff member is placed in each level. */
const LEVEL_FLOORS: readonly [number, StaffLevel][] = [
  [85, "expert"],
  [65, "proficient"],
  [40, "developing"],
  [0, "foundation"],
];
export const levelFor = (score: number): StaffLevel => LEVEL_FLOORS.find(([floor]) => score >= floor)![1];

export interface BankQuestion {
  id: string;
  unitId: string | null;
  stem: string;
  options: { key: string; text: string }[];
  correctKey: string;
  difficulty: number;
}

/** What the browser may see: never the correct key. */
export type PublicQuestion = Omit<BankQuestion, "correctKey">;
export const toPublic = ({ correctKey: _drop, ...rest }: BankQuestion): PublicQuestion => rest;

export const stemHash = (stem: string): string => createHash("sha256").update(stem.toLowerCase().replace(/\W+/g, " ").trim()).digest("hex");

/**
 * Pure. Picks `count` questions the person has never seen, spreading them across the course's units round-robin so one unit
 * can't take over the test. Returns fewer when the bank has run dry (the caller then generates more).
 */
export function pickQuestions(bank: readonly BankQuestion[], seen: ReadonlySet<string>, count: number, rng: () => number = Math.random): BankQuestion[] {
  const fresh = bank.filter((q) => !seen.has(q.id));
  const byUnit = new Map<string, BankQuestion[]>();
  for (const q of shuffled(fresh, rng)) {
    const k = q.unitId ?? "none";
    byUnit.set(k, [...(byUnit.get(k) ?? []), q]);
  }
  const queues = [...byUnit.values()];
  const out: BankQuestion[] = [];
  while (out.length < count && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift();
      if (next && out.length < count) out.push(next);
    }
  }
  return out;
}

export function shuffled<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Re-letters the options A, B, C... in a random order and returns where the right answer landed: models favour "B" and "C". */
export function shuffleOptions(options: readonly { key: string; text: string }[], correctKey: string, rng: () => number = Math.random): { options: { key: string; text: string }[]; correctKey: string } | null {
  if (!options.some((o) => o.key === correctKey)) return null;
  const order = shuffled(options, rng);
  const letters = "ABCDEF";
  const next = order.map((o, i) => ({ key: letters[i], text: o.text }));
  const right = order.findIndex((o) => o.key === correctKey);
  return { options: next, correctKey: letters[right] };
}

export interface DiagnosticResult {
  score: number;
  correct: number;
  total: number;
  level: StaffLevel;
  unitScores: Record<string, { correct: number; total: number }>;
}

/** Pure. A question left unanswered counts as wrong. */
export function gradeDiagnostic(questions: readonly BankQuestion[], answers: Readonly<Record<string, string>>): DiagnosticResult {
  const unitScores: Record<string, { correct: number; total: number }> = {};
  let correct = 0;
  for (const q of questions) {
    const k = q.unitId ?? "none";
    const cell = unitScores[k] ?? { correct: 0, total: 0 };
    const right = answers[q.id] === q.correctKey;
    unitScores[k] = { correct: cell.correct + (right ? 1 : 0), total: cell.total + 1 };
    if (right) correct += 1;
  }
  const total = questions.length;
  const score = total === 0 ? 0 : Math.round((correct / total) * 10000) / 100;
  return { score, correct, total, level: levelFor(score), unitScores };
}
