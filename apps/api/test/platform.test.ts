import { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { AuthError, bearerToken, verifyAccessToken } from '../src/platform/auth';
import { listUserColleges, requirePermission } from '../src/platform/rbac';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const COL_A = '00000000-0000-0000-0000-0000000000a1';
const COL_B = '00000000-0000-0000-0000-0000000000b1';
const TENANT = '00000000-0000-0000-0000-0000000000f1';
const ROLE_A = '00000000-0000-0000-0000-0000000000a2';
const ROLE_B = '00000000-0000-0000-0000-0000000000b2';
const U_OK = '00000000-0000-0000-0000-0000000000c1';
const U_SUSPENDED = '00000000-0000-0000-0000-0000000000c2';
const U_OTHER = '00000000-0000-0000-0000-0000000000c3';

let db: PGlite;

// Test runner: same contract as poolRunner, over PGlite, as the RLS-bound app role.
const runner: TxRunner = {
  async run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    await db.exec('begin; set local role erp_app;');
    try {
      const out = await fn({ query: async (sql, params) => ({ rows: (await db.query(sql, params)).rows as never }) });
      await db.exec('commit');
      return out;
    } catch (e) {
      await db.exec('rollback');
      throw e;
    }
  },
};

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(migrations, f), 'utf8'));
  }
  await db.exec(`
    insert into platform.tenants(id,name) values ('${TENANT}','T');
    insert into platform.colleges(id,tenant_id,code,name) values
      ('${COL_A}','${TENANT}','col-a','A'),('${COL_B}','${TENANT}','col-b','B');
    insert into platform.roles(id,college_id,code,name) values
      ('${ROLE_A}','${COL_A}','accountant','Accountant'),('${ROLE_B}','${COL_B}','accountant','Accountant');
    insert into platform.permissions(code,description) values ('fees.read','Read fees') on conflict do nothing;
    insert into platform.role_permissions(college_id,role_id,permission_code) values ('${COL_A}','${ROLE_A}','fees.read');
    insert into platform.users(id,email,full_name) values
      ('${U_OK}','ok@x.in','Ok'),('${U_SUSPENDED}','s@x.in','Sus'),('${U_OTHER}','o@x.in','Other');
    insert into platform.memberships(college_id,user_id,role_id,status) values
      ('${COL_A}','${U_OK}','${ROLE_A}','active'),
      ('${COL_A}','${U_SUSPENDED}','${ROLE_A}','suspended'),
      ('${COL_B}','${U_OTHER}','${ROLE_B}','active');
  `);
});

describe('withTenant', () => {
  it('sets college and user context for the transaction', async () => {
    const row = await withTenant(runner, { collegeId: COL_A, userId: U_OK }, async (tx) =>
      (await tx.query<{ c: string; u: string }>('select platform.current_college() c, platform.current_user_id() u')).rows[0]);
    expect(row).toEqual({ c: COL_A, u: U_OK });
  });

  it('rejects non-UUID context before touching the database', async () => {
    await expect(withTenant(runner, { collegeId: "x'; drop table y;--", userId: U_OK }, async () => 1)).rejects.toThrow(/UUID/);
  });

  it('does not leak context to the next transaction', async () => {
    await withTenant(runner, { collegeId: COL_A, userId: U_OK }, async () => 1);
    const c = await runner.run(async (tx) => (await tx.query<{ c: string | null }>('select platform.current_college() c')).rows[0]?.c);
    expect(c).toBeNull();
  });

  it('applies RLS: college A context cannot see college B roles', async () => {
    const codes = await withTenant(runner, { collegeId: COL_A, userId: U_OK }, async (tx) =>
      (await tx.query<{ id: string }>('select id from platform.roles')).rows.map((r) => r.id));
    expect(codes).toEqual([ROLE_A]);
  });
});

describe('requirePermission', () => {
  it('allows an active member whose role has the permission', async () => {
    await expect(requirePermission(runner, U_OK, COL_A, 'fees.read')).resolves.toBeUndefined();
  });
  it('denies a permission the role lacks', async () => {
    await expect(requirePermission(runner, U_OK, COL_A, 'fees.write')).rejects.toMatchObject({ status: 403 });
  });
  it('denies a suspended member', async () => {
    await expect(requirePermission(runner, U_SUSPENDED, COL_A, 'fees.read')).rejects.toMatchObject({ status: 403 });
  });
  it('denies a member of a different college', async () => {
    await expect(requirePermission(runner, U_OTHER, COL_A, 'fees.read')).rejects.toMatchObject({ status: 403 });
  });
});

describe('listUserColleges', () => {
  it('lists only active memberships', async () => {
    expect(await listUserColleges(runner, U_OK)).toEqual([{ collegeId: COL_A, collegeName: 'A', roleCode: 'accountant' }]);
    expect(await listUserColleges(runner, U_SUSPENDED)).toEqual([]);
  });
});

describe('verifyAccessToken', () => {
  const issuer = 'https://example.supabase.co/auth/v1';
  let sign: (claims: Record<string, unknown>, o?: { iss?: string; aud?: string; exp?: string }) => Promise<string>;
  let jwks: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256', use: 'sig' }] });
    sign = (claims, o = {}) =>
      new SignJWT(claims).setProtectedHeader({ alg: 'RS256' }).setSubject(U_OK)
        .setIssuer(o.iss ?? issuer).setAudience(o.aud ?? 'authenticated')
        .setIssuedAt().setExpirationTime(o.exp ?? '5m').sign(privateKey);
  });

  it('accepts a valid token and returns the user', async () => {
    const t = await sign({ email: 'ok@x.in' });
    expect(await verifyAccessToken(t, jwks, { issuer })).toEqual({ userId: U_OK, email: 'ok@x.in' });
  });
  it('rejects an expired token', async () => {
    const t = await sign({}, { exp: '-1m' });
    await expect(verifyAccessToken(t, jwks, { issuer })).rejects.toBeInstanceOf(AuthError);
  });
  it('rejects a wrong issuer and a wrong audience', async () => {
    await expect(verifyAccessToken(await sign({}, { iss: 'https://evil' }), jwks, { issuer })).rejects.toBeInstanceOf(AuthError);
    await expect(verifyAccessToken(await sign({}, { aud: 'anon' }), jwks, { issuer })).rejects.toBeInstanceOf(AuthError);
  });
  it('rejects a tampered token', async () => {
    const t = await sign({});
    const bad = t.slice(0, -4) + (t.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    await expect(verifyAccessToken(bad, jwks, { issuer })).rejects.toBeInstanceOf(AuthError);
  });
});

describe('bearerToken', () => {
  it('extracts the token and rejects missing or malformed headers', () => {
    expect(bearerToken('Bearer abc.def')).toBe('abc.def');
    expect(() => bearerToken(undefined)).toThrow(AuthError);
    expect(() => bearerToken('Basic abc')).toThrow(AuthError);
  });
});
