import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'migrations');
let db: PGlite;
let a: string;
let b: string;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    // a migration runs in one transaction on the server
    await db.exec(`begin; ${readFileSync(join(dir, f), 'utf8')}; commit;`);
  }
  const college = async (code: string, n: number) => (await db.query<{ id: string }>(
    `select platform.bootstrap_college($1,$2,$1,$3,$4,'Admin') as id`,
    [`College ${code}`, code, `00000000-0000-0000-0000-00000000000${n}`, `${code}@x.in`])).rows[0]!.id;
  a = await college('aaa', 1);
  b = await college('bbb', 2);
});

const as = async (college: string, sql: string) => {
  await db.exec(`begin; set local role erp_app; select set_config('app.college_id', '${college}', true);`);
  try {
    const result = await db.query(sql);
    await db.exec('commit');
    return result.rows;
  } catch (error) {
    await db.exec('rollback');
    throw error;
  }
};

describe('campus OS modules', () => {
  it('leaves no college table without forced row security', async () => {
    const open = await db.query(
      `select n.nspname || '.' || c.relname t from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where c.relkind='r' and n.nspname in ('campus_ops','fin','library','transport','platform')
          and exists (select 1 from pg_attribute x where x.attrelid=c.oid and x.attname='college_id')
          and not (c.relrowsecurity and c.relforcerowsecurity)`);
    expect(open.rows).toEqual([]);
  });

  it('shows each college only its own rows', async () => {
    await as(a, `insert into campus_ops.clubs(college_id, name) values ('${a}', 'Robotics')`);
    expect(await as(a, 'select name from campus_ops.clubs')).toHaveLength(1);
    expect(await as(b, 'select name from campus_ops.clubs')).toHaveLength(0);
    await expect(as(b, `insert into campus_ops.clubs(college_id, name) values ('${a}', 'Intruder')`)).rejects.toThrow(/row-level security/);
  });

  it('refuses a link to another college\'s record', async () => {
    const [club] = await as(a, 'select id from campus_ops.clubs') as { id: string }[];
    await expect(as(b, `insert into campus_ops.campus_events(college_id, club_id, title) values ('${b}', '${club!.id}', 'Borrowed')`))
      .rejects.toThrow(/foreign key/);
  });
});
