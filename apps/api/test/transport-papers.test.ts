import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { notices } from '../src/modules/ops/department';
import { addPaper, addRoute, dueSoon, renewPaper, routeDetail, transportDashboard, transportPeople } from '../src/modules/ops/transport';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
const MANAGER = new Set(['transport.manage']);
const D = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

let db: PGlite; let A = ''; let r1 = ''; let r2 = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: ADMIN }, fn);
const renewals = (perms: ReadonlySet<string>) => inA((tx) => notices(tx, ADMIN, perms)).then((n) => n.filter((x) => x.key === 'transport-renewals'));

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Principal');`);
  A = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-a'`)).rows[0]!.id;
  r1 = await inA((tx) => addRoute(tx, A, { name: 'Route 1', capacity: 50, insuranceExpiry: D(20), fitnessExpiry: D(90) }));
  r2 = await inA((tx) => addRoute(tx, A, { name: 'Route 2', capacity: 40, insuranceExpiry: D(200), fitnessExpiry: D(200) }));
});

describe('papers of a vehicle', () => {
  it('lists insurance and fitness with the days left, nearest first', async () => {
    const d = await inA((tx) => routeDetail(tx, r1));
    expect(d.papers.map((p) => [p.name, p.days])).toEqual([['Insurance', 20], ['Fitness certificate', 90]]);
  });
  it('takes any other paper with its own expiry date', async () => {
    await inA((tx) => addPaper(tx, A, r1, { name: 'Pollution certificate', expiresOn: D(10), reference: 'PUC-77' }));
    const d = await inA((tx) => routeDetail(tx, r1));
    expect(d.papers.map((p) => p.name)).toEqual(['Pollution certificate', 'Insurance', 'Fitness certificate']);
    expect(d.papers[0]).toMatchObject({ reference: 'PUC-77', builtin: null });
  });
  it('refuses a repeated name, and the built-in names, and an unknown vehicle', async () => {
    await expect(inA((tx) => addPaper(tx, A, r1, { name: 'pollution CERTIFICATE', expiresOn: D(50) }))).rejects.toThrow(/already/i);
    await expect(inA((tx) => addPaper(tx, A, r1, { name: 'Insurance', expiresOn: D(50) }))).rejects.toThrow(/already/i);
    await expect(inA((tx) => addPaper(tx, A, '00000000-0000-4000-8000-000000000999', { name: 'Permit', expiresOn: D(50) }))).rejects.toThrow(/not found/i);
  });
});

describe('renewals due within a month', () => {
  it('finds every paper due soon across vehicles, including ones already expired', async () => {
    await inA((tx) => addPaper(tx, A, r2, { name: 'Permit', expiresOn: D(-3) }));
    const due = await inA((tx) => dueSoon(tx, 30));
    expect(due.map((x) => [x.route, x.name, x.days])).toEqual([['Route 2', 'Permit', -3], ['Route 1', 'Pollution certificate', 10], ['Route 1', 'Insurance', 20]]);
  });
  it('puts one notice in the bell of anyone who manages transport, and nobody else', async () => {
    const [n] = await renewals(MANAGER);
    expect(n).toMatchObject({ tone: 'warn', href: '/app/transport#renew' });
    expect(n!.title).toMatch(/3 papers/);
    expect(n!.detail).toMatch(/Route 2.*Permit/);
    expect(await renewals(new Set(['attendance.manage', 'transport.read']))).toEqual([]);
  });
  it('the dashboard counts the same papers', async () => {
    expect((await inA((tx) => transportDashboard(tx))).alerts.map((a) => a.what)).toEqual(expect.arrayContaining(['Permit', 'Pollution certificate', 'Insurance']));
  });
});

describe('renewing', () => {
  it('needs a new date later than the current one', async () => {
    await expect(inA((tx) => renewPaper(tx, A, ADMIN, r1, { paper: 'insurance', expiresOn: D(20) }))).rejects.toThrow(/later/i);
    await expect(inA((tx) => renewPaper(tx, A, ADMIN, r1, { paper: 'insurance', expiresOn: D(5) }))).rejects.toThrow(/later/i);
  });
  it('updates the deadline and the notice clears itself', async () => {
    await inA((tx) => renewPaper(tx, A, ADMIN, r1, { paper: 'insurance', expiresOn: D(365), reference: 'POL-2027' }));
    expect((await inA((tx) => routeDetail(tx, r1))).papers.find((p) => p.name === 'Insurance')).toMatchObject({ days: 365, reference: 'POL-2027' });
    expect((await inA((tx) => dueSoon(tx, 30))).map((x) => x.name)).toEqual(['Permit', 'Pollution certificate']);
    const p = (await inA((tx) => routeDetail(tx, r2))).papers.find((x) => x.name === 'Permit')!;
    await inA((tx) => renewPaper(tx, A, ADMIN, r2, { paper: p.id!, expiresOn: D(300) }));
    const pollution = await pollutionId();
    await inA((tx) => renewPaper(tx, A, ADMIN, r1, { paper: pollution, expiresOn: D(400) }));
    expect(await renewals(MANAGER)).toEqual([]);
  });
  it('keeps a record of who renewed what, from which date to which', async () => {
    const row = (await db.query<{ data: { paper: string; from: string; to: string } }>(`select data from platform.audit_log where action = 'transport.paper_renewed' and data->>'paper' = 'Insurance'`)).rows[0]!;
    expect(row.data).toMatchObject({ paper: 'Insurance', to: D(365) });
  });
  it('rejects an unknown paper', async () => {
    await expect(inA((tx) => renewPaper(tx, A, ADMIN, r1, { paper: '00000000-0000-4000-8000-000000000999', expiresOn: D(500) }))).rejects.toThrow(/not found/i);
  });
});

async function pollutionId(): Promise<string> { return (await inA((tx) => routeDetail(tx, r1))).papers.find((p) => p.name === 'Pollution certificate')!.id!; }

describe('choosing a driver', () => {
  beforeAll(async () => {
    await inA(async (tx) => {
      await tx.query(`select platform.register_person('Ramesh Kumar', '+91 98765 43210', null, 'office_staff', 'non_teaching', 'Driver', null, null, null)`);
      await tx.query(`select platform.register_person('Ramesh Babu', '+91 98765 00000', null, 'office_staff', 'non_teaching', 'Cleaner', null, null, null)`);
      await tx.query(`select platform.register_person('Suresh Rao', null, null, 'office_staff', 'non_teaching', 'Driver', null, null, null)`);
    });
    await db.exec(`update hr.staff set status = 'resigned' where user_id = (select id from platform.users where full_name = 'Ramesh Babu')`);
  });
  it('finds current staff by part of a name and brings their mobile number', async () => {
    const r = await inA((tx) => transportPeople(tx, pii, 'rames'));
    expect(r).toHaveLength(1); // Ramesh Babu has left
    expect(r[0]).toMatchObject({ full_name: 'Ramesh Kumar', designation: 'Driver', phone: '+91 98765 43210' });
  });
  it('returns people without a phone too, ranks drivers first, and needs two letters', async () => {
    await db.exec(`update hr.staff set status = 'active' where status = 'resigned'`);
    expect((await inA((tx) => transportPeople(tx, pii, 'r'))).length).toBe(0);
    expect((await inA((tx) => transportPeople(tx, pii, 'ram'))).map((p) => p.designation)).toEqual(['Driver', 'Cleaner']);
    expect((await inA((tx) => transportPeople(tx, pii, 'suresh')))[0]!.phone).toBeNull();
  });
});

describe('who does this', () => {
  it('a transport in-charge role exists and manages transport', async () => {
    const perms = (await db.query<{ p: string }>(`select rp.permission_code p from platform.role_permissions rp join platform.roles r on r.id = rp.role_id where r.college_id = '${A}' and r.code = 'transport_incharge' order by 1`)).rows.map((x) => x.p);
    expect(perms).toEqual(expect.arrayContaining(['transport.manage', 'transport.read']));
  });
});
