/** Taking a class's attendance. One submit records the session, every student's mark, and the running totals the HOD and college overviews read. */
export interface Tx { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> }
export class AttendanceError extends Error {}
export interface Taker { collegeId: string; staffId: string }
export interface Taken { present: number; absent: number; total: number; edited: boolean }

/** The teacher of the class may take it, and so may a colleague covering it (a substitution) on that day. */
async function mayTake(tx: Tx, t: Taker, offeringId: string, date: string, period: number) {
  const o = (await tx.query<{ course_id: string; section_id: string; academic_year_id: string; semester: number; faculty_id: string }>(
    `select o.course_id, o.section_id, s.academic_year_id, s.semester, o.faculty_id from acad.offerings o join acad.sections s on s.id=o.section_id where o.id=$1 and o.college_id=$2`, [offeringId, t.collegeId])).rows[0];
  if (!o) throw new AttendanceError("That class does not exist.");
  const covering = (await tx.query("select 1 from acad.substitutions where college_id=$1 and offering_id=$2 and on_date=$3::date and period=$4 and substitute_faculty_id=$5", [t.collegeId, offeringId, date, period, t.staffId])).rows.length > 0;
  if (o.faculty_id !== t.staffId && !covering) throw new AttendanceError("You can only take attendance for a class you teach or are covering.");
  // the class must be on the timetable for that weekday and period
  const slot = (await tx.query("select 1 from acad.timetable_slots where college_id=$1 and offering_id=$2 and period=$3 and weekday = extract(isodow from $4::date)::int", [t.collegeId, offeringId, period, date])).rows.length > 0;
  if (!slot) throw new AttendanceError("This class is not on the timetable for that day and period.");
  return o;
}

/** `today` is the college's date (India). Attendance can be taken for today or the last 7 days, never for the future. */
export async function takeAttendance(tx: Tx, t: Taker, today: string, input: { offeringId: string; date: string; period: number; absentIds: string[] }): Promise<Taken> {
  const { offeringId, date, period } = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AttendanceError("Choose a valid date.");
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
  if (days < 0) throw new AttendanceError("Attendance cannot be taken for a future class.");
  if (days > 7) throw new AttendanceError("Attendance can only be corrected for the last 7 days. Ask the college office.");
  const o = await mayTake(tx, t, offeringId, date, period);

  const students = (await tx.query<{ student_id: string }>("select student_id from acad.section_students where college_id=$1 and section_id=$2", [t.collegeId, o.section_id])).rows.map((r) => r.student_id);
  if (students.length === 0) throw new AttendanceError("There are no students in this class.");
  const absent = new Set(input.absentIds);
  for (const a of absent) if (!students.includes(a)) throw new AttendanceError("A student marked absent is not in this class.");

  const existing = (await tx.query<{ id: string }>("select id from att.sessions where offering_id=$1 and held_on=$2::date and period=$3", [offeringId, date, period])).rows[0];
  const before = new Map<string, boolean>();
  if (existing) for (const r of (await tx.query<{ student_id: string; present: boolean }>("select student_id, present from att.marks where session_id=$1", [existing.id])).rows) before.set(r.student_id, r.present);
  const sessionId = existing
    ? (await tx.query<{ id: string }>("update att.sessions set taken_by=$2, taken_at=now() where id=$1 returning id", [existing.id, t.staffId])).rows[0].id
    : (await tx.query<{ id: string }>("insert into att.sessions(college_id, offering_id, held_on, taken_by, taken_at, period) values ($1,$2,$3::date,$4,now(),$5) returning id", [t.collegeId, offeringId, date, t.staffId, period])).rows[0].id;
  await tx.query("delete from att.marks where session_id=$1", [sessionId]);
  await tx.query("insert into att.marks(session_id, college_id, student_id, present) select $1, $2, u, not (u = any($4::uuid[])) from unnest($3::uuid[]) u", [sessionId, t.collegeId, students, [...absent]]);

  // running totals: a new class adds one held class; a correction only moves the students whose mark changed
  for (const id of students) {
    const now = !absent.has(id), was = before.get(id);
    const held = existing ? (was === undefined ? 1 : 0) : 1;
    const attended = (now ? 1 : 0) - (was ? 1 : 0);
    if (held === 0 && attended === 0) continue;
    await tx.query(
      `insert into att.course_attendance(college_id, student_id, course_id, academic_year_id, semester, classes_held, classes_attended) values ($1,$2,$3,$4,$5,greatest($6::int, $7::int), $7::int) -- a row that is valid on its own: the conflict branch below uses the deltas
       on conflict (student_id, course_id, academic_year_id) do update set classes_held = att.course_attendance.classes_held + $6::int, classes_attended = greatest(0, att.course_attendance.classes_attended + $8::int)`,
      [t.collegeId, id, o.course_id, o.academic_year_id, o.semester, held, now ? 1 : 0, attended]);
  }
  return { present: students.length - absent.size, absent: absent.size, total: students.length, edited: !!existing };
}
