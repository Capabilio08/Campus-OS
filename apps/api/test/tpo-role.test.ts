import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`select platform.bootstrap_college('T','col-a','College A','00000000-0000-0000-0000-0000000000c1','a@x.in','Principal');`);
});

describe('the placement team', () => {
  it('a Training and placement officer role exists in every college and manages placements, and nothing about fees, people or marks', async () => {
    const perms = (await db.query<{ p: string }>(`select rp.permission_code p from platform.role_permissions rp join platform.roles r on r.id = rp.role_id where r.code = 'tpo' order by 1`)).rows.map((x) => x.p);
    expect(perms).toEqual(['placements.manage', 'placements.read']);
  });
  it('is named the way the college would say it', async () => {
    expect((await db.query<{ name: string }>(`select name from platform.role_templates where code = 'tpo'`)).rows[0]!.name).toBe('Training and placement officer');
  });
});
