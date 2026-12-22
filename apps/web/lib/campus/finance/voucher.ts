/** The rules every voucher must pass before it reaches the books: balanced, no empty or two-sided lines, at least two lines. */
export interface Line { accountId: string; debit: number; credit: number; note?: string }
export type Checked = { ok: true; total: number; lines: Line[] } | { ok: false; error: string };
export const MAX_LINES = 40;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function checkVoucher(input: Line[]): Checked {
  if (input.length < 2) return { ok: false, error: "A voucher needs at least two lines: one debit and one credit." };
  if (input.length > MAX_LINES) return { ok: false, error: `A voucher can have at most ${MAX_LINES} lines.` };
  const lines: Line[] = [];
  for (const [i, l] of input.entries()) {
    const n = i + 1, debit = r2(Number(l.debit) || 0), credit = r2(Number(l.credit) || 0);
    if (!l.accountId) return { ok: false, error: `Line ${n}: choose a ledger.` };
    if (debit < 0 || credit < 0) return { ok: false, error: `Line ${n}: amounts cannot be negative.` };
    if (debit > 0 && credit > 0) return { ok: false, error: `Line ${n}: a line is either debit or credit, not both.` };
    if (debit === 0 && credit === 0) return { ok: false, error: `Line ${n}: enter an amount.` };
    lines.push({ accountId: l.accountId, debit, credit, note: l.note?.trim().slice(0, 200) || undefined });
  }
  const dr = r2(lines.reduce((a, l) => a + l.debit, 0)), cr = r2(lines.reduce((a, l) => a + l.credit, 0));
  if (Math.abs(dr - cr) >= 0.005) return { ok: false, error: `Debit ₹${dr.toLocaleString("en-IN")} and credit ₹${cr.toLocaleString("en-IN")} must be equal. The difference is ₹${Math.abs(r2(dr - cr)).toLocaleString("en-IN")}.` };
  const debitIds = new Set(lines.filter((l) => l.debit > 0).map((l) => l.accountId)), creditIds = lines.filter((l) => l.credit > 0).map((l) => l.accountId);
  if (creditIds.every((id) => debitIds.has(id)) && debitIds.size === new Set(creditIds).size) return { ok: false, error: "The same ledger is on both sides, so nothing would change." };
  return { ok: true, total: dr, lines };
}
