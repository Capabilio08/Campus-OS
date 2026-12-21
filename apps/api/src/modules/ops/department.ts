import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { uuid } from './common';
import { dueSoon } from './transport';

const IST_DAY = `(now() at time zone 'Asia/Kolkata')::date`;
const SCOPE = `((select platform.scope_all()) or s.id = any(coalesce((select platform.scope_section_ids()), '{}'::uuid[])))`;

export interface StaffRow {
  userId: string; staffId: string; name: string; designation: string; role: string; score: number | null;
  classes: number; todayScheduled: number; todayTaken: number; sessions30: number;
  attendancePercent: number | null; today: { period: number; label: string; code: string; section: string; state: 'taken' | 'running' | 'missed' | 'upcoming' }[]; sheets: { total: number; submitted: number; approved: number; returned: number; open: number };
}
export interface Department {
  department: { id: string; code: string; name: string } | null; staff: StaffRow[];
  totals: { staff: number; classes: number; todayScheduled: number; todayTaken: number; pendingMarks: number; pendingLeave: number; unstaffed: number };
}

/** The head of department's own department: each teacher's load, classes taken today, daily attendance, mark-sheet progress and performance score. */
export async function departmentOverview(tx: Tx, userId: string): Promise<Department> {
  const d = (await tx.query<{ id: string; code: string; name: string }>(
    `select d.id, d.code, d.name from hr.staff hs join acad.departments d on d.id = hs.department_id where hs.user_id = $1`, [userId])).rows[0] ?? null;
  if (!d) return { department: null, staff: [], totals: { staff: 0, classes: 0, todayScheduled: 0, todayTaken: 0, pendingMarks: 0, pendingLeave: 0, unstaffed: 0 } };
  const staff = (await tx.query<StaffRow>(
    `select u.id as "userId", hs.id as "staffId", u.full_name as name, hs.designation, r.code as role, f.overall_score as score,
       (select count(*)::int from acad.offerings o where o.faculty_id = u.id) as classes,
       (select count(*)::int from acad.timetable_slots t where t.faculty_id = u.id and t.weekday = extract(isodow from ${IST_DAY})::int) as "todayScheduled",
       (select count(*)::int from acad.timetable_slots t where t.faculty_id = u.id and t.weekday = extract(isodow from ${IST_DAY})::int
          and exists (select 1 from att.sessions s where s.offering_id = t.offering_id and s.held_on = ${IST_DAY})) as "todayTaken",
       (select count(*)::int from att.sessions s join acad.offerings o on o.id = s.offering_id where o.faculty_id = u.id and s.held_on > ${IST_DAY} - 30) as sessions30,
       (select coalesce(jsonb_agg(jsonb_build_object('period', t.period, 'label', p.label, 'code', c.code, 'section', pr.code || ' ' || sec.name,
                'state', case when exists (select 1 from att.sessions s where s.offering_id = t.offering_id and s.held_on = ${IST_DAY}) then 'taken'
                              when p.ends_at <= (now() at time zone 'Asia/Kolkata')::time then 'missed'
                              when p.starts_at <= (now() at time zone 'Asia/Kolkata')::time then 'running' else 'upcoming' end) order by t.period), '[]'::jsonb)
          from acad.timetable_slots t join acad.periods p on p.period = t.period and p.college_id = t.college_id join acad.offerings o on o.id = t.offering_id
            join acad.courses c on c.id = o.course_id join acad.sections sec on sec.id = t.section_id join acad.programs pr on pr.id = sec.program_id
         where t.faculty_id = u.id and t.weekday = extract(isodow from ${IST_DAY})::int) as today,
       (select round(100.0 * (count(*) filter (where a.status = 'present') + 0.5 * count(*) filter (where a.status = 'half_day')) / nullif(count(*) filter (where a.status <> 'on_leave'), 0), 1)::float8
          from hr.staff_attendance a where a.staff_id = hs.id and a.day > ${IST_DAY} - 30) as "attendancePercent",
       (select jsonb_build_object('total', count(*), 'submitted', count(*) filter (where ms.status = 'submitted'), 'approved', count(*) filter (where ms.status = 'approved'),
                'returned', count(*) filter (where ms.status = 'returned'), 'open', count(*) filter (where coalesce(ms.status, 'not_started') in ('not_started', 'draft')))
          from acad.offerings o left join exam.mark_sheets ms on ms.offering_id = o.id where o.faculty_id = u.id) as sheets
     from hr.staff hs join platform.users u on u.id = hs.user_id
       join platform.memberships m on m.user_id = u.id and m.status = 'active' join platform.roles r on r.id = m.role_id and r.code in ('faculty', 'hod')
       left join perf.faculty_snapshots f on f.staff_id = hs.id
     where hs.department_id = $1 and hs.kind = 'teaching' and hs.status <> 'resigned' order by u.full_name`, [d.id])).rows;
  const n = (await tx.query<{ marks: number; leave: number; unstaffed: number }>(
    `select (select count(*)::int from exam.mark_sheets ms join acad.offerings o on o.id = ms.offering_id join acad.sections s on s.id = o.section_id where ms.status = 'submitted' and o.faculty_id <> $1 and ${SCOPE}) as marks,
            (select count(*)::int from att.leave_requests where status = 'pending') as leave,
            (select count(*)::int from acad.sections s join acad.programs p on p.id = s.program_id join acad.curriculum_entries ce on ce.program_id = s.program_id and ce.semester = s.semester
               where p.department_id = $2 and s.academic_year_id = (select id from acad.academic_years order by label desc limit 1)
                 and not exists (select 1 from acad.offerings o where o.section_id = s.id and o.course_id = ce.course_id)) as unstaffed`, [userId, d.id])).rows[0]!;
  const sum = (k: 'classes' | 'todayScheduled' | 'todayTaken') => staff.reduce((a, s) => a + s[k], 0);
  return { department: d, staff, totals: { staff: staff.length, classes: sum('classes'), todayScheduled: sum('todayScheduled'), todayTaken: sum('todayTaken'), pendingMarks: n.marks, pendingLeave: n.leave, unstaffed: n.unstaffed } };
}

export interface Slot { sectionId: string; section: string; courseId: string; code: string; title: string; offeringId: string | null; facultyId: string | null; faculty: string | null; locked: boolean }

/** Every subject this year's sections of the department should teach (from the curriculum), and who teaches each one now. */
export async function workload(tx: Tx): Promise<Slot[]> {
  return (await tx.query<Slot>(
    `select s.id as "sectionId", p.code || ' · sem ' || s.semester || ' ' || s.name as section, c.id as "courseId", c.code, c.title,
            o.id as "offeringId", o.faculty_id as "facultyId", u.full_name as faculty,
            (o.id is not null and exists (select 1 from acad.timetable_slots t where t.offering_id = o.id)) as locked
       from acad.sections s join acad.programs p on p.id = s.program_id
       join acad.curriculum_entries ce on ce.program_id = s.program_id and ce.semester = s.semester join acad.courses c on c.id = ce.course_id
       left join acad.offerings o on o.section_id = s.id and o.course_id = c.id left join platform.users u on u.id = o.faculty_id
      where s.academic_year_id = (select id from acad.academic_years order by label desc limit 1) and ${SCOPE}
      order by (o.id is null) desc, p.code, s.semester, s.name, c.code`)).rows;
}

export const assignSchema = z.object({ sectionId: uuid, courseId: uuid, facultyId: uuid });

/** Gives a subject of one of the HOD's sections to a teacher of their department, or hands it to another teacher. */
export async function assignSubject(tx: Tx, collegeId: string, raw: unknown): Promise<{ id: string; action: 'assigned' | 'reassigned' | 'unchanged' }> {
  const a = assignSchema.parse(raw);
  const sec = (await tx.query<{ department_id: string | null }>(
    `select p.department_id from acad.sections s join acad.programs p on p.id = s.program_id where s.id = $1 and ${SCOPE}`, [a.sectionId])).rows[0];
  if (!sec) throw new AcademicsError('That section is outside your department', 'forbidden');
  const planned = await tx.query(`select 1 from acad.sections s join acad.curriculum_entries ce on ce.program_id = s.program_id and ce.semester = s.semester where s.id = $1 and ce.course_id = $2`, [a.sectionId, a.courseId]);
  if (!planned.rows[0]) throw new AcademicsError('That subject is not in this section’s curriculum', 'invalid');
  const teacher = await tx.query(
    `select 1 from hr.staff hs join platform.memberships m on m.user_id = hs.user_id and m.status = 'active' join platform.roles r on r.id = m.role_id and r.code in ('faculty', 'hod')
      where hs.user_id = $1 and hs.status <> 'resigned' and hs.department_id is not distinct from $2`, [a.facultyId, sec.department_id]);
  if (!teacher.rows[0]) throw new AcademicsError('Choose a teacher from your own department', 'invalid');
  const cur = (await tx.query<{ id: string; faculty_id: string }>('select id, faculty_id from acad.offerings where section_id = $1 and course_id = $2', [a.sectionId, a.courseId])).rows[0];
  if (!cur) return { id: (await tx.query<{ id: string }>('insert into acad.offerings(college_id, section_id, course_id, faculty_id) values ($1,$2,$3,$4) returning id', [collegeId, a.sectionId, a.courseId, a.facultyId])).rows[0]!.id, action: 'assigned' };
  if (cur.faculty_id === a.facultyId) return { id: cur.id, action: 'unchanged' };
  if ((await tx.query('select 1 from acad.timetable_slots where offering_id = $1 limit 1', [cur.id])).rows[0]) throw new AcademicsError('This subject is already on the timetable. Clear its timetable periods first, then hand it over', 'conflict');
  if ((await tx.query(`select 1 from exam.mark_sheets where offering_id = $1 and status in ('submitted','approved')`, [cur.id])).rows[0]) throw new AcademicsError('Marks for this subject are already submitted, so it cannot change hands', 'conflict');
  await tx.query('update acad.offerings set faculty_id = $2 where id = $1', [cur.id, a.facultyId]);
  return { id: cur.id, action: 'reassigned' };
}

export interface Notice { key: string; tone: 'warn' | 'info'; title: string; detail: string; href: string }

/** What needs this person's attention right now, worked out from live records, so it clears itself when the work is done. */
export async function notices(tx: Tx, userId: string, perms: ReadonlySet<string>): Promise<Notice[]> {
  const out: Notice[] = [];
  const one = async (sql: string, p: unknown[] = []) => (await tx.query<{ n: number }>(sql, p)).rows[0]!.n;
  if (perms.has('exams.approve')) {
    const n = await one(`select count(*)::int as n from exam.mark_sheets ms join acad.offerings o on o.id = ms.offering_id join acad.sections s on s.id = o.section_id where ms.status = 'submitted' and o.faculty_id <> $1 and ${SCOPE}`, [userId]);
    if (n) out.push({ key: 'marks-review', tone: 'warn', title: `${n} mark ${n === 1 ? 'sheet' : 'sheets'} waiting for approval`, detail: 'Submitted by your teachers', href: '/app/exams/review' });
  }
  if (perms.has('leave.approve')) {
    const n = await one(`select count(*)::int as n from att.leave_requests where status = 'pending' and requested_by <> $1`, [userId]);
    if (n) out.push({ key: 'leave', tone: 'warn', title: `${n} leave ${n === 1 ? 'request' : 'requests'} to decide`, detail: 'Students are waiting for an answer', href: '/app/attendance/leave?status=pending' });
  }
  if (perms.has('exams.enter')) {
    const back = await one(`select count(*)::int as n from exam.mark_sheets ms join acad.offerings o on o.id = ms.offering_id where o.faculty_id = $1 and ms.status = 'returned'`, [userId]);
    if (back) out.push({ key: 'marks-back', tone: 'warn', title: `${back} mark ${back === 1 ? 'sheet' : 'sheets'} sent back to you`, detail: 'Correct them and submit again', href: '/app/exams/marks' });
  }
  if (perms.has('attendance.manage')) {
    const n = await one(
      `select count(*)::int as n from acad.timetable_slots t join acad.periods p on p.period = t.period and p.college_id = t.college_id
        where t.faculty_id = $1 and t.weekday = extract(isodow from ${IST_DAY})::int and p.ends_at < (now() at time zone 'Asia/Kolkata')::time
          and not exists (select 1 from att.sessions s where s.offering_id = t.offering_id and s.held_on = ${IST_DAY})`, [userId]);
    if (n) out.push({ key: 'attendance', tone: 'warn', title: `${n} ${n === 1 ? 'class has' : 'classes have'} no attendance yet`, detail: 'Today’s periods that have already ended', href: '/app/attendance/mine' });
  }
  if (perms.has('workload.assign')) {
    const n = (await workload(tx)).filter((s) => !s.offeringId).length;
    if (n) out.push({ key: 'unstaffed', tone: 'info', title: `${n} ${n === 1 ? 'subject has' : 'subjects have'} no teacher`, detail: 'Assign them before classes begin', href: '/app/department#assign' });
  }
  if (perms.has('transport.manage')) {
    // insurance, fitness and any other vehicle paper: from a month before expiry until the new date is entered
    const due = await dueSoon(tx, 30);
    if (due.length) {
      const when = (d: number) => (d < 0 ? `expired ${-d} ${-d === 1 ? 'day' : 'days'} ago` : d === 0 ? 'expires today' : `${d} ${d === 1 ? 'day' : 'days'} left`);
      const first = due.slice(0, 2).map((x) => `${x.route} · ${x.name} (${when(x.days)})`).join('; ');
      out.push({ key: 'transport-renewals', tone: 'warn', title: `${due.length} ${due.length === 1 ? 'paper' : 'papers'} to renew within a month`, detail: due.length > 2 ? `${first}; and ${due.length - 2} more` : first, href: '/app/transport#renew' });
    }
  }
  return out;
}
