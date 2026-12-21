import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';
import { WorkflowError, act, createDefinition, pendingFor, startRequest } from '../src/platform/workflow';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const T = '00000000-0000-0000-0000-0000000000f1';
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const STAFF = '00000000-0000-0000-0000-0000000000c1';
const HOD = '00000000-0000-0000-0000-0000000000c2';
const PRINCIPAL = '00000000-0000-0000-0000-0000000000c3';
const SUSPENDED_HOD = '00000000-0000-0000-0000-0000000000c4';
const OUTSIDER = '00000000-0000-0000-0000-0000000000c5';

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
const inCollege = <R>(college: string, user: string, fn: (tx: Tx) => Promise<R>) =>
  withTenant(runner, { collegeId: college, userId: user }, fn);
const inA = <R>(user: string, fn: (tx: Tx) => Promise<R>) => inCollege(A, user, fn);

const leaveChain = [
  { name: 'Head of department', approverRoleCode: 'hod' },
  { name: 'Principal', approverRoleCode: 'principal_admin' },
] as const;

const start = (subjectId = 'leave-1') =>
  inA(STAFF, (tx) => startRequest(tx, A, { definitionCode: 'leave.request', subjectType: 'leave', subjectId, requestedBy: STAFF }));
const statusOf = async (id: string) =>
  (await inA(STAFF, async (tx) => (await tx.query<{ status: string; current_position: number }>(
    'select status, current_position from platform.workflow_requests where id=$1', [id])).rows[0]))!;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(migrations, f), 'utf8'));
  }
  await db.exec(`
    insert into platform.tenants(id,name) values ('${T}','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','${T}','col-a','A'),('${B}','${T}','col-b','B');
    insert into platform.roles(college_id,code,name) values
      ('${A}','faculty','Faculty'),('${A}','hod','HoD'),('${A}','principal_admin','Principal'),('${B}','hod','HoD B');
    insert into platform.users(id,email,full_name) values
      ('${STAFF}','s@x.in','S'),('${HOD}','h@x.in','H'),('${PRINCIPAL}','p@x.in','P'),
      ('${SUSPENDED_HOD}','sh@x.in','SH'),('${OUTSIDER}','o@x.in','O');
    insert into platform.memberships(college_id,user_id,role_id,status)
      select '${A}','${STAFF}',id,'active' from platform.roles where college_id='${A}' and code='faculty';
    insert into platform.memberships(college_id,user_id,role_id,status)
      select '${A}','${HOD}',id,'active' from platform.roles where college_id='${A}' and code='hod';
    insert into platform.memberships(college_id,user_id,role_id,status)
      select '${A}','${PRINCIPAL}',id,'active' from platform.roles where college_id='${A}' and code='principal_admin';
    insert into platform.memberships(college_id,user_id,role_id,status)
      select '${A}','${SUSPENDED_HOD}',id,'suspended' from platform.roles where college_id='${A}' and code='hod';
    insert into platform.memberships(college_id,user_id,role_id,status)
      select '${B}','${OUTSIDER}',id,'active' from platform.roles where college_id='${B}' and code='hod';
  `);
  await inA(PRINCIPAL, async (tx) => { await createDefinition(tx, A, 'leave.request', 'Staff leave', leaveChain); });
});

describe('definitions', () => {
  it('rejects an empty chain', async () => {
    await expect(inA(PRINCIPAL, (tx) => createDefinition(tx, A, 'empty.chain', 'x', []))).rejects.toMatchObject({ code: 'invalid' });
  });
  it('creates a new version without touching running requests', async () => {
    const id = await start('pinned');
    await inA(PRINCIPAL, (tx) => createDefinition(tx, A, 'leave.request', 'Staff leave', [{ name: 'Principal only', approverRoleCode: 'principal_admin' }]));
    // the running request still needs HoD first (version 1)
    await expect(inA(PRINCIPAL, (tx) => act(tx, A, { requestId: id, actorId: PRINCIPAL, action: 'approve' }))).rejects.toMatchObject({ code: 'forbidden' });
    expect(await inA(HOD, (tx) => act(tx, A, { requestId: id, actorId: HOD, action: 'approve' }))).toBe('pending');
    // a new request starts on the latest version: Principal only
    const fresh = await start('fresh');
    expect(await inA(PRINCIPAL, (tx) => act(tx, A, { requestId: fresh, actorId: PRINCIPAL, action: 'approve' }))).toBe('approved');
  });
});

describe('approval flow', () => {
  it('moves through every step, then approves and emits an event', async () => {
    await db.exec(`update platform.workflow_definitions set is_active=false where code='leave.request' and version=2`);
    const id = await start('full');
    expect(await inA(HOD, (tx) => act(tx, A, { requestId: id, actorId: HOD, action: 'approve' }))).toBe('pending');
    expect((await statusOf(id)).current_position).toBe(2);
    expect(await inA(PRINCIPAL, (tx) => act(tx, A, { requestId: id, actorId: PRINCIPAL, action: 'approve' }))).toBe('approved');
    const ev = await db.query<{ type: string; payload: { subjectId: string } }>(
      `select type, payload from platform.outbox where payload->>'requestId' = '${id}'`);
    expect(ev.rows[0]!.type).toBe('workflow.approved');
    expect(ev.rows[0]!.payload.subjectId).toBe('full');
  });
  it('a rejection needs a reason, closes the request and emits an event', async () => {
    const id = await start('rej');
    await expect(inA(HOD, (tx) => act(tx, A, { requestId: id, actorId: HOD, action: 'reject' }))).rejects.toMatchObject({ code: 'invalid' });
    expect(await inA(HOD, (tx) => act(tx, A, { requestId: id, actorId: HOD, action: 'reject', note: 'Exams that week' }))).toBe('rejected');
    expect((await statusOf(id)).status).toBe('rejected');
    await expect(inA(HOD, (tx) => act(tx, A, { requestId: id, actorId: HOD, action: 'approve' }))).rejects.toMatchObject({ code: 'closed' });
  });
});

describe('who may act', () => {
  it('blocks acting on your own request, even with the right role', async () => {
    const id = await inA(HOD, (tx) => startRequest(tx, A, { definitionCode: 'leave.request', subjectType: 'leave', subjectId: 'own', requestedBy: HOD }));
    await expect(inA(HOD, (tx) => act(tx, A, { requestId: id, actorId: HOD, action: 'approve' }))).rejects.toMatchObject({ code: 'forbidden' });
  });
  it('blocks a user without the step role, a suspended member and another college', async () => {
    const id = await start('who');
    await expect(inA(STAFF, (tx) => act(tx, A, { requestId: id, actorId: STAFF, action: 'approve' }))).rejects.toBeInstanceOf(WorkflowError);
    await expect(inA(SUSPENDED_HOD, (tx) => act(tx, A, { requestId: id, actorId: SUSPENDED_HOD, action: 'approve' }))).rejects.toMatchObject({ code: 'forbidden' });
    await expect(inCollege(B, OUTSIDER, (tx) => act(tx, B, { requestId: id, actorId: OUTSIDER, action: 'approve' }))).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('inbox and history', () => {
  it('pendingFor shows the right step to the right role', async () => {
    const id = await start('inbox');
    const hodList = await inA(HOD, (tx) => pendingFor(tx, HOD));
    expect(hodList.map((p) => p.id)).toContain(id);
    expect((await inA(PRINCIPAL, (tx) => pendingFor(tx, PRINCIPAL))).map((p) => p.id)).not.toContain(id);
    expect((await inA(STAFF, (tx) => pendingFor(tx, STAFF))).map((p) => p.id)).not.toContain(id);
  });
  it('action history cannot be altered', async () => {
    const id = await start('hist');
    await inA(HOD, (tx) => act(tx, A, { requestId: id, actorId: HOD, action: 'approve' }));
    await expect(db.exec(`update platform.workflow_actions set note='x'`)).rejects.toThrow(/append-only/);
    await expect(db.exec(`delete from platform.workflow_actions`)).rejects.toThrow(/append-only/);
  });
  it('writes an audit entry for each action', async () => {
    const n = await db.query<{ n: number }>(`select count(*)::int n from platform.audit_log where action like 'workflow.%'`);
    expect(n.rows[0]!.n).toBeGreaterThan(0);
  });
});

describe('tenant isolation', () => {
  it('another college cannot see requests', async () => {
    const rows = await inCollege(B, OUTSIDER, async (tx) => (await tx.query('select id from platform.workflow_requests')).rows);
    expect(rows).toHaveLength(0);
  });
});
