import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'migrations');
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
let db: PGlite;

// Runs fn as erp_app (RLS enforced) with tenant context, inside a transaction.
async function asTenant<T>(college: string | null, fn: (tx: PGlite) => Promise<T>): Promise<T> {
  await db.exec('begin; set local role erp_app;');
  try {
    if (college) await db.query(`select set_config('app.college_id', $1, true)`, [college]);
    return await fn(db);
  } finally {
    await db.exec('rollback');
  }
}

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
  }
  await db.exec(`
    insert into platform.tenants(id,name) values ('${A}','T');
    insert into platform.colleges(id,tenant_id,code,name) values
      ('${A}','${A}','col-a','College A'),('${B}','${A}','col-b','College B');
    insert into platform.roles(college_id,code,name) values
      ('${A}','admin','Admin A'),('${B}','admin','Admin B');
  `);
});

describe('tenant isolation (RLS)', () => {
  it('returns no rows when no college context is set', async () => {
    const r = await asTenant(null, (t) => t.query('select * from platform.roles'));
    expect(r.rows).toHaveLength(0);
  });

  it('shows only the active college rows', async () => {
    const r = await asTenant(A, (t) => t.query<{ name: string }>('select name from platform.roles'));
    expect(r.rows.map((x) => x.name)).toEqual(['Admin A']);
  });

  it('rejects inserting a row for another college', async () => {
    await expect(
      asTenant(A, (t) =>
        t.query(`insert into platform.roles(college_id,code,name) values ('${B}','x_role','Evil')`)),
    ).rejects.toThrow(/row-level security/);
  });

  it('cannot update another college rows (0 affected)', async () => {
    const r = await asTenant(A, (t) =>
      t.query(`update platform.roles set name='hacked' where college_id='${B}'`));
    expect(r.affectedRows).toBe(0);
  });

  it('rejects cross-tenant composite FK (role from B on membership of A)', async () => {
    await db.exec(`insert into platform.users(id,email,full_name) values ('${A}','u@x.in','U') on conflict do nothing`);
    const roleB = (await db.query<{ id: string }>(`select id from platform.roles where college_id='${B}'`)).rows[0].id;
    await expect(
      asTenant(A, (t) =>
        t.query(`insert into platform.memberships(college_id,user_id,role_id) values ('${A}','${A}','${roleB}')`)),
    ).rejects.toThrow(/foreign key|row-level security/);
  });
});

describe('audit log', () => {
  it('hash-chains entries per college and is append-only', async () => {
    await db.exec('begin; set local role erp_app;');
    await db.query(`select set_config('app.college_id', $1, true)`, [A]);
    await db.exec(`insert into platform.audit_log(college_id,action,entity) values ('${A}','create','role')`);
    await db.exec(`insert into platform.audit_log(college_id,action,entity) values ('${A}','update','role')`);
    const r = await db.query<{ prev_hash: Uint8Array | null; hash: Uint8Array }>(
      'select prev_hash, hash from platform.audit_log order by id');
    await db.exec('commit');
    expect(r.rows[0].prev_hash).toBeNull();
    expect(Buffer.from(r.rows[1].prev_hash!).equals(Buffer.from(r.rows[0].hash))).toBe(true);
  });

  it('denies update and delete even for the table owner', async () => {
    await expect(db.exec(`update platform.audit_log set action='x'`)).rejects.toThrow(/append-only/);
    await expect(db.exec(`delete from platform.audit_log`)).rejects.toThrow(/append-only/);
  });

  it('app role cannot read another college audit rows', async () => {
    const r = await asTenant(B, (t) => t.query('select * from platform.audit_log'));
    expect(r.rows).toHaveLength(0);
  });
});

describe('login lookup', () => {
  it('user_colleges returns only active memberships', async () => {
    const roleA = (await db.query<{ id: string }>(`select id from platform.roles where college_id='${A}'`)).rows[0].id;
    await db.exec(`insert into platform.memberships(college_id,user_id,role_id) values ('${A}','${A}','${roleA}')`);
    const r = await asTenant(null, (t) =>
      t.query<{ college_id: string; role_code: string }>('select * from platform.user_colleges($1)', [A]));
    expect(r.rows).toEqual([{ college_id: A, college_name: 'College A', role_code: 'admin' }]);
  });
});
