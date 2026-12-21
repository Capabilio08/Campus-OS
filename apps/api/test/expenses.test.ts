import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { attachFile, createExpense, expenseDetail, exportExpenses, fileVisible, listExpenses, moveExpense, summary } from '../src/modules/expenses/service';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const FINANCE = '00000000-0000-0000-0000-0000000000c1'; // principal admin from bootstrap
const STAFF = '44444444-4444-4444-8444-4444444444a1';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
const REQUESTER = new Set(['expenses.request']);
const BOSS = new Set(['expenses.request', 'expenses.read', 'expenses.approve', 'expenses.pay']);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const mem = new Map<string, Buffer>();
const store = { put: async (k: string, b: Buffer) => { mem.set(k, b); }, get: async (k: string) => mem.get(k)!, delete: async (k: string) => { mem.delete(k); } };
let db: PGlite; let A = ''; let B = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(user: string, fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: user }, fn);
const inB = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: B, userId: OTHER }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const raise = (over: object = {}) => inA(STAFF, (tx) => createExpense(tx, A, STAFF, { title: 'Projector for lab 4', category: 'equipment', estimatedAmount: 42000, vendor: 'Sri Sai Traders', ...over }));
const attach = (id: string, type: 'quotation' | 'bill' | 'payment_proof' = 'quotation', user = STAFF, perms: ReadonlySet<string> = REQUESTER) => inA(user, (tx) => attachFile(tx, store, A, user, perms, id, type, { name: `${type}.pdf`, data: PDF }));
const move = (user: string, perms: ReadonlySet<string>, id: string, body: object) => inA(user, (tx) => moveExpense(tx, A, user, perms, id, body));

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other'),('${STAFF}','staff@x.in','Lab Staff');
    select platform.bootstrap_college('T','col-a','College A','${FINANCE}','a@x.in','Finance Head');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await one<{ id: string }>(`select id from platform.colleges where code='col-a'`)).id;
  B = (await one<{ id: string }>(`select id from platform.colleges where code='col-b'`)).id;
});

let tvDraft = '00000000-0000-4000-8000-000000000001';
describe('an expense from request to payment', () => {
  let id = '';
  it('is numbered and starts as a draft', async () => {
    id = await raise();
    const d = await inA(STAFF, (tx) => expenseDetail(tx, id, STAFF, REQUESTER));
    expect(d.expenseNo).toBe(`EX${String(new Date().getFullYear()).slice(2)}-0001`); expect(d.status).toBe('draft'); expect(d.canEdit).toBe(true);
    await expect(raise({ estimatedAmount: -5 })).rejects.toThrow(); await expect(raise({ category: 'bribes' })).rejects.toThrow();
  });
  it('cannot be sent for approval without a quotation or bill', async () => {
    await expect(move(STAFF, REQUESTER, id, { action: 'submit' })).rejects.toThrow(/Attach a quotation/);
    await attach(id);
    await move(STAFF, REQUESTER, id, { action: 'submit' });
    expect((await inA(STAFF, (tx) => expenseDetail(tx, id, STAFF, REQUESTER))).status).toBe('submitted');
  });
  it('is not approved by its requester, or by someone without the permission', async () => {
    await expect(move(STAFF, REQUESTER, id, { action: 'approve' })).rejects.toThrow(/not allowed/);
    await expect(move(STAFF, BOSS, id, { action: 'approve' })).rejects.toThrow(/yourself/);
  });
  it('can be returned with a reason, then edited and resent', async () => {
    await expect(move(FINANCE, BOSS, id, { action: 'return' })).rejects.toThrow(/Say why/);
    await move(FINANCE, BOSS, id, { action: 'return', note: 'Need a second quotation' });
    await attach(id); await move(STAFF, REQUESTER, id, { action: 'submit' });
  });
  it('is approved at a figure Finance chooses, then paid', async () => {
    await move(FINANCE, BOSS, id, { action: 'approve', approvedAmount: 40000, note: 'Negotiated' });
    await expect(move(FINANCE, BOSS, id, { action: 'pay', method: 'upi' })).rejects.toThrow(/transaction or cheque number/);
    await expect(move(FINANCE, BOSS, id, { action: 'pay' })).rejects.toThrow(/how it was paid/);
    await move(FINANCE, BOSS, id, { action: 'pay', method: 'upi', reference: 'UPI123456', paidOn: '2026-12-10' });
    await attach(id, 'bill');
    const d = await inA(FINANCE, (tx) => expenseDetail(tx, id, FINANCE, BOSS));
    expect(d).toMatchObject({ status: 'paid', approved: 40000, paid: 40000, paymentRef: 'UPI123456', paidBy: 'Finance Head', quotations: 1, bills: 1 });
    expect(d.files.map((f) => f.type).sort()).toEqual(['bill', 'quotation']); // the replaced quotation stays on record, only the newest is current
    expect(d.events.map((e) => e.action)).toEqual(expect.arrayContaining(['created', 'submitted', 'returned', 'approved', 'paid', 'file_added']));
    await expect(move(FINANCE, BOSS, id, { action: 'pay', method: 'cash' })).rejects.toThrow(/cannot do that/);
    await expect(attach(id, 'payment_proof')).rejects.toThrow(/Only Finance/);
    await expect(attach(id, 'payment_proof', FINANCE, BOSS)).resolves.toMatchObject({ version: 1 });
    await expect(attach(tvDraft, 'bill')).rejects.toThrow(/not found/);
  });
});

describe('who sees what, and the reports', () => {
  let tvId = '';
  beforeAll(async () => {
    tvId = await raise({ title: 'Repaint block B', category: 'renovation', estimatedAmount: 150000, vendor: 'Colour Works' });
    await attach(tvId); await move(STAFF, REQUESTER, tvId, { action: 'submit' });
    await move(FINANCE, BOSS, tvId, { action: 'approve' });
    await inA(FINANCE, (tx) => createExpense(tx, A, FINANCE, { title: 'Water bill', category: 'utilities', estimatedAmount: 8000 })); // a draft, not counted
  });
  it('shows a requester only their own, and Finance everything', async () => {
    expect((await inA(STAFF, (tx) => listExpenses(tx, STAFF, REQUESTER))).total).toBe(2);
    expect((await inA(FINANCE, (tx) => listExpenses(tx, FINANCE, BOSS))).total).toBe(3);
    expect((await inA(FINANCE, (tx) => listExpenses(tx, FINANCE, REQUESTER))).total).toBe(1); // without the read permission only their own
    await expect(inA(FINANCE, (tx) => expenseDetail(tx, tvId, '00000000-0000-0000-0000-000000000bad', REQUESTER))).rejects.toThrow(/not found/);
  });
  it('filters by category, status, vendor text and date', async () => {
    const f = (x: object) => inA(FINANCE, (tx) => listExpenses(tx, FINANCE, BOSS, x)).then((r) => r.rows.map((e) => e.title));
    expect(await f({ category: 'renovation' })).toEqual(['Repaint block B']);
    expect(await f({ status: 'paid' })).toEqual(['Projector for lab 4']);
    expect(await f({ q: 'colour' })).toEqual(['Repaint block B']);
    expect(await f({ status: 'paid', from: '2026-12-11' })).toEqual([]);
    expect(await f({ status: 'paid', from: '2026-12-01', to: '2026-12-31' })).toEqual(['Projector for lab 4']);
  });
  it('adds up what is waiting, what is to pay and what was paid', async () => {
    const s = await inA(FINANCE, (tx) => summary(tx, FINANCE, BOSS));
    expect(s.paid).toEqual({ count: 1, amount: 40000 }); expect(s.toPay).toEqual({ count: 1, amount: 150000 }); expect(s.waitingForApproval.count).toBe(0);
    expect(s.byCategory).toEqual([{ category: 'renovation', count: 1, amount: 150000 }, { category: 'equipment', count: 1, amount: 40000 }]);
    expect(s.byMonth).toEqual([{ month: '2026-12', amount: 40000 }]); expect(s.byVendor[0]).toMatchObject({ vendor: 'Colour Works', amount: 150000 });
    expect(await inA(FINANCE, (tx) => exportExpenses(tx, FINANCE, BOSS, { category: 'equipment' }))).toHaveLength(1);
  });
  it('checks file downloads against who may see the expense, and keeps colleges apart', async () => {
    const doc = (await one<{ id: string }>(`select id from docs.documents where entity_type='expense' limit 1`)).id;
    expect(await inA(FINANCE, (tx) => fileVisible(tx, doc, FINANCE, BOSS))).toBe(true);
    expect(await inA(STAFF, (tx) => fileVisible(tx, doc, STAFF, new Set(['expenses.request'])))).toBe(true);
    expect(await inA(FINANCE, (tx) => fileVisible(tx, doc, FINANCE, REQUESTER))).toBe(false); // not their expense, no read permission
    expect((await inB((tx) => listExpenses(tx, OTHER, BOSS))).total).toBe(0);
    expect(await inB((tx) => fileVisible(tx, doc, OTHER, BOSS))).toBe(false);
  });
});
