import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { internalTotal, reviewSheet, saveMarks, scheduledExams, submitSheet, type Tx } from "./marks";

const PROG = "00000000-0000-4000-8000-0000000000d1";
const C = "00000000-0000-4000-8000-000000000001", SEC = "00000000-0000-4000-8000-0000000000a1", Y = "00000000-0000-4000-8000-0000000000a2", COURSE = "00000000-0000-4000-8000-0000000000a3", LABC = "00000000-0000-4000-8000-0000000000a4";
const T = "00000000-0000-4000-8000-0000000000b1", OFF = "00000000-0000-4000-8000-0000000000b2", LABOFF = "00000000-0000-4000-8000-0000000000b3", S1 = "00000000-0000-4000-8000-0000000000c1", S2 = "00000000-0000-4000-8000-0000000000c2";

it("internal marks: theory average scaled to 30, labs as entered, submit needs every mark, finished results stay", async () => {
  expect(internalTotal(false, 17, 22, null)).toBe(23.4);
  expect(internalTotal(false, 24, 15, null)).toBe(23.4);
  expect(internalTotal(false, 17, null, null)).toBeNull();
  expect(internalTotal(true, null, null, 28)).toBe(28);

  const db = new PGlite();
  await db.exec(`create schema acad; create schema exam;
    create table acad.sections(id uuid primary key, semester int, academic_year_id uuid, program_id uuid); create table exam.schedule(college_id uuid, program_id uuid, course_id uuid, semester int, exam_on date, room text, exam_type text, section_id uuid); create table acad.courses(id uuid primary key, credits numeric, course_type text);
    create table acad.offerings(id uuid primary key, college_id uuid, section_id uuid, course_id uuid, faculty_id uuid); create table acad.section_students(college_id uuid, section_id uuid, student_id uuid);
    create table exam.course_results(id uuid default gen_random_uuid(), college_id uuid, student_id uuid, course_id uuid, academic_year_id uuid, semester int, mid1 numeric, mid2 numeric, lab_internal numeric, internal_total numeric, external_marks numeric, total_marks numeric, credits numeric, status text, unique(student_id, course_id, academic_year_id));
    create table exam.mark_sheets(offering_id uuid primary key, college_id uuid, status text default 'draft', note text, submitted_at timestamptz, submitted_by uuid, reviewed_at timestamptz, reviewed_by uuid, updated_at timestamptz);
    insert into acad.sections values ('${SEC}', 3, '${Y}', '${PROG}'); insert into acad.courses values ('${COURSE}', 3, 'core'), ('${LABC}', 1.5, 'lab');
    insert into acad.offerings values ('${OFF}','${C}','${SEC}','${COURSE}','${T}'), ('${LABOFF}','${C}','${SEC}','${LABC}','${T}');
    insert into acad.section_students values ('${C}','${SEC}','${S1}'), ('${C}','${SEC}','${S2}');
    insert into exam.course_results(college_id, student_id, course_id, academic_year_id, semester, status, total_marks, internal_total) values ('${C}','${S2}','${COURSE}','${Y}',3,'pass',70,20);`);
  const tx = db as unknown as Tx, t = { collegeId: C, staffId: T };
  const row = async (s: string, c: string) => (await db.query<{ mid1: string | null; mid2: string | null; internal_total: string | null; status: string }>("select mid1, mid2, internal_total, status from exam.course_results where student_id=$1 and course_id=$2", [s, c])).rows[0];

  await expect(saveMarks(tx, t, OFF, { [`m1_${S1}`]: "17" })).rejects.toThrow(/Mid 1 has not been scheduled/);
  expect(await scheduledExams(tx, C, OFF)).toEqual([]);
  await db.exec(`insert into exam.schedule values ('${C}','${PROG}','${COURSE}',3,'2027-01-12','Hall 2','mid_1',null), ('${C}','${PROG}','${COURSE}',3,'2027-01-20','Hall 2','mid_2','${SEC}'), ('${C}','${PROG}','${LABC}',3,'2027-01-15','Lab 1','lab_internal',null)`);
  expect((await scheduledExams(tx, C, OFF)).map((e) => e.kind).sort()).toEqual(["mid_1", "mid_2"]);
  await expect(saveMarks(tx, { ...t, staffId: "00000000-0000-4000-8000-0000000000ff" }, OFF, {})).rejects.toThrow(/course you teach/);
  await expect(saveMarks(tx, t, OFF, { [`m1_${S1}`]: "30" })).rejects.toThrow(/0 to 25/);
  await saveMarks(tx, t, OFF, { [`m1_${S1}`]: "17", [`m1_${S2}`]: "10", [`m2_${S2}`]: "10" }); // Mid 2 of the first student is still blank
  await expect(submitSheet(tx, t, OFF)).rejects.toThrow(/1 student has no internal mark/);
  await saveMarks(tx, t, OFF, { [`m1_${S1}`]: "17", [`m2_${S1}`]: "22", [`m1_${S2}`]: "10", [`m2_${S2}`]: "10" });
  expect((await row(S1, COURSE)).internal_total).toBe("23.4");
  expect(await row(S2, COURSE)).toMatchObject({ status: "pass", internal_total: "20" }); // a finished result is not touched
  await submitSheet(tx, t, OFF);

  await saveMarks(tx, t, LABOFF, { [`lab_${S1}`]: "28.5", [`lab_${S2}`]: "30" });
  expect((await row(S1, LABC)).internal_total).toBe("28.5");
  await submitSheet(tx, t, LABOFF);
  await expect(saveMarks(tx, t, LABOFF, { [`lab_${S1}`]: "10" })).rejects.toThrow(/is submitted/);
  await expect(reviewSheet(tx, C, T, LABOFF, false, "")).rejects.toThrow(/what needs correcting/);
  await reviewSheet(tx, C, T, LABOFF, false, "Recheck lab 2 marks");
  await saveMarks(tx, t, LABOFF, { [`lab_${S1}`]: "29", [`lab_${S2}`]: "30" }); // returned: teacher may edit again
  await submitSheet(tx, t, LABOFF); await reviewSheet(tx, C, T, LABOFF, true, "");
  expect((await db.query<{ status: string }>("select status from exam.mark_sheets where offering_id=$1", [LABOFF])).rows[0].status).toBe("approved");
  await expect(reviewSheet(tx, C, T, LABOFF, true, "")).rejects.toThrow(/not waiting/);
});
