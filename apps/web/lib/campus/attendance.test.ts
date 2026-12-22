import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { takeAttendance, type Tx } from "./attendance";

const C = "00000000-0000-4000-8000-000000000001", SEC = "00000000-0000-4000-8000-0000000000a1", Y = "00000000-0000-4000-8000-0000000000a2", COURSE = "00000000-0000-4000-8000-0000000000a3", OFF = "00000000-0000-4000-8000-0000000000b2";
const T = "00000000-0000-4000-8000-0000000000b1", SUB = "00000000-0000-4000-8000-0000000000b9", S1 = "00000000-0000-4000-8000-0000000000c1", S2 = "00000000-0000-4000-8000-0000000000c2", S3 = "00000000-0000-4000-8000-0000000000c3";

it("attendance: one submit records the class and the running totals, a correction moves only what changed", async () => {
  const db = new PGlite();
  await db.exec(`create schema acad; create schema att;
    create table acad.sections(id uuid primary key, semester int, academic_year_id uuid); create table acad.offerings(id uuid primary key, college_id uuid, section_id uuid, course_id uuid, faculty_id uuid);
    create table acad.section_students(college_id uuid, section_id uuid, student_id uuid); create table acad.timetable_slots(college_id uuid, offering_id uuid, period int, weekday int);
    create table acad.substitutions(college_id uuid, offering_id uuid, on_date date, period int, substitute_faculty_id uuid);
    create table att.sessions(id uuid primary key default gen_random_uuid(), college_id uuid, offering_id uuid, held_on date, taken_by uuid, taken_at timestamptz, period int, unique(offering_id, held_on, period));
    create table att.marks(session_id uuid, college_id uuid, student_id uuid, present boolean);
    create table att.course_attendance(college_id uuid, student_id uuid, course_id uuid, academic_year_id uuid, semester int, classes_held int, classes_attended int, primary key(student_id, course_id, academic_year_id), check (classes_attended <= classes_held), check (classes_attended >= 0));
    insert into acad.sections values ('${SEC}', 3, '${Y}'); insert into acad.offerings values ('${OFF}','${C}','${SEC}','${COURSE}','${T}');
    insert into acad.section_students values ('${C}','${SEC}','${S1}'), ('${C}','${SEC}','${S2}'), ('${C}','${SEC}','${S3}');
    insert into acad.timetable_slots values ('${C}','${OFF}',2, 1);  -- Monday, period 2
    insert into att.course_attendance values ('${C}','${S1}','${COURSE}','${Y}',3, 10, 9), ('${C}','${S2}','${COURSE}','${Y}',3, 10, 4);`);
  const tx = db as unknown as Tx, t = { collegeId: C, staffId: T };
  const MON = "2026-12-21", TODAY = "2026-12-22"; // 21 Dec 2026 is a Monday
  const totals = async () => Object.fromEntries((await db.query<{ student_id: string; classes_held: number; classes_attended: number }>("select student_id, classes_held, classes_attended from att.course_attendance")).rows.map((r) => [r.student_id.slice(-2), `${r.classes_attended}/${r.classes_held}`]));

  await expect(takeAttendance(tx, { ...t, staffId: "00000000-0000-4000-8000-0000000000ff" }, TODAY, { offeringId: OFF, date: MON, period: 2, absentIds: [] })).rejects.toThrow(/teach or are covering/);
  await expect(takeAttendance(tx, t, TODAY, { offeringId: OFF, date: "2026-12-23", period: 2, absentIds: [] })).rejects.toThrow(/future/);
  await expect(takeAttendance(tx, t, TODAY, { offeringId: OFF, date: "2026-12-07", period: 2, absentIds: [] })).rejects.toThrow(/last 7 days/);
  await expect(takeAttendance(tx, t, TODAY, { offeringId: OFF, date: MON, period: 3, absentIds: [] })).rejects.toThrow(/not on the timetable/);
  await expect(takeAttendance(tx, t, TODAY, { offeringId: OFF, date: MON, period: 2, absentIds: ["00000000-0000-4000-8000-0000000000ee"] })).rejects.toThrow(/not in this class/);

  expect(await takeAttendance(tx, t, TODAY, { offeringId: OFF, date: MON, period: 2, absentIds: [S2] })).toEqual({ present: 2, absent: 1, total: 3, edited: false });
  expect(await totals()).toEqual({ c1: "10/11", c2: "4/11", c3: "1/1" }); // S3 had no record: a new one starts
  // correction: S2 was actually present, S1 was absent. Only those two move, and held does not grow again.
  expect(await takeAttendance(tx, t, TODAY, { offeringId: OFF, date: MON, period: 2, absentIds: [S1] })).toEqual({ present: 2, absent: 1, total: 3, edited: true });
  expect(await totals()).toEqual({ c1: "9/11", c2: "5/11", c3: "1/1" });
  expect((await db.query<{ n: number }>("select count(*)::int n from att.sessions")).rows[0].n).toBe(1);
  expect((await db.query<{ n: number }>("select count(*)::int n from att.marks")).rows[0].n).toBe(3);

  // a colleague covering the class on another Monday may take it; others may not
  await db.exec(`insert into acad.substitutions values ('${C}','${OFF}','2026-12-14',2,'${SUB}')`);
  await expect(takeAttendance(tx, { ...t, staffId: SUB }, TODAY, { offeringId: OFF, date: "2026-12-21", period: 2, absentIds: [] })).rejects.toThrow(/teach or are covering/);
  expect((await takeAttendance(tx, { ...t, staffId: SUB }, "2026-12-15", { offeringId: OFF, date: "2026-12-14", period: 2, absentIds: [] })).present).toBe(3);
});
