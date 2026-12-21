/**
 * Adds realistic SAMPLE data behind the Faculty management screens, for the teaching staff of the demo college:
 * contact numbers, 45 days of daily attendance, class substitutions for staff who were away, and Capabilio performance.
 *
 * Run:  pnpm --filter @erp/api seed:faculty     (reads apps/api/.env)
 * Each phase is skipped if already done, so re-running is safe. All of it is fake.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { PiiCrypto } from '../src/platform/pii';

const ADMIN_ID = process.argv.find((a) => a.startsWith('--admin='))?.slice(8) ?? 'c7fc9e50-2fa8-416f-8b40-118102d533db';
const WINDOW_DAYS = 45;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rand = rng(20261220);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const step = (m: string) => process.stderr.write(`  ${m}\n`);

type Tx = pg.ClientBase;
const one = async <T,>(tx: Tx, sql: string, p: unknown[] = []): Promise<T | undefined> => (await tx.query(sql, p)).rows[0] as T | undefined;
async function bulk(tx: Tx, table: string, cols: [string, string][], rows: unknown[][]): Promise<void> {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    await tx.query(`insert into ${table}(${cols.map((c) => c[0]).join(',')}) select * from unnest(${cols.map(([, t], c) => `$${c + 1}::${t}[]`).join(',')})`, cols.map((_, c) => chunk.map((r) => r[c])));
  }
  step(`${table}: ${rows.length.toLocaleString()} rows`);
}

async function withConnection<T>(url: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const pool = new pg.Pool({ connectionString: url, max: 1, ssl: { rejectUnauthorized: false, maxVersion: 'TLSv1.2' } });
    const tx = await pool.connect();
    try {
      let dropped: Error | null = null; tx.on('error', (e) => { dropped = e; });
      await tx.query('begin');
      const out = await work(tx);
      if (dropped) throw dropped;
      await tx.query('commit');
      return out;
    } catch (err) {
      await tx.query('rollback').catch(() => undefined);
      if (attempt >= 6) throw err;
      step(`connection problem (${err instanceof Error ? err.message.slice(0, 60) : err}); retrying ${attempt}/5`);
    } finally { tx.release(true); await pool.end().catch(() => undefined); }
  }
}

interface Staff { id: string; user_id: string; dept: string | null }
interface Ctx { C: string; staff: Staff[]; today: string; pii: PiiCrypto }

async function load(tx: Tx): Promise<Ctx> {
  const key = process.env.PII_KEY; if (!key) throw new Error('PII_KEY must be set (apps/api/.env).');
  const col = await one<{ college_id: string }>(tx, 'select * from platform.user_colleges($1)', [ADMIN_ID]);
  if (!col) throw new Error('The admin user belongs to no college. Pass --admin=<user id>.');
  await tx.query(`select set_config('app.college_id', $1, true), set_config('app.user_id', $2, true)`, [col.college_id, ADMIN_ID]);
  const staff = (await tx.query(`select id, user_id, department_id as dept from hr.staff where kind = 'teaching' and status <> 'resigned' order by employee_no`)).rows as Staff[];
  const today = (await one<{ d: string }>(tx, `select ((now() at time zone 'Asia/Kolkata')::date)::text as d`))!.d;
  return { C: col.college_id, staff, today, pii: new PiiCrypto(key) };
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const isodow = (d: string) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w === 0 ? 7 : w; };

async function phasePhones(tx: Tx, x: Ctx): Promise<void> {
  let n = 0;
  for (const s of x.staff) {
    const phone = String(6000000000 + ((++n) * 15485863 + 777) % 3999999999);
    await tx.query('update hr.staff set phone_enc = $2 where id = $1', [s.id, x.pii.encrypt(phone)]);
  }
  step(`hr.staff: ${n} contact numbers`);
}

type Status = 'present' | 'absent' | 'on_leave' | 'half_day';
const attendance = new Map<string, Map<string, Status>>(); // staff id -> day -> status

async function phaseAttendance(tx: Tx, x: Ctx): Promise<void> {
  const rows: unknown[][] = [];
  for (const s of x.staff) {
    const mine = new Map<string, Status>(); attendance.set(s.id, mine);
    const days: string[] = [];
    for (let i = WINDOW_DAYS; i >= 0; i--) { const d = addDays(x.today, -i); if (isodow(d) !== 7) days.push(d); }
    const leaveBlocks = Math.floor(rand() * 2.2);
    const onLeave = new Set<string>();
    for (let b = 0; b < leaveBlocks; b++) {
      const at = Math.floor(rand() * days.length); const len = 1 + Math.floor(rand() * 4);
      for (let k = 0; k < len && at + k < days.length; k++) onLeave.add(days[at + k]!);
    }
    // a few people are on a longer leave that reaches today, so the dashboard has someone to show
    if (rand() < 0.07) for (let k = days.length - 1 - Math.floor(rand() * 3); k < days.length; k++) onLeave.add(days[k]!);
    for (const d of days) {
      const r = rand();
      const status: Status = onLeave.has(d) ? 'on_leave' : r < 0.015 ? 'absent' : r < 0.05 ? 'half_day' : 'present';
      mine.set(d, status);
      rows.push([x.C, s.id, d, status, status === 'on_leave' ? 'Approved leave' : status === 'absent' ? 'Did not inform' : status === 'half_day' ? 'Left after lunch' : null]);
    }
  }
  await bulk(tx, 'hr.staff_attendance', [['college_id', 'uuid'], ['staff_id', 'uuid'], ['day', 'date'], ['status', 'text'], ['note', 'text']], rows);
}

async function phaseSnapshots(tx: Tx, x: Ctx): Promise<void> {
  const rows = x.staff.map((s) => {
    const base = 0.5 + 0.45 * ((rand() + rand() + rand()) / 3);
    const sc = (spread: number) => Math.round(clamp(base * 100 + (rand() - 0.5) * spread, 35, 99));
    const overall = sc(8);
    const trend = Array.from({ length: 6 }, (_, i) => clamp(overall - 6 + i * 1.2 + Math.round((rand() - 0.5) * 6), 30, 99));
    return [x.C, s.id, overall, sc(14), (Math.round(clamp(base * 5 + (rand() - 0.5) * 0.8, 2.6, 4.9) * 10) / 10).toFixed(1), sc(18), sc(30), sc(26), Math.floor(rand() * 5), 20 + Math.floor(rand() * 80), JSON.stringify(trend)];
  });
  await bulk(tx, 'perf.faculty_snapshots', [['college_id', 'uuid'], ['staff_id', 'uuid'], ['overall_score', 'int'], ['teaching_quality', 'int'], ['student_feedback', 'numeric'], ['mentoring', 'int'], ['research_output', 'int'], ['innovation', 'int'], ['courses_published', 'int'], ['sessions_conducted', 'int'], ['trend', 'jsonb']], rows);
}

async function phaseSubstitutions(tx: Tx, x: Ctx): Promise<void> {
  if (attendance.size === 0) { // attendance was already in the database from an earlier run
    for (const r of (await tx.query(`select staff_id, day::text, status from hr.staff_attendance where day >= $1::date - ${WINDOW_DAYS}`, [x.today])).rows) {
      (attendance.get(r.staff_id) ?? attendance.set(r.staff_id, new Map()).get(r.staff_id)!).set(r.day, r.status);
    }
  }
  const byStaff = new Map(x.staff.map((s) => [s.user_id, s]));
  const slots = (await tx.query(`select faculty_id, offering_id, section_id, weekday, period from acad.timetable_slots`)).rows as
    { faculty_id: string; offering_id: string; section_id: string; weekday: number; period: number }[];
  const busy = new Set(slots.map((s) => `${s.faculty_id}|${s.weekday}|${s.period}`));
  const taken = new Set<string>(); // substitute|date|period
  const rows: unknown[][] = [];
  for (let back = 14; back >= 0; back--) {
    const date = addDays(x.today, -back); const wd = isodow(date); if (wd === 7) continue;
    for (const away of x.staff) {
      const st = attendance.get(away.id)?.get(date);
      if (st !== 'on_leave' && st !== 'absent') continue;
      for (const slot of slots.filter((s) => s.faculty_id === away.user_id && s.weekday === wd)) {
        const candidates = x.staff.filter((c) => c.dept === away.dept && c.user_id !== away.user_id
          && attendance.get(c.id)?.get(date) === 'present' && byStaff.has(c.user_id)
          && !busy.has(`${c.user_id}|${wd}|${slot.period}`) && !taken.has(`${c.user_id}|${date}|${slot.period}`));
        const sub = candidates[Math.floor(rand() * candidates.length)];
        if (!sub) continue;
        taken.add(`${sub.user_id}|${date}|${slot.period}`);
        rows.push([randomUUID(), x.C, date, slot.period, slot.offering_id, slot.section_id, away.user_id, sub.user_id, st === 'on_leave' ? 'Faculty on approved leave' : 'Faculty absent', ADMIN_ID]);
      }
    }
  }
  await bulk(tx, 'acad.substitutions', [['id', 'uuid'], ['college_id', 'uuid'], ['on_date', 'date'], ['period', 'smallint'], ['offering_id', 'uuid'], ['section_id', 'uuid'], ['original_faculty_id', 'uuid'], ['substitute_faculty_id', 'uuid'], ['reason', 'text'], ['created_by', 'uuid']], rows);
}

async function main() {
  const url = process.env.DATABASE_URL; if (!url) throw new Error('DATABASE_URL must be set (apps/api/.env).');
  const phases: [string, string, (tx: Tx, x: Ctx) => Promise<void>][] = [
    ['contact numbers', 'select count(*) as n from hr.staff where phone_enc is not null', phasePhones],
    ['daily attendance', 'select count(*) as n from hr.staff_attendance', phaseAttendance],
    ['Capabilio performance', 'select count(*) as n from perf.faculty_snapshots', phaseSnapshots],
    ['class substitutions', 'select count(*) as n from acad.substitutions', phaseSubstitutions],
  ];
  for (const [name, guard, fn] of phases) {
    step(`phase: ${name}`);
    await withConnection(url, async (tx) => {
      const x = await load(tx);
      if (Number((await one<{ n: string }>(tx, guard))!.n) > 0) { step('  already done, skipping'); return; }
      await fn(tx, x);
    });
  }
  process.stdout.write('Done\n');
}

main().catch((err: unknown) => { process.stderr.write(`Seed failed: ${err instanceof Error ? err.message : String(err)}\n`); process.exit(1); });
