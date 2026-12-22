"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusTx } from "@/lib/campus/db";
import { fail, FormError, type FormState } from "@/lib/campus/auth";
import { currentPerson } from "@/lib/campus/person";
import { assignProject, gradeSubmission, shareMaterial, TeachError, type Teacher, type Tx } from "@/lib/campus/teach";
import { MarksError, saveMarks, submitSheet } from "@/lib/campus/marks";
import { AttendanceError, takeAttendance } from "@/lib/campus/attendance";
import { istToday } from "@/lib/campus/teaching-time";
import { removeMedia, uploadImage } from "@/lib/pulse/media";
import { createServiceClient } from "@/lib/supabase/service";

const field = (f: FormData, k: string) => String(f.get(k) ?? "");
const pick = (f: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, field(f, k)]));

/** Only a signed-in staff member with a staff record can give work, and only to classes the rules say they teach. */
async function teacher(): Promise<Teacher> {
  const me = await currentPerson();
  if (me.kind !== "staff" || !me.platformId) throw new FormError("Only teaching staff can do this.");
  return { collegeId: me.collegeId, staffId: me.platformId, authId: me.userId, name: me.name };
}
async function run(work: (tx: Tx, t: Teacher) => Promise<void>): Promise<FormState> {
  try {
    const t = await teacher();
    await campusTx((tx) => work(tx as unknown as Tx, t));
    revalidatePath("/me", "layout"); revalidatePath("/org/campus", "layout");
    return { ok: "Done." };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof TeachError || e instanceof MarksError || e instanceof AttendanceError ? new FormError(e.message) : e);
  }
}

export async function assignProjectAction(_: FormState, f: FormData) {
  const r = await run((tx, t) => assignProject(tx, t, pick(f, ["sectionId", "title", "brief", "deadline"])).then(() => undefined));
  return r.error ? r : { ok: "Project assigned. The class has been notified." };
}

export async function shareMaterialAction(_: FormState, f: FormData) {
  let uploaded: string | null = null;
  const service = createServiceClient();
  try {
    const t = await teacher();
    const file = f.get("file");
    let stored: { path: string; name: string } | null = null;
    if (file instanceof File && file.size > 0) {
      const up = await uploadImage(service, t.authId, "material", file);
      if (!up.ok) return { error: up.message };
      uploaded = up.path; stored = { path: up.path, name: file.name };
    }
    await campusTx((tx) => shareMaterial(tx as unknown as Tx, t, pick(f, ["sectionId", "title", "note", "link"]), stored).then(() => undefined));
    revalidatePath("/me", "layout"); revalidatePath("/org/campus", "layout");
    return { ok: "Shared. The class has been notified." };
  } catch (e) {
    if (uploaded) await removeMedia(service, [uploaded]); // refused: do not leave the file behind
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof TeachError || e instanceof MarksError ? new FormError(e.message) : e);
  }
}

export async function gradeAction(_: FormState, f: FormData) {
  const r = await run((tx, t) => gradeSubmission(tx, t, pick(f, ["projectId", "studentId", "grade", "feedback"])));
  return r.error ? r : { ok: "Graded. The student has been told." };
}

/** Save the marks typed for a course, and send the sheet to the head of department when "Submit" was pressed. */
export async function marksAction(_: FormState, f: FormData) {
  const submit = field(f, "do") === "submit";
  const fields = Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, String(v)]));
  const r = await run(async (tx, t) => {
    const who = { collegeId: t.collegeId, staffId: t.staffId };
    await saveMarks(tx, who, field(f, "offeringId"), fields);
    if (submit) await submitSheet(tx, who, field(f, "offeringId"));
  });
  return r.error ? r : { ok: submit ? "Submitted to the head of department." : "Marks saved." };
}

/** Submit a class's attendance: everyone is present unless the teacher tapped them absent. */
export async function takeAttendanceAction(_: FormState, f: FormData): Promise<FormState & { summary?: string }> {
  let summary = "";
  const r = await run(async (tx, t) => {
    const out = await takeAttendance(tx as never, { collegeId: t.collegeId, staffId: t.staffId }, istToday(), {
      offeringId: field(f, "offeringId"), date: field(f, "date"), period: Number(field(f, "period")), absentIds: f.getAll("absent").map(String),
    });
    summary = `${out.edited ? "Attendance updated" : "Attendance taken"}: ${out.present} present, ${out.absent} absent. The head of department and the college can see it now.`;
  });
  return r.error ? r : { ok: "Done.", summary };
}
