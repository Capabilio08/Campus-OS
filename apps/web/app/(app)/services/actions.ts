"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { notify } from "@/lib/notifications/notify";
import { staffWithPermission } from "@/lib/notifications/audiences";
import { campusCollegeId, campusQueryParams, campusTx } from "@/lib/campus/db";
import type { FormState } from "@/lib/campus/auth";
import { kindOf } from "@/lib/org/roles";
import { untyped } from "@/lib/org/db";

async function resolveStudentErp() {
  const { supabase, user } = await requireAuthedUser();
  if (!user.email) return null;

  const { data: mem } = await supabase
    .from("institution_memberships")
    .select("institution_id")
    .eq("user_id", user.id)
    .eq("role", "student")
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (!mem) return null;

  const collegeId = await campusCollegeId(mem.institution_id);
  if (!collegeId) return null;

  const [stu] = await campusQueryParams<{ id: string; full_name: string }>(
    "select id, full_name from sis.students where college_id=$1 and lower(email)=lower($2) limit 1",
    [collegeId, user.email]
  );
  if (!stu) return null;

  return { user, institutionId: mem.institution_id, collegeId, studentId: stu.id, fullName: stu.full_name };
}

export async function studentRequestCertificateAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const ctx = await resolveStudentErp();
    if (!ctx) return { error: "Your account is not linked to a college student record yet." };

    const i = z
      .object({
        certType: z.enum(["bonafide", "study_conduct", "transfer", "migration", "fee_structure", "noc", "other"]),
        purpose: z.string().trim().max(240).optional(),
      })
      .parse({
        certType: String(form.get("certType") ?? ""),
        purpose: String(form.get("purpose") ?? ""),
      });

    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.certificate_requests (college_id, student_id, cert_type, purpose, status)
       values ($1, $2, $3, $4, 'requested') returning id`,
      [ctx.collegeId, ctx.studentId, i.certType, i.purpose?.trim() || null]
    );

    const label = i.certType.replace(/_/g, " ");
    await campusQueryParams(
      `insert into sis.student_events (college_id, student_id, kind, note)
       values ($1, $2, 'certificate_requested', $3)`,
      [ctx.collegeId, ctx.studentId, `Requested ${label} certificate${i.purpose?.trim() ? ` (${i.purpose.trim()})` : ""}`]
    );

    try {
      const service = createServiceClient();
      const admins = await staffWithPermission(service, ctx.institutionId, "members");
      if (admins.length > 0) {
        await notify(service, {
          userIds: admins,
          type: "certificate_request",
          title: `${ctx.fullName} requested a ${label} certificate`,
          body: i.purpose?.trim() || "Open Student Services → Certificates to confirm and issue.",
          href: "/org/campus/campus-life?v=certificates",
          actorId: ctx.user.id,
          institutionId: ctx.institutionId,
          dedupeKey: `cert-req:${created?.id ?? ctx.studentId}`,
        });
      }
    } catch {
      // Non-fatal
    }

    revalidatePath("/services");
    revalidatePath("/org/campus/campus-life");
    return { ok: `Your ${label} certificate request has been sent to the college office.` };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return { error: "Could not submit your request. Please try again." };
  }
}

export async function studentRateSurveyAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const ctx = await resolveStudentErp();
    if (!ctx) return { error: "Your account is not linked to a college student record yet." };

    const i = z
      .object({
        surveyId: z.string().uuid("Invalid survey"),
        rating: z.coerce.number().int().min(1, "Choose a rating from 1 to 5").max(5),
        comment: z.string().trim().max(1000).optional(),
      })
      .parse({
        surveyId: String(form.get("surveyId") ?? ""),
        rating: String(form.get("rating") ?? ""),
        comment: String(form.get("comment") ?? ""),
      });

    await campusQueryParams(
      `insert into campus_ops.survey_responses (college_id, survey_id, student_id, rating, comment)
       values ($1, $2, $3, $4, $5)
       on conflict (survey_id, student_id) do update
         set rating=$4, comment=$5`,
      [ctx.collegeId, i.surveyId, ctx.studentId, i.rating, i.comment?.trim() || null]
    );

    // Recalculate live count and average rating on the parent survey card.
    await campusQueryParams(
      `update campus_ops.surveys s
          set responses_count = (select count(*) from campus_ops.survey_responses r where r.survey_id = s.id),
              avg_rating = (select round(avg(r.rating)::numeric, 2) from campus_ops.survey_responses r where r.survey_id = s.id)
        where s.id = $1 and s.college_id = $2`,
      [i.surveyId, ctx.collegeId]
    );

    revalidatePath("/services");
    revalidatePath("/org/campus/campus-life");
    return { ok: `Thank you! You rated this survey ${i.rating}/5.` };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return { error: "Could not save your rating. Please try again." };
  }
}

export async function studentSubmitHostelComplaintAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const ctx = await resolveStudentErp();
    if (!ctx) return { error: "Your account is not linked to a college student record yet." };

    const [stay] = await campusQueryParams<{ residence: string; hostel_block: string | null; room_no: string | null }>(
      "select residence, hostel_block, room_no from campus.student_services where college_id=$1 and student_id=$2 limit 1",
      [ctx.collegeId, ctx.studentId]
    );
    if (!stay || stay.residence !== "hostel") {
      return { error: "Hostel complaints are only available for hostel residents." };
    }

    const i = z
      .object({
        category: z.enum(["room", "mess", "maintenance", "other"]),
        body: z.string().trim().min(5, "Please describe the issue (at least 5 characters)").max(500, "Keep the complaint within 500 characters"),
      })
      .parse({
        category: String(form.get("category") ?? ""),
        body: String(form.get("body") ?? ""),
      });

    const catLabel = i.category.charAt(0).toUpperCase() + i.category.slice(1);
    const locParts = [
      stay.hostel_block ? `Block ${stay.hostel_block}` : null,
      stay.room_no ? `Room ${stay.room_no}` : null,
    ].filter(Boolean);
    const locText = locParts.length > 0 ? locParts.join(", ") : "Hostel";

    const created = await campusTx(async (tx) => {
      // Keep routine hostel complaints in hostel.complaints (reflected in Hostel Admin,
      // College Admin Home dashboard, live popup, and notifications) — not statutory Committees.
      const hcRow = (
        await tx.query<{ id: string }>(
          `insert into hostel.complaints (college_id, student_id, category, body, status)
           values ($1,$2,$3,$4,'open')
           returning id`,
          [ctx.collegeId, ctx.studentId, i.category, i.body]
        )
      ).rows[0];

      await tx.query(
        `insert into sis.student_events (college_id, student_id, kind, note)
         values ($1,$2,'hostel_complaint_filed',$3)`,
        [ctx.collegeId, ctx.studentId, `Hostel ${i.category} complaint (${locText}): ${i.body.slice(0, 140)}`]
      );

      return hcRow;
    });

    try {
      const service = createServiceClient();
      const [admins, leaderRows] = await Promise.all([
        staffWithPermission(service, ctx.institutionId, "members"),
        untyped(service)
          .from("institution_memberships")
          .select("user_id, role")
          .eq("institution_id", ctx.institutionId)
          .eq("status", "active")
          .neq("role", "student")
          .limit(500),
      ]);
      const leaders = ((leaderRows.data ?? []) as { user_id: string; role: string }[])
        .filter((m) => kindOf(m.role) === "leader")
        .map((m) => m.user_id);
      const recipients = [...new Set([...admins, ...leaders])];
      if (recipients.length > 0) {
        await notify(service, {
          userIds: recipients,
          type: "hostel_complaint",
          title: `Hostel complaint (${catLabel}): ${ctx.fullName}`,
          body: `${locText} — ${i.body.slice(0, 180)}`,
          href: "/org/campus/hostel?v=complaints",
          actorId: ctx.user.id,
          institutionId: ctx.institutionId,
          dedupeKey: `hostel-complaint:${created.id}`,
        });
      }
    } catch {
      // Non-fatal
    }

    revalidatePath("/services");
    revalidatePath("/org/campus/hostel", "layout");
    revalidatePath("/org/campus");
    return { ok: "Your complaint has been sent to Hostel Admin and College Admin. You'll be notified when it is resolved." };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return { error: "Could not submit your hostel complaint. Please try again." };
  }
}
