import type { Pool } from 'pg';
import type { Tx, TxRunner } from './tenant-tx';

/** Runs fn inside BEGIN/COMMIT on a pooled connection; rolls back on any error. */
export function poolRunner(pool: Pool): TxRunner {
  return {
    async run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await fn({
          query: async (sql, params) => ({ rows: (await client.query(sql, params)).rows }),
        });
        await client.query('commit');
        return result;
      } catch (err) {
        await client.query('rollback').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
