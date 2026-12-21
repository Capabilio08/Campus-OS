import type { Tx } from '../../platform/tenant-tx';
import { attendanceDashboard, liveBoard, type AttendanceDashboard, type LiveBoard } from './attendance';
import { examsDashboard, type ExamsDashboard } from './exams';
import { hostelDashboard, type HostelDashboard } from './hostel';
import { paymentsDashboard, type PaymentsDashboard } from './payments';
import { placementsDashboard, type PlacementsDashboard } from './placements';
import { transportDashboard, type TransportDashboard } from './transport';

export interface Point { day: string; value: number }
export interface DashboardData {
  days: number; generatedAt: string;
  attendance?: { board: LiveBoard['summary']; rail: LiveBoard['rail']; overview: AttendanceDashboard };
  fees?: { collected: Point[]; collectedTotal: number; payments: PaymentsDashboard };
  exams?: ExamsDashboard;
  library?: { issued: Point[]; returned: Point[]; overdue: number; out: number };
  hostel?: HostelDashboard;
  transport?: TransportDashboard;
  placements?: PlacementsDashboard;
}

const IST_DAY = `(now() at time zone 'Asia/Kolkata')::date`;

/** A series with one point for every day in the range, zeros included, so charts do not skip quiet days. */
async function perDay(tx: Tx, sql: string, days: number): Promise<Point[]> {
  const r = await tx.query<{ day: string; value: number }>(
    `select g::date::text as day, coalesce(x.v, 0)::float8 as value from generate_series(${IST_DAY} - ($1::int - 1), ${IST_DAY}, '1 day') g left join (${sql}) x on x.d = g::date order by g`, [days]);
  return r.rows;
}

/** Everything the dashboard shows, limited to what the caller's permissions allow. */
export async function dashboardData(tx: Tx, perms: ReadonlySet<string>, rawDays: number, who: { userId: string; scope: 'all' | 'department' | 'mine' } = { userId: '', scope: 'all' }): Promise<DashboardData> {
  const days = [7, 14, 30, 90].includes(rawDays) ? rawDays : 30;
  const out: DashboardData = { days, generatedAt: new Date().toISOString() };
  const jobs: Promise<void>[] = [];
  if (perms.has('attendance.read')) jobs.push((async () => { const b = await liveBoard(tx, who.scope === 'department' ? { departmentOf: who.userId } : who.scope === 'mine' ? { mineOnly: who.userId } : {}); out.attendance = { board: b.summary, rail: b.rail, overview: await attendanceDashboard(tx) }; })());
  if (perms.has('payments.read')) jobs.push((async () => {
    const collected = await perDay(tx, `select (paid_at at time zone 'Asia/Kolkata')::date as d, sum(amount) as v from fin.payments where status = 'settled' group by 1`, days);
    out.fees = { collected, collectedTotal: collected.reduce((n, p) => n + p.value, 0), payments: await paymentsDashboard(tx) };
  })());
  if (perms.has('exams.read')) jobs.push((async () => { out.exams = await examsDashboard(tx); })());
  if (perms.has('library.read')) jobs.push((async () => {
    const [issued, returned, k] = await Promise.all([
      perDay(tx, 'select issued_on as d, count(*) as v from library.issues group by 1', days), perDay(tx, 'select returned_on as d, count(*) as v from library.issues where returned_on is not null group by 1', days),
      tx.query<{ overdue: number; out: number }>(`select count(*) filter (where returned_on is null and due_on < ${IST_DAY})::int as overdue, count(*) filter (where returned_on is null)::int as out from library.issues`),
    ]);
    out.library = { issued, returned, overdue: k.rows[0]!.overdue, out: k.rows[0]!.out };
  })());
  if (perms.has('hostel.read')) jobs.push((async () => { out.hostel = await hostelDashboard(tx); })());
  if (perms.has('transport.read')) jobs.push((async () => { out.transport = await transportDashboard(tx); })());
  if (perms.has('placements.read')) jobs.push((async () => { out.placements = await placementsDashboard(tx); })());
  await Promise.all(jobs);
  return out;
}
