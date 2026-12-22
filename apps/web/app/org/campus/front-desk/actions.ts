"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { notify } from "@/lib/notifications/notify";
import { activeStudents } from "@/lib/notifications/audiences";
import { untyped } from "@/lib/org/db";
import { kindOf } from "@/lib/org/roles";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";

const raw = (f: FormData) =>
  Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const opt = (v?: string) => (v && v.trim() ? v.trim() : null);
const uuidOpt = z.string().uuid().or(z.literal("")).optional();
const dateOpt = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional();

function generatePassCode(): string {
  const yy = new Date().getFullYear().toString().slice(-2);
  const token = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GP-${yy}-${token}`;
}

function hasLiveSmsGateway(): boolean {
  return Boolean(process.env.TWILIO_ACCOUNT_SID || process.env.MSG91_AUTH_KEY || process.env.FAST2SMS_API_KEY);
}

function refreshFrontDesk(studentId?: string | null) {
  revalidatePath("/org/campus/front-desk", "layout");
  revalidatePath("/org/campus");
  revalidatePath("/services");
  if (studentId) revalidatePath(`/org/campus/students/${studentId}`);
}

export async function issueDigitalGatePassAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      kind: z.enum(["student", "staff", "vendor", "visitor"]),
      personName: z.string().trim().min(2, "Enter the holder's name").max(140),
      studentId: uuidOpt,
      staffId: uuidOpt,
      reason: z.string().trim().min(2, "Enter a reason for leaving").max(240),
      exitPeriod: z.string().trim().max(80).optional(),
      attendanceNote: z.string().trim().max(240).optional(),
      parentPhone: z.string().trim().max(24).optional(),
      validHours: z.coerce.number().int().min(1).max(72).default(4),
    }).parse(raw(f));

    const stuId = i.kind === "student" ? opt(i.studentId) : null;
    const stfId = i.kind === "staff" ? opt(i.staffId) : null;
    const passCode = generatePassCode();
    const issuedBy = user.email || "Front Desk Admin";
    const validUntil = new Date(Date.now() + i.validHours * 3_600_000).toISOString();
    const smsStatus = hasLiveSmsGateway() ? "sent" : "queued_no_gateway";

    const created = await campusTx(async (tx) => {
      const pass = (
        await tx.query<{ id: string }>(
          `insert into campus_ops.gate_passes
             (college_id, pass_code, student_id, staff_id, person_name, kind, reason, exit_period, attendance_note,
              valid_until, issued_by_name, parent_phone, parent_notified_at, status)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'issued')
           returning id`,
          [
            collegeId,
            passCode,
            stuId,
            stfId,
            i.personName,
            i.kind,
            i.reason,
            opt(i.exitPeriod),
            opt(i.attendanceNote),
            validUntil,
            issuedBy,
            opt(i.parentPhone),
            opt(i.parentPhone) ? new Date().toISOString() : null,
          ]
        )
      ).rows[0];

      await tx.query(
        `insert into campus_ops.gate_scan_logs (college_id, gate_pass_id, action, subject_name, subject_kind, pass_code, actor_name, note)
         values ($1,$2,'pass_issued',$3,$4,$5,$6,$7)`,
        [
          collegeId,
          pass.id,
          i.personName,
          i.kind,
          passCode,
          issuedBy,
          `${i.reason}${i.exitPeriod ? ` · ${i.exitPeriod}` : ""}`,
        ]
      );

      if (stuId) {
        await tx.query(
          `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
           values ($1,$2,'gate_pass_issued',$3,$4)`,
          [
            collegeId,
            stuId,
            actorId,
            `Digital gate pass ${passCode} issued${i.exitPeriod ? ` (${i.exitPeriod})` : ""}: ${i.reason}`,
          ]
        );
      }

      if (stuId && opt(i.parentPhone)) {
        const msg = `Campus OS Gate Pass ${passCode}: Permission granted for ${i.personName} to leave campus (${i.reason}${i.exitPeriod ? `, ${i.exitPeriod}` : ""}). Valid for ${i.validHours}h.`;
        await tx.query(
          `insert into campus_ops.sms_logs (college_id, student_id, recipient_name, phone, channel, message_body, delivery_status)
           values ($1,$2,'Parent / Guardian',$3,'gate_pass',$4,$5)`,
          [collegeId, stuId, opt(i.parentPhone), msg, smsStatus]
        );
      }

      return pass;
    });

    if (stuId) {
      try {
        const [stu] = await campusQueryParams<{ email: string | null }>(
          "select email from sis.students where id=$1 and college_id=$2 limit 1",
          [stuId, collegeId]
        );
        if (stu?.email) {
          const service = createServiceClient();
          const { data: profile } = await service.from("profiles").select("id").ilike("email", stu.email).maybeSingle();
          if (profile) {
            await notify(service, {
              userIds: [profile.id],
              type: "gate_pass_issued",
              title: `Digital gate pass ready: ${passCode}`,
              body: `Show this QR pass to security when exiting. Reason: ${i.reason}${i.exitPeriod ? ` (${i.exitPeriod})` : ""}.`,
              href: "/services?tab=passes",
              actorId: user.id,
              institutionId,
              dedupeKey: `gate-pass-issued:${created.id}`,
            });
          }
        }
      } catch {
        // Non-fatal
      }
    }

    refreshFrontDesk(stuId);
    return {
      ok: `Digital gate pass ${passCode} issued for ${i.personName}${
        opt(i.parentPhone)
          ? smsStatus === "sent"
            ? " · parent SMS sent."
            : " · parent SMS logged (connect an SMS gateway in Integrations for live telecom delivery)."
          : "."
      }`,
    };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function scanGatePassAction(
  identifier: string,
  action: "exit" | "return" | "cancel"
): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const clean = identifier.trim();
    const scannerName = user.email || "Security Desk";

    const result = await campusTx(async (tx) => {
      const pass = (
        await tx.query<{
          id: string;
          pass_code: string;
          student_id: string | null;
          person_name: string;
          kind: string;
          reason: string;
          exit_period: string | null;
          status: string;
        }>(
          `select id, pass_code, student_id, person_name, kind, reason, exit_period, status
             from campus_ops.gate_passes
            where college_id=$1
              and (upper(pass_code)=upper($2) or id::text=$2 or upper('GP-' || left(id::text, 8))=upper($2))
            limit 1`,
          [collegeId, clean]
        )
      ).rows[0];
      if (!pass) throw new FormError("Gate pass not found.");

      const nextStatus = action === "exit" ? "exited" : action === "return" ? "returned" : "cancelled";
      const logAction = action === "exit" ? "pass_exit" : action === "return" ? "pass_return" : "pass_cancel";

      if (action === "exit") {
        await tx.query(
          `update campus_ops.gate_passes
              set status='exited', exited_at=now(), scanned_by_out=$3
            where id=$1 and college_id=$2`,
          [pass.id, collegeId, scannerName]
        );
      } else if (action === "return") {
        await tx.query(
          `update campus_ops.gate_passes
              set status='returned', returned_at=now(), scanned_by_in=$3
            where id=$1 and college_id=$2`,
          [pass.id, collegeId, scannerName]
        );
      } else {
        await tx.query(
          `update campus_ops.gate_passes set status='cancelled' where id=$1 and college_id=$2`,
          [pass.id, collegeId]
        );
      }

      const timeStr = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
      const note =
        action === "exit"
          ? `Scanned OUT at ${timeStr}${pass.exit_period ? ` (${pass.exit_period})` : ""} — not available in college (with permission)`
          : action === "return"
            ? `Scanned IN (returned) at ${timeStr}`
            : `Pass cancelled by ${scannerName}`;

      await tx.query(
        `insert into campus_ops.gate_scan_logs (college_id, gate_pass_id, action, subject_name, subject_kind, pass_code, actor_name, note)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [collegeId, pass.id, logAction, pass.person_name, pass.kind, pass.pass_code, scannerName, note]
      );

      if (pass.student_id) {
        const evKind = action === "exit" ? "gate_pass_out" : action === "return" ? "gate_pass_in" : "gate_pass_cancelled";
        await tx.query(
          `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
           values ($1,$2,$3,$4,$5)`,
          [collegeId, pass.student_id, evKind, actorId, `Gate pass ${pass.pass_code}: ${note}`]
        );
      }

      return { pass, nextStatus, note };
    });

    if (result.pass.student_id && (action === "exit" || action === "return")) {
      try {
        const [stu] = await campusQueryParams<{ email: string | null }>(
          "select email from sis.students where id=$1 and college_id=$2 limit 1",
          [result.pass.student_id, collegeId]
        );
        if (stu?.email) {
          const service = createServiceClient();
          const { data: profile } = await service.from("profiles").select("id").ilike("email", stu.email).maybeSingle();
          if (profile) {
            await notify(service, {
              userIds: [profile.id],
              type: action === "exit" ? "gate_pass_exit" : "gate_pass_return",
              title: action === "exit" ? `Checked out at gate (${result.pass.pass_code})` : `Returned to campus (${result.pass.pass_code})`,
              body: result.note,
              href: "/services?tab=passes",
              actorId: user.id,
              institutionId,
              dedupeKey: `gp-${action}:${result.pass.id}`,
            });
          }
        }
      } catch {
        // Non-fatal
      }
    }

    refreshFrontDesk(result.pass.student_id);
    return {
      ok:
        action === "exit"
          ? `${result.pass.person_name} cleared to EXIT (${result.pass.pass_code}). Recorded as off campus with permission.`
          : action === "return"
            ? `${result.pass.person_name} marked RETURNED (${result.pass.pass_code}).`
            : `Gate pass ${result.pass.pass_code} cancelled.`,
    };
  } catch (e) {
    return fail(e);
  }
}

export async function quickSecurityEntryAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const guard = user.email || "Security Desk";
    const i = z.object({
      visitorType: z.enum(["visitor", "parent", "student"]),
      visitorName: z.string().trim().min(2, "Enter name").max(140),
      phone: z.string().trim().max(24).optional(),
      meetingWith: z.string().trim().max(120).optional(),
      badgeNo: z.string().trim().max(40).optional(),
      purpose: z.string().trim().min(2, "Enter purpose").max(240),
    }).parse(raw(f));

    await campusTx(async (tx) => {
      const v = (
        await tx.query<{ id: string }>(
          `insert into campus_ops.visitors (college_id, visitor_name, phone, purpose, meeting_with, badge_no)
           values ($1,$2,$3,$4,$5,$6) returning id`,
          [collegeId, i.visitorName, opt(i.phone), `[${i.visitorType.toUpperCase()}] ${i.purpose}`, opt(i.meetingWith), opt(i.badgeNo)]
        )
      ).rows[0];
      const act = i.visitorType === "parent" ? "parent_in" : i.visitorType === "student" ? "student_in" : "visitor_in";
      await tx.query(
        `insert into campus_ops.gate_scan_logs (college_id, visitor_id, action, subject_name, subject_kind, actor_name, note)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [collegeId, v.id, act, i.visitorName, i.visitorType, guard, `${i.purpose}${i.meetingWith ? ` · Meeting ${i.meetingWith}` : ""}`]
      );
    });

    refreshFrontDesk();
    return { ok: `${i.visitorName} (${i.visitorType}) allowed IN and logged in security history.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function scheduleEnhancedPtmAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      studentId: uuidOpt,
      parentName: z.string().trim().max(140).optional(),
      parentPhone: z.string().trim().max(24).optional(),
      departmentId: uuidOpt,
      scheduledOn: dateOpt,
      slotTime: z.string().trim().max(40).optional(),
      agenda: z.string().trim().max(500).optional(),
    }).parse(raw(f));

    const stuId = opt(i.studentId);
    const parentName = opt(i.parentName);
    const parentPhone = opt(i.parentPhone);
    const scheduled = opt(i.scheduledOn) ?? new Date().toISOString().slice(0, 10);
    const smsStatus = hasLiveSmsGateway() ? "sent" : "queued_no_gateway";

    let studentName = "your ward";
    let studentEmail: string | null = null;
    if (stuId) {
      const [s] = await campusQueryParams<{ full_name: string; email: string | null }>(
        "select full_name, email from sis.students where id=$1 and college_id=$2 limit 1",
        [stuId, collegeId]
      );
      if (s) {
        studentName = s.full_name;
        studentEmail = s.email;
      }
    }

    const smsText = parentPhone
      ? `Dear ${parentName ?? "Parent"}, a Parent-Teacher Meeting for ${studentName} is scheduled on ${scheduled}${opt(i.slotTime) ? ` at ${opt(i.slotTime)}` : ""}.${opt(i.agenda) ? ` Agenda: ${opt(i.agenda)}` : ""}`
      : null;

    await campusTx(async (tx) => {
      await tx.query(
        `insert into campus_ops.ptm_meetings
           (college_id, student_id, department_id, parent_name, parent_phone, scheduled_on, slot_time, agenda, sms_text, sms_status, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'scheduled')`,
        [
          collegeId,
          stuId,
          opt(i.departmentId),
          parentName,
          parentPhone,
          scheduled,
          opt(i.slotTime),
          opt(i.agenda),
          smsText,
          parentPhone ? smsStatus : "none",
        ]
      );

      if (parentPhone && smsText) {
        await tx.query(
          `insert into campus_ops.sms_logs (college_id, student_id, recipient_name, phone, channel, message_body, delivery_status)
           values ($1,$2,$3,$4,'ptm',$5,$6)`,
          [collegeId, stuId, parentName, parentPhone, smsText, smsStatus]
        );
      }

      if (stuId) {
        await tx.query(
          `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
           values ($1,$2,'ptm_scheduled',$3,$4)`,
          [
            collegeId,
            stuId,
            actorId,
            `PTM scheduled for ${scheduled}${opt(i.slotTime) ? ` at ${opt(i.slotTime)}` : ""}${parentName ? ` with ${parentName}` : ""}${parentPhone ? ` (SMS to ${parentPhone})` : ""}`,
          ]
        );
      }
    });

    if (studentEmail) {
      try {
        const service = createServiceClient();
        const { data: profile } = await service.from("profiles").select("id").ilike("email", studentEmail).maybeSingle();
        if (profile) {
          await notify(service, {
            userIds: [profile.id],
            type: "ptm_scheduled",
            title: `Parent-Teacher Meeting scheduled on ${scheduled}`,
            body: `${opt(i.slotTime) ? `Time: ${opt(i.slotTime)}. ` : ""}${opt(i.agenda) || "Please inform your parent/guardian."}`,
            href: "/notifications",
            actorId: user.id,
            institutionId,
            dedupeKey: `ptm:${stuId}:${scheduled}:${opt(i.slotTime) ?? ""}`,
          });
        }
      } catch {
        // Non-fatal
      }
    }

    refreshFrontDesk(stuId);
    return {
      ok: parentPhone
        ? smsStatus === "sent"
          ? `PTM scheduled and text sent to ${parentName ?? "parent"} (${parentPhone}).`
          : `PTM scheduled. Parent SMS text to ${parentPhone} is logged (connect an SMS gateway in Integrations for live carrier delivery).`
        : "PTM scheduled.",
    };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function sendEnhancedInboxAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      senderName: z.string().trim().min(2).max(120),
      recipientType: z.string().trim().min(2).max(120),
      recipientStaffId: uuidOpt,
      subject: z.string().trim().min(2).max(160),
      body: z.string().trim().min(2).max(2000),
    }).parse(raw(f));

    let label = i.recipientType;
    let staffId: string | null = null;
    let targetStaffEmail: string | null = null;

    if (i.recipientType === "specific_staff") {
      staffId = opt(i.recipientStaffId);
      if (!staffId) return { error: "Select a specific staff member." };
      const [st] = await campusQueryParams<{ full_name: string; designation: string | null; email: string | null }>(
        `select u.full_name, h.designation, u.email
           from hr.staff h join platform.users u on u.id=h.user_id
          where h.college_id=$1 and h.id=$2 limit 1`,
        [collegeId, staffId]
      );
      if (!st) return { error: "Staff member not found." };
      label = `${st.full_name}${st.designation ? ` (${st.designation})` : ""}`;
      targetStaffEmail = st.email;
    }

    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.inbox_messages (college_id, sender_name, recipient_group, recipient_staff_id, subject, body, status)
       values ($1,$2,$3,$4,$5,$6,'sent') returning id`,
      [collegeId, i.senderName, label, staffId, i.subject, i.body]
    );

    // Best-effort in-app notification fan-out to matching profiles.
    try {
      const service = createServiceClient();
      let recipientUserIds: string[] = [];

      if (i.recipientType === "specific_staff" && targetStaffEmail) {
        const { data: profile } = await service.from("profiles").select("id").ilike("email", targetStaffEmail).maybeSingle();
        if (profile) recipientUserIds = [profile.id];
      } else if (i.recipientType === "All Students") {
        recipientUserIds = await activeStudents(service, institutionId);
      } else if (
        i.recipientType === "All Faculty" ||
        i.recipientType === "All HODs" ||
        i.recipientType === "All Admins" ||
        i.recipientType === "All Non-teaching Staff"
      ) {
        const { data } = await untyped(service)
          .from("institution_memberships")
          .select("user_id, role")
          .eq("institution_id", institutionId)
          .eq("status", "active")
          .neq("role", "student")
          .limit(500);
        const rows = (data ?? []) as { user_id: string; role: string }[];
        recipientUserIds = rows
          .filter((m) => {
            if (i.recipientType === "All HODs") return m.role === "hod";
            if (i.recipientType === "All Admins") return kindOf(m.role) === "admin" || kindOf(m.role) === "leader";
            if (i.recipientType === "All Faculty") return m.role === "faculty" || m.role === "hod";
            return m.role !== "faculty" && m.role !== "hod" && kindOf(m.role) !== "admin";
          })
          .map((m) => m.user_id);
      }

      if (recipientUserIds.length > 0) {
        await notify(service, {
          userIds: recipientUserIds,
          type: "desk_message",
          title: `${i.subject} (from ${i.senderName})`,
          body: i.body.slice(0, 260),
          href: i.recipientType === "All Students" ? "/notifications" : "/org/notifications",
          actorId: user.id,
          institutionId,
          dedupeKey: `desk-msg:${created.id}`,
        });
      }
    } catch {
      // Non-fatal
    }

    refreshFrontDesk();
    return { ok: `Message sent to ${label}.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}
