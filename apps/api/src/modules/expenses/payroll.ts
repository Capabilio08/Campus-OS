import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { PAGE_SIZE, pageOf, uuid, type Paged } from '../ops/common';
import { METHODS, nextNo } from './service';

type Perms = ReadonlySet<string>;
const monthSchema = z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/);
const amount = z.coerce.number().min(0).max(100_000_000).transform((n) => Math.round(n * 100) / 100).default(0);
const round2 = (n: number) => Math.round(n * 100) / 100;
const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ---------- salary structures ----------
export const structureSchema = z.object({ basic: amount, hra: amount, otherAllowance: amount, pf: amount, esi: amount, professionalTax: amount, tds: amount, otherDeduction: amount });
export interface Structure {
  staffId: string; employeeNo: string; name: string; designation: string; department: string | null; isSet: boolean;
  basic: number; hra: number; otherAllowance: number; pf: number; esi: number; professionalTax: number; tds: number; otherDeduction: number;
}

export async function listStructures(tx: Tx, f: { q?: string; page?: number } = {}): Promise<Paged<Structure>> {
  const params: unknown[] = []; const w = [`s.status <> 'resigned'`];
  if (f.q?.trim()) { params.push(`%${f.q.trim()}%`); w.push('(u.full_name ilike $1 or s.employee_no ilike $1)'); }
  const page = pageOf(f.page);
  const from = `from hr.staff s join platform.users u on u.id = s.user_id left join acad.departments d on d.id = s.department_id left join fin.salary_structures x on x.staff_id = s.id where ${w.join(' and ')}`;
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n ${from}`, params)).rows[0]!.n;
  const rows = (await tx.query<{ id: string; employee_no: string; name: string; designation: string; department: string | null; set: boolean; basic: number; hra: number; other_allowance: number; pf: number; esi: number; professional_tax: number; tds: number; other_deduction: number }>(
    `select s.id, s.employee_no, u.full_name as name, s.designation, d.name as department, x.staff_id is not null as set,
            coalesce(x.basic,0)::float8 as basic, coalesce(x.hra,0)::float8 as hra, coalesce(x.other_allowance,0)::float8 as other_allowance, coalesce(x.pf,0)::float8 as pf, coalesce(x.esi,0)::float8 as esi,
            coalesce(x.professional_tax,0)::float8 as professional_tax, coalesce(x.tds,0)::float8 as tds, coalesce(x.other_deduction,0)::float8 as other_deduction
       ${from} order by x.staff_id is not null, u.full_name limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return {
    total, page, pageSize: PAGE_SIZE,
    rows: rows.map((r) => ({
      staffId: r.id, employeeNo: r.employee_no, name: r.name, designation: r.designation, department: r.department, isSet: r.set,
      basic: r.basic, hra: r.hra, otherAllowance: r.other_allowance, pf: r.pf, esi: r.esi, professionalTax: r.professional_tax, tds: r.tds, otherDeduction: r.other_deduction,
    })),
  };
}

export async function saveStructure(tx: Tx, collegeId: string, userId: string, staffId: string, body: unknown): Promise<void> {
  const b = structureSchema.parse(body); const id = uuid.parse(staffId);
  if ((await tx.query('select 1 from hr.staff where id = $1', [id])).rows.length === 0) throw new AcademicsError('Staff member not found', 'not_found');
  await tx.query(
    `insert into fin.salary_structures(staff_id, college_id, basic, hra, other_allowance, pf, esi, professional_tax, tds, other_deduction, updated_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     on conflict (staff_id) do update set basic=excluded.basic, hra=excluded.hra, other_allowance=excluded.other_allowance, pf=excluded.pf, esi=excluded.esi,
       professional_tax=excluded.professional_tax, tds=excluded.tds, other_deduction=excluded.other_deduction, updated_by=excluded.updated_by, updated_at=now()`,
    [id, collegeId, b.basic, b.hra, b.otherAllowance, b.pf, b.esi, b.professionalTax, b.tds, b.otherDeduction, userId]);
}

// ---------- payslip arithmetic ----------
type SlipRaw = {
  id: string; staff_id: string; employee_no: string; name: string; designation: string; department: string | null;
  basic: number; hra: number; other_allowance: number; pf: number; esi: number; professional_tax: number; tds: number; other_deduction: number; lop_days: number; note: string | null;
};
export interface Slip {
  id: string; staffId: string; employeeNo: string; name: string; designation: string; department: string | null;
  basic: number; hra: number; otherAllowance: number; gross: number; pf: number; esi: number; professionalTax: number; tds: number; otherDeduction: number;
  lopDays: number; lopAmount: number; deductions: number; net: number; note: string | null;
}
/** One payslip's arithmetic. Loss of pay is gross over the days in the month, times the days lost. */
export function figures(r: SlipRaw, month: string): Slip {
  const gross = round2(r.basic + r.hra + r.other_allowance); const lopAmount = round2((gross / daysIn(month)) * r.lop_days);
  const deductions = round2(r.pf + r.esi + r.professional_tax + r.tds + r.other_deduction);
  return {
    id: r.id, staffId: r.staff_id, employeeNo: r.employee_no, name: r.name, designation: r.designation, department: r.department,
    basic: r.basic, hra: r.hra, otherAllowance: r.other_allowance, gross, pf: r.pf, esi: r.esi, professionalTax: r.professional_tax, tds: r.tds, otherDeduction: r.other_deduction,
    lopDays: r.lop_days, lopAmount, deductions, net: round2(gross - lopAmount - deductions), note: r.note,
  };
}
const SLIP_COLS = `p.id, p.staff_id, s.employee_no, u.full_name as name, s.designation, d.name as department, p.basic::float8 as basic, p.hra::float8 as hra, p.other_allowance::float8 as other_allowance,
  p.pf::float8 as pf, p.esi::float8 as esi, p.professional_tax::float8 as professional_tax, p.tds::float8 as tds, p.other_deduction::float8 as other_deduction, p.lop_days::float8 as lop_days, p.note`;
const SLIP_FROM = 'from fin.payslips p join hr.staff s on s.id = p.staff_id join platform.users u on u.id = s.user_id left join acad.departments d on d.id = s.department_id';

// ---------- runs ----------
export interface RunRow { id: string; month: string; status: string; staff: number; net: number; gross: number; createdBy: string; paidOn: string | null }
const canSeeRuns = (p: Perms) => p.has('payroll.manage') || p.has('expenses.final') || p.has('expenses.pay');
const needSee = (p: Perms) => { if (!canSeeRuns(p)) throw new AcademicsError('You cannot see payroll', 'forbidden'); };

export async function listRuns(tx: Tx, p: Perms): Promise<RunRow[]> {
  needSee(p);
  const runs = (await tx.query<{ id: string; month: string; status: string; created_by: string; paid_on: string | null }>(
    `select r.id, r.month, r.status, u.full_name as created_by, r.paid_on::text from fin.payroll_runs r join platform.users u on u.id = r.created_by order by r.month desc`)).rows;
  const slips = (await tx.query<SlipRaw & { run_id: string }>(`select ${SLIP_COLS}, p.run_id ${SLIP_FROM}`)).rows;
  return runs.map((r) => {
    const mine = slips.filter((x) => x.run_id === r.id).map((x) => figures(x, r.month));
    return { id: r.id, month: r.month, status: r.status, staff: mine.length, gross: round2(mine.reduce((n, x) => n + x.gross, 0)), net: round2(mine.reduce((n, x) => n + x.net, 0)), createdBy: r.created_by, paidOn: r.paid_on };
  });
}

export async function createRun(tx: Tx, collegeId: string, userId: string, body: unknown): Promise<string> {
  const month = monthSchema.parse((body as { month?: unknown })?.month);
  if ((await tx.query('select 1 from fin.payroll_runs where month = $1', [month])).rows.length) throw new AcademicsError(`Payroll for ${month} already exists`, 'conflict');
  const end = `${month}-${String(daysIn(month)).padStart(2, '0')}`;
  const run = (await tx.query<{ id: string }>('insert into fin.payroll_runs(college_id, month, created_by) values ($1,$2,$3) returning id', [collegeId, month, userId])).rows[0]!.id;
  const ins = await tx.query(
    `insert into fin.payslips(college_id, run_id, staff_id, basic, hra, other_allowance, pf, esi, professional_tax, tds, other_deduction, lop_days)
     select $1, $2, s.id, x.basic, x.hra, x.other_allowance, x.pf, x.esi, x.professional_tax, x.tds, x.other_deduction,
            least(31, coalesce((select count(*) filter (where a.status = 'absent') + 0.5 * count(*) filter (where a.status = 'half_day') from hr.staff_attendance a
                                 where a.staff_id = s.id and a.day >= ($3 || '-01')::date and a.day <= $4::date), 0))
       from hr.staff s join fin.salary_structures x on x.staff_id = s.id where s.status <> 'resigned' and (s.joined_on is null or s.joined_on <= $4::date) returning id`,
    [collegeId, run, month, end]);
  if (ins.rows.length === 0) throw new AcademicsError('Set salary structures for your staff first', 'invalid');
  await event(tx, collegeId, run, userId, 'created', `${ins.rows.length} payslips`);
  return run;
}

export interface RunDetail {
  id: string; month: string; status: string; createdBy: string; approvedBy: string | null; paidBy: string | null; paidOn: string | null; paymentMethod: string | null; paymentRef: string | null;
  slips: Slip[]; totals: { gross: number; lop: number; deductions: number; net: number }; events: { action: string; note: string | null; actor: string; at: string }[];
  byDepartment: { department: string; net: number }[];
}
export async function runDetail(tx: Tx, id: string, p: Perms): Promise<RunDetail> {
  needSee(p);
  const r = (await tx.query<{ id: string; month: string; status: string; created_by: string; approved_by: string | null; paid_by: string | null; paid_on: string | null; payment_method: string | null; payment_ref: string | null }>(
    `select r.id, r.month, r.status, c.full_name as created_by, (select full_name from platform.users where id = r.approved_by) as approved_by, (select full_name from platform.users where id = r.paid_by) as paid_by,
            r.paid_on::text, r.payment_method, r.payment_ref from fin.payroll_runs r join platform.users c on c.id = r.created_by where r.id = $1`, [uuid.parse(id)])).rows[0];
  if (!r) throw new AcademicsError('Payroll run not found', 'not_found');
  const [slips, ev] = await Promise.all([
    tx.query<SlipRaw>(`select ${SLIP_COLS} ${SLIP_FROM} where p.run_id = $1 order by d.name nulls last, u.full_name`, [r.id]),
    tx.query<{ action: string; note: string | null; actor: string; at: string }>('select e.action, e.note, u.full_name as actor, e.at::text from fin.payroll_events e join platform.users u on u.id = e.actor where e.run_id = $1 order by e.at desc', [r.id]),
  ]);
  const s = slips.rows.map((x) => figures(x, r.month)); const sum = (f: (x: Slip) => number) => round2(s.reduce((n, x) => n + f(x), 0));
  const dept = new Map<string, number>();
  for (const x of s) { const k = x.department ?? 'No department'; dept.set(k, round2((dept.get(k) ?? 0) + x.net)); }
  return {
    id: r.id, month: r.month, status: r.status, createdBy: r.created_by, approvedBy: r.approved_by, paidBy: r.paid_by, paidOn: r.paid_on, paymentMethod: r.payment_method, paymentRef: r.payment_ref,
    slips: s, totals: { gross: sum((x) => x.gross), lop: sum((x) => x.lopAmount), deductions: sum((x) => x.deductions), net: sum((x) => x.net) }, events: ev.rows,
    byDepartment: [...dept].map(([department, net]) => ({ department, net })),
  };
}

const slipEdit = z.object({ entries: z.array(z.object({ staffId: uuid, lopDays: z.coerce.number().min(0).max(31), otherDeduction: z.coerce.number().min(0).max(100_000_000).optional(), note: z.string().trim().max(200).optional() })).max(2000) });
export async function updateSlips(tx: Tx, collegeId: string, userId: string, id: string, body: unknown): Promise<void> {
  const b = slipEdit.parse(body); const run = (await tx.query<{ status: string }>('select status from fin.payroll_runs where id = $1', [uuid.parse(id)])).rows[0];
  if (!run) throw new AcademicsError('Payroll run not found', 'not_found');
  if (run.status !== 'draft') throw new AcademicsError('Only a draft payroll can be changed', 'conflict');
  for (const e of b.entries) {
    await tx.query('update fin.payslips set lop_days = $3, other_deduction = coalesce($4, other_deduction), note = $5 where run_id = $1 and staff_id = $2', [id, e.staffId, Math.round(e.lopDays * 2) / 2, e.otherDeduction ?? null, e.note || null]);
  }
  await tx.query('update fin.payroll_runs set updated_at = now() where id = $1', [id]);
  await event(tx, collegeId, id, userId, 'edited');
}

const moveSchema = z.object({ action: z.enum(['send', 'approve', 'return', 'pay']), note: z.string().trim().max(300).optional(), method: z.enum(METHODS).optional(), reference: z.string().trim().max(80).optional(), paidOn: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).optional() });
export async function moveRun(tx: Tx, collegeId: string, userId: string, p: Perms, id: string, body: unknown): Promise<void> {
  const b = moveSchema.parse(body); const d = await runDetail(tx, id, p);
  const needs = { send: 'payroll.manage', approve: 'expenses.final', return: 'expenses.final', pay: 'expenses.pay' }[b.action];
  if (!p.has(needs)) throw new AcademicsError('You are not allowed to do that', 'forbidden');
  const from = { send: ['draft'], approve: ['in_review'], return: ['in_review', 'approved'], pay: ['approved'] }[b.action];
  if (!from.includes(d.status)) throw new AcademicsError(`A payroll that is ${d.status.replace('_', ' ')} cannot do that`, 'conflict');
  const row = (await tx.query<{ created_by: string; approved_by: string | null }>('select created_by, approved_by from fin.payroll_runs where id = $1', [d.id])).rows[0]!;
  if (b.action === 'approve' && row.created_by === userId) throw new AcademicsError('You cannot approve a payroll you prepared yourself', 'forbidden');
  if (b.action === 'return' && !b.note) throw new AcademicsError('Say what needs to change', 'invalid');
  if (b.action === 'send' && d.slips.some((s) => s.net < 0)) throw new AcademicsError('Someone’s deductions are more than their pay. Fix that first.', 'conflict');
  if (b.action === 'pay') {
    if (!b.method) throw new AcademicsError('Choose how it was paid', 'invalid');
    if (b.method !== 'cash' && !b.reference) throw new AcademicsError('Enter the transaction or batch number', 'invalid');
    await tx.query(`update fin.payroll_runs set status='paid', paid_by=$2, paid_on=coalesce($3::date, current_date), payment_method=$4, payment_ref=$5, updated_at=now() where id=$1`, [d.id, userId, b.paidOn ?? null, b.method, b.reference ?? null]);
    await bookSalaries(tx, collegeId, d, userId, row, b.method, b.reference, b.paidOn);
  } else {
    const to = { send: 'in_review', approve: 'approved', return: 'draft' }[b.action as 'send' | 'approve' | 'return'];
    await tx.query('update fin.payroll_runs set status = $2, approved_by = case when $3 then $4::uuid else approved_by end, updated_at = now() where id = $1', [d.id, to, b.action === 'approve', userId]);
  }
  await event(tx, collegeId, d.id, userId, { send: 'sent_for_review', approve: 'approved', return: 'returned', pay: 'paid' }[b.action], b.note);
}

/** Paid salaries appear in the expense reports, one paid expense per department, so budgets and totals count them. Deductions such as PF and tax are remitted separately. */
async function bookSalaries(
  tx: Tx, collegeId: string, d: RunDetail, payer: string, run: { created_by: string; approved_by: string | null }, method: string, ref: string | undefined, paidOn: string | undefined,
): Promise<void> {
  const staff = (await tx.query<{ id: string; department_id: string | null; name: string | null }>(
    'select s.id, s.department_id, dd.name from hr.staff s left join acad.departments dd on dd.id = s.department_id where s.id = any($1::uuid[])', [d.slips.map((x) => x.staffId)])).rows;
  const of = new Map(staff.map((x) => [x.id, x])); const byDept = new Map<string | null, { name: string; net: number }>();
  for (const s of d.slips) {
    const st = of.get(s.staffId); const k = st?.department_id ?? null; const cur = byDept.get(k) ?? { name: st?.name ?? '', net: 0 };
    byDept.set(k, { name: cur.name, net: round2(cur.net + s.net) });
  }
  const title = `Salaries for ${MONTH_NAMES[Number(d.month.slice(5, 7)) - 1]} ${d.month.slice(0, 4)}`;
  for (const [deptId, v] of byDept) {
    if (v.net <= 0) continue;
    const r = await tx.query<{ id: string }>(
      `insert into fin.expenses (college_id, expense_no, title, category, department_id, vendor, description, estimated_amount, approved_amount, paid_amount, status, requested_by, decided_by, decided_at, paid_by, paid_on, payment_method, payment_ref)
       values ($1,$2,$3,'salary',$4,'Staff payroll',$5,$6,$6,$6,'paid',$7,$8,now(),$9,coalesce($10::date, current_date),$11,$12) returning id`,
      [collegeId, await nextNo(tx, collegeId), v.name ? `${title} · ${v.name}` : title, deptId, 'Booked automatically from payroll. Net pay released to staff.', v.net, run.created_by, run.approved_by, payer, paidOn ?? null, method, ref ?? null]);
    await tx.query(`insert into fin.expense_events (college_id, expense_id, actor, action, note) values ($1,$2,$3,'paid','Booked from payroll')`, [collegeId, r.rows[0]!.id, payer]);
  }
}

// ---------- payslips ----------
/** A person's own paid payslips, newest first. */
export async function mySlips(tx: Tx, userId: string): Promise<{ runId: string; month: string; staffId: string; net: number; paidOn: string | null }[]> {
  const r = await tx.query<SlipRaw & { run_id: string; month: string; paid_on: string | null }>(
    `select ${SLIP_COLS}, p.run_id, r.month, r.paid_on::text ${SLIP_FROM} join fin.payroll_runs r on r.id = p.run_id where s.user_id = $1 and r.status = 'paid' order by r.month desc`, [userId]);
  return r.rows.map((x) => ({ runId: x.run_id, month: x.month, staffId: x.staff_id, net: figures(x, x.month).net, paidOn: x.paid_on }));
}
export async function slipDetail(tx: Tx, runId: string, staffId: string, userId: string, p: Perms): Promise<{ month: string; paidOn: string | null; method: string | null; ref: string | null; slip: Slip }> {
  const r = (await tx.query<SlipRaw & { month: string; status: string; paid_on: string | null; payment_method: string | null; payment_ref: string | null; owner: string }>(
    `select ${SLIP_COLS}, r.month, r.status, r.paid_on::text, r.payment_method, r.payment_ref, s.user_id as owner ${SLIP_FROM} join fin.payroll_runs r on r.id = p.run_id where p.run_id = $1 and p.staff_id = $2`,
    [uuid.parse(runId), uuid.parse(staffId)])).rows[0];
  if (!r) throw new AcademicsError('Payslip not found', 'not_found');
  if (!(r.owner === userId && r.status === 'paid') && !p.has('payroll.manage')) throw new AcademicsError('You cannot see this payslip', 'forbidden');
  return { month: r.month, paidOn: r.paid_on, method: r.payment_method, ref: r.payment_ref, slip: figures(r, r.month) };
}

async function event(tx: Tx, collegeId: string, runId: string, actor: string, action: string, note?: string): Promise<void> {
  await tx.query('insert into fin.payroll_events (college_id, run_id, actor, action, note) values ($1,$2,$3,$4,$5)', [collegeId, runId, actor, action, note ?? null]);
}
