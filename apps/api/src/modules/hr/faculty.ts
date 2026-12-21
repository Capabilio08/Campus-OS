import type { Tx } from '../../platform/tenant-tx';
import type { PiiCrypto } from '../../platform/pii';

/** "Today" in the college's own timezone, so a late-evening check in India does not roll over to the next UTC day. */
const TODAY = `(now() at time zone 'Asia/Kolkata')::date`;
const LIVE = `s.kind = 'teaching' and s.status <> 'resigned'`;
const TODAY_JOIN = `left join hr.staff_attendance ta on ta.staff_id = s.id and ta.day = ${TODAY}`;
const HOD = `s.designation ilike '%Head of Department%'`;

export interface FacultyDashboard { date: string; total: number; present: number; onLeave: number; absent: number; notMarked: number }

export async function facultyDashboard(tx: Tx): Promise<FacultyDashboard> {
  const r = await tx.query<{ date: string; total: number; present: number; on_leave: number; absent: number; not_marked: number }>(
    `select ${TODAY}::text as date, count(*)::int as total,
            count(*) filter (where ta.status in ('present','half_day'))::int as present,
            count(*) filter (where ta.status = 'on_leave')::int as on_leave,
            count(*) filter (where ta.status = 'absent')::int as absent,
            count(*) filter (where ta.status is null)::int as not_marked
       from hr.staff s ${TODAY_JOIN} where ${LIVE}`);
  const x = r.rows[0]!;
  return { date: x.date, total: x.total, present: x.present, onLeave: x.on_leave, absent: x.absent, notMarked: x.not_marked };
}

export interface DepartmentCard { id: string; code: string; name: string; total: number; present: number; on_leave: number; hod: string | null }

export async function facultyDepartments(tx: Tx): Promise<DepartmentCard[]> {
  return (await tx.query<DepartmentCard>(
    `select d.id, d.code, d.name, count(*)::int as total,
            count(*) filter (where ta.status in ('present','half_day'))::int as present,
            count(*) filter (where ta.status = 'on_leave')::int as on_leave,
            (select u.full_name from hr.staff h join platform.users u on u.id = h.user_id
              where h.department_id = d.id and h.designation ilike '%Head of Department%' limit 1) as hod
       from acad.departments d
       join hr.staff s on s.department_id = d.id and ${LIVE}
       ${TODAY_JOIN}
      group by d.id order by d.name`)).rows;
}

export interface FacultyCard {
  id: string; full_name: string; employee_no: string; designation: string; department_code: string | null;
  today: string | null; photo_document_id: string | null;
}

export async function listFaculty(tx: Tx, f: { departmentId?: string; q?: string }): Promise<FacultyCard[]> {
  const where = [LIVE]; const params: unknown[] = [];
  if (f.departmentId) { params.push(f.departmentId); where.push(`s.department_id = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(u.full_name ilike $${params.length} or s.employee_no ilike $${params.length})`); }
  return (await tx.query<FacultyCard>(
    `select s.id, u.full_name, s.employee_no, s.designation, d.code as department_code, ta.status as today,
            (select id from docs.documents where entity_type = 'staff' and entity_id = s.id and type_code = 'profile_photo' and is_current limit 1) as photo_document_id
       from hr.staff s join platform.users u on u.id = s.user_id left join acad.departments d on d.id = s.department_id
       ${TODAY_JOIN}
      where ${where.join(' and ')}
      order by (case when ${HOD} then 0 when s.designation = 'Professor' then 1 when s.designation = 'Associate Professor' then 2 else 3 end), u.full_name
      limit 300`, params)).rows;
}

export interface FacultyProfile {
  id: string; user_id: string; full_name: string; employee_no: string; email: string; phone: string | null; designation: string;
  qualification: string | null; joined_on: string | null; department_id: string | null; department_name: string | null;
  today: string | null; photo_document_id: string | null;
}

export async function getFaculty(tx: Tx, pii: PiiCrypto, id: string): Promise<FacultyProfile | null> {
  const r = await tx.query<Omit<FacultyProfile, 'phone'> & { phone_enc: string | null }>(
    `select s.id, s.user_id, u.full_name, s.employee_no, u.email, s.phone_enc, s.designation, s.qualification, s.joined_on::text,
            s.department_id, d.name as department_name, ta.status as today,
            (select id from docs.documents where entity_type = 'staff' and entity_id = s.id and type_code = 'profile_photo' and is_current limit 1) as photo_document_id
       from hr.staff s join platform.users u on u.id = s.user_id left join acad.departments d on d.id = s.department_id
       ${TODAY_JOIN}
      where s.id = $1 and s.kind = 'teaching'`, [id]);
  const row = r.rows[0];
  if (!row) return null;
  const { phone_enc, ...rest } = row;
  return { ...rest, phone: phone_enc ? pii.decrypt(phone_enc) : null };
}

export interface Subject { offering_id: string; course_code: string; title: string; credits: string; course_type: string; section: string; program_code: string; semester: number; students: number; periods_per_week: number }
export interface Period { period: number; label: string; starts: string; ends: string; minutes: number }
export interface Slot { weekday: number; period: number; room: string | null; course_code: string; title: string; section: string; program_code: string }
export interface Cover { on_date: string; period: number; course_code: string; section: string; other: string; direction: 'covering' | 'covered_by'; reason: string | null }
export interface DayLoad { weekday: number; classes: number; hours: number; free_periods: number; free_hours: number }
export interface Teaching {
  subjects: Subject[]; periods: Period[]; slots: Slot[]; covers: Cover[];
  workload: { weekly_hours: number; average_daily_hours: number; busiest_day_hours: number; days: DayLoad[] };
  today_weekday: number;
}

const hm = (t: string) => t.slice(0, 5);
const round1 = (n: number) => Math.round(n * 10) / 10;

export async function facultyTeaching(tx: Tx, userId: string): Promise<Teaching> {
  const subjects = (await tx.query<Subject>(
    `select o.id as offering_id, c.code as course_code, c.title, c.credits::text, c.course_type, sc.name as section, p.code as program_code, sc.semester,
            (select count(*)::int from acad.section_students ss where ss.section_id = sc.id) as students,
            (select count(*)::int from acad.timetable_slots t where t.offering_id = o.id) as periods_per_week
       from acad.offerings o join acad.courses c on c.id = o.course_id join acad.sections sc on sc.id = o.section_id
       join acad.programs p on p.id = sc.program_id
      where o.faculty_id = $1 order by p.code, sc.semester, c.code`, [userId])).rows;
  const periods = (await tx.query<{ period: number; label: string; starts_at: string; ends_at: string; minutes: number }>(
    `select period, label, starts_at::text, ends_at::text, (extract(epoch from ends_at - starts_at) / 60)::int as minutes
       from acad.periods order by period`)).rows.map((p) => ({ period: p.period, label: p.label, starts: hm(p.starts_at), ends: hm(p.ends_at), minutes: p.minutes }));
  const slots = (await tx.query<Slot>(
    `select t.weekday, t.period, t.room, c.code as course_code, c.title, sc.name as section, p.code as program_code
       from acad.timetable_slots t join acad.offerings o on o.id = t.offering_id join acad.courses c on c.id = o.course_id
       join acad.sections sc on sc.id = t.section_id join acad.programs p on p.id = sc.program_id
      where t.faculty_id = $1 order by t.weekday, t.period`, [userId])).rows;
  const covers = (await tx.query<Cover>(
    `select s.on_date::text, s.period, c.code as course_code, sc.name as section,
            case when s.substitute_faculty_id = $1 then uo.full_name else us.full_name end as other,
            case when s.substitute_faculty_id = $1 then 'covering' else 'covered_by' end as direction, s.reason
       from acad.substitutions s join acad.offerings o on o.id = s.offering_id join acad.courses c on c.id = o.course_id
       join acad.sections sc on sc.id = s.section_id
       join platform.users uo on uo.id = s.original_faculty_id join platform.users us on us.id = s.substitute_faculty_id
      where (s.substitute_faculty_id = $1 or s.original_faculty_id = $1)
        and s.on_date >= ${TODAY} - 30
      order by s.on_date desc, s.period`, [userId])).rows as Cover[];
  const today = (await tx.query<{ d: number }>(`select extract(isodow from ${TODAY})::int as d`)).rows[0]!.d;

  const minutes = new Map(periods.map((p) => [p.period, p.minutes]));
  const allMinutes = periods.reduce((a, p) => a + p.minutes, 0);
  const days: DayLoad[] = [1, 2, 3, 4, 5, 6].map((weekday) => {
    const mine = slots.filter((s) => s.weekday === weekday);
    const used = mine.reduce((a, s) => a + (minutes.get(s.period) ?? 0), 0);
    return { weekday, classes: mine.length, hours: round1(used / 60), free_periods: periods.length - mine.length, free_hours: round1((allMinutes - used) / 60) };
  });
  const weekly = round1(days.reduce((a, d) => a + d.hours, 0));
  const teachingDays = days.filter((d) => d.classes > 0).length;
  return {
    subjects, periods, slots, covers, today_weekday: today,
    workload: { weekly_hours: weekly, average_daily_hours: teachingDays ? round1(weekly / teachingDays) : 0, busiest_day_hours: Math.max(0, ...days.map((d) => d.hours)), days },
  };
}

export interface StaffAttendance {
  summary: { window_days: number; present: number; half_day: number; on_leave: number; absent: number; attendance_percent: number | null };
  days: { day: string; status: string; note: string | null }[];
}

export async function facultyAttendance(tx: Tx, staffId: string): Promise<StaffAttendance> {
  const days = (await tx.query<{ day: string; status: string; note: string | null }>(
    `select day::text, status, note from hr.staff_attendance where staff_id = $1 and day > ${TODAY} - 30 order by day desc`, [staffId])).rows;
  const n = (s: string) => days.filter((d) => d.status === s).length;
  const present = n('present'); const half = n('half_day'); const leave = n('on_leave'); const absent = n('absent');
  const counted = present + half + absent; // approved leave does not count against attendance
  return {
    days,
    summary: { window_days: 30, present, half_day: half, on_leave: leave, absent, attendance_percent: counted ? round1(((present + half * 0.5) / counted) * 100) : null },
  };
}

export interface FacultyPerformance {
  source: string; overall_score: number; teaching_quality: number; student_feedback: string; mentoring: number; research_output: number;
  innovation: number; courses_published: number; sessions_conducted: number; trend: number[];
}

export async function facultyPerformance(tx: Tx, staffId: string): Promise<FacultyPerformance | null> {
  return (await tx.query<FacultyPerformance>(
    `select source, overall_score, teaching_quality, student_feedback::text, mentoring, research_output, innovation, courses_published, sessions_conducted, trend
       from perf.faculty_snapshots where staff_id = $1`, [staffId])).rows[0] ?? null;
}

export interface ClassResult { course_code: string; title: string; section: string; program_code: string; students: number; attendance_percent: number | null; below_75: number; mid1_percent: number | null; mid2_percent: number | null }
export interface CollegePerformance { classes: ClassResult[]; overall: { students: number; attendance_percent: number | null; mid1_percent: number | null; mid2_percent: number | null; below_75: number } }

/** How the faculty member's own classes are doing: attendance and mid-exam marks of the students they teach. */
export async function facultyCollegePerformance(tx: Tx, userId: string): Promise<CollegePerformance> {
  const rows = (await tx.query<{ course_code: string; title: string; section: string; program_code: string; students: number; held: string | null; attended: string | null; below_75: number; mid1: string | null; mid2: string | null ; mid_max: string }>(
    `with mins as materialized (select program_id, academic_year_id as batch, acad.attendance_min(program_id, academic_year_id) as m from (select distinct program_id, academic_year_id from sis.students) d)
     select c.code as course_code, c.title, sc.name as section, p.code as program_code, count(distinct ss.student_id)::int as students,
            sum(a.classes_held) as held, sum(a.classes_attended) as attended,
            count(*) filter (where a.classes_held > 0 and a.classes_attended * 100 < a.classes_held * mins.m)::int as below_75,
            avg(r.mid1) as mid1, avg(r.mid2) as mid2, coalesce((acad.rules_for(p.id, acad.section_batch(sc.id))->'internal'->>'midMax')::numeric, 25) as mid_max
       from acad.offerings o
       join acad.courses c on c.id = o.course_id join acad.sections sc on sc.id = o.section_id join acad.programs p on p.id = sc.program_id
       left join acad.section_students ss on ss.section_id = o.section_id
       left join sis.students stu on stu.id = ss.student_id
       left join mins on mins.program_id = p.id and mins.batch = stu.academic_year_id
       left join exam.course_results r on r.student_id = ss.student_id and r.course_id = o.course_id and r.academic_year_id = sc.academic_year_id
       left join att.course_attendance a on a.student_id = ss.student_id and a.course_id = o.course_id and a.academic_year_id = sc.academic_year_id
      where o.faculty_id = $1
      group by c.code, c.title, sc.id, sc.name, p.code, p.id order by p.code, c.code`, [userId])).rows;
  const pct = (v: string | number | null, max: string | number) => (v === null ? null : round1((Number(v) / Number(max)) * 100));
  const classes: ClassResult[] = rows.map((r) => ({
    course_code: r.course_code, title: r.title, section: r.section, program_code: r.program_code, students: r.students,
    attendance_percent: r.held && Number(r.held) > 0 ? round1((Number(r.attended) / Number(r.held)) * 100) : null,
    below_75: r.below_75, mid1_percent: pct(r.mid1, r.mid_max), mid2_percent: pct(r.mid2, r.mid_max),
  }));
  const weighted = (pick: (c: ClassResult) => number | null) => {
    const w = classes.filter((c) => pick(c) !== null);
    const total = w.reduce((a, c) => a + c.students, 0);
    return total ? round1(w.reduce((a, c) => a + pick(c)! * c.students, 0) / total) : null;
  };
  return {
    classes,
    overall: {
      students: classes.reduce((a, c) => a + c.students, 0), below_75: classes.reduce((a, c) => a + c.below_75, 0),
      attendance_percent: weighted((c) => c.attendance_percent), mid1_percent: weighted((c) => c.mid1_percent), mid2_percent: weighted((c) => c.mid2_percent),
    },
  };
}
