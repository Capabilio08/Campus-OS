import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { createAccount, createVoucher, deleteAccount, deleteVoucher, ensureBooks, listAccounts, listVouchers, syncBooks } from '../src/modules/expenses/accounts';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const HEAD = '00000000-0000-0000-0000-0000000000c1';
const OTHER = '00000000-0000-0000-0000-0000000000c9';
let db: PGlite; let A = ''; let B = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: HEAD }, fn);
const inB = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: B, userId: OTHER }, fn);
const ledger = async (code: string) => (await inA((tx) => listAccounts(tx))).find((a) => a.code === code)!;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(`begin; ${readFileSync(join(migrations, f), 'utf8')}; commit;`);
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other');
    select platform.bootstrap_college('T','col-a','College A','${HEAD}','a@x.in','Finance Head');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other');`);
  A = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-a'`)).rows[0]!.id;
  B = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-b'`)).rows[0]!.id;
  await inA((tx) => ensureBooks(tx, A));
  await inB((tx) => ensureBooks(tx, B));
});

describe('vouchers', () => {
  it('posts a balanced, numbered voucher and lets only hand-entered ones be deleted', async () => {
    const cash = await ledger('1010'); const bank = await ledger('1020');
    const body = { voucherType: 'contra', voucherDate: '2026-04-02', debitAccountId: cash.id, creditAccountId: bank.id, amount: 500, narration: 'Cash drawn' };
    expect(await inA((tx) => createVoucher(tx, A, HEAD, body))).toBe('CNT-26-0001');
    expect(await inA((tx) => createVoucher(tx, A, HEAD, body))).toBe('CNT-26-0002');
    expect((await ledger('1010')).balance).toBe(1000);
    expect((await ledger('1020')).balance).toBe(-1000);
    const [latest] = (await inA((tx) => listVouchers(tx))).rows;
    await inA((tx) => deleteVoucher(tx, latest!.id));
    expect((await ledger('1010')).balance).toBe(500);
    await expect(inA((tx) => createVoucher(tx, A, HEAD, { ...body, creditAccountId: cash.id }))).rejects.toThrow(/different/);
    await expect(inA((tx) => createVoucher(tx, A, HEAD, { ...body, amount: 0 }))).rejects.toThrow();
  });

  it('keeps one college out of another\'s ledgers', async () => {
    const mine = await ledger('1010');
    const theirs = (await inB((tx) => listAccounts(tx))).find((a) => a.code === '1020')!;
    await expect(inA((tx) => createVoucher(tx, A, HEAD, { voucherType: 'journal', voucherDate: '2026-04-02', debitAccountId: mine.id, creditAccountId: theirs.id, amount: 10, narration: 'Across colleges' }))).rejects.toThrow(/Ledger not found/);
    expect((await inB((tx) => listVouchers(tx))).total).toBe(0);
  });

  it('protects standard and used ledgers', async () => {
    await expect(inA(async (tx) => deleteAccount(tx, (await listAccounts(tx))[0]!.id))).rejects.toThrow(/standard/);
    const id = await inA((tx) => createAccount(tx, A, { code: '5100', name: 'Printing', groupType: 'expense' }));
    await inA((tx) => deleteAccount(tx, id));
    await expect(inA((tx) => createAccount(tx, A, { code: '1010', name: 'Copy', groupType: 'asset' }))).rejects.toThrow(/already exists/);
  });
});

describe('posting fees and expenses', () => {
  it('posts settled receipts once, then only what arrives later', async () => {
    // rows are inserted as the owner; student links are not what this test is about
    await db.exec(`set session_replication_role = replica;
      insert into fin.payments(college_id, student_id, amount, method, status, paid_at) values
        ('${A}', gen_random_uuid(), 1000, 'upi', 'settled', '2026-05-03'),
        ('${A}', gen_random_uuid(), 9999, 'upi', 'failed', '2026-05-04');
      set session_replication_role = origin;`);
    expect(await inA((tx) => syncBooks(tx, A, HEAD))).toBe(1);
    expect((await ledger('4090')).balance).toBe(-1000);
    expect(await inA((tx) => syncBooks(tx, A, HEAD))).toBe(0);
    await db.exec(`set session_replication_role = replica;
      insert into fin.payments(college_id, student_id, amount, method, status, paid_at) values ('${A}', gen_random_uuid(), 250, 'upi', 'settled', '2026-05-20');
      set session_replication_role = origin;`);
    expect(await inA((tx) => syncBooks(tx, A, HEAD))).toBe(1);
    expect((await ledger('4090')).balance).toBe(-1250);
    const posted = (await inA((tx) => listVouchers(tx, { month: '2026-05' }))).rows.find((v) => v.source === 'erp_fees')!;
    await expect(inA((tx) => deleteVoucher(tx, posted.id))).rejects.toThrow(/hand-entered/);
  });
});
