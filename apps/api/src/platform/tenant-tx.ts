// The only sanctioned way to touch tenant data: one transaction per request,
// with the college and user context set so row-level security applies.

export interface QueryResult<R> {
  rows: R[];
}

export interface Tx {
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<R>>;
}

/** A connection source. `pg.Pool` satisfies this via `poolRunner`. */
export interface TxRunner {
  run<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

export interface TenantContext {
  collegeId: string;
  userId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertUuid(value: string, label: string): void {
  if (!UUID.test(value)) throw new Error(`${label} must be a UUID`);
}

export async function withTenant<T>(
  runner: TxRunner,
  ctx: TenantContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  assertUuid(ctx.collegeId, 'collegeId');
  assertUuid(ctx.userId, 'userId');
  return runner.run(async (tx) => {
    await tx.query(`select set_config('app.college_id', $1, true), set_config('app.user_id', $2, true)`, [
      ctx.collegeId,
      ctx.userId,
    ]);
    return fn(tx);
  });
}
