import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MemoryAdapter, enqueue, render, sweepAll, sweepCollege } from '../src/platform/notifications';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const T = '00000000-0000-0000-0000-0000000000f1';
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const U = '00000000-0000-0000-0000-0000000000c1';
const T0 = new Date('2026-01-01T10:00:00Z');
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

let db: PGlite;
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try {
      const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) });
      await db.exec('commit');
      return out;
    } catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: U }, fn);
const statusOf = async (id: string) =>
  (await inA(async (tx) => (await tx.query<{ status: string; attempts: number; scheduled_at: string }>(
    'select status, attempts, scheduled_at from platform.notifications where id=$1', [id])).rows[0]))!;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(migrations, f), 'utf8'));
  }
  await db.exec(`
    insert into platform.tenants(id,name) values ('${T}','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','${T}','col-a','A'),('${B}','${T}','col-b','B');
    insert into platform.users(id,email,full_name) values ('${U}','u@x.in','U');
    insert into platform.notification_templates(college_id,code,channel,subject,body) values
      ('${A}','fee.receipt','email','Receipt {{receipt_no}}','Hi {{name}}, we received Rs {{amount}}.'),
      ('${A}','fee.receipt','sms',null,'Paid Rs {{amount}}'),
      ('${B}','fee.receipt','sms',null,'B college: Rs {{amount}}');
  `);
});
beforeEach(async () => { await db.exec('delete from platform.notifications; delete from platform.notification_prefs;'); });

describe('render', () => {
  it('fills placeholders and fails loudly on a missing variable', () => {
    expect(render('Hi {{ name }}, Rs {{amount}}', { name: 'Asha', amount: 500 })).toBe('Hi Asha, Rs 500');
    expect(() => render('Hi {{name}}', {})).toThrow(/Missing template variable: name/);
  });
  it('leaves text without placeholders alone', () => {
    expect(render('plain', {})).toBe('plain');
  });
});

describe('enqueue', () => {
  it('renders the template and queues the message', async () => {
    const id = await inA((tx) => enqueue(tx, A, { channel: 'email', to: 'p@x.in', templateCode: 'fee.receipt', vars: { receipt_no: 'R1', name: 'Asha', amount: 500 } }));
    const row = await inA(async (tx) => (await tx.query<{ rendered_subject: string; rendered_body: string; status: string }>(
      'select rendered_subject, rendered_body, status from platform.notifications where id=$1', [id])).rows[0]);
    expect(row).toEqual({ rendered_subject: 'Receipt R1', rendered_body: 'Hi Asha, we received Rs 500.', status: 'queued' });
  });
  it('rejects an unknown template', async () => {
    await expect(inA((tx) => enqueue(tx, A, { channel: 'push', to: 't', templateCode: 'fee.receipt', vars: {} }))).rejects.toThrow(/No push template/);
  });
  it('respects an opt-out unless the message is mandatory', async () => {
    await db.exec(`insert into platform.notification_prefs(college_id,user_id,channel,enabled) values ('${A}','${U}','sms',false)`);
    const base = { channel: 'sms' as const, to: '9', templateCode: 'fee.receipt', vars: { amount: 1 }, userId: U };
    expect(await inA((tx) => enqueue(tx, A, base))).toBeNull();
    expect(await inA((tx) => enqueue(tx, A, { ...base, mandatory: true }))).not.toBeNull();
  });
  it('cannot use another college template', async () => {
    await expect(inA((tx) => enqueue(tx, A, { channel: 'sms', to: '9', templateCode: 'fee.receipt', vars: { amount: 1 } }))).resolves.toBeTruthy();
    const body = await inA(async (tx) => (await tx.query<{ rendered_body: string }>('select rendered_body from platform.notifications')).rows[0]!.rendered_body);
    expect(body).toBe('Paid Rs 1');
  });
});

describe('sweepCollege', () => {
  const queue = (when = T0) => inA((tx) => enqueue(tx, A, { channel: 'sms', to: '9', templateCode: 'fee.receipt', vars: { amount: 1 }, scheduledAt: when }));

  it('delivers due messages and marks them sent', async () => {
    const id = (await queue())!;
    const sms = new MemoryAdapter('sms');
    expect(await sweepCollege(runner, A, [sms], { now: T0 })).toEqual({ sent: 1, retried: 0, failed: 0 });
    expect(sms.sent).toEqual([{ to: '9', subject: null, body: 'Paid Rs 1' }]);
    expect((await statusOf(id)).status).toBe('sent');
  });
  it('does not send a message scheduled for later', async () => {
    const id = (await queue(min(30)))!;
    const sms = new MemoryAdapter('sms');
    await sweepCollege(runner, A, [sms], { now: T0 });
    expect(sms.sent).toHaveLength(0);
    expect((await statusOf(id)).status).toBe('queued');
  });
  it('retries with growing backoff, then marks failed after max attempts', async () => {
    const id = (await queue())!;
    const sms = new MemoryAdapter('sms', 99);
    await sweepCollege(runner, A, [sms], { now: T0, maxAttempts: 3 });
    let s = await statusOf(id);
    expect([s.status, s.attempts]).toEqual(['queued', 1]);
    expect(new Date(s.scheduled_at).getTime()).toBe(min(2).getTime()); // 2^1 minutes
    await sweepCollege(runner, A, [sms], { now: min(2), maxAttempts: 3 });
    s = await statusOf(id);
    expect(new Date(s.scheduled_at).getTime()).toBe(min(2 + 4).getTime()); // 2^2 minutes
    const last = await sweepCollege(runner, A, [sms], { now: min(6), maxAttempts: 3 });
    expect(last.failed).toBe(1);
    expect((await statusOf(id)).status).toBe('failed');
  });
  it('recovers after a transient failure', async () => {
    const id = (await queue())!;
    const sms = new MemoryAdapter('sms', 1);
    await sweepCollege(runner, A, [sms], { now: T0 });
    await sweepCollege(runner, A, [sms], { now: min(2) });
    expect((await statusOf(id)).status).toBe('sent');
  });
  it('fails when no adapter exists for the channel', async () => {
    const id = (await queue())!;
    const r = await sweepCollege(runner, A, [new MemoryAdapter('email')], { now: T0, maxAttempts: 1 });
    expect(r.failed).toBe(1);
    expect((await statusOf(id)).status).toBe('failed');
  });
  it('picks up a message stuck in "sending" after the stale window', async () => {
    const id = (await queue())!;
    await db.exec(`update platform.notifications set status='sending', locked_at='${T0.toISOString()}', attempts=1 where id='${id}'`);
    const sms = new MemoryAdapter('sms');
    await sweepCollege(runner, A, [sms], { now: min(5), staleMs: 10 * 60_000 });
    expect(sms.sent).toHaveLength(0); // still within the window
    await sweepCollege(runner, A, [sms], { now: min(11), staleMs: 10 * 60_000 });
    expect(sms.sent).toHaveLength(1);
  });
  it('sweepAll handles every college and keeps them separate', async () => {
    await queue();
    await db.exec(`insert into platform.notifications(college_id,channel,to_address,template_code,rendered_body,scheduled_at)
                   values ('${B}','sms','8','fee.receipt','B body','${T0.toISOString()}')`);
    const sms = new MemoryAdapter('sms');
    const r = await sweepAll(runner, [sms], { now: T0 });
    expect(r.sent).toBe(2);
    expect(sms.sent.map((m) => m.body).sort()).toEqual(['B body', 'Paid Rs 1']);
  });
});
