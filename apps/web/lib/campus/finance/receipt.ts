/** Applying one payment from a student across what they owe: oldest due date first, or only the dues the cashier ticked. */
export interface Due { ledgerId: string; feeType: string; description: string; dueOn: string | null; due: number; paid: number }
export interface Allocation { ledgerId: string; feeType: string; description: string; apply: number; newPaid: number; status: "paid" | "partial" }
const r2 = (n: number) => Math.round(n * 100) / 100;

export function allocate(dues: Due[], amount: number, only?: string[]): { allocations: Allocation[]; left: number } {
  let left = r2(amount);
  const pool = dues.filter((d) => !only?.length || only.includes(d.ledgerId)).filter((d) => r2(d.due - d.paid) > 0)
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || a.feeType.localeCompare(b.feeType));
  const allocations: Allocation[] = [];
  for (const d of pool) {
    if (left <= 0) break;
    const owe = r2(d.due - d.paid), apply = Math.min(owe, left), newPaid = r2(d.paid + apply);
    allocations.push({ ledgerId: d.ledgerId, feeType: d.feeType, description: d.description, apply, newPaid, status: newPaid >= d.due - 0.005 ? "paid" : "partial" });
    left = r2(left - apply);
  }
  return { allocations, left };
}

/** The income ledger a fee type is booked to. Matches the chart of accounts the college starts with. */
export const INCOME_CODE: Record<string, string> = { tuition: "4010", hostel: "4020", mess: "4030", transport: "4040" };
export const incomeCode = (feeType: string) => INCOME_CODE[feeType] ?? "4090";
