import { expect, it } from "vitest";
import { checkVoucher } from "./voucher";
import { allocate, incomeCode } from "./receipt";

const A = "00000000-0000-4000-8000-000000000001", B = "00000000-0000-4000-8000-000000000002", C = "00000000-0000-4000-8000-000000000003";
it("a voucher must balance, have real lines, and change something", () => {
  expect(checkVoucher([{ accountId: A, debit: 100, credit: 0 }, { accountId: B, debit: 0, credit: 100 }])).toMatchObject({ ok: true, total: 100 });
  expect(checkVoucher([{ accountId: A, debit: 100, credit: 0 }, { accountId: B, debit: 0, credit: 60 }, { accountId: C, debit: 0, credit: 40.004 }])).toMatchObject({ ok: true, total: 100 }); // split credit, rounded to paise
  expect(checkVoucher([{ accountId: A, debit: 100, credit: 0 }])).toMatchObject({ ok: false });
  expect(checkVoucher([{ accountId: A, debit: 100, credit: 0 }, { accountId: B, debit: 0, credit: 90 }])).toMatchObject({ ok: false, error: expect.stringContaining("difference is ₹10") });
  expect(checkVoucher([{ accountId: A, debit: 5, credit: 5 }, { accountId: B, debit: 0, credit: 0 }])).toMatchObject({ ok: false });
  expect(checkVoucher([{ accountId: "", debit: 5, credit: 0 }, { accountId: B, debit: 0, credit: 5 }])).toMatchObject({ ok: false, error: expect.stringContaining("choose a ledger") });
  expect(checkVoucher([{ accountId: A, debit: 50, credit: 0 }, { accountId: A, debit: 0, credit: 50 }])).toMatchObject({ ok: false, error: expect.stringContaining("same ledger") });
  expect(checkVoucher([{ accountId: A, debit: -5, credit: 0 }, { accountId: B, debit: 0, credit: -5 }])).toMatchObject({ ok: false });
});

it("a fee receipt clears the oldest dues first and says what is left over", () => {
  const dues = [
    { ledgerId: "t2", feeType: "tuition", description: "Term 2", dueOn: "2026-12-14", due: 45000, paid: 0 },
    { ledgerId: "e", feeType: "exam", description: "Exam fee", dueOn: "2027-03-09", due: 1500, paid: 0 },
    { ledgerId: "h", feeType: "hostel", description: "Hostel", dueOn: "2026-10-01", due: 20000, paid: 5000 },
    { ledgerId: "done", feeType: "mess", description: "Mess", dueOn: "2026-09-01", due: 3000, paid: 3000 },
  ];
  const r = allocate(dues, 30000);
  expect(r.allocations.map((a) => [a.ledgerId, a.apply, a.status])).toEqual([["h", 15000, "paid"], ["t2", 15000, "partial"]]);
  expect(r.left).toBe(0);
  expect(allocate(dues, 100000).left).toBe(100000 - 15000 - 45000 - 1500);
  expect(allocate(dues, 2000, ["e"]).allocations).toEqual([expect.objectContaining({ ledgerId: "e", apply: 1500, status: "paid" })]);
  expect(allocate(dues, 10).allocations[0]).toMatchObject({ ledgerId: "h", apply: 10, newPaid: 5010, status: "partial" });
  expect(incomeCode("tuition")).toBe("4010"); expect(incomeCode("exam")).toBe("4090");
});

import { netPay, parseExtras } from "./pay";
it("custom pay fields are validated, and net pay counts them", () => {
  expect(parseExtras([{ name: " Conveyance  allowance ", kind: "earning", amount: "2500.456" }, { name: "Loan recovery", kind: "deduction", amount: 1000 }])).toEqual({ ok: true, extras: [{ name: "Conveyance allowance", kind: "earning", amount: 2500.46 }, { name: "Loan recovery", kind: "deduction", amount: 1000 }] });
  expect(parseExtras([])).toEqual({ ok: true, extras: [] });
  expect(parseExtras([{ name: "HRA", kind: "earning", amount: 5 }])).toMatchObject({ ok: false, error: expect.stringContaining("standard field") });
  expect(parseExtras([{ name: "Bonus", kind: "earning", amount: 5 }, { name: "bonus", kind: "earning", amount: 6 }])).toMatchObject({ ok: false, error: expect.stringContaining("twice") });
  expect(parseExtras([{ name: "Bonus", kind: "earning", amount: 5 }, { name: "Bonus", kind: "deduction", amount: 6 }])).toMatchObject({ ok: true });
  expect(parseExtras([{ name: "", kind: "earning", amount: 5 }])).toMatchObject({ ok: false });
  expect(parseExtras([{ name: "X", kind: "earning", amount: -1 }])).toMatchObject({ ok: false });
  expect(parseExtras([{ name: "X", kind: "bonus", amount: 1 }])).toMatchObject({ ok: false });
  expect(parseExtras(Array.from({ length: 21 }, (_, i) => ({ name: `F${i}`, kind: "earning", amount: 1 })))).toMatchObject({ ok: false });
  expect(netPay(60000, 2, 30, 8000)).toBe(48000); // 60,000 less 2 days of pay (4,000) less 8,000
  expect(netPay(60000, 0, 31, 0)).toBe(60000);
});
