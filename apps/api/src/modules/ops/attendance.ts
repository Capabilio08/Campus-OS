import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { PAGE_SIZE, pageOf, uuid, type Paged } from './common';

/** The attendance minimum is a rule the college sets (per program, default 75%), read in SQL so every list and total agrees. */
// The minimum attendance depends only on a student's program and batch, of which a college has a few dozen, not thousands of students:
// work it out once per pair and join it, instead of once per student.
const MINS = `mins as materialized (select program_id, academic_year_id as batch, acad.attendance_min(program_id, academic_year_id) as m
                          from (select distinct program_id, academic_year_id from sis.students) d)`;
const PCT = `round(100.0 * sum(a.classes_attended) / nullif(sum(a.classes_held), 0), 1)::float8`;

export interface AttendanceDashboard {
  students: number; overall: number | null; shortage: number; sessionsToday: number;
  byProgram: { program: string; percent: number; shortage: number }[];
  weakCourses: { course_code: string; title: string; percent: number }[];
}

export async function attendanceDashboard(tx: Tx): Promise<AttendanceDashboard> {
  const [o, prog, weak, today] = await Promise.all([
    tx.query<{ students: number; overall: number | null; shortage: number }>(
      `with per as (select a.student_id, st.program_id, st.academic_year_id as batch, ${PCT} as pct from att.course_attendance a join sis.students st on st.id = a.student_id where st.status = 'active' group by a.student_id, st.program_id, st.academic_year_id), ${MINS}
       select count(*)::int as students, round(avg(pct)::numeric, 1)::float8 as overall, count(*) filter (where pct < mins.m)::int as shortage from per join mins on mins.program_id = per.program_id and mins.batch = per.batch`),
    tx.query<AttendanceDashboard['byProgram'][number]>(
      `with per as (select a.student_id, ${PCT} as pct from att.course_attendance a group by a.student_id), ${MINS}
       select p.code as program, round(avg(per.pct)::numeric, 1)::float8 as percent, count(*) filter (where per.pct < mins.m)::int as shortage
         from per join sis.students s on s.id = per.student_id join acad.programs p on p.id = s.program_id
         join mins on mins.program_id = s.program_id and mins.batch = s.academic_year_id where s.status = 'active' group by p.code order by percent`),
    tx.query<AttendanceDashboard['weakCourses'][number]>(
      `select c.code as course_code, c.title, ${PCT} as percent from att.course_attendance a join acad.courses c on c.id = a.course_id
        group by c.code, c.title order by percent limit 6`),
    tx.query<{ n: number }>(`select count(*)::int as n from att.sessions where held_on = current_date`),
  ]);
  return { ...o.rows[0]!, sessionsToday: today.rows[0]!.n, byProgram: prog.rows, weakCourses: weak.rows };
}

export interface ShortageRow { id: string; admission_no: string; full_name: string; program_name: string; percent: number; classes_held: number }

export async function shortageList(tx: Tx, f: { programId?: string; q?: string; page?: number } = {}): Promise<Paged<ShortageRow>> {
  const where: string[] = [`s.status = 'active'`]; const params: unknown[] = [];
  if (f.programId) { params.push(f.programId); where.push(`s.program_id = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(s.full_name ilike $${params.length} or s.admission_no ilike $${params.length})`); }
  const page = pageOf(f.page);
  const base = `from att.course_attendance a join sis.students s on s.id = a.student_id join acad.programs p on p.id = s.program_id
                join mins on mins.program_id = s.program_id and mins.batch = s.academic_year_id ${where.length ? 'where ' + where.join(' and ') : ''}
                group by s.id, p.name, p.id, mins.m having ${PCT} < mins.m`;
  const total = (await tx.query<{ n: number }>(`with ${MINS} select count(*)::int as n from (select 1 ${base}) x`, params)).rows[0]!.n;
  const rows = (await tx.query<ShortageRow>(
    `with ${MINS} select s.id, s.admission_no, s.full_name, p.name as program_name, ${PCT} as percent, sum(a.classes_held)::int as classes_held
       ${base} order by percent, s.admission_no limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

const NOW_IST = `(now() at time zone 'Asia/Kolkata')`;
const LATE_AFTER_MINUTES = 10;

export interface Roster { offering: { id: string; course_code: string; title: string; section: string }; held_on: string; period: number; taken: boolean; students: { id: string; admission_no: string; full_name: string; present: boolean; away: 'leave' | 'on_duty' | null }[] }

/** The students of a class for one day and period. If attendance was already taken, shows what was recorded. */
export async function roster(tx: Tx, offeringId: string, heldOn: string, period = 0): Promise<Roster> {
  const off = (await tx.query<Roster['offering']>(
    `select o.id, c.code as course_code, c.title, p.code || ' sem ' || s.semester || ' ' || s.name as section
       from acad.offerings o join acad.courses c on c.id = o.course_id join acad.sections s on s.id = o.section_id join acad.programs p on p.id = s.program_id where o.id = $1`, [offeringId])).rows[0];
  if (!off) throw new AcademicsError('Class not found', 'not_found');
  const session = (await tx.query<{ id: string }>('select id from att.sessions where offering_id = $1 and held_on = $2 and period = $3', [offeringId, heldOn, period])).rows[0];
  const students = (await tx.query<Roster['students'][number]>(
    `select st.id, st.admission_no, st.full_name,
            coalesce(m.present, lv.kind is distinct from 'leave') as present, lv.kind as away
       from acad.offerings o join acad.section_students ss on ss.section_id = o.section_id join sis.students st on st.id = ss.student_id
       left join att.marks m on m.session_id = $2::uuid and m.student_id = st.id
       left join lateral (select l.kind from att.leave_requests l where l.student_id = st.id and l.status = 'approved' and $3::date between l.from_date and l.to_date limit 1) lv on true
      where o.id = $1 order by st.admission_no`, [offeringId, session?.id ?? null, heldOn])).rows;
  return { offering: off, held_on: heldOn, period, taken: Boolean(session), students };
}

export const takeSchema = z.object({
  offeringId: uuid, heldOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), period: z.number().int().min(0).max(12).default(0), absentIds: z.array(uuid).max(500).default([]),
});

/**
 * Records one class. Everyone in the section is present unless listed, and each student's running totals move with it.
 * Only the teacher assigned to the class can take it. Nobody else can, whatever their role: others can watch, not mark.
 */
export async function takeAttendance(tx: Tx, collegeId: string, actorId: string, raw: unknown): Promise<{ present: number; absent: number; percent: number; takenAt: string }> {
  const t = takeSchema.parse(raw);
  const clock = (await tx.query<{ today: string; now: string; dow: number }>(`select ${NOW_IST}::date::text as today, ${NOW_IST}::time::text as now, extract(isodow from $1::date)::int as dow`, [t.heldOn])).rows[0]!;
  if (t.heldOn > clock.today) throw new AcademicsError('Attendance cannot be taken for a future date', 'invalid');
  const off = (await tx.query<{ course_id: string; academic_year_id: string; semester: number; faculty_id: string }>(
    `select o.course_id, s.academic_year_id, s.semester, o.faculty_id from acad.offerings o join acad.sections s on s.id = o.section_id where o.id = $1`, [t.offeringId])).rows[0];
  if (!off) throw new AcademicsError('Class not found', 'not_found');
  if (off.faculty_id !== actorId) throw new AcademicsError('Only the teacher assigned to this class can take its attendance', 'forbidden');
  if (t.period === 0) throw new AcademicsError('Open the class from your timetable to take attendance', 'invalid');
  {
    const slot = (await tx.query<{ starts_at: string }>(
      `select p.starts_at::text from acad.timetable_slots s join acad.periods p on p.period = s.period and p.college_id = s.college_id where s.offering_id = $1 and s.weekday = $2 and s.period = $3`, [t.offeringId, clock.dow, t.period])).rows[0];
    if (!slot) throw new AcademicsError('That class is not on the timetable in this period', 'invalid');
    if (t.heldOn === clock.today && clock.now < slot.starts_at) throw new AcademicsError(`This class starts at ${slot.starts_at.slice(0, 5)}. Attendance opens then.`, 'invalid');
  }
  const session = await tx.query<{ id: string; taken_at: string }>(
    `insert into att.sessions(college_id, offering_id, held_on, period, taken_by) values ($1,$2,$3,$4,$5) on conflict (offering_id, held_on, period) do nothing returning id, taken_at::text`,
    [collegeId, t.offeringId, t.heldOn, t.period, actorId]);
  if (!session.rows[0]) throw new AcademicsError('Attendance for this class was already taken', 'conflict');
  const students = (await tx.query<{ id: string }>(`select ss.student_id as id from acad.offerings o join acad.section_students ss on ss.section_id = o.section_id where o.id = $1`, [t.offeringId])).rows;
  const absent = new Set(t.absentIds);
  for (const s of students) {
    const present = !absent.has(s.id);
    await tx.query(`insert into att.marks(session_id, college_id, student_id, present) values ($1,$2,$3,$4)`, [session.rows[0].id, collegeId, s.id, present]);
    await tx.query(
      `insert into att.course_attendance(college_id, student_id, course_id, academic_year_id, semester, classes_held, classes_attended) values ($1,$2,$3,$4,$5,1,$6)
       on conflict (student_id, course_id, academic_year_id) do update set classes_held = att.course_attendance.classes_held + 1, classes_attended = att.course_attendance.classes_attended + $6`,
      [collegeId, s.id, off.course_id, off.academic_year_id, off.semester, present ? 1 : 0]);
  }
  const gone = students.filter((s) => absent.has(s.id)).length;
  return { present: students.length - gone, absent: gone, percent: students.length ? Math.round(((students.length - gone) / students.length) * 1000) / 10 : 0, takenAt: session.rows[0].taken_at };
}

// ---------------------------------------------------------------- the live board

export type ClassState = 'taken' | 'running' | 'overdue' | 'upcoming' | 'missed';
export interface Person { id: string; full_name: string; admission_no: string }
export interface LiveClass {
  slotId: string; offeringId: string; period: number; label: string; startsAt: string; endsAt: string; room: string | null;
  course_code: string; title: string; sectionId: string; section: string; students: number;
  faculty_id: string; faculty_name: string; department: string | null; hod: string | null;
  state: ClassState; mine: boolean;
  session: null | { id: string; takenAtLabel: string; takenAt: string; takenBy: string | null; present: number; absent: number; percent: number; minutesAfterStart: number };
  compare: null | { previous: { course_code: string; title: string; period: number; percent: number; takenAtLabel: string }; droppedOut: Person[]; droppedCount: number; returnedCount: number };
}
export interface PeriodRail { period: number; label: string; startsAt: string; endsAt: string; total: number; taken: number; state: 'done' | 'now' | 'later' }
export interface LiveBoard {
  date: string; time: string; weekday: number; currentPeriod: number | null;
  summary: { scheduled: number; taken: number; waiting: number; missed: number; upcoming: number; averagePercent: number | null; withMissing: number };
  rail: PeriodRail[]; classes: LiveClass[];
  recent: { takenAtLabel: string; faculty_name: string; course_code: string; section: string; percent: number }[];
}

interface SlotRow {
  slot_id: string; offering_id: string; period: number; label: string; starts_at: string; ends_at: string; room: string | null; course_code: string; title: string; section_id: string; section: string; students: number;
  faculty_id: string; faculty_name: string; department: string | null; hod: string | null;
  session_id: string | null; taken_at: string | null; taken_time: string | null; taken_by: string | null; present: number | null; absent: number | null;
}
const hhmm = (t: string) => t.slice(0, 5);
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Every class on the timetable for one day, with who teaches it, whether attendance was taken, when, and how it compares with the class before. */
export async function liveBoard(tx: Tx, f: { date?: string; facultyId?: string; sectionId?: string; viewerId?: string; departmentOf?: string; mineOnly?: string } = {}): Promise<LiveBoard> {
  const clock = (await tx.query<{ today: string; now: string }>(`select ${NOW_IST}::date::text as today, ${NOW_IST}::time(0)::text as now`)).rows[0]!;
  const date = f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date) ? f.date : clock.today;
  const params: unknown[] = [date]; const where = ['t.weekday = extract(isodow from $1::date)::int'];
  if (f.facultyId) { params.push(f.facultyId); where.push(`t.faculty_id = $${params.length}`); }
  if (f.sectionId) { params.push(f.sectionId); where.push(`t.section_id = $${params.length}`); }
  if (f.mineOnly) { params.push(f.mineOnly); where.push(`t.section_id in (select section_id from acad.offerings where faculty_id = $${params.length})`); }
  if (f.departmentOf) { params.push(f.departmentOf); where.push(`hs.department_id = (select department_id from hr.staff where user_id = $${params.length})`); }
  const rows = (await tx.query<SlotRow>(
    `select t.id as slot_id, t.offering_id, t.period::int, p.label, p.starts_at::text, p.ends_at::text, t.room, c.code as course_code, c.title, sec.id as section_id,
            pr.code || ' · sem ' || sec.semester || ' ' || sec.name as section,
            (select count(*)::int from acad.section_students ss where ss.section_id = sec.id) as students,
            t.faculty_id, u.full_name as faculty_name, dep.code as department,
            (select hu.full_name from hr.staff hh join platform.memberships hm on hm.user_id = hh.user_id join platform.roles hr2 on hr2.id = hm.role_id join platform.users hu on hu.id = hh.user_id
              where hr2.code = 'hod' and hh.department_id = hs.department_id limit 1) as hod,
            s.id as session_id, s.taken_at::text, (s.taken_at at time zone 'Asia/Kolkata')::time(0)::text as taken_time, tu.full_name as taken_by,
            (select count(*) filter (where m.present)::int from att.marks m where m.session_id = s.id) as present,
            (select count(*) filter (where not m.present)::int from att.marks m where m.session_id = s.id) as absent
       from acad.timetable_slots t
       join acad.periods p on p.period = t.period and p.college_id = t.college_id
       join acad.offerings o on o.id = t.offering_id join acad.courses c on c.id = o.course_id
       join acad.sections sec on sec.id = t.section_id join acad.programs pr on pr.id = sec.program_id
       join platform.users u on u.id = t.faculty_id
       left join hr.staff hs on hs.user_id = t.faculty_id left join acad.departments dep on dep.id = hs.department_id
       left join att.sessions s on s.offering_id = t.offering_id and s.held_on = $1::date and s.period = t.period
       left join platform.users tu on tu.id = s.taken_by
      where ${where.join(' and ')} order by p.starts_at, pr.code, sec.name`, params)).rows;

  const isToday = date === clock.today; const isPast = date < clock.today;
  const stateOf = (r: SlotRow): ClassState => {
    if (r.session_id) return 'taken';
    if (isPast) return 'missed';
    if (!isToday) return 'upcoming';
    if (clock.now < r.starts_at) return 'upcoming';
    if (clock.now > r.ends_at) return 'missed';
    return minutes(clock.now) - minutes(r.starts_at) > LATE_AFTER_MINUTES ? 'overdue' : 'running';
  };

  // marks of every class taken that day, to compare each class with the one before it for the same section
  const ids = rows.filter((r) => r.session_id).map((r) => r.session_id!);
  const marks = ids.length === 0 ? [] : (await tx.query<{ session_id: string; student_id: string; present: boolean; full_name: string; admission_no: string }>(
    `select m.session_id, m.student_id, m.present, st.full_name, st.admission_no from att.marks m join sis.students st on st.id = m.student_id where m.session_id = any($1::uuid[])`, [ids])).rows;
  const bySession = new Map<string, typeof marks>();
  for (const m of marks) bySession.set(m.session_id, [...(bySession.get(m.session_id) ?? []), m]);

  const everyClass: LiveClass[] = rows.map((r, i) => {
    const state = stateOf(r);
    const present = r.present ?? 0; const absent = r.absent ?? 0; const total = present + absent;
    const prevRow = [...rows.slice(0, i)].reverse().find((x) => x.section_id === r.section_id && x.session_id && x.period < r.period);
    let compare: LiveClass['compare'] = null;
    if (r.session_id && prevRow?.session_id) {
      const now = bySession.get(r.session_id) ?? []; const before = new Map((bySession.get(prevRow.session_id) ?? []).map((m) => [m.student_id, m]));
      const dropped = now.filter((m) => !m.present && before.get(m.student_id)?.present);
      const returned = now.filter((m) => m.present && before.get(m.student_id) && !before.get(m.student_id)!.present);
      const pt = (prevRow.present ?? 0) + (prevRow.absent ?? 0);
      compare = {
        previous: { course_code: prevRow.course_code, title: prevRow.title, period: prevRow.period, percent: pt ? Math.round(((prevRow.present ?? 0) / pt) * 1000) / 10 : 0, takenAtLabel: hhmm(prevRow.taken_time ?? '') },
        droppedOut: dropped.slice(0, 12).map((m) => ({ id: m.student_id, full_name: m.full_name, admission_no: m.admission_no })), droppedCount: dropped.length, returnedCount: returned.length,
      };
    }
    return {
      slotId: r.slot_id, offeringId: r.offering_id, period: r.period, label: r.label, startsAt: hhmm(r.starts_at), endsAt: hhmm(r.ends_at), room: r.room,
      course_code: r.course_code, title: r.title, sectionId: r.section_id, section: r.section, students: r.students,
      faculty_id: r.faculty_id, faculty_name: r.faculty_name, department: r.department, hod: r.hod, state, mine: r.faculty_id === f.viewerId,
      session: r.session_id ? {
        id: r.session_id, takenAtLabel: hhmm(r.taken_time ?? ''), takenAt: r.taken_at ?? '', takenBy: r.taken_by, present, absent,
        percent: total ? Math.round((present / total) * 1000) / 10 : 0, minutesAfterStart: minutes(r.taken_time ?? '00:00') - minutes(r.starts_at),
      } : null,
      compare,
    };
  });

  // a teacher sees only their own classes, but the comparison above used the whole section
  const classes = f.mineOnly ? everyClass.filter((c) => c.faculty_id === f.mineOnly) : everyClass;
  const periods = new Map<number, PeriodRail>();
  for (const c of classes) {
    const p = periods.get(c.period) ?? { period: c.period, label: c.label, startsAt: c.startsAt, endsAt: c.endsAt, total: 0, taken: 0, state: 'later' as const };
    const state = !isToday ? (isPast ? 'done' : 'later') : clock.now.slice(0, 5) >= c.endsAt ? 'done' : clock.now.slice(0, 5) >= c.startsAt ? 'now' : 'later';
    periods.set(c.period, { ...p, total: p.total + 1, taken: p.taken + (c.session ? 1 : 0), state });
  }
  const taken = classes.filter((c) => c.session);
  const current = [...periods.values()].find((p) => p.state === 'now');
  return {
    date, time: clock.now, weekday: Number((await tx.query<{ d: number }>(`select extract(isodow from $1::date)::int as d`, [date])).rows[0]!.d), currentPeriod: current?.period ?? null,
    summary: {
      scheduled: classes.length, taken: taken.length, waiting: classes.filter((c) => c.state === 'running' || c.state === 'overdue').length, missed: classes.filter((c) => c.state === 'missed').length,
      upcoming: classes.filter((c) => c.state === 'upcoming').length,
      averagePercent: taken.length ? Math.round((taken.reduce((n, c) => n + c.session!.percent, 0) / taken.length) * 10) / 10 : null,
      withMissing: classes.filter((c) => (c.compare?.droppedCount ?? 0) > 0).length,
    },
    rail: [...periods.values()].sort((a, b) => a.period - b.period), classes,
    recent: [...taken].sort((a, b) => b.session!.takenAt.localeCompare(a.session!.takenAt)).slice(0, 8)
      .map((c) => ({ takenAtLabel: c.session!.takenAtLabel, faculty_name: c.faculty_name, course_code: c.course_code, section: c.section, percent: c.session!.percent })),
  };
}

export interface ClassDetail { cls: LiveClass; roster: { id: string; admission_no: string; full_name: string; present: boolean | null }[]; board: LiveBoard['summary'] }

/** One class on one day: its timing, the roll as recorded, and the comparison with the previous class of the same section. */
export async function classDetail(tx: Tx, offeringId: string, period: number, date: string, viewerId?: string): Promise<ClassDetail> {
  const sec = (await tx.query<{ section_id: string }>(`select section_id from acad.offerings where id = $1`, [offeringId])).rows[0];
  if (!sec) throw new AcademicsError('Class not found', 'not_found');
  const board = await liveBoard(tx, { date, sectionId: sec.section_id, viewerId });
  const cls = board.classes.find((c) => c.offeringId === offeringId && c.period === period);
  if (!cls) throw new AcademicsError('That class is not on the timetable at this period', 'not_found');
  const students = (await tx.query<ClassDetail['roster'][number]>(
    `select st.id, st.admission_no, st.full_name, m.present from acad.section_students ss join sis.students st on st.id = ss.student_id
       left join att.marks m on m.session_id = $2::uuid and m.student_id = st.id where ss.section_id = $1 order by st.admission_no`, [sec.section_id, cls.session?.id ?? null])).rows;
  return { cls, roster: students, board: board.summary };
}
