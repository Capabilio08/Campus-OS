"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { notify } from "@/lib/notifications/notify";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";

const raw = (f: FormData) =>
  Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

const deptSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,12}$/, "Department code must be 2 to 12 letters or digits (e.g. CSE, ECE, AI)"),
  name: z
    .string()
    .trim()
    .min(2, "Enter the department name")
    .max(160, "Department name must be 160 characters or fewer"),
});

const courseSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/, "Course code must be 2 to 20 uppercase letters, digits, or hyphens (e.g. CS301)"),
  title: z
    .string()
    .trim()
    .min(2, "Enter the course title")
    .max(200, "Course title must be 200 characters or fewer"),
  departmentId: z.string().uuid("Select a valid department").or(z.literal("")).optional(),
  courseType: z.enum(["core", "elective", "lab", "project", "audit"]),
  credits: z.coerce
    .number()
    .min(0, "Credits must be between 0 and 30")
    .max(30, "Credits must be between 0 and 30"),
  lectureHours: z.coerce.number().int().min(0, "Hours must be 0 to 20").max(20, "Hours must be 0 to 20"),
  tutorialHours: z.coerce.number().int().min(0, "Hours must be 0 to 20").max(20, "Hours must be 0 to 20"),
  practicalHours: z.coerce.number().int().min(0, "Hours must be 0 to 20").max(20, "Hours must be 0 to 20"),
});

function refreshAcademics(sectionId?: string) {
  revalidatePath("/org/campus/academics", "layout");
  revalidatePath("/org/campus/attendance", "layout");
  revalidatePath("/org/campus");
  if (sectionId) revalidatePath(`/org/campus/academics/classes/${sectionId}`);
}

export async function createDepartmentAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const input = deptSchema.parse(raw(form));
    await campusQueryParams(
      `insert into acad.departments (college_id, code, name) values ($1, $2, $3)`,
      [collegeId, input.code, input.name]
    );
    refreshAcademics();
    return { ok: `${input.name} (${input.code}) added to Departments.` };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    if (e instanceof Error && /departments_college_id_code_key/.test(e.message)) {
      return { error: "A department with that code already exists." };
    }
    return fail(e);
  }
}

export async function createCourseAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const input = courseSchema.parse(raw(form));
    const deptId = input.departmentId ? input.departmentId : null;

    if (deptId) {
      const exists = await campusQueryParams(
        `select 1 from acad.departments where id = $1 and college_id = $2 limit 1`,
        [deptId, collegeId]
      );
      if (exists.length === 0) throw new FormError("Selected department was not found.");
    }

    await campusQueryParams(
      `insert into acad.courses (college_id, code, title, department_id, credits, lecture_hours, tutorial_hours, practical_hours, course_type)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        collegeId,
        input.code,
        input.title,
        deptId,
        input.credits,
        input.lectureHours,
        input.tutorialHours,
        input.practicalHours,
        input.courseType,
      ]
    );
    refreshAcademics();
    return { ok: `${input.code} — ${input.title} added to Courses.` };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    if (e instanceof Error && /courses_college_id_code_key/.test(e.message)) {
      return { error: "A course with that code already exists." };
    }
    return fail(e);
  }
}


// ------------------------------------------------------------ Period Timings & Breaks
export async function savePeriodAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      period: z.coerce.number().int().min(1).max(12),
      label: z.string().trim().min(2, "Enter period or break label").max(40),
      startsAt: z.string().regex(/^\d{2}:\d{2}$/, "Enter start time (HH:MM)"),
      endsAt: z.string().regex(/^\d{2}:\d{2}$/, "Enter end time (HH:MM)"),
      isBreak: z.string().optional(),
    }).parse(raw(form));

    if (i.endsAt <= i.startsAt) return { error: "End time must be after start time." };
    const isBreak = i.isBreak === "on";

    await campusQueryParams(
      `insert into acad.periods (college_id, period, label, starts_at, ends_at, is_break)
       values ($1,$2,$3,$4::time,$5::time,$6)
       on conflict (college_id, period) do update
         set label=excluded.label, starts_at=excluded.starts_at, ends_at=excluded.ends_at, is_break=excluded.is_break`,
      [collegeId, i.period, i.label, i.startsAt, i.endsAt, isBreak]
    );
    refreshAcademics();
    return { ok: `${i.label} (${i.startsAt}–${i.endsAt}) saved.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function deletePeriodAction(period: number): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams("delete from acad.periods where college_id=$1 and period=$2", [collegeId, period]);
    refreshAcademics();
    return { ok: `Period ${period} removed.` };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------ Timetable Slots
export async function saveTimetableSlotAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      sectionId: z.string().uuid("Select a class/section"),
      courseId: z.string().uuid("Select a course"),
      facultyUserId: z.string().uuid("Select a teacher"),
      weekday: z.coerce.number().int().min(1).max(6),
      period: z.coerce.number().int().min(1).max(12),
      room: z.string().trim().max(40).optional(),
    }).parse(raw(form));

    await campusTx(async (tx) => {
      const sec = (
        await tx.query<{ academic_year_id: string }>(
          "select academic_year_id from acad.sections where id=$1 and college_id=$2 limit 1",
          [i.sectionId, collegeId]
        )
      ).rows[0];
      if (!sec) throw new FormError("Section not found.");

      let off = (
        await tx.query<{ id: string }>(
          `select id from acad.offerings
            where college_id=$1 and section_id=$2 and course_id=$3 and faculty_id=$4 limit 1`,
          [collegeId, i.sectionId, i.courseId, i.facultyUserId]
        )
      ).rows[0];

      if (!off) {
        off = (
          await tx.query<{ id: string }>(
            `insert into acad.offerings (college_id, section_id, course_id, faculty_id)
             values ($1,$2,$3,$4)
             on conflict (section_id, course_id, faculty_id) do update set faculty_id=excluded.faculty_id
             returning id`,
            [collegeId, i.sectionId, i.courseId, i.facultyUserId]
          )
        ).rows[0];
      }

      // Replace any existing slot at (section, weekday, period) cleanly
      await tx.query(
        "delete from acad.timetable_slots where college_id=$1 and section_id=$2 and weekday=$3 and period=$4",
        [collegeId, i.sectionId, i.weekday, i.period]
      );

      await tx.query(
        `insert into acad.timetable_slots (college_id, offering_id, section_id, faculty_id, academic_year_id, weekday, period, room)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [collegeId, off.id, i.sectionId, i.facultyUserId, sec.academic_year_id, i.weekday, i.period, i.room?.trim() || null]
      );
    });

    refreshAcademics(i.sectionId);
    return { ok: "Timetable slot saved." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function deleteTimetableSlotAction(slotId: string, sectionId?: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams("delete from acad.timetable_slots where id=$1 and college_id=$2", [
      z.string().uuid().parse(slotId),
      collegeId,
    ]);
    refreshAcademics(sectionId);
    return { ok: "Timetable slot removed." };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------ Exams & Invigilator Notifications
export async function scheduleExamAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      programId: z.string().uuid("Select programme"),
      courseId: z.string().uuid("Select course"),
      semester: z.coerce.number().int().min(1).max(12),
      examOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Select exam date"),
      session: z.enum(["FN", "AN"]),
      examType: z.enum(["mid_1", "mid_2", "lab_internal", "lab_external", "semester_final", "quiz", "other"]).default("semester_final"),
      startsAt: z.string().trim().max(20).optional(),
      endsAt: z.string().trim().max(20).optional(),
      room: z.string().trim().min(1, "Enter exam hall or lab").max(60),
      sectionId: z.string().uuid().or(z.literal("")).optional(),
      invigilatorUserId: z.string().uuid().or(z.literal("")).optional(),
      notes: z.string().trim().max(300).optional(),
    }).parse(raw(form));

    const invId = i.invigilatorUserId || null;
    let invName: string | null = null;
    let invEmail: string | null = null;

    if (invId) {
      const [u] = await campusQueryParams<{ full_name: string; email: string | null }>(
        "select full_name, email from platform.users where id=$1 limit 1",
        [invId]
      );
      invName = u?.full_name ?? null;
      invEmail = u?.email ?? null;
    }

    const [course] = await campusQueryParams<{ code: string; title: string }>(
      "select code, title from acad.courses where id=$1 and college_id=$2 limit 1",
      [i.courseId, collegeId]
    );
    const [prog] = await campusQueryParams<{ name: string }>(
      "select name from acad.programs where id=$1 and college_id=$2 limit 1",
      [i.programId, collegeId]
    );

    const [saved] = await campusQueryParams<{ id: string }>(
      `insert into exam.schedule
         (college_id, program_id, course_id, semester, exam_on, session, room, exam_type, starts_at, ends_at, section_id, invigilator_user_id, invigilator_name, notes, notified_at)
       values ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       on conflict (program_id, course_id, exam_on) do update
         set semester=excluded.semester, session=excluded.session, room=excluded.room, exam_type=excluded.exam_type,
             starts_at=excluded.starts_at, ends_at=excluded.ends_at, section_id=excluded.section_id,
             invigilator_user_id=excluded.invigilator_user_id, invigilator_name=excluded.invigilator_name,
             notes=excluded.notes, notified_at=excluded.notified_at
       returning id`,
      [
        collegeId,
        i.programId,
        i.courseId,
        i.semester,
        i.examOn,
        i.session,
        i.room,
        i.examType,
        i.startsAt?.trim() || (i.session === "FN" ? "09:30" : "14:00"),
        i.endsAt?.trim() || (i.session === "FN" ? "12:30" : "17:00"),
        i.sectionId || null,
        invId,
        invName,
        i.notes?.trim() || null,
        invId ? new Date().toISOString() : null,
      ]
    );

    let notified = false;
    if (invEmail) {
      try {
        const service = createServiceClient();
        const { data: profile } = await service.from("profiles").select("id").ilike("email", invEmail).maybeSingle();
        if (profile) {
          const typeLabel = i.examType.replace(/_/g, " ").toUpperCase();
          await notify(service, {
            userIds: [profile.id],
            type: "exam_invigilation",
            title: `Invigilation duty: ${course?.code ?? ""} ${course?.title ?? ""} (${typeLabel})`,
            body: `${i.examOn} · ${i.session} (${i.startsAt || (i.session === "FN" ? "09:30" : "14:00")}–${i.endsAt || (i.session === "FN" ? "12:30" : "17:00")}) · Room ${i.room} · ${prog?.name ?? ""} Sem ${i.semester}`,
            href: "/org/notifications",
            actorId: user.id,
            institutionId,
            dedupeKey: `exam-invig:${saved?.id ?? i.courseId}:${invId}`,
          });
          notified = true;
        }
      } catch {
        // Non-fatal
      }
    }

    refreshAcademics();
    return {
      ok: `Exam scheduled for ${i.examOn} (${i.session}) in ${i.room}${
        invName ? ` · Invigilator: ${invName}${notified ? " (notification sent)" : ""}` : ""
      }.`,
    };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function deleteExamAction(examId: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams("delete from exam.schedule where id=$1 and college_id=$2", [
      z.string().uuid().parse(examId),
      collegeId,
    ]);
    refreshAcademics();
    return { ok: "Exam removed from schedule." };
  } catch (e) {
    return fail(e);
  }
}
