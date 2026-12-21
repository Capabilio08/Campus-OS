import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from './errors';

export const sectionSchema = z.object({
  programId: z.string().uuid(), academicYearId: z.string().uuid(),
  semester: z.number().int().min(1).max(12), name: z.string().trim().min(1).max(20),
});
export const offeringSchema = z.object({ sectionId: z.string().uuid(), courseId: z.string().uuid(), facultyId: z.string().uuid() });
export const slotSchema = z.object({
  offeringId: z.string().uuid(), weekday: z.number().int().min(1).max(6), period: z.number().int().min(1).max(12),
  room: z.string().trim().min(1).max(40).optional(),
});

const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Times look like 09:50');
export const periodsSchema = z.object({
  periods: z.array(z.object({ period: z.number().int().min(1).max(12), label: z.string().trim().min(1).max(30), startsAt: time, endsAt: time })).min(1, 'Keep at least one period').max(12),
});

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const DEFAULT_PERIODS: [number, string, string, string][] = [
  [1, 'Period 1', '09:00', '09:50'], [2, 'Period 2', '09:50', '10:40'], [3, 'Period 3', '10:50', '11:40'], [4, 'Period 4', '11:40', '12:30'],
  [5, 'Period 5', '13:20', '14:10'], [6, 'Period 6', '14:10', '15:00'], [7, 'Period 7', '15:10', '16:00'], [8, 'Period 8', '16:00', '16:50'],
];

export interface Period { period: number; label: string; starts_at: string; ends_at: string }

/** The college's bell schedule. Created with common defaults the first time it is needed; editable later. */
export async function listPeriods(tx: Tx, collegeId: string): Promise<Period[]> {
  const have = await tx.query<Period>('select period::int, label, starts_at::text, ends_at::text from acad.periods order by period');
  if (have.rows.length > 0) return have.rows;
  for (const [p, label, s, e] of DEFAULT_PERIODS) {
    await tx.query('insert into acad.periods(college_id, period, label, starts_at, ends_at) values ($1,$2,$3,$4,$5) on conflict do nothing', [collegeId, p, label, s, e]);
  }
  return (await tx.query<Period>('select period::int, label, starts_at::text, ends_at::text from acad.periods order by period')).rows;
}

export interface SectionRow { id: string; program_code: string; year_label: string; semester: number; name: string; students: number; offerings: number }

export async function createSection(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const s = sectionSchema.parse(raw);
  try {
    return (await tx.query<{ id: string }>(
      'insert into acad.sections(college_id, program_id, academic_year_id, semester, name) values ($1,$2,$3,$4,$5) returning id',
      [collegeId, s.programId, s.academicYearId, s.semester, s.name])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /foreign key/i.test(e.message)) throw new AcademicsError('Unknown program or academic year', 'invalid');
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError('That section already exists', 'conflict');
    throw e;
  }
}

export async function listSections(tx: Tx, f: { programId?: string; academicYearId?: string } = {}): Promise<SectionRow[]> {
  const where: string[] = []; const params: unknown[] = [];
  if (f.programId) { params.push(f.programId); where.push(`s.program_id = $${params.length}`); }
  if (f.academicYearId) { params.push(f.academicYearId); where.push(`s.academic_year_id = $${params.length}`); }
  where.push("((select platform.scope_all()) or s.id = any(coalesce((select platform.scope_section_ids()), '{}'::uuid[])))");
  return (await tx.query<SectionRow>(
    `select s.id, p.code as program_code, y.label as year_label, s.semester, s.name,
            (select count(*)::int from acad.section_students ss where ss.section_id = s.id) as students,
            (select count(*)::int from acad.offerings o where o.section_id = s.id) as offerings
       from acad.sections s join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = s.academic_year_id
      ${where.length ? 'where ' + where.join(' and ') : ''} order by y.label desc, p.code, s.semester, s.name`, params)).rows;
}

/** Puts active students of the section's program into the section. A student can be in one section per year and semester. */
export async function assignStudents(tx: Tx, collegeId: string, sectionId: string, studentIds: readonly string[]): Promise<{ added: number }> {
  const ids = z.array(z.string().uuid()).min(1).max(500).parse(studentIds);
  const sec = await tx.query<{ program_id: string; academic_year_id: string; semester: number }>(
    'select program_id, academic_year_id, semester from acad.sections where id = $1', [sectionId]);
  const s = sec.rows[0];
  if (!s) throw new AcademicsError('Section not found', 'not_found');
  const found = await tx.query<{ id: string; full_name: string; program_id: string; status: string }>(
    'select id, full_name, program_id, status from sis.students where id = any($1::uuid[])', [ids]);
  if (found.rows.length !== new Set(ids).size) throw new AcademicsError('One or more students were not found', 'not_found');
  const wrong = found.rows.find((r) => r.program_id !== s.program_id || r.status !== 'active');
  if (wrong) throw new AcademicsError(`${wrong.full_name} is not an active student of this program`, 'invalid');
  const already = await tx.query<{ full_name: string }>(
    `select st.full_name from acad.section_students ss join sis.students st on st.id = ss.student_id
      where ss.student_id = any($1::uuid[]) and ss.academic_year_id = $2 and ss.semester = $3 and ss.section_id <> $4`,
    [ids, s.academic_year_id, s.semester, sectionId]);
  if (already.rows[0]) throw new AcademicsError(`${already.rows[0].full_name} is already in another section for this semester`, 'conflict');
  let added = 0;
  for (const id of new Set(ids)) {
    const r = await tx.query(
      `insert into acad.section_students(college_id, section_id, student_id, academic_year_id, semester) values ($1,$2,$3,$4,$5) on conflict do nothing returning student_id`,
      [collegeId, sectionId, id, s.academic_year_id, s.semester]);
    added += r.rows.length;
  }
  return { added };
}

export async function sectionStudents(tx: Tx, sectionId: string) {
  return (await tx.query<{ id: string; admission_no: string; full_name: string }>(
    `select st.id, st.admission_no, st.full_name from acad.section_students ss join sis.students st on st.id = ss.student_id
      where ss.section_id = $1 order by st.admission_no`, [sectionId])).rows;
}

export interface Faculty { id: string; full_name: string; email: string; role: string }

/** Active people who can teach: members whose role is faculty or head of department. */
export async function listFaculty(tx: Tx): Promise<Faculty[]> {
  return (await tx.query<Faculty>(
    `select distinct u.id, u.full_name, u.email, r.code as role from platform.memberships m
       join platform.roles r on r.id = m.role_id join platform.users u on u.id = m.user_id
      where m.status = 'active' and r.code in ('faculty','hod') order by u.full_name`)).rows;
}

export async function createOffering(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const o = offeringSchema.parse(raw);
  if (!(await tx.query('select 1 from acad.sections where id = $1', [o.sectionId])).rows[0]) throw new AcademicsError('Section not found', 'not_found');
  if (!(await tx.query('select 1 from acad.courses where id = $1', [o.courseId])).rows[0]) throw new AcademicsError('Course not found', 'not_found');
  if (!(await listFaculty(tx)).some((f) => f.id === o.facultyId)) throw new AcademicsError('That person is not an active faculty member', 'invalid');
  try {
    return (await tx.query<{ id: string }>('insert into acad.offerings(college_id, section_id, course_id, faculty_id) values ($1,$2,$3,$4) returning id',
      [collegeId, o.sectionId, o.courseId, o.facultyId])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError('That course is already offered to this section', 'conflict');
    throw e;
  }
}

export interface OfferingRow {
  id: string; course_code: string; course_title: string; faculty_id: string; faculty_name: string;
  required_periods: number; scheduled_periods: number;
}

export async function listOfferings(tx: Tx, sectionId: string): Promise<OfferingRow[]> {
  return (await tx.query<OfferingRow>(
    `select o.id, c.code as course_code, c.title as course_title, o.faculty_id, u.full_name as faculty_name,
            (c.lecture_hours + c.tutorial_hours + c.practical_hours) as required_periods,
            (select count(*)::int from acad.timetable_slots t where t.offering_id = o.id) as scheduled_periods
       from acad.offerings o join acad.courses c on c.id = o.course_id join platform.users u on u.id = o.faculty_id
      where o.section_id = $1 order by c.code`, [sectionId])).rows;
}

/** Adds one period to the timetable. Checks section, faculty and room clashes first so the message names the clash. */
export async function setSlot(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const s = slotSchema.parse(raw);
  const off = await tx.query<{ section_id: string; faculty_id: string; academic_year_id: string; faculty_name: string }>(
    `select o.section_id, o.faculty_id, sec.academic_year_id, u.full_name as faculty_name
       from acad.offerings o join acad.sections sec on sec.id = o.section_id join platform.users u on u.id = o.faculty_id
      where o.id = $1`, [s.offeringId]);
  const o = off.rows[0];
  if (!o) throw new AcademicsError('Offering not found', 'not_found');
  const when = `${WEEKDAYS[s.weekday - 1]} period ${s.period}`;

  const sectionClash = await tx.query<{ code: string }>(
    `select c.code from acad.timetable_slots t join acad.offerings of2 on of2.id = t.offering_id join acad.courses c on c.id = of2.course_id
      where t.section_id = $1 and t.weekday = $2 and t.period = $3`, [o.section_id, s.weekday, s.period]);
  if (sectionClash.rows[0]) throw new AcademicsError(`This section already has ${sectionClash.rows[0].code} on ${when}`, 'conflict');

  const facultyClash = await tx.query<{ label: string }>(
    `select p.code || ' ' || sec.name as label from acad.timetable_slots t join acad.sections sec on sec.id = t.section_id join acad.programs p on p.id = sec.program_id
      where t.faculty_id = $1 and t.academic_year_id = $2 and t.weekday = $3 and t.period = $4`, [o.faculty_id, o.academic_year_id, s.weekday, s.period]);
  if (facultyClash.rows[0]) throw new AcademicsError(`${o.faculty_name} is already teaching ${facultyClash.rows[0].label} on ${when}`, 'conflict');

  if (s.room) {
    const roomClash = await tx.query<{ label: string }>(
      `select p.code || ' ' || sec.name as label from acad.timetable_slots t join acad.sections sec on sec.id = t.section_id join acad.programs p on p.id = sec.program_id
        where lower(t.room) = lower($1) and t.academic_year_id = $2 and t.weekday = $3 and t.period = $4`, [s.room, o.academic_year_id, s.weekday, s.period]);
    if (roomClash.rows[0]) throw new AcademicsError(`Room ${s.room} is already used by ${roomClash.rows[0].label} on ${when}`, 'conflict');
  }
  try {
    return (await tx.query<{ id: string }>(
      `insert into acad.timetable_slots(college_id, offering_id, section_id, faculty_id, academic_year_id, weekday, period, room) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [collegeId, s.offeringId, o.section_id, o.faculty_id, o.academic_year_id, s.weekday, s.period, s.room ?? null])).rows[0]!.id;
  } catch (e) {
    // Two people saving at the same moment can both pass the checks above; the database indexes still stop the second one.
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(`Someone just booked ${when}. Pick another slot.`, 'conflict');
    throw e;
  }
}

export async function removeSlot(tx: Tx, slotId: string): Promise<void> {
  const r = await tx.query('delete from acad.timetable_slots where id = $1 returning id', [slotId]);
  if (!r.rows[0]) throw new AcademicsError('Timetable entry not found', 'not_found');
}

export interface SlotRow { id: string; weekday: number; period: number; room: string | null; course_code: string; course_title: string; faculty_name: string; section_label: string }

/** A section's week, or a faculty member's week. */
export async function timetable(tx: Tx, who: { sectionId: string } | { facultyId: string }): Promise<SlotRow[]> {
  const bySection = 'sectionId' in who;
  return (await tx.query<SlotRow>(
    `select t.id, t.weekday::int, t.period::int, t.room, c.code as course_code, c.title as course_title, u.full_name as faculty_name,
            p.code || ' ' || sec.name || ' (sem ' || sec.semester || ')' as section_label
       from acad.timetable_slots t
       join acad.offerings o on o.id = t.offering_id join acad.courses c on c.id = o.course_id
       join platform.users u on u.id = t.faculty_id join acad.sections sec on sec.id = t.section_id join acad.programs p on p.id = sec.program_id
      where ${bySection ? 't.section_id' : 't.faculty_id'} = $1 order by t.weekday, t.period`, [bySection ? who.sectionId : who.facultyId])).rows;
}

/** Active students of the section's program who are not yet in any section for that year and semester. */
export async function eligibleStudents(tx: Tx, sectionId: string) {
  const sec = await tx.query<{ program_id: string; academic_year_id: string; semester: number }>(
    'select program_id, academic_year_id, semester from acad.sections where id = $1', [sectionId]);
  const s = sec.rows[0];
  if (!s) throw new AcademicsError('Section not found', 'not_found');
  return (await tx.query<{ id: string; admission_no: string; full_name: string }>(
    `select st.id, st.admission_no, st.full_name from sis.students st
      where st.program_id = $1 and st.status = 'active'
        and not exists (select 1 from acad.section_students ss where ss.student_id = st.id and ss.academic_year_id = $2 and ss.semester = $3)
      order by st.admission_no limit 500`, [s.program_id, s.academic_year_id, s.semester])).rows;
}


/**
 * Replaces the bell schedule. Periods keep their numbers, so scheduled classes move with the new times.
 * A period that classes are scheduled in cannot be removed, and periods may not overlap.
 */
export async function savePeriods(tx: Tx, collegeId: string, raw: unknown): Promise<Period[]> {
  const { periods } = periodsSchema.parse(raw);
  const nums = periods.map((p) => p.period);
  if (new Set(nums).size !== nums.length) throw new AcademicsError('Each period number can be used once', 'invalid');
  const sorted = [...periods].sort((a, b) => a.period - b.period);
  for (const p of sorted) if (p.endsAt <= p.startsAt) throw new AcademicsError(`${p.label}: it must end after it starts`, 'invalid');
  for (let i = 1; i < sorted.length; i++) if (sorted[i]!.startsAt < sorted[i - 1]!.endsAt) throw new AcademicsError(`${sorted[i]!.label} starts before ${sorted[i - 1]!.label} ends. Periods cannot overlap.`, 'invalid');
  const used = await tx.query<{ period: number; n: number }>('select period::int, count(*)::int as n from acad.timetable_slots where period <> all($1::int[]) group by period order by period', [nums]);
  if (used.rows[0]) throw new AcademicsError(`Period ${used.rows[0].period} has ${used.rows[0].n} scheduled ${used.rows[0].n === 1 ? 'class' : 'classes'}. Move or remove them before deleting the period.`, 'conflict');
  for (const p of sorted) {
    await tx.query(`insert into acad.periods(college_id, period, label, starts_at, ends_at) values ($1,$2,$3,$4,$5)
                    on conflict (college_id, period) do update set label = excluded.label, starts_at = excluded.starts_at, ends_at = excluded.ends_at`, [collegeId, p.period, p.label, p.startsAt, p.endsAt]);
  }
  await tx.query('delete from acad.periods where period <> all($1::int[])', [nums]);
  return (await tx.query<Period>('select period::int, label, starts_at::text, ends_at::text from acad.periods order by period')).rows;
}
