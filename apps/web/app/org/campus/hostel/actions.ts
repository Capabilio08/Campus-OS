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
const opt = (v?: string) => (v && v.trim() ? v.trim() : null);

function refreshHostel(studentId?: string) {
  revalidatePath("/org/campus/hostel", "layout");
  revalidatePath("/org/campus/finance");
  revalidatePath("/org/campus");
  if (studentId) revalidatePath(`/org/campus/students/${studentId}`);
}

export async function createHostelRequestAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      studentId: z.string().uuid("Select a student"),
      preferredBlock: z.string().trim().max(60).optional(),
      notes: z.string().trim().max(500).optional(),
    }).parse(raw(f));

    await campusQueryParams(
      `insert into campus_ops.hostel_requests (college_id, student_id, preferred_block, status, source, notes)
       values ($1,$2,$3,'pending','manual',$4)`,
      [collegeId, i.studentId, opt(i.preferredBlock), opt(i.notes)]
    );
    await campusQueryParams(
      `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
       values ($1,$2,'hostel_requested',$3,$4)`,
      [collegeId, i.studentId, actorId, `Referred to Hostel Admin${i.preferredBlock ? ` (preferred block ${i.preferredBlock})` : ""}`]
    );
    refreshHostel(i.studentId);
    return { ok: "Hostel request referred to Hostel Admin." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function approveHostelRequestAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      requestId: z.string().uuid(),
      block: z.string().trim().min(1, "Choose a block").max(60),
      floor: z.coerce.number().int().min(0).max(30),
      roomNo: z.string().trim().min(1, "Enter room number").max(20),
      entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional(),
    }).parse(raw(f));

    const stu = await campusTx(async (tx) => {
      const r = (
        await tx.query<{ student_id: string }>(
          `update campus_ops.hostel_requests
              set status='approved', allocated_block=$3, allocated_floor=$4, allocated_room=$5,
                  entry_date=coalesce($6::date, current_date), updated_at=now()
            where id=$1 and college_id=$2
            returning student_id`,
          [i.requestId, collegeId, i.block, i.floor, i.roomNo.toUpperCase(), opt(i.entryDate)]
        )
      ).rows[0];
      if (!r) throw new FormError("Hostel request not found.");

      await tx.query(
        `insert into campus.student_services (college_id, student_id, residence, hostel_block, room_no, transport)
         values ($1,$2,'hostel',$3,$4,'none')
         on conflict (student_id) do update
           set residence='hostel', hostel_block=$3, room_no=$4`,
        [collegeId, r.student_id, i.block, i.roomNo.toUpperCase()]
      );

      await tx.query(
        `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
         values ($1,$2,'hostel_allotted',$3,$4)`,
        [collegeId, r.student_id, actorId, `Hostel allotted: Block ${i.block}, Floor ${i.floor}, Room ${i.roomNo.toUpperCase()}`]
      );

      return (
        await tx.query<{ full_name: string; email: string | null }>(
          "select full_name, email from sis.students where id=$1 and college_id=$2",
          [r.student_id, collegeId]
        )
      ).rows[0];
    });

    if (stu?.email) {
      try {
        const service = createServiceClient();
        const { data: profile } = await service.from("profiles").select("id").ilike("email", stu.email).maybeSingle();
        if (profile) {
          await notify(service, {
            userIds: [profile.id],
            type: "hostel_allotted",
            title: `Hostel room allotted: Block ${i.block}, Room ${i.roomNo.toUpperCase()}`,
            body: `Floor ${i.floor}. Your student record has been updated. Contact the hostel office for check-in details.`,
            href: "/services",
            actorId: user.id,
            institutionId,
            dedupeKey: `hostel-allot:${i.requestId}`,
          });
        }
      } catch {
        // Non-fatal
      }
    }

    refreshHostel();
    return { ok: `${stu?.full_name ?? "Student"} allotted Block ${i.block}, Floor ${i.floor}, Room ${i.roomNo.toUpperCase()}.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function rejectHostelRequestAction(requestId: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      `update campus_ops.hostel_requests set status='rejected', updated_at=now() where id=$1 and college_id=$2`,
      [z.string().uuid().parse(requestId), collegeId]
    );
    refreshHostel();
    return { ok: "Request declined." };
  } catch (e) {
    return fail(e);
  }
}

/** Finance -> Hostel Admin fee overdue referral + automatic Student Fee Alert notification! */
export async function referAndNotifyFeeAction(feeLedgerId: string): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const okId = z.string().uuid().parse(feeLedgerId);

    const [fee] = await campusQueryParams<{
      id: string;
      student_id: string;
      fee_type: string;
      pending: string;
      due_on: Date | null;
      full_name: string;
      email: string | null;
    }>(
      `select l.id, l.student_id, l.fee_type, (l.amount_due - l.amount_paid)::text pending, l.due_on,
              s.full_name, s.email
         from fin.fee_ledger l join sis.students s on s.id=l.student_id
        where l.id=$1 and l.college_id=$2 limit 1`,
      [okId, collegeId]
    );
    if (!fee) throw new FormError("Fee record not found.");

    const amt = Number(fee.pending ?? 0);
    const dueStr = fee.due_on ? fee.due_on.toISOString().slice(0, 10) : null;

    await campusQueryParams(
      `insert into campus_ops.hostel_fee_referrals (college_id, student_id, fee_ledger_id, fee_type, amount_pending, due_on, status, student_notified_at, note)
       values ($1,$2,$3,$4,$5,$6,'notified',now(),'Referred from Finance to Hostel Admin; student notified')
       on conflict (fee_ledger_id) do update
         set status='notified', amount_pending=$5, student_notified_at=now()`,
      [collegeId, fee.student_id, fee.id, fee.fee_type, amt, dueStr]
    );

    await campusQueryParams(
      `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
       values ($1,$2,'hostel_fee_alert',$3,$4)`,
      [collegeId, fee.student_id, actorId, `Finance referred unpaid ${fee.fee_type} fee (₹${amt.toLocaleString("en-IN")}) to Hostel Admin & notified student`]
    );

    if (fee.email) {
      try {
        const service = createServiceClient();
        const { data: profile } = await service.from("profiles").select("id").ilike("email", fee.email).maybeSingle();
        if (profile) {
          await notify(service, {
            userIds: [profile.id],
            type: "hostel_fee_due",
            title: `Pending ${fee.fee_type} fee: ₹${amt.toLocaleString("en-IN")}`,
            body: `Please clear your ${fee.fee_type} fee${dueStr ? ` (was due ${dueStr})` : ""}. Finance has notified the Hostel office.`,
            href: "/services",
            actorId: user.id,
            institutionId,
            dedupeKey: `hostel-fee:${fee.id}:${new Date().toISOString().slice(0, 10)}`,
          });
        }
      } catch {
        // Non-fatal
      }
    }

    refreshHostel(fee.student_id);
    return { ok: `${fee.full_name} referred to Hostel Admin and notified about ₹${amt.toLocaleString("en-IN")} ${fee.fee_type} fee.` };
  } catch (e) {
    return fail(e);
  }
}

export async function saveMessMenuAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      weekday: z.coerce.number().int().min(1).max(7),
      meal: z.enum(["breakfast", "lunch", "snacks", "dinner"]),
      items: z.string().trim().min(2, "Enter menu items").max(300),
    }).parse(raw(f));

    await campusQueryParams(
      `insert into hostel.mess_menu (college_id, weekday, meal, items)
       values ($1,$2,$3,$4)
       on conflict (college_id, weekday, meal) do update set items=$4`,
      [collegeId, i.weekday, i.meal, i.items]
    );
    refreshHostel();
    return { ok: "Mess menu updated." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function saveHostelTimingsAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      morningOpen: z.string().trim().min(2).max(40),
      curfewTime: z.string().trim().min(2).max(40),
      breakfastTime: z.string().trim().min(2).max(60),
      lunchTime: z.string().trim().min(2).max(60),
      snacksTime: z.string().trim().min(2).max(60),
      dinnerTime: z.string().trim().min(2).max(60),
      visitorHours: z.string().trim().min(2).max(120),
      wardenName: z.string().trim().max(120).optional(),
      wardenPhone: z.string().trim().max(30).optional(),
    }).parse(raw(f));

    await campusQueryParams(
      `insert into campus_ops.hostel_timings
         (college_id, morning_open, curfew_time, breakfast_time, lunch_time, snacks_time, dinner_time, visitor_hours, warden_name, warden_phone, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())
       on conflict (college_id) do update
         set morning_open=$2, curfew_time=$3, breakfast_time=$4, lunch_time=$5, snacks_time=$6, dinner_time=$7,
             visitor_hours=$8, warden_name=$9, warden_phone=$10, updated_at=now()`,
      [collegeId, i.morningOpen, i.curfewTime, i.breakfastTime, i.lunchTime, i.snacksTime, i.dinnerTime, i.visitorHours, opt(i.wardenName), opt(i.wardenPhone)]
    );
    refreshHostel();
    return { ok: "Hostel & mess timings saved." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function resolveHostelComplaintAction(id: string, note?: string): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const okId = z.string().uuid().parse(id);
    const cleanNote = note?.trim() ? note.trim().slice(0, 400) : null;

    const updated = await campusTx(async (tx) => {
      const row = (
        await tx.query<{
          student_id: string | null;
          category: string;
          linked_ops_complaint_id: string | null;
        }>(
          `update hostel.complaints
              set status='resolved', resolved_at=now(), resolution_note=$3
            where id=$1 and college_id=$2
            returning student_id, category, linked_ops_complaint_id`,
          [okId, collegeId, cleanNote]
        )
      ).rows[0];
      if (!row) throw new FormError("Complaint not found.");

      if (row.linked_ops_complaint_id) {
        await tx.query(
          `update campus_ops.complaints
              set status='resolved', resolution_note=coalesce($3, resolution_note), updated_at=now()
            where id=$1 and college_id=$2`,
          [row.linked_ops_complaint_id, collegeId, cleanNote]
        );
      }

      if (row.student_id) {
        await tx.query(
          `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
           values ($1,$2,'hostel_complaint_resolved',$3,$4)`,
          [
            collegeId,
            row.student_id,
            actorId,
            `Hostel ${row.category} complaint marked resolved${cleanNote ? `: ${cleanNote}` : ""}`,
          ]
        );
      }

      const stu = row.student_id
        ? (
            await tx.query<{ email: string | null; full_name: string }>(
              "select email, full_name from sis.students where id=$1 and college_id=$2 limit 1",
              [row.student_id, collegeId]
            )
          ).rows[0]
        : null;

      return { row, stu };
    });

    if (updated.stu?.email) {
      try {
        const service = createServiceClient();
        const { data: profile } = await service
          .from("profiles")
          .select("id")
          .ilike("email", updated.stu.email)
          .maybeSingle();
        if (profile) {
          await notify(service, {
            userIds: [profile.id],
            type: "hostel_complaint_resolved",
            title: `Your hostel ${updated.row.category} complaint has been resolved`,
            body: cleanNote || "The hostel administration has marked your complaint as resolved.",
            href: "/services?tab=hostel",
            actorId: user.id,
            institutionId,
            dedupeKey: `hostel-complaint-resolved:${okId}`,
          });
        }
      } catch {
        // Non-fatal
      }
    }

    refreshHostel(updated.row.student_id ?? undefined);
    revalidatePath("/org/campus/committees");
    revalidatePath("/services");
    return { ok: "Complaint marked resolved. Student and College Admin updated." };
  } catch (e) {
    return fail(e);
  }
}
