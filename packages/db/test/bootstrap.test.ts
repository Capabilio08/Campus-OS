import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000d1';
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
  }
});

describe('bootstrap_college', () => {
  it('creates the college, role set and an administrator who holds every permission', async () => {
    const r = await db.query<{ id: string }>(
      `select platform.bootstrap_college('Demo Trust','demo','Demo College',$1,'admin@demo.in','Demo Admin') as id`, [ADMIN]);
    const college = r.rows[0]!.id;
    const roles = await db.query(`select code from platform.roles where college_id=$1`, [college]);
    const templates = await db.query<{ n: number }>('select count(*)::int n from platform.role_templates');
    expect(roles.rows).toHaveLength(templates.rows[0]!.n);
    const perms = await db.query<{ n: number }>(
      `select count(*)::int n from platform.memberships m
       join platform.role_permissions rp on rp.role_id=m.role_id where m.user_id=$1`, [ADMIN]);
    const all = await db.query<{ n: number }>(`select count(*)::int n from platform.permissions`);
    expect(perms.rows[0]!.n).toBe(all.rows[0]!.n);
    const audit = await db.query(`select action from platform.audit_log where college_id=$1`, [college]);
    expect(audit.rows).toEqual([{ action: 'bootstrap' }]);
  });

  it('rejects a duplicate college code', async () => {
    await expect(db.query(
      `select platform.bootstrap_college('T2','demo','Other',$1,'x@demo.in','X')`, [ADMIN])).rejects.toThrow(/duplicate|unique/);
  });

  it('is not executable by the app role', async () => {
    await db.exec('begin; set local role erp_app;');
    await expect(db.query(
      `select platform.bootstrap_college('T3','x3','X3','00000000-0000-0000-0000-0000000000d9','a@b.in','A')`)).rejects.toThrow(/permission denied/);
    await db.exec('rollback');
  });
});
