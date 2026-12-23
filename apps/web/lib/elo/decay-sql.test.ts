// The real migrations, run on an in-process PostgreSQL with the same rules table and foreign key production has.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const S = "11111111-1111-1111-1111-111111111111", C = "22222222-2222-2222-2222-222222222222";

describe("apply_elo_decay", () => {
  it("takes 2 once per day, writes the ledger, and stops at the floor", async () => {
    const db = new PGlite();
    await db.exec(`create role anon; create role authenticated;
      create table student_career_elo (student_id uuid, career_id uuid, rating int, updated_at timestamptz);
      create table elo_rules (source text primary key, correct_delta int not null, incorrect_delta int not null, min_rating int not null default 0);
      create table elo_events (student_id uuid, career_id uuid, source text references elo_rules(source), source_id uuid, previous_rating int, change int, new_rating int, reason text, unique (source, source_id), check (new_rating = previous_rating + change));
      insert into student_career_elo values ('${S}', '${C}', 403, now());`);
    await db.exec(readFileSync("supabase/migrations/228_elo_decay.sql", "utf8"));
    // without the rule the ledger refuses the entry, and the rating must not move
    await expect(db.query(`select apply_elo_decay('${S}','${C}',2,400,'2026-12-24')`)).rejects.toThrow(/foreign key/);
    await db.exec(readFileSync("supabase/migrations/229_elo_decay_rule.sql", "utf8"));
    const run = async (day: string) => (await db.query<{ c: number }>(`select apply_elo_decay('${S}','${C}',2,400,'${day}') c`)).rows[0].c;
    expect([await run("2026-12-25"), await run("2026-12-25"), await run("2026-12-26"), await run("2026-12-27")]).toEqual([-2, 0, -1, 0]);
    expect((await db.query<{ rating: number }>("select rating from student_career_elo")).rows[0].rating).toBe(400);
    expect((await db.query("select * from elo_events")).rows).toHaveLength(2);
  }, 60_000);
});
