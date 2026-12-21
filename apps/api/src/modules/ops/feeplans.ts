import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';

// Fee plans turn "what the college charges" into rows on each student's ledger (fin.fee_ledger), so Finance, the student's Fees tab,
// the student portal and the dues on the Stay and travel tab all show the same money.

const FEE_TYPES = ['tuition', 'transport', 'hostel', 'mess', 'exam', 'lab', 'library', 'sports', 'fine', 'other'] as const;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date').refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'That date does not exist');
const uuid = z.string().uuid();
const planSchema = z.object({
  name: z.string().trim().min(2).max(80), feeType: z.enum(FEE_TYPES), academicYearId: uuid,
  programId: uuid.optional().or(z.literal('').transform(() => undefined)), admittedYearId: uuid.optional().or(z.literal('').transform(() => undefined)),
  appliesTo: z.enum(['all', 'hostel', 'bus']).default('all'), busRoute: z.string().trim().max(80).optional().or(z.literal('').transform(() => undefined)),
  amount: z.number().min(0).max(10_000_000), dueOn: day,
});

export async function createPlan(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const p = planSchema.parse(raw);
  if (!(await tx.query('select 1 from acad.academic_years where id = $1', [p.academicYearId])).rows[0]) throw new AcademicsError('Unknown academic year', 'invalid');
  if (p.admittedYearId && !(await tx.query('select 1 from acad.academic_years where id = $1', [p.admittedYearId])).rows[0]) throw new AcademicsError('Unknown academic year for the batch', 'invalid');
  if (p.programId && !(await tx.query('select 1 from acad.programs where id = $1', [p.programId])).rows[0]) throw new AcademicsError('Unknown program', 'invalid');
  if (p.busRoute && p.appliesTo !== 'bus') throw new AcademicsError('A route can only be set on a plan for bus riders', 'invalid');
  if (p.busRoute && !(await tx.query('select 1 from transport.routes where name = $1', [p.busRoute])).rows[0]) throw new AcademicsError(`There is no bus route called ${p.busRoute}`, 'invalid');
  try {
    return (await tx.query<{ id: string }>(
      `insert into fin.fee_plans(college_id, name, fee_type, academic_year_id, program_id, admitted_year_id, applies_to, bus_route, amount, due_on)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
      [collegeId, p.name, p.feeType, p.academicYearId, p.programId ?? null, p.admittedYearId ?? null, p.appliesTo, p.busRoute ?? null, p.amount, p.dueOn])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(`A plan called ${p.name} already exists for that year`, 'conflict');
    throw e;
  }
}

export interface PlanRow {
  id: string; name: string; fee_type: string; year_label: string; program_code: string | null; applies_to: string; bus_route: string | null;
  amount: number; due_on: string; active: boolean; students: number;
}

export async function listPlans(tx: Tx, f: { q?: string }): Promise<PlanRow[]> {
  const q = f.q?.trim();
  return (await tx.query<PlanRow>(
    `select p.id, p.name, p.fee_type, y.label as year_label, pr.code as program_code, p.applies_to, p.bus_route, p.amount::float8 as amount, p.due_on::text, p.active,
            (select count(*)::int from fin.fee_ledger l where l.plan_id = p.id) as students
       from fin.fee_plans p join acad.academic_years y on y.id = p.academic_year_id left join acad.programs pr on pr.id = p.program_id
      ${q ? `where p.name ilike $1 or p.fee_type ilike $1 or pr.code ilike $1 or p.bus_route ilike $1` : ''} order by y.label desc, p.name`,
    q ? [`%${q.replace(/[%_\\]/g, '\\$&')}%`] : [])).rows;
}

export async function setPlanActive(tx: Tx, id: string, active: boolean): Promise<void> {
  if (!(await tx.query('update fin.fee_plans set active = $2 where id = $1 returning id', [uuid.parse(id), active])).rows[0]) throw new AcademicsError('Fee plan not found', 'not_found');
}

// Who a plan is for: the program and batch it names, whether they live in the hostel or ride the college bus, and that they did not join after the plan's year.
const WHO = `(p.program_id is null or p.program_id = s.program_id) and (p.admitted_year_id is null or p.admitted_year_id = s.academic_year_id)
  and (select starts_on from acad.academic_years where id = s.academic_year_id) <= (select starts_on from acad.academic_years where id = p.academic_year_id)
  and (p.applies_to = 'all' or (p.applies_to = 'hostel' and ss.residence = 'hostel')
       or (p.applies_to = 'bus' and ss.transport = 'college_bus' and (p.bus_route is null or p.bus_route = ss.bus_route)))`;
// The year a student is billed for: the year they joined, or the calendar's current year if that is later. A new student is billed for the year they
// are joining even if it has not started; a student admitted two years ago is billed for this year.
const YEAR = `(select y.id from acad.academic_years y where y.id in (s.academic_year_id,
  (select id from acad.academic_years order by (current_date between starts_on and ends_on) desc, starts_on desc limit 1)) order by y.starts_on desc limit 1)`;
const INSERT = `insert into fin.fee_ledger(college_id, student_id, academic_year_id, fee_type, description, amount_due, due_on, status, plan_id)
  select p.college_id, s.id, p.academic_year_id, p.fee_type, p.name, p.amount, p.due_on, 'due', p.id`;

/** Bills every matching student for this plan. Safe to repeat: a student already billed for it is skipped. */
export async function applyPlan(tx: Tx, _collegeId: string, planId: string): Promise<{ added: number }> {
  const r = await tx.query(
    `${INSERT} from fin.fee_plans p join sis.students s on s.college_id = p.college_id and s.status = 'active' left join campus.student_services ss on ss.student_id = s.id
      where p.id = $1 and p.active and ${WHO} on conflict (student_id, plan_id) where plan_id is not null do nothing returning id`, [uuid.parse(planId)]);
  return { added: r.rows.length };
}

/**
 * Brings one student's ledger in line with where they are now. Raises (or reopens) the fees that apply, and waives unpaid hostel and bus fees that no longer do.
 * Paid fees are never touched, a paused plan is left alone, and only fees this sync waived itself are ever reopened (a waiver finance granted stays).
 * `only` limits the sync to one kind of plan (a room change touches hostel plans, a route change bus plans); `includeAll` also raises plans for everyone
 * (tuition and the like): used at enrolment. Every change is written to the audit log.
 */
export async function syncStudentFees(
  tx: Tx, collegeId: string, actorId: string | null, studentId: string, opts: { includeAll?: boolean; only?: 'hostel' | 'bus' } = {},
): Promise<{ added: number; waived: number }> {
  const all = opts.includeAll === true; const only = opts.only ?? null;
  const applicable = `select p.id from fin.fee_plans p join sis.students s on s.id = $1 and s.college_id = p.college_id left join campus.student_services ss on ss.student_id = s.id
    where p.active and p.academic_year_id = ${YEAR} and ($2 or p.applies_to <> 'all') and ($3::text is null or p.applies_to = $3) and ${WHO}`;
  const reopened = (await tx.query<{ description: string }>(
    `update fin.fee_ledger set status = 'due', auto_waived = false where student_id = $1 and status = 'waived' and auto_waived and amount_paid = 0 and plan_id in (${applicable}) returning description`, [studentId, all, only])).rows;
  const added = (await tx.query<{ description: string }>(
    `${INSERT} from fin.fee_plans p join sis.students s on s.id = $1 and s.college_id = p.college_id left join campus.student_services ss on ss.student_id = s.id
      where p.active and p.academic_year_id = ${YEAR} and ($2 or p.applies_to <> 'all') and ($3::text is null or p.applies_to = $3) and ${WHO}
      on conflict (student_id, plan_id) where plan_id is not null do nothing returning description`, [studentId, all, only])).rows;
  const waived = (await tx.query<{ description: string }>(
    `update fin.fee_ledger l set status = 'waived', auto_waived = true from fin.fee_plans p, sis.students s
      where l.plan_id = p.id and s.id = l.student_id and l.student_id = $1 and l.status = 'due' and l.amount_paid = 0 and p.active and p.applies_to <> 'all'
        and ($3::text is null or p.applies_to = $3) and p.academic_year_id = ${YEAR} and l.plan_id not in (${applicable}) returning l.description`, [studentId, all, only])).rows;
  if (added.length + reopened.length + waived.length > 0) {
    await tx.query(`insert into platform.audit_log(college_id, actor_id, action, entity, entity_id, data) values ($1,$2,'fees.campus_sync','student',$3,$4)`,
      [collegeId, actorId, studentId, JSON.stringify({ added: added.length + reopened.length, waived: waived.length, raised: [...added, ...reopened].map((r) => r.description), waivedFees: waived.map((r) => r.description) })]);
  }
  return { added: added.length + reopened.length, waived: waived.length };
}

export interface PlanOptions { years: { id: string; label: string }[]; programs: { id: string; code: string; name: string }[]; routes: string[] }

/** What the new-plan form chooses from. */
export async function planOptions(tx: Tx): Promise<PlanOptions> {
  return {
    years: (await tx.query<{ id: string; label: string }>('select id, label from acad.academic_years order by label desc')).rows,
    programs: (await tx.query<{ id: string; code: string; name: string }>('select id, code, name from acad.programs order by code')).rows,
    routes: (await tx.query<{ name: string }>('select name from transport.routes order by name')).rows.map((r) => r.name),
  };
}
