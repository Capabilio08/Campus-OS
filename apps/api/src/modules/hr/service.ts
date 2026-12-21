import type { Tx } from '../../platform/tenant-tx';
import { safePage } from '../students/service';

export interface StaffRow {
  id: string; user_id: string; employee_no: string; full_name: string; email: string | null; phone: string | null; kind: string; designation: string;
  department_code: string | null; qualification: string | null; joined_on: string | null; status: string; left_on: string | null; role: string | null;
}
export interface Page<T> { rows: T[]; total: number; page: number; pageSize: number }
export const STAFF_PAGE_SIZE = 50;

export async function listStaff(
  tx: Tx, f: { q?: string; kind?: string; departmentId?: string; status?: string; page?: number } = {},
): Promise<Page<StaffRow>> {
  const where: string[] = []; const params: unknown[] = [];
  // working lists show current staff; people who have left stay on record and appear only when asked for
  where.push(f.status === 'former' ? `s.status = 'resigned'` : f.status === 'all' ? 'true' : `s.status <> 'resigned'`);
  if (f.kind) { params.push(f.kind); where.push(`s.kind = $${params.length}`); }
  if (f.departmentId) { params.push(f.departmentId); where.push(`s.department_id = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(u.full_name ilike $${params.length} or s.employee_no ilike $${params.length} or s.designation ilike $${params.length})`); }
  const clause = where.length ? 'where ' + where.join(' and ') : '';
  const page = safePage(f.page);
  const total = Number((await tx.query<{ n: string }>(
    `select count(*) as n from hr.staff s join platform.users u on u.id = s.user_id ${clause}`, params)).rows[0]?.n ?? 0);
  const rows = await tx.query<StaffRow>(
    `select s.id, s.user_id, s.employee_no, u.full_name, u.email, u.phone, s.kind, s.designation, d.code as department_code, s.qualification,
            s.joined_on::text, s.status, s.left_on::text,
            (select r.code from platform.memberships m join platform.roles r on r.id = m.role_id where m.user_id = s.user_id and m.status = 'active' order by r.code limit 1) as role
       from hr.staff s join platform.users u on u.id = s.user_id left join acad.departments d on d.id = s.department_id
      ${clause} order by s.employee_no limit ${STAFF_PAGE_SIZE} offset ${(page - 1) * STAFF_PAGE_SIZE}`, params);
  return { rows: rows.rows, total, page, pageSize: STAFF_PAGE_SIZE };
}

export interface StaffInsights {
  total: number; teaching: number; nonTeaching: number; onLeave: number;
  byDepartment: { department: string; teaching: number; nonTeaching: number }[];
  byDesignation: { designation: string; count: number }[];
}

export async function staffInsights(tx: Tx): Promise<StaffInsights> {
  const t = await tx.query<{ total: number; teaching: number; non_teaching: number; on_leave: number }>(
    `select count(*)::int as total, count(*) filter (where kind = 'teaching')::int as teaching,
            count(*) filter (where kind = 'non_teaching')::int as non_teaching, count(*) filter (where status = 'on_leave')::int as on_leave
       from hr.staff where status <> 'resigned'`);
  const dep = await tx.query<StaffInsights['byDepartment'][number]>(
    `select coalesce(d.code, 'Administration') as department,
            count(*) filter (where s.kind = 'teaching')::int as teaching, count(*) filter (where s.kind = 'non_teaching')::int as "nonTeaching"
       from hr.staff s left join acad.departments d on d.id = s.department_id where s.status <> 'resigned' group by 1 order by 1`);
  const des = await tx.query<StaffInsights['byDesignation'][number]>(
    `select designation, count(*)::int as count from hr.staff where status <> 'resigned' group by 1 order by count desc, designation limit 12`);
  const r = t.rows[0]!;
  return { total: r.total, teaching: r.teaching, nonTeaching: r.non_teaching, onLeave: r.on_leave, byDepartment: dep.rows, byDesignation: des.rows };
}
