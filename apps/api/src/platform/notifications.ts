import { withTenant, type Tx, type TxRunner } from './tenant-tx';

export type Channel = 'sms' | 'email' | 'whatsapp' | 'push';

export interface OutgoingMessage {
  to: string;
  subject: string | null;
  body: string;
}

/** One adapter per channel (SES, MSG91, WhatsApp Cloud API, FCM). Throw to signal failure. */
export interface ChannelAdapter {
  readonly channel: Channel;
  send(message: OutgoingMessage): Promise<void>;
}

export const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';

const VAR = /\{\{\s*([a-z_][a-z0-9_.]*)\s*\}\}/gi;

/** Fills {{name}} placeholders. A missing variable is an error, never a blank. */
export function render(template: string, vars: Record<string, string | number>): string {
  return template.replace(VAR, (_m, key: string) => {
    if (!(key in vars)) throw new Error(`Missing template variable: ${key}`);
    return String(vars[key]);
  });
}

export interface EnqueueInput {
  channel: Channel;
  to: string;
  templateCode: string;
  vars: Record<string, string | number>;
  userId?: string;
  /** OTPs and security notices ignore the user's opt-out. */
  mandatory?: boolean;
  scheduledAt?: Date;
}

/** Queues a message inside a tenant transaction. Returns the id, or null if the user opted out. */
export async function enqueue(tx: Tx, collegeId: string, input: EnqueueInput): Promise<string | null> {
  if (input.userId && !input.mandatory) {
    const pref = await tx.query<{ enabled: boolean }>(
      'select enabled from platform.notification_prefs where user_id = $1 and channel = $2',
      [input.userId, input.channel],
    );
    if (pref.rows[0]?.enabled === false) return null;
  }
  const tpl = await tx.query<{ subject: string | null; body: string }>(
    'select subject, body from platform.notification_templates where code = $1 and channel = $2',
    [input.templateCode, input.channel],
  );
  const t = tpl.rows[0];
  if (!t) throw new Error(`No ${input.channel} template "${input.templateCode}" for this college`);
  const res = await tx.query<{ id: string }>(
    `insert into platform.notifications
       (college_id, user_id, channel, to_address, template_code, rendered_subject, rendered_body, scheduled_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [
      collegeId, input.userId ?? null, input.channel, input.to, input.templateCode,
      t.subject === null ? null : render(t.subject, input.vars),
      render(t.body, input.vars),
      (input.scheduledAt ?? new Date()).toISOString(),
    ],
  );
  return res.rows[0]!.id;
}

export interface SweepOptions {
  now?: Date;
  batch?: number;
  maxAttempts?: number;
  staleMs?: number; // a row stuck in "sending" this long is retried (worker crashed)
}
export interface SweepResult { sent: number; retried: number; failed: number }

interface Claimed {
  id: string; channel: Channel; to_address: string;
  rendered_subject: string | null; rendered_body: string; attempts: number;
}

/**
 * Delivers due messages for one college. Claim and result are separate short transactions,
 * so no database lock is held while a provider is being called.
 */
export async function sweepCollege(
  runner: TxRunner, collegeId: string, adapters: readonly ChannelAdapter[], opts: SweepOptions = {},
): Promise<SweepResult> {
  const now = opts.now ?? new Date();
  const batch = opts.batch ?? 20;
  const maxAttempts = opts.maxAttempts ?? 5;
  const staleBefore = new Date(now.getTime() - (opts.staleMs ?? 10 * 60_000));
  const ctx = { collegeId, userId: SYSTEM_USER };

  const claimed = await withTenant(runner, ctx, async (tx) =>
    (await tx.query<Claimed>(
      `update platform.notifications n
          set status = 'sending', locked_at = $1, attempts = n.attempts + 1
        where n.id in (
          select id from platform.notifications
           where (status = 'queued' and scheduled_at <= $1) or (status = 'sending' and locked_at < $2)
           order by scheduled_at limit $3 for update skip locked)
        returning n.id, n.channel, n.to_address, n.rendered_subject, n.rendered_body, n.attempts`,
      [now.toISOString(), staleBefore.toISOString(), batch],
    )).rows);

  const byChannel = new Map(adapters.map((a) => [a.channel, a]));
  const result: SweepResult = { sent: 0, retried: 0, failed: 0 };

  for (const msg of claimed) {
    let error: string | null = null;
    const adapter = byChannel.get(msg.channel);
    try {
      if (!adapter) throw new Error(`No adapter configured for ${msg.channel}`);
      await adapter.send({ to: msg.to_address, subject: msg.rendered_subject, body: msg.rendered_body });
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }

    await withTenant(runner, ctx, async (tx) => {
      if (error === null) {
        await tx.query(`update platform.notifications set status='sent', sent_at=$2, last_error=null where id=$1`, [msg.id, now.toISOString()]);
        result.sent += 1;
      } else if (msg.attempts >= maxAttempts) {
        await tx.query(`update platform.notifications set status='failed', last_error=$2 where id=$1`, [msg.id, error]);
        result.failed += 1;
      } else {
        const retryAt = new Date(now.getTime() + 2 ** msg.attempts * 60_000);
        await tx.query(
          `update platform.notifications set status='queued', scheduled_at=$2, last_error=$3 where id=$1`,
          [msg.id, retryAt.toISOString(), error]);
        result.retried += 1;
      }
    });
  }
  return result;
}

/** Sweeps every active college. Meant to run on a timer in the worker process. */
export async function sweepAll(runner: TxRunner, adapters: readonly ChannelAdapter[], opts?: SweepOptions): Promise<SweepResult> {
  const colleges = await runner.run((tx) => tx.query<{ college_id: string }>('select * from platform.active_colleges()'));
  const total: SweepResult = { sent: 0, retried: 0, failed: 0 };
  for (const c of colleges.rows) {
    const r = await sweepCollege(runner, c.college_id, adapters, opts);
    total.sent += r.sent; total.retried += r.retried; total.failed += r.failed;
  }
  return total;
}

/** Dev/test adapter: remembers messages instead of sending them. */
export class MemoryAdapter implements ChannelAdapter {
  readonly sent: OutgoingMessage[] = [];
  constructor(readonly channel: Channel, private readonly failTimes = 0) {}
  private calls = 0;
  async send(message: OutgoingMessage): Promise<void> {
    this.calls += 1;
    if (this.calls <= this.failTimes) throw new Error('provider unavailable');
    this.sent.push(message);
  }
}
