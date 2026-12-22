/** Pay components a college defines for itself, on top of basic pay, HRA, PF and the other standard ones. */
export interface Extra { name: string; kind: "earning" | "deduction"; amount: number }
export const MAX_EXTRAS = 20;
const RESERVED = new Set(["basic", "basic pay", "hra", "house rent allowance", "other allowance", "other allowances", "pf", "provident fund", "esi", "professional tax", "tds", "other deduction", "other deductions"]);
const r2 = (n: number) => Math.round(n * 100) / 100;

export function parseExtras(raw: unknown): { ok: true; extras: Extra[] } | { ok: false; error: string } {
  if (raw == null || raw === "") return { ok: true, extras: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "The extra pay fields could not be read." };
  if (raw.length > MAX_EXTRAS) return { ok: false, error: `Add at most ${MAX_EXTRAS} extra fields.` };
  const seen = new Set<string>(), extras: Extra[] = [];
  for (const [i, r] of raw.entries()) {
    const name = String((r as Extra)?.name ?? "").trim().replace(/\s+/g, " "), kind = (r as Extra)?.kind, amount = r2(Number((r as Extra)?.amount));
    if (kind !== "earning" && kind !== "deduction") return { ok: false, error: `Field ${i + 1} is neither an earning nor a deduction.` };
    if (name.length < 1 || name.length > 40) return { ok: false, error: `Give field ${i + 1} a name of up to 40 characters.` };
    if (RESERVED.has(name.toLowerCase())) return { ok: false, error: `"${name}" is already a standard field. Use that one instead.` };
    if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) return { ok: false, error: `${name}: enter an amount of zero or more.` };
    const key = `${kind}:${name.toLowerCase()}`;
    if (seen.has(key)) return { ok: false, error: `"${name}" is listed twice.` };
    seen.add(key); extras.push({ name, kind, amount });
  }
  return { ok: true, extras };
}

/** Net pay for a month: gross less loss of pay, less deductions. */
export const netPay = (gross: number, lopDays: number, daysInMonth: number, deductions: number) => r2(gross - (gross / daysInMonth) * lopDays - deductions);
