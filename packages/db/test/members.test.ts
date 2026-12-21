import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'migrations');
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const ACTOR = '00000000-0000-0000-0000-0000000000c1';
const NEW_USER = '00000000-0000-0000-0000-0000000000c2';
let db: PGlite;

const asApp = async <T>(college: string | null, fn: () => Promise<T>): Promise<T> => {
  await db.exec('begin; set local role erp_app;');
  try {
    if (college) await db.query(`select set_config('app.college_id',$1,true), set_config('app.user_id',$2,true)`, [college, ACTOR]);
    return await fn();
  } finally { await db.exec('rollback'); }
};

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));
  await db.exec(`
    insert into platform.tenants(id,name) values ('${A}','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','${A}','col-a','A'),('${B}','${A}','col-b','B');
    insert into platform.roles(college_id,code,name) values ('${A}','faculty','Faculty'),('${B}','faculty','Faculty B');
    insert into platform.users(id,email,full_name) values ('${ACTOR}','a@x.in','Actor');
  `);
});

describe('register_member', () => {
  it('adds the user and a membership in the current college only, and audits it', async () => {
    await asApp(A, async () => {
      await db.query(`select platform.register_member($1,'New@X.in','New Person','faculty')`, [NEW_USER]);
      const m = await db.query<{ email: string }>(
        `select u.email from platform.memberships m join platform.users u on u.id=m.user_id where m.user_id=$1`, [NEW_USER]);
      expect(m.rows).toEqual([{ email: 'new@x.in' }]);
      const a = await db.query(`select action from platform.audit_log where action='member.invite'`);
      expect(a.rows).toHaveLength(1);
    });
  });
  it('refuses without a college context', async () => {
    await asApp(null, async () => {
      await expect(db.query(`select platform.register_member($1,'n@x.in','N','faculty')`, [NEW_USER])).rejects.toThrow(/no college context/);
    });
  });
  it('refuses an unknown role', async () => {
    await asApp(A, async () => {
      await expect(db.query(`select platform.register_member($1,'n@x.in','N','nope')`, [NEW_USER])).rejects.toThrow(/unknown role/);
    });
  });
  it('refuses to add the same person to the same role twice', async () => {
    await db.exec(`select set_config('app.college_id','${A}',false)`);
    await db.query(`select platform.register_member($1,'d@x.in','D','faculty')`, [NEW_USER]);
    await expect(db.query(`select platform.register_member($1,'d@x.in','D','faculty')`, [NEW_USER])).rejects.toThrow(/duplicate|unique/);
    await db.exec(`reset app.college_id`);
  });
  it('the app role still cannot write the users table directly', async () => {
    await asApp(A, async () => {
      await expect(db.query(`insert into platform.users(id,email,full_name) values ('${B}','z@x.in','Z')`)).rejects.toThrow(/permission denied/);
    });
  });
});
