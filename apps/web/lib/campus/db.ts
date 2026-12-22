import "server-only";
import { Pool, type PoolClient } from "pg";

// One database: the ERP schemas (platform, sis, acad, fin, ...) live beside the app's public schema.
// Server-only and read-only by convention; every query is scoped by college_id = $1, so the caller must pass the
// college resolved from the signed-in member's own institution, never a request field.
const g = globalThis as unknown as { campusPool?: Pool };
function pool(): Pool {
  const url = process.env.FRESH_DATABASE_URL;
  if (!url) throw new Error("FRESH_DATABASE_URL is not set");
  return (g.campusPool ??= new Pool({ connectionString: url, max: 3, ssl: { rejectUnauthorized: false }, statement_timeout: 10_000 }));
}

export async function campusCollegeId(institutionId: string): Promise<string | null> {
  const r = await pool().query<{ id: string }>("select id from platform.colleges where institution_id = $1", [institutionId]);
  return r.rows[0]?.id ?? null;
}

export async function campusQuery<T = Record<string, unknown>>(sql: string, collegeId: string): Promise<T[]> {
  return (await pool().query(sql, [collegeId])).rows as T[];
}

/** Runs `fn` in one transaction (commit on success, rollback on any throw). */
export async function campusTx<T>(fn: (tx: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

export async function campusQueryParams<T = Record<string, unknown>>(sql: string, params: unknown[]): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}
