import "server-only";
import { campusQueryParams } from "./db";

/** Everything the faculty dashboard and teaching views read. `staffId` is the teacher's staff-record id (platform user id). */
const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
export const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Periods with no configured timing count as 50 minutes. */
const MINUTES = "coalesce(extract(epoch from (p.ends_at - p.starts_at)) / 60, 50)";

export interface ClassRow { offeringId: string; sectionId: string; label: string; code: string; title: string; credits: number | null; students: number }
export const classesOf = (collegeId: string, staffId: string) => q<ClassRow>(
  `select o.id "offeringId", o.section_id "sectionId", pr.name || ' · Sem ' || s.semester || ' ' || s.name as label, c.code, c.title, c.credits::float8 credits,
          (select count(*)::int from acad.section_students x where x.section_id=o.section_id) students
     from acad.offerings o join acad.courses c on c.id=o.course_id join acad.sections s on s.id=o.section_id join acad.programs pr on pr.id=s.program_id
    where o.college_id=$1 and o.faculty_id=$2 order by pr.name, s.semester, c.code`, [collegeId, staffId]);

export interface Workload { byDay: { weekday: number; minutes: number; periods: number; free: number }[]; weekMinutes: number; weekPeriods: number; departmentAverageMinutes: number | null }
export async function workloadOf(collegeId: string, staffId: string): Promise<Workload> {
  const [days, [dept], teachingPeriods] = await Promise.all([
    q<{ weekday: number; minutes: number; periods: number }>(
      `select t.weekday, round(sum(${MINUTES}))::int minutes, count(*)::int periods from acad.timetable_slots t left join acad.periods p on p.college_id=t.college_id and p.period=t.period
        where t.college_id=$1 and t.faculty_id=$2 group by 1 order by 1`, [collegeId, staffId]),
    q<{ avg: number | null }>(
      `select round(avg(m))::int avg from (select sum(${MINUTES}) m from acad.timetable_slots t left join acad.periods p on p.college_id=t.college_id and p.period=t.period
         join hr.staff h on h.user_id=t.faculty_id and h.college_id=t.college_id
        where t.college_id=$1 and h.department_id = (select department_id from hr.staff where college_id=$1 and user_id=$2) group by t.faculty_id) x`, [collegeId, staffId]),
    q<{ n: number }>("select count(*)::int n from acad.periods where college_id=$1 and not is_break", [collegeId]),
  ]);
  const slotsInDay = teachingPeriods[0]?.n ?? 6;
  const byDay = [1, 2, 3, 4, 5, 6].map((d) => { const r = days.find((x) => x.weekday === d); return { weekday: d, minutes: r?.minutes ?? 0, periods: r?.periods ?? 0, free: Math.max(0, slotsInDay - (r?.periods ?? 0)) }; });
  return { byDay, weekMinutes: byDay.reduce((a, d) => a + d.minutes, 0), weekPeriods: byDay.reduce((a, d) => a + d.periods, 0), departmentAverageMinutes: dept?.avg ?? null };
}

export interface TodayRow { period: number; label: string; starts: string | null; ends: string | null; isBreak: boolean; kind: "class" | "free" | "break" | "covering" | "covered"; code: string | null; title: string | null; where: string | null; taken: boolean }
export async function todayOf(collegeId: string, staffId: string, isoDate: string): Promise<TodayRow[]> {
  const [periods, slots, subs, taken] = await Promise.all([
    q<{ period: number; label: string; starts: string | null; ends: string | null; is_break: boolean }>("select period, label, to_char(starts_at,'HH24:MI') starts, to_char(ends_at,'HH24:MI') ends, is_break from acad.periods where college_id=$1 order by starts_at, period", [collegeId]),
    q<{ period: number; code: string; title: string; room: string | null; label: string; offering_id: string }>(
      `select t.period, c.code, c.title, t.room, pr.name || ' · Sem ' || s.semester || ' ' || s.name as label, t.offering_id from acad.timetable_slots t join acad.offerings o on o.id=t.offering_id join acad.courses c on c.id=o.course_id
         join acad.sections s on s.id=t.section_id join acad.programs pr on pr.id=s.program_id where t.college_id=$1 and t.faculty_id=$2 and t.weekday = extract(isodow from $3::date)::int`, [collegeId, staffId, isoDate]),
    q<{ period: number; code: string; title: string; label: string; original: string; substitute: string }>(
      `select sb.period, c.code, c.title, pr.name || ' · Sem ' || s.semester || ' ' || s.name as label, sb.original_faculty_id::text original, sb.substitute_faculty_id::text substitute
         from acad.substitutions sb join acad.offerings o on o.id=sb.offering_id join acad.courses c on c.id=o.course_id join acad.sections s on s.id=sb.section_id join acad.programs pr on pr.id=s.program_id
        where sb.college_id=$1 and sb.on_date=$3::date and (sb.original_faculty_id=$2 or sb.substitute_faculty_id=$2)`, [collegeId, staffId, isoDate]),
    q<{ period: number; offering_id: string }>("select period, offering_id from att.sessions where college_id=$1 and held_on=$2::date", [collegeId, isoDate]),
  ]);
  return periods.map((p) => {
    const slot = slots.find((s) => s.period === p.period);
    const sub = subs.find((s) => s.period === p.period);
    const base = { period: p.period, label: p.label, starts: p.starts, ends: p.ends, isBreak: p.is_break };
    if (p.is_break) return { ...base, kind: "break" as const, code: null, title: null, where: null, taken: false };
    if (sub && sub.substitute === staffId) return { ...base, kind: "covering" as const, code: sub.code, title: sub.title, where: sub.label, taken: false };
    if (sub && sub.original === staffId) return { ...base, kind: "covered" as const, code: sub.code, title: sub.title, where: sub.label, taken: false };
    if (slot) return { ...base, kind: "class" as const, code: slot.code, title: slot.title, where: [slot.label, slot.room].filter(Boolean).join(" · "), taken: taken.some((t) => t.period === p.period && t.offering_id === slot.offering_id) };
    return { ...base, kind: "free" as const, code: null, title: null, where: null, taken: false };
  });
}

export interface SubRow { on_date: string; period: number; code: string; label: string; other: string | null; reason: string | null; role: "covered" | "covering" }
export const substitutionsOf = (collegeId: string, staffId: string) => q<SubRow>(
  `select to_char(sb.on_date,'YYYY-MM-DD') on_date, sb.period, c.code, pr.name || ' · Sem ' || s.semester || ' ' || s.name as label, sb.reason,
          case when sb.original_faculty_id=$2 then 'covered' else 'covering' end role,
          (select u.full_name from platform.users u where u.id = case when sb.original_faculty_id=$2 then sb.substitute_faculty_id else sb.original_faculty_id end) other
     from acad.substitutions sb join acad.offerings o on o.id=sb.offering_id join acad.courses c on c.id=o.course_id join acad.sections s on s.id=sb.section_id join acad.programs pr on pr.id=s.program_id
    where sb.college_id=$1 and (sb.original_faculty_id=$2 or sb.substitute_faculty_id=$2) and sb.on_date >= current_date - 30 order by sb.on_date desc, sb.period limit 40`, [collegeId, staffId]);

/** Scheduled classes in the last 14 days against attendance sessions actually taken. */
export async function attendanceCompliance(collegeId: string, staffId: string) {
  const [r] = await q<{ scheduled: number; taken: number }>(
    `select count(*)::int scheduled, count(*) filter (where exists (select 1 from att.sessions a where a.offering_id=t.offering_id and a.held_on=d::date and a.period=t.period))::int taken
       from generate_series(current_date - 13, current_date, interval '1 day') d join acad.timetable_slots t on t.weekday = extract(isodow from d)::int
      where t.college_id=$1 and t.faculty_id=$2`, [collegeId, staffId]);
  return r ?? { scheduled: 0, taken: 0 };
}

export interface CoursePerf { code: string; title: string; students: number; pass_pct: number | null; avg_marks: number | null; attendance_pct: number | null }
export const collegePerformance = (collegeId: string, staffId: string) => q<CoursePerf>(
  `with mine as (select distinct o.course_id, o.section_id from acad.offerings o where o.college_id=$1 and o.faculty_id=$2),
        learners as (select distinct m.course_id, x.student_id from mine m join acad.section_students x on x.section_id=m.section_id)
   select c.code, c.title, (select count(*)::int from learners l where l.course_id=c.id) students,
          (select round(100.0 * count(*) filter (where r.status='pass') / nullif(count(*) filter (where r.status in ('pass','fail','absent')), 0), 1)::float8 from exam.course_results r join learners l on l.course_id=r.course_id and l.student_id=r.student_id where r.course_id=c.id) pass_pct,
          (select round(avg(r.total_marks) filter (where r.status in ('pass','fail')), 1)::float8 from exam.course_results r join learners l on l.course_id=r.course_id and l.student_id=r.student_id where r.course_id=c.id) avg_marks,
          (select round(100.0 * sum(a.classes_attended) / nullif(sum(a.classes_held), 0), 1)::float8 from att.course_attendance a join learners l on l.course_id=a.course_id and l.student_id=a.student_id where a.course_id=c.id) attendance_pct
     from acad.courses c where c.id in (select course_id from mine) order by c.code`, [collegeId, staffId]);

export interface Snapshot { overall_score: number | null; teaching_quality: number | null; student_feedback: number | null; mentoring: number | null; research_output: number | null; innovation: number | null; courses_published: number | null; sessions_conducted: number | null; updated_at: Date | null; trend: unknown }
export const capabilioPerformance = async (collegeId: string, staffRowId: string) =>
  (await q<Snapshot>("select overall_score, teaching_quality, student_feedback::float8 student_feedback, mentoring, research_output, innovation, courses_published, sessions_conducted, updated_at, trend from perf.faculty_snapshots where college_id=$1 and staff_id=$2", [collegeId, staffRowId]))[0] ?? null;

export const hm = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;

// ---- classes, the attendance sheet, and the overviews ----
export interface ClassStudent { id: string; name: string; admissionNo: string; held: number; attended: number; pct: number | null; internal: number | null }
export async function classStudents(collegeId: string, offeringId: string) {
  const [info] = await q<{ code: string; title: string; label: string; faculty: string | null; section_id: string; lab: boolean }>(
    `select c.code, c.title, pr.name || ' · Sem ' || s.semester || ' ' || s.name label, (select u.full_name from platform.users u where u.id=o.faculty_id) faculty, o.section_id, (c.course_type='lab') lab
       from acad.offerings o join acad.courses c on c.id=o.course_id join acad.sections s on s.id=o.section_id join acad.programs pr on pr.id=s.program_id where o.id=$1 and o.college_id=$2`, [offeringId, collegeId]);
  if (!info) return null;
  const students = await q<ClassStudent>(
    `select st.id, st.full_name name, st.admission_no "admissionNo", coalesce(a.classes_held,0)::int held, coalesce(a.classes_attended,0)::int attended,
            case when coalesce(a.classes_held,0) > 0 then round(100.0 * a.classes_attended / a.classes_held, 1)::float8 end pct, r.internal_total::float8 internal
       from acad.section_students x join sis.students st on st.id=x.student_id join acad.offerings o on o.id=$2 join acad.sections sc on sc.id=o.section_id
       left join att.course_attendance a on a.student_id=st.id and a.course_id=o.course_id and a.academic_year_id=sc.academic_year_id
       left join exam.course_results r on r.student_id=st.id and r.course_id=o.course_id and r.academic_year_id=sc.academic_year_id where x.college_id=$1 and x.section_id=o.section_id order by st.full_name`, [collegeId, offeringId]);
  const slots = await q<{ weekday: number; period: number; starts: string | null; ends: string | null }>(
    "select t.weekday, t.period, to_char(p.starts_at,'HH24:MI') starts, to_char(p.ends_at,'HH24:MI') ends from acad.timetable_slots t left join acad.periods p on p.college_id=t.college_id and p.period=t.period where t.offering_id=$1 order by t.weekday, t.period", [offeringId]);
  return { ...info, students, slots };
}

export async function attendanceSheet(collegeId: string, offeringId: string, date: string, period: number) {
  const base = await classStudents(collegeId, offeringId);
  if (!base) return null;
  const marks = await q<{ student_id: string; present: boolean }>("select m.student_id, m.present from att.sessions s join att.marks m on m.session_id=s.id where s.offering_id=$1 and s.held_on=$2::date and s.period=$3", [offeringId, date, period]);
  const [when] = await q<{ starts: string | null; ends: string | null; label: string | null }>("select to_char(starts_at,'HH24:MI') starts, to_char(ends_at,'HH24:MI') ends, label from acad.periods where college_id=$1 and period=$2", [collegeId, period]);
  return { ...base, taken: marks.length > 0, absent: new Set(marks.filter((m) => !m.present).map((m) => m.student_id)), when: when ?? null };
}

export interface DayClass { department: string | null; period: number; starts: string | null; ends: string | null; code: string; title: string; label: string; teacher: string | null; covered: boolean; taken: boolean; present: number; total: number; offeringId: string }
/** Every class on the timetable for a date, with whether its attendance has been taken. Optionally one department's. */
export const classesOnDate = (collegeId: string, isoDate: string, departmentId?: string | null) => q<DayClass>(
  `select d.name department, t.period, to_char(pd.starts_at,'HH24:MI') starts, to_char(pd.ends_at,'HH24:MI') ends, c.code, c.title, pr.name || ' · Sem ' || s.semester || ' ' || s.name label,
          (select u.full_name from platform.users u where u.id = coalesce(sb.substitute_faculty_id, t.faculty_id)) teacher, (sb.id is not null) covered, (ses.id is not null) taken,
          coalesce((select count(*) filter (where m.present)::int from att.marks m where m.session_id=ses.id), 0) present, coalesce((select count(*)::int from att.marks m where m.session_id=ses.id), 0) total, t.offering_id "offeringId"
     from acad.timetable_slots t join acad.offerings o on o.id=t.offering_id join acad.courses c on c.id=o.course_id join acad.sections s on s.id=t.section_id join acad.programs pr on pr.id=s.program_id
     left join acad.departments d on d.id=pr.department_id left join acad.periods pd on pd.college_id=t.college_id and pd.period=t.period
     left join acad.substitutions sb on sb.offering_id=t.offering_id and sb.on_date=$2::date and sb.period=t.period
     left join att.sessions ses on ses.offering_id=t.offering_id and ses.held_on=$2::date and ses.period=t.period
    where t.college_id=$1 and t.weekday = extract(isodow from $2::date)::int and ($3::uuid is null or pr.department_id=$3) order by d.name, pd.starts_at nulls last, t.period, c.code`, [collegeId, isoDate, departmentId ?? null]);
