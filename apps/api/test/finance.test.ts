import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { budgetCheck, deleteBudget, getSettings, listBudgets, saveBudget, saveSettings } from '../src/modules/expenses/budgets';
import { createRun, figures, listRuns, listStructures, mySlips, moveRun, runDetail, saveStructure, slipDetail, updateSlips } from '../src/modules/expenses/payroll';
import { attachFile, createExpense, expenseDetail, listExpenses, moveExpense, summary } from '../src/modules/expenses/service';
import { createVendor, listVendors, setVendorActive, updateVendor, vendorOptions } from '../src/modules/expenses/vendors';
import { periodFor } from '../src/modules/reports/templates';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const PRINCIPAL = '00000000-0000-0000-0000-0000000000c1'; // bootstrap administrator
const ACCOUNTANT = '55555555-5555-4555-8555-5555555555a1';
const STAFF = '55555555-5555-4555-8555-5555555555a2'; // a lecturer
const OTHER = '00000000-0000-0000-0000-0000000000c9';
const P = new Set(['expenses.request', 'expenses.read', 'expenses.approve', 'expenses.pay', 'expenses.final', 'payroll.manage']);
const ACC = new Set(['expenses.request', 'expenses.read', 'expenses.approve', 'expenses.pay', 'payroll.manage']);
const REQ = new Set(['expenses.request']);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const mem = new Map<string, Buffer>();
const store = { put: async (k: string, b: Buffer) => { mem.set(k, b); }, get: async (k: string) => mem.get(k)! };
let db: PGlite; let A = ''; let B = ''; let dept = ''; let staffId = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const as = <R>(user: string, fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: user }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const period = periodFor(new Date());
const raise = async (over: object = {}) => {
  const id = await as(STAFF, (tx) => createExpense(tx, A, STAFF, { title: 'Lab equipment', category: 'equipment', estimatedAmount: 20000, departmentId: dept, ...over }));
  await as(STAFF, (tx) => attachFile(tx, store as never, A, STAFF, REQ, id, 'quotation', { name: 'q.pdf', data: PDF }));
  await as(STAFF, (tx) => moveExpense(tx, A, STAFF, REQ, id, { action: 'submit' }));
  return id;
};
const move = (user: string, perms: ReadonlySet<string>, id: string, body: object) => as(user, (tx) => moveExpense(tx, A, user, perms, id, body));

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other'),('${ACCOUNTANT}','acc@x.in','Accounts Officer'),('${STAFF}','lec@x.in','Dr Lecturer');
    select platform.bootstrap_college('T','col-a','College A','${PRINCIPAL}','a@x.in','Principal');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
  await db.exec(`insert into acad.departments(college_id,code,name) values ('${A}','CSE','Computer Science')`);
  dept = (await one<{ id: string }>(`select id from acad.departments where code='CSE'`)).id;
  await db.exec(`insert into hr.staff(college_id,user_id,employee_no,kind,department_id,designation,joined_on) values ('${A}','${STAFF}','T0001','teaching','${dept}','Assistant Professor','2020-06-01')`);
  staffId = (await one<{ id: string }>(`select id from hr.staff where employee_no='T0001'`)).id;
});

describe('vendors', () => {
  it('keeps a directory, rejects duplicates and bad GSTINs, and keeps past expenses in step with renames', async () => {
    const id = await as(ACCOUNTANT, (tx) => createVendor(tx, A, { name: 'Sri Sai Traders', gstin: '37abcde1234f1z5', phone: '98480 12345' }));
    await expect(as(ACCOUNTANT, (tx) => createVendor(tx, A, { name: 'sri sai traders' }))).rejects.toThrow(/already exists/);
    await expect(as(ACCOUNTANT, (tx) => createVendor(tx, A, { name: 'Bad GST Co', gstin: '12345' }))).rejects.toThrow(/GSTIN/);
    expect((await as(ACCOUNTANT, (tx) => listVendors(tx)))[0]).toMatchObject({ name: 'Sri Sai Traders', gstin: '37ABCDE1234F1Z5', expenses: 0, spent: 0 });
    const e = await as(STAFF, (tx) => createExpense(tx, A, STAFF, { title: 'Chairs', category: 'supplies', estimatedAmount: 9000, vendorId: id }));
    expect((await as(STAFF, (tx) => expenseDetail(tx, e, STAFF, REQ))).vendor).toBe('Sri Sai Traders');
    await as(ACCOUNTANT, (tx) => updateVendor(tx, id, { name: 'Sai Traders Pvt Ltd' }));
    expect((await as(STAFF, (tx) => expenseDetail(tx, e, STAFF, REQ))).vendor).toBe('Sai Traders Pvt Ltd');
    await as(ACCOUNTANT, (tx) => setVendorActive(tx, id, false));
    expect(await as(STAFF, (tx) => vendorOptions(tx))).toEqual([]); // inactive vendors are not offered for new expenses
    await expect(as(STAFF, (tx) => createExpense(tx, A, STAFF, { title: 'Ghost vendor', category: 'other', estimatedAmount: 5, vendorId: '00000000-0000-4000-8000-000000000009' }))).rejects.toThrow(/not in the directory/);
  });
});

describe('budgets and the second approval', () => {
  it('compares spending with a department budget', async () => {
    await as(PRINCIPAL, (tx) => saveBudget(tx, A, PRINCIPAL, { period, departmentId: dept, amount: 50000 }));
    await as(PRINCIPAL, (tx) => saveBudget(tx, A, PRINCIPAL, { period, departmentId: dept, amount: 60000, note: 'Raised' })); // same scope: updates
    await as(PRINCIPAL, (tx) => saveBudget(tx, A, PRINCIPAL, { period, category: 'equipment', amount: 500000 }));
    const rows = await as(PRINCIPAL, (tx) => listBudgets(tx, period));
    expect(rows).toHaveLength(2); expect(rows.find((r) => r.department)).toMatchObject({ amount: 60000, note: 'Raised' });
  });
  it('lets Finance approve an ordinary expense on its own', async () => {
    const id = await raise({ estimatedAmount: 20000 });
    await move(ACCOUNTANT, ACC, id, { action: 'approve' });
    expect((await as(ACCOUNTANT, (tx) => expenseDetail(tx, id, ACCOUNTANT, ACC))).status).toBe('approved');
  });
  it('sends an expense above the limit to the Principal for a second approval', async () => {
    await as(PRINCIPAL, (tx) => saveSettings(tx, A, PRINCIPAL, { seniorAbove: '25000', seniorWhenOverBudget: false }));
    expect(await as(PRINCIPAL, (tx) => getSettings(tx))).toEqual({ seniorAbove: 25000, seniorWhenOverBudget: false });
    const id = await raise({ title: 'Server rack', estimatedAmount: 30000 });
    await move(ACCOUNTANT, ACC, id, { action: 'approve' });
    let d = await as(ACCOUNTANT, (tx) => expenseDetail(tx, id, ACCOUNTANT, ACC));
    expect(d).toMatchObject({ status: 'finance_approved', firstApprover: 'Accounts Officer', seniorNeeded: 'limit' });
    await expect(move(ACCOUNTANT, ACC, id, { action: 'approve' })).rejects.toThrow(/waiting for the Principal/);
    await expect(move(ACCOUNTANT, ACC, id, { action: 'pay', method: 'cash' })).rejects.toThrow(/cannot do that/);
    await move(PRINCIPAL, P, id, { action: 'approve', note: 'Go ahead' });
    d = await as(PRINCIPAL, (tx) => expenseDetail(tx, id, PRINCIPAL, P));
    expect(d.status).toBe('approved');
    expect((await as(PRINCIPAL, (tx) => summary(tx, PRINCIPAL, P))).waitingForApproval.count).toBe(0);
  });
  it('also asks for the Principal when an approval would push a department over budget', async () => {
    await as(PRINCIPAL, (tx) => saveSettings(tx, A, PRINCIPAL, { seniorAbove: '', seniorWhenOverBudget: true }));
    const id = await raise({ title: 'Big purchase', estimatedAmount: 24000 }); // 20000 + 30000 already committed in this department plus this, against 60000
    expect(await as(ACCOUNTANT, (tx) => budgetCheck(tx, { id, departmentId: dept, category: 'equipment', amount: 24000 }))).toMatchObject({ budget: 60000, over: true, scope: 'Computer Science, all categories' });
    await move(ACCOUNTANT, ACC, id, { action: 'approve' });
    expect((await as(ACCOUNTANT, (tx) => expenseDetail(tx, id, ACCOUNTANT, ACC)))).toMatchObject({ status: 'finance_approved', seniorNeeded: 'budget' });
    await move(PRINCIPAL, P, id, { action: 'return', note: 'Defer to next term' });
  });
  it('removes a budget', async () => {
    const [first] = await as(PRINCIPAL, (tx) => listBudgets(tx, period));
    await as(PRINCIPAL, (tx) => deleteBudget(tx, first!.id));
    expect(await as(PRINCIPAL, (tx) => listBudgets(tx, period))).toHaveLength(1);
    await expect(as(PRINCIPAL, (tx) => deleteBudget(tx, first!.id))).rejects.toThrow(/not found/);
  });
});

describe('payroll', () => {
  const month = '2026-11';
  let run = '';
  it('stores salary structures and finds staff who have none', async () => {
    expect((await as(ACCOUNTANT, (tx) => listStructures(tx))).rows[0]).toMatchObject({ name: 'Dr Lecturer', isSet: false });
    await expect(as(ACCOUNTANT, (tx) => createRun(tx, A, ACCOUNTANT, { month }))).rejects.toThrow(/Set salary structures/);
    await as(ACCOUNTANT, (tx) => saveStructure(tx, A, ACCOUNTANT, staffId, { basic: 60000, hra: 12000, otherAllowance: 3000, pf: 7200, professionalTax: 200, tds: 2500 }));
    expect((await as(ACCOUNTANT, (tx) => listStructures(tx))).rows[0]).toMatchObject({ isSet: true, basic: 60000, pf: 7200 });
    await expect(as(ACCOUNTANT, (tx) => saveStructure(tx, A, ACCOUNTANT, staffId, { basic: -1 }))).rejects.toThrow();
  });
  it('takes loss-of-pay days from staff attendance and works out net pay', async () => {
    await db.exec(`insert into hr.staff_attendance(college_id,staff_id,day,status) values ('${A}','${staffId}','2026-11-03','absent'),('${A}','${staffId}','2026-11-04','half_day'),('${A}','${staffId}','2026-11-05','present'),('${A}','${staffId}','2026-10-30','absent')`);
    run = await as(ACCOUNTANT, (tx) => createRun(tx, A, ACCOUNTANT, { month }));
    await expect(as(ACCOUNTANT, (tx) => createRun(tx, A, ACCOUNTANT, { month }))).rejects.toThrow(/already exists/);
    const d = await as(ACCOUNTANT, (tx) => runDetail(tx, run, ACC));
    expect(d.slips[0]).toMatchObject({ gross: 75000, lopDays: 1.5, lopAmount: 3750, deductions: 9900, net: 61350 }); // 75000/30*1.5 = 3750
    expect(d.totals.net).toBe(61350);
  });
  it('can be corrected while a draft, then goes through approval and payment', async () => {
    await as(ACCOUNTANT, (tx) => updateSlips(tx, A, ACCOUNTANT, run, { entries: [{ staffId, lopDays: 0, otherDeduction: 500, note: 'Advance recovered' }] }));
    expect((await as(ACCOUNTANT, (tx) => runDetail(tx, run, ACC))).slips[0]).toMatchObject({ lopAmount: 0, net: 64600, note: 'Advance recovered' });
    const mv = (u: string, p: ReadonlySet<string>, body: object) => as(u, (tx) => moveRun(tx, A, u, p, run, body));
    await mv(ACCOUNTANT, ACC, { action: 'send' });
    await expect(as(ACCOUNTANT, (tx) => updateSlips(tx, A, ACCOUNTANT, run, { entries: [] }))).rejects.toThrow(/Only a draft/);
    await expect(mv(ACCOUNTANT, ACC, { action: 'approve' })).rejects.toThrow(/not allowed/);
    const both = new Set([...ACC, 'expenses.final']);
    await expect(mv(ACCOUNTANT, both, { action: 'approve' })).rejects.toThrow(/prepared yourself/);
    await mv(PRINCIPAL, P, { action: 'approve' });
    await expect(mv(ACCOUNTANT, ACC, { action: 'pay', method: 'bank_transfer' })).rejects.toThrow(/transaction or batch/);
    await mv(ACCOUNTANT, ACC, { action: 'pay', method: 'bank_transfer', reference: 'NEFT-BATCH-1', paidOn: '2026-12-01' });
    const d = await as(ACCOUNTANT, (tx) => runDetail(tx, run, ACC));
    expect(d).toMatchObject({ status: 'paid', approvedBy: 'Principal', paidBy: 'Accounts Officer', paymentRef: 'NEFT-BATCH-1' });
    expect(d.events.map((e) => e.action)).toEqual(expect.arrayContaining(['created', 'edited', 'sent_for_review', 'approved', 'paid']));
  });
  it('books the paid salaries into the expense reports by department', async () => {
    const list = await as(PRINCIPAL, (tx) => listExpenses(tx, PRINCIPAL, P, { category: 'salary' }));
    expect(list.rows).toHaveLength(1);
    expect(list.rows[0]).toMatchObject({ title: 'Salaries for November 2026 · Computer Science', department: 'Computer Science', status: 'paid', paid: 64600, paidOn: '2026-12-01' });
    expect((await as(PRINCIPAL, (tx) => listRuns(tx, P)))[0]).toMatchObject({ month, status: 'paid', staff: 1, gross: 75000, net: 64600 });
  });
  it('shows each person only their own payslip, and only once paid', async () => {
    const mine = await as(STAFF, (tx) => mySlips(tx, STAFF)); expect(mine).toEqual([{ runId: run, month, staffId, net: 64600, paidOn: '2026-12-01' }]);
    expect((await as(STAFF, (tx) => slipDetail(tx, run, staffId, STAFF, REQ))).slip.net).toBe(64600);
    await expect(as(OTHER, (tx) => slipDetail(tx, run, staffId, OTHER, REQ))).rejects.toThrow();
    expect((await as(ACCOUNTANT, (tx) => slipDetail(tx, run, staffId, ACCOUNTANT, ACC))).slip.name).toBe('Dr Lecturer');
    await expect(as(STAFF, (tx) => runDetail(tx, run, REQ))).rejects.toThrow(/cannot see payroll/);
    expect(await withTenant(runner, { collegeId: B, userId: OTHER }, (tx) => listVendors(tx))).toEqual([]);
  });
  it('does the slip arithmetic the same way everywhere', () => {
    const raw = { id: 'x', staff_id: 's', employee_no: 'E', name: 'N', designation: 'D', department: null, basic: 30000, hra: 0, other_allowance: 0, pf: 0, esi: 0, professional_tax: 0, tds: 0, other_deduction: 0, lop_days: 2, note: null };
    expect(figures(raw, '2026-02').lopAmount).toBe(2142.86); // 28 days in February 2026
    expect(figures(raw, '2026-03').lopAmount).toBe(1935.48); // 31 days in March
  });
});
