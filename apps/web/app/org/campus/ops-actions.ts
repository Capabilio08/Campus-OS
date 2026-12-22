"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { notify } from "@/lib/notifications/notify";
import { activeStudents } from "@/lib/notifications/audiences";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";

const raw = (f: FormData) =>
  Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const opt = (v?: string) => (v && v.trim() ? v.trim() : null);
const uuidOpt = z.string().uuid().or(z.literal("")).optional();
const dateOpt = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional();

const refresh = (mod: string, studentId?: string) => {
  revalidatePath(`/org/campus/${mod}`, "layout");
  revalidatePath("/org/campus");
  if (studentId) revalidatePath(`/org/campus/students/${studentId}`);
};

const reqNo = (prefix: string) =>
  `${prefix}-${new Date().getFullYear().toString().slice(-2)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

// ------------------------------------------------------------------ 15. Alumni
export async function createAlumniAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      fullName: z.string().trim().min(2).max(140),
      graduationYear: z.coerce.number().int().min(1950).max(2100).optional().or(z.literal("")),
      departmentId: uuidOpt,
      programme: z.string().trim().max(120).optional(),
      company: z.string().trim().max(140).optional(),
      roleTitle: z.string().trim().max(140).optional(),
      city: z.string().trim().max(100).optional(),
      email: z.string().trim().email().or(z.literal("")).optional(),
      willingToMentor: z.string().optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.alumni (college_id, full_name, graduation_year, department_id, programme, company, role_title, city, email, willing_to_mentor)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [collegeId, i.fullName, i.graduationYear === "" || i.graduationYear === undefined ? null : Number(i.graduationYear), opt(i.departmentId), opt(i.programme), opt(i.company), opt(i.roleTitle), opt(i.city), opt(i.email), i.willingToMentor === "on"]
    );
    refresh("alumni");
    return { ok: `${i.fullName} added to alumni directory.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

/** Edit an alumnus's details. The college keeps the directory, so only the office changes it. */
export async function updateAlumniAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      id: z.string().uuid(),
      fullName: z.string().trim().min(2).max(140),
      graduationYear: z.coerce.number().int().min(1950).max(2100).optional().or(z.literal("")),
      departmentId: uuidOpt,
      programme: z.string().trim().max(120).optional(),
      company: z.string().trim().max(140).optional(),
      roleTitle: z.string().trim().max(140).optional(),
      city: z.string().trim().max(100).optional(),
      email: z.string().trim().email().or(z.literal("")).optional(),
      linkedinUrl: z.string().trim().max(300).refine((v) => v === "" || /^https:\/\//.test(v), "The LinkedIn link must start with https://").optional(),
      willingToMentor: z.string().optional(),
    }).parse(raw(f));
    const r = await campusQueryParams(
      `update campus_ops.alumni set full_name=$3, graduation_year=$4, department_id=$5, programme=$6, company=$7, role_title=$8, city=$9, email=$10, linkedin_url=$11, willing_to_mentor=$12 where id=$1 and college_id=$2 returning id`,
      [i.id, collegeId, i.fullName, i.graduationYear === "" || i.graduationYear === undefined ? null : Number(i.graduationYear), opt(i.departmentId), opt(i.programme), opt(i.company), opt(i.roleTitle), opt(i.city), opt(i.email), opt(i.linkedinUrl), i.willingToMentor === "on"]
    );
    if (!r.length) return { error: "That alumnus was not found." };
    refresh("alumni"); revalidatePath(`/org/campus/alumni/${i.id}`);
    return { ok: "Saved." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

/** Mark a mentoring pair completed or active again, and note it on the student's timeline. */
export async function setMentoringStatusAction(id: string, status: "active" | "completed") {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const rows = await campusQueryParams<{ student_id: string; topic: string }>(
      "update campus_ops.alumni_mentoring set status=$3 where id=$1 and college_id=$2 returning student_id, topic", [z.string().uuid().parse(id), collegeId, status]);
    if (!rows.length) return { error: "That pairing was not found." };
    if (status === "completed") await campusQueryParams("insert into sis.student_events (college_id, student_id, kind, actor_id, note) values ($1,$2,'alumni_mentoring',$3,$4)", [collegeId, rows[0].student_id, actorId, `Alumni mentoring finished: ${rows[0].topic}`]);
    refresh("alumni", rows[0].student_id);
    return { ok: status === "completed" ? "Marked completed." : "Reopened." };
  } catch (e) { return fail(e); }
}

export async function createAlumniEventAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      title: z.string().trim().min(2).max(160),
      eventOn: dateOpt,
      location: z.string().trim().max(140).optional(),
      kind: z.enum(["reunion", "webinar", "mentoring", "networking", "fundraiser"]),
      notes: z.string().trim().max(600).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.alumni_events (college_id, title, event_on, location, kind, notes) values ($1,$2,$3,$4,$5,$6)`,
      [collegeId, i.title, opt(i.eventOn), opt(i.location), i.kind, opt(i.notes)]
    );
    refresh("alumni");
    return { ok: `${i.title} scheduled.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createMentoringAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      alumniId: z.string().uuid("Select an alumni mentor"),
      studentId: z.string().uuid("Select a student from the dropdown"),
      topic: z.string().trim().min(2).max(180),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.alumni_mentoring (college_id, alumni_id, student_id, topic, status) values ($1,$2,$3,$4,'active')`,
      [collegeId, i.alumniId, i.studentId, i.topic]
    );
    await campusQueryParams(
      `insert into sis.student_events (college_id, student_id, kind, actor_id, note) values ($1,$2,'alumni_mentoring',$3,$4)`,
      [collegeId, i.studentId, actorId, `Matched with alumni mentor for: ${i.topic}`]
    );
    refresh("alumni", i.studentId);
    return { ok: "Mentoring pair created and added to the student timeline." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createDonationAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      alumniId: uuidOpt,
      donorName: z.string().trim().min(2).max(140),
      amount: z.coerce.number().positive("Enter a valid donation amount"),
      purpose: z.string().trim().min(2).max(160),
      donatedOn: dateOpt,
      reference: z.string().trim().max(80).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.alumni_donations (college_id, alumni_id, donor_name, amount, purpose, donated_on, reference)
       values ($1,$2,$3,$4,$5,coalesce($6::date,current_date),$7)`,
      [collegeId, opt(i.alumniId), i.donorName, i.amount, i.purpose, opt(i.donatedOn), opt(i.reference)]
    );
    refresh("alumni");
    return { ok: `Donation of ₹${i.amount.toLocaleString("en-IN")} recorded.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

// ------------------------------------------------------------------ 16. Committees & Compliance
export async function createCommitteeAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      kind: z.enum(["anti_ragging", "iqac", "grievance", "womens_cell", "discipline", "other"]),
      name: z.string().trim().min(2).max(140),
      mandate: z.string().trim().max(600).optional(),
      chairStaffId: uuidOpt,
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.committees (college_id, kind, name, mandate, chair_staff_id) values ($1,$2,$3,$4,$5)`,
      [collegeId, i.kind, i.name, opt(i.mandate), opt(i.chairStaffId)]
    );
    refresh("committees");
    return { ok: `${i.name} created.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function addCommitteeMemberAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      committeeId: z.string().uuid("Select a committee"),
      memberName: z.string().trim().min(2).max(140),
      role: z.string().trim().min(2).max(80),
      memberType: z.enum(["faculty", "staff", "student", "external"]),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.committee_members (college_id, committee_id, member_name, role, member_type) values ($1,$2,$3,$4,$5)`,
      [collegeId, i.committeeId, i.memberName, i.role, i.memberType]
    );
    refresh("committees");
    return { ok: `${i.memberName} added to committee.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createMeetingAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      committeeId: z.string().uuid("Select a committee"),
      title: z.string().trim().min(2).max(160),
      metOn: dateOpt,
      agenda: z.string().trim().max(1000).optional(),
      minutes: z.string().trim().max(2000).optional(),
      actionItems: z.string().trim().max(1000).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.committee_meetings (college_id, committee_id, title, met_on, agenda, minutes, action_items, action_status)
       values ($1,$2,$3,coalesce($4::date,current_date),$5,$6,$7,'open')`,
      [collegeId, i.committeeId, i.title, opt(i.metOn), opt(i.agenda), opt(i.minutes), opt(i.actionItems)]
    );
    refresh("committees");
    return { ok: `Meeting "${i.title}" recorded with minutes.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function updateMeetingStatusAction(id: string, status: "open" | "in_progress" | "completed") {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      `update campus_ops.committee_meetings set action_status=$3 where id=$1 and college_id=$2`,
      [z.string().uuid().parse(id), collegeId, status]
    );
    refresh("committees");
    return { ok: "Action tracking updated." };
  } catch (e) { return fail(e); }
}

/** Complaint & Grievance intake — supports anonymous submission and auto-routes to matching committee! */
export async function submitComplaintAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      category: z.enum(["anti_ragging", "grievance", "womens_cell", "discipline", "iqac", "academic", "facility", "other"]),
      subject: z.string().trim().min(2).max(160),
      details: z.string().trim().min(4).max(2000),
      isAnonymous: z.string().optional(),
      studentId: uuidOpt,
      reporterName: z.string().trim().max(140).optional(),
      committeeId: uuidOpt,
    }).parse(raw(f));
    const anon = i.isAnonymous === "on";
    let committeeId = opt(i.committeeId);
    if (!committeeId) {
      const [match] = await campusQueryParams<{ id: string }>(
        `select id from campus_ops.committees where college_id=$1 and kind=$2 and active limit 1`,
        [collegeId, i.category === "academic" || i.category === "facility" ? "grievance" : i.category]
      );
      committeeId = match?.id ?? null;
    }
    const stuId = anon ? null : opt(i.studentId);
    await campusQueryParams(
      `insert into campus_ops.complaints (college_id, committee_id, category, subject, details, is_anonymous, student_id, reporter_name, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'open')`,
      [collegeId, committeeId, i.category, i.subject, i.details, anon, stuId, anon ? null : opt(i.reporterName)]
    );
    if (stuId) {
      await campusQueryParams(
        `insert into sis.student_events (college_id, student_id, kind, actor_id, note) values ($1,$2,'grievance_filed',$3,$4)`,
        [collegeId, stuId, actorId, `Filed ${i.category.replace(/_/g, " ")} complaint: ${i.subject}`]
      );
    }
    refresh("committees", stuId ?? undefined);
    refresh("campus-life");
    return { ok: anon ? "Anonymous complaint logged and routed to the compliance committee." : "Complaint filed and linked to the committee queue." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function updateComplaintStatusAction(id: string, status: "under_review" | "action_taken" | "resolved" | "dismissed") {
  try {
    const { collegeId, institutionId } = await campusAdmin();
    const okId = z.string().uuid().parse(id);
    await campusQueryParams(
      `update campus_ops.complaints set status=$3, updated_at=now() where id=$1 and college_id=$2`,
      [okId, collegeId, status]
    );

    if (status === "resolved") {
      const [linked] = await campusQueryParams<{ id: string; student_id: string | null; category: string }>(
        `update hostel.complaints
            set status='resolved', resolved_at=now()
          where linked_ops_complaint_id=$1 and college_id=$2 and status<>'resolved'
          returning id, student_id, category`,
        [okId, collegeId]
      );
      if (linked?.student_id) {
        const [stu] = await campusQueryParams<{ email: string | null }>(
          "select email from sis.students where id=$1 and college_id=$2 limit 1",
          [linked.student_id, collegeId]
        );
        if (stu?.email) {
          try {
            const { user } = await requireAuthedUser();
            const service = createServiceClient();
            const { data: profile } = await service.from("profiles").select("id").ilike("email", stu.email).maybeSingle();
            if (profile) {
              await notify(service, {
                userIds: [profile.id],
                type: "hostel_complaint_resolved",
                title: `Your hostel ${linked.category} complaint has been resolved`,
                body: "College administration has marked your complaint as resolved.",
                href: "/services?tab=hostel",
                actorId: user.id,
                institutionId,
                dedupeKey: `hostel-complaint-resolved:${linked.id}`,
              });
            }
          } catch {
            // Non-fatal
          }
        }
        revalidatePath("/services");
        revalidatePath("/org/campus/hostel", "layout");
        revalidatePath("/org/campus");
      }
    }

    refresh("committees");
    refresh("campus-life");
    return { ok: "Complaint status updated." };
  } catch (e) { return fail(e); }
}

// ------------------------------------------------------------------ 17. Student Services & Campus Life
export async function createSurveyAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({
      title: z.string().trim().min(2).max(160),
      audience: z.enum(["students", "faculty", "parents", "alumni"]),
      closesOn: dateOpt,
      responsesCount: z.coerce.number().int().min(0).default(0),
      avgRating: z.coerce.number().min(0).max(5).optional().or(z.literal("")),
    }).parse(raw(f));
    const [created] = await campusQueryParams<{ id: string }>(
      `insert into campus_ops.surveys (college_id, title, audience, status, closes_on, responses_count, avg_rating)
       values ($1,$2,$3,'open',$4,$5,$6) returning id`,
      [collegeId, i.title, i.audience, opt(i.closesOn), i.responsesCount, i.avgRating === "" || i.avgRating === undefined ? null : Number(i.avgRating)]
    );

    // Automatically notify students when a student or all-audience survey is published.
    let notified = 0;
    if (i.audience === "students") {
      try {
        const service = createServiceClient();
        const studentIds = await activeStudents(service, institutionId);
        if (studentIds.length > 0) {
          await notify(service, {
            userIds: studentIds,
            type: "college_survey",
            title: `New survey: ${i.title}`,
            body: `Please rate and share your feedback in Student Services${i.closesOn ? ` (closes ${i.closesOn})` : ""}.`,
            href: "/services",
            actorId: user.id,
            institutionId,
            dedupeKey: `survey:${created?.id ?? i.title}`,
          });
          notified = studentIds.length;
        }
      } catch {
        // Non-fatal: survey is already saved.
      }
    }

    refresh("campus-life");
    revalidatePath("/services");
    return {
      ok: notified > 0
        ? `Survey "${i.title}" published and notified ${notified} students.`
        : `Survey "${i.title}" published.`,
    };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createCertificateAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      studentId: z.string().uuid("Select a student"),
      certType: z.enum(["bonafide", "study_conduct", "transfer", "migration", "fee_structure", "noc", "other"]),
      purpose: z.string().trim().max(240).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.certificate_requests (college_id, student_id, cert_type, purpose, status)
       values ($1,$2,$3,$4,'requested')`,
      [collegeId, i.studentId, i.certType, opt(i.purpose)]
    );
    await campusQueryParams(
      `insert into sis.student_events (college_id, student_id, kind, actor_id, note) values ($1,$2,'certificate_requested',$3,$4)`,
      [collegeId, i.studentId, actorId, `Requested ${i.certType.replace(/_/g, " ")} certificate`]
    );
    refresh("campus-life", i.studentId);
    return { ok: "Certificate request created." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function updateCertificateStatusAction(id: string, status: "processing" | "ready" | "issued" | "rejected") {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const [req] = await campusQueryParams<{ student_id: string; cert_type: string; email: string | null }>(
      `update campus_ops.certificate_requests r
          set status=$3, issued_on=case when $3='issued' then current_date else issued_on end
         from sis.students s
        where r.id=$1 and r.college_id=$2 and s.id=r.student_id
        returning r.student_id, r.cert_type, s.email`,
      [z.string().uuid().parse(id), collegeId, status]
    );
    if (req) {
      const label = req.cert_type.replace(/_/g, " ");
      await campusQueryParams(
        `insert into sis.student_events (college_id, student_id, kind, actor_id, note) values ($1,$2,'certificate_status',$3,$4)`,
        [collegeId, req.student_id, actorId, `Certificate (${label}) marked ${status}`]
      );
      if (req.email) {
        try {
          const service = createServiceClient();
          const { data: profile } = await service.from("profiles").select("id").ilike("email", req.email).maybeSingle();
          if (profile) {
            await notify(service, {
              userIds: [profile.id],
              type: "certificate_update",
              title: `Your ${label} certificate is ${status}`,
              body: status === "ready" ? "You can collect your certificate from the college office." : status === "issued" ? "Your certificate has been marked issued." : "Open Student Services for details.",
              href: "/services",
              actorId: user.id,
              institutionId,
              dedupeKey: `cert:${id}:${status}`,
            });
          }
        } catch {
          // Non-fatal
        }
      }
      refresh("campus-life", req.student_id);
      revalidatePath("/services");
    }
    return { ok: "Certificate status updated and student notified." };
  } catch (e) { return fail(e); }
}

export async function createScholarshipAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      studentId: z.string().uuid("Select a student"),
      schemeName: z.string().trim().min(2).max(160),
      provider: z.string().trim().min(2).max(120),
      amount: z.coerce.number().min(0),
      academicYear: z.string().trim().max(20).optional(),
      status: z.enum(["applied", "verified", "sanctioned", "disbursed", "rejected"]),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.scholarships (college_id, student_id, scheme_name, provider, amount, academic_year, status)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [collegeId, i.studentId, i.schemeName, i.provider, i.amount, opt(i.academicYear), i.status]
    );
    refresh("campus-life", i.studentId);
    return { ok: `Scholarship "${i.schemeName}" recorded.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createClubAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      name: z.string().trim().min(2).max(140),
      category: z.enum(["technical", "cultural", "sports", "nss", "ncc", "literary", "social", "other"]),
      membersCount: z.coerce.number().int().min(0).default(0),
      description: z.string().trim().max(400).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.clubs (college_id, name, category, members_count, description) values ($1,$2,$3,$4,$5)`,
      [collegeId, i.name, i.category, i.membersCount, opt(i.description)]
    );
    refresh("campus-life");
    return { ok: `${i.name} added.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createCampusEventAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      clubId: uuidOpt,
      title: z.string().trim().min(2).max(160),
      category: z.enum(["club", "sports", "nss", "ncc", "cultural", "workshop", "hackathon", "other"]),
      eventOn: dateOpt,
      venue: z.string().trim().max(120).optional(),
      participantsCount: z.coerce.number().int().min(0).default(0),
      summary: z.string().trim().max(500).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.campus_events (college_id, club_id, title, category, event_on, venue, participants_count, summary)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [collegeId, opt(i.clubId), i.title, i.category, opt(i.eventOn), opt(i.venue), i.participantsCount, opt(i.summary)]
    );
    refresh("campus-life");
    return { ok: `Event "${i.title}" saved.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createCocurricularAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      studentId: z.string().uuid("Select a student"),
      activity: z.string().trim().min(2).max(180),
      category: z.enum(["club", "sports", "nss", "ncc", "competition", "volunteering", "certification", "other"]),
      achievement: z.string().trim().max(240).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.cocurricular_logs (college_id, student_id, activity, category, achievement) values ($1,$2,$3,$4,$5)`,
      [collegeId, i.studentId, i.activity, i.category, opt(i.achievement)]
    );
    await campusQueryParams(
      `insert into sis.student_events (college_id, student_id, kind, actor_id, note) values ($1,$2,'cocurricular',$3,$4)`,
      [collegeId, i.studentId, actorId, `${i.activity}${i.achievement ? ` — ${i.achievement}` : ""}`]
    );
    refresh("campus-life", i.studentId);
    return { ok: "Co-curricular activity logged and synced to student profile." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

// ------------------------------------------------------------------ 18. Inventory, Purchase & Assets
export async function createPurchaseRequestAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      itemName: z.string().trim().min(2).max(160),
      departmentId: uuidOpt,
      vendorId: uuidOpt,
      quantity: z.coerce.number().int().min(1),
      estimatedCost: z.coerce.number().min(0),
      justification: z.string().trim().max(500).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.purchase_requests (college_id, request_no, item_name, department_id, vendor_id, quantity, estimated_cost, status, justification)
       values ($1,$2,$3,$4,$5,$6,$7,'requested',$8)`,
      [collegeId, reqNo("PR"), i.itemName, opt(i.departmentId), opt(i.vendorId), i.quantity, i.estimatedCost, opt(i.justification)]
    );
    refresh("inventory");
    return { ok: `Purchase request for ${i.itemName} created.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

/** Workflow: marking a purchase request `received` automatically registers a tagged Asset in campus_ops.assets! */
export async function updatePurchaseStatusAction(id: string, status: "approved" | "ordered" | "received" | "rejected") {
  try {
    const { collegeId } = await campusAdmin();
    const [pr] = await campusQueryParams<{ id: string; item_name: string; department_id: string | null; vendor_id: string | null; estimated_cost: string }>(
      `update campus_ops.purchase_requests set status=$3, updated_at=now() where id=$1 and college_id=$2
       returning id, item_name, department_id, vendor_id, estimated_cost::text`,
      [z.string().uuid().parse(id), collegeId, status]
    );
    if (!pr) throw new FormError("Purchase request not found.");
    if (status === "received") {
      await campusQueryParams(
        `insert into campus_ops.assets (college_id, asset_tag, name, department_id, vendor_id, purchase_request_id, purchase_cost, purchased_on, status)
         values ($1,$2,$3,$4,$5,$6,$7,current_date,'in_store')`,
        [collegeId, reqNo("AST"), pr.item_name, pr.department_id, pr.vendor_id, pr.id, Number(pr.estimated_cost ?? 0)]
      );
    }
    refresh("inventory");
    return { ok: status === "received" ? "Marked received and auto-registered as a tagged asset." : "Purchase status updated." };
  } catch (e) { return fail(e); }
}

export async function createStoreItemAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      sku: z.string().trim().min(2).max(40).toUpperCase(),
      name: z.string().trim().min(2).max(160),
      category: z.string().trim().min(2).max(80),
      unit: z.string().trim().min(1).max(20),
      qtyInStock: z.coerce.number().int().min(0),
      reorderLevel: z.coerce.number().int().min(0),
      location: z.string().trim().max(120).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.store_items (college_id, sku, name, category, unit, qty_in_stock, reorder_level, location)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [collegeId, i.sku, i.name, i.category, i.unit, i.qtyInStock, i.reorderLevel, opt(i.location)]
    );
    refresh("inventory");
    return { ok: `${i.name} added to stores.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function adjustStoreStockAction(id: string, delta: number) {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      `update campus_ops.store_items set qty_in_stock = greatest(0, qty_in_stock + $3), updated_at=now() where id=$1 and college_id=$2`,
      [z.string().uuid().parse(id), collegeId, Math.trunc(delta)]
    );
    refresh("inventory");
    return { ok: "Stock updated." };
  } catch (e) { return fail(e); }
}

export async function createAssetAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      assetTag: z.string().trim().min(2).max(40).toUpperCase(),
      name: z.string().trim().min(2).max(160),
      category: z.string().trim().min(2).max(80),
      departmentId: uuidOpt,
      location: z.string().trim().max(120).optional(),
      purchaseCost: z.coerce.number().min(0).default(0),
      purchasedOn: dateOpt,
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.assets (college_id, asset_tag, name, category, department_id, location, purchase_cost, purchased_on, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'in_use')`,
      [collegeId, i.assetTag, i.name, i.category, opt(i.departmentId), opt(i.location), i.purchaseCost, opt(i.purchasedOn)]
    );
    refresh("inventory");
    return { ok: `Asset ${i.assetTag} tagged.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createMaintenanceAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      assetId: z.string().uuid("Select an asset"),
      issue: z.string().trim().min(2).max(300),
      vendorName: z.string().trim().max(120).optional(),
      cost: z.coerce.number().min(0).default(0),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.asset_maintenance (college_id, asset_id, issue, vendor_name, cost, status) values ($1,$2,$3,$4,$5,'open')`,
      [collegeId, i.assetId, i.issue, opt(i.vendorName), i.cost]
    );
    await campusQueryParams(
      `update campus_ops.assets set status='maintenance' where id=$1 and college_id=$2`,
      [i.assetId, collegeId]
    );
    refresh("inventory");
    return { ok: "Maintenance ticket opened and asset flagged." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function resolveMaintenanceAction(id: string, assetId: string) {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      `update campus_ops.asset_maintenance set status='resolved', resolved_on=current_date where id=$1 and college_id=$2`,
      [z.string().uuid().parse(id), collegeId]
    );
    await campusQueryParams(
      `update campus_ops.assets set status='in_use' where id=$1 and college_id=$2`,
      [z.string().uuid().parse(assetId), collegeId]
    );
    refresh("inventory");
    return { ok: "Maintenance resolved and asset returned to service." };
  } catch (e) { return fail(e); }
}

// ------------------------------------------------------------------ 19. Front Desk & Communication
export async function checkInVisitorAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      visitorName: z.string().trim().min(2).max(140),
      phone: z.string().trim().max(20).optional(),
      purpose: z.string().trim().min(2).max(240),
      meetingWith: z.string().trim().max(120).optional(),
      badgeNo: z.string().trim().max(30).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.visitors (college_id, visitor_name, phone, purpose, meeting_with, badge_no) values ($1,$2,$3,$4,$5,$6)`,
      [collegeId, i.visitorName, opt(i.phone), i.purpose, opt(i.meetingWith), opt(i.badgeNo)]
    );
    refresh("front-desk");
    return { ok: `${i.visitorName} checked in.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function checkOutVisitorAction(id: string) {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      `update campus_ops.visitors set checked_out_at=now() where id=$1 and college_id=$2`,
      [z.string().uuid().parse(id), collegeId]
    );
    refresh("front-desk");
    return { ok: "Visitor checked out." };
  } catch (e) { return fail(e); }
}

export async function issueGatePassAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      studentId: uuidOpt,
      personName: z.string().trim().min(2).max(140),
      kind: z.enum(["student", "staff", "vendor", "visitor"]),
      reason: z.string().trim().min(2).max(240),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.gate_passes (college_id, student_id, person_name, kind, reason, status) values ($1,$2,$3,$4,$5,'issued')`,
      [collegeId, opt(i.studentId), i.personName, i.kind, i.reason]
    );
    refresh("front-desk");
    return { ok: `Gate pass issued for ${i.personName}.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function updateGatePassStatusAction(id: string, status: "exited" | "returned" | "cancelled") {
  try {
    const { collegeId } = await campusAdmin();
    await campusQueryParams(
      `update campus_ops.gate_passes set status=$3, returned_at=case when $3='returned' then now() else returned_at end where id=$1 and college_id=$2`,
      [z.string().uuid().parse(id), collegeId, status]
    );
    refresh("front-desk");
    return { ok: "Gate pass updated." };
  } catch (e) { return fail(e); }
}

export async function publishCircularAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      title: z.string().trim().min(2).max(180),
      body: z.string().trim().min(2).max(3000),
      audience: z.enum(["all", "students", "faculty", "parents", "staff"]),
      departmentId: uuidOpt,
      pinned: z.string().optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.circulars (college_id, title, body, audience, department_id, pinned) values ($1,$2,$3,$4,$5,$6)`,
      [collegeId, i.title, i.body, i.audience, opt(i.departmentId), i.pinned === "on"]
    );
    refresh("front-desk");
    return { ok: `Circular "${i.title}" published.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function schedulePtmAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      studentId: uuidOpt,
      departmentId: uuidOpt,
      parentName: z.string().trim().max(140).optional(),
      scheduledOn: dateOpt,
      slotTime: z.string().trim().max(40).optional(),
      agenda: z.string().trim().max(500).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.ptm_meetings (college_id, student_id, department_id, parent_name, scheduled_on, slot_time, agenda, status)
       values ($1,$2,$3,$4,coalesce($5::date,current_date),$6,$7,'scheduled')`,
      [collegeId, opt(i.studentId), opt(i.departmentId), opt(i.parentName), opt(i.scheduledOn), opt(i.slotTime), opt(i.agenda)]
    );
    refresh("front-desk");
    return { ok: "Parent-teacher meeting scheduled." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function sendInboxMessageAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      senderName: z.string().trim().min(2).max(140),
      recipientGroup: z.string().trim().min(2).max(80),
      subject: z.string().trim().min(2).max(180),
      body: z.string().trim().min(2).max(2000),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.inbox_messages (college_id, sender_name, recipient_group, subject, body, status) values ($1,$2,$3,$4,$5,'sent')`,
      [collegeId, i.senderName, i.recipientGroup, i.subject, i.body]
    );
    refresh("front-desk");
    return { ok: "Message sent to inbox." };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

// ------------------------------------------------------------------ 20. Research & Projects
export async function createProjectAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      title: z.string().trim().min(2).max(200),
      leadStaffId: uuidOpt,
      departmentId: uuidOpt,
      fundingAgency: z.string().trim().max(140).optional(),
      fundingAmount: z.coerce.number().min(0).default(0),
      status: z.enum(["proposed", "active", "completed", "on_hold"]),
      summary: z.string().trim().max(1000).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.research_projects (college_id, title, lead_staff_id, department_id, funding_agency, funding_amount, status, summary)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [collegeId, i.title, opt(i.leadStaffId), opt(i.departmentId), opt(i.fundingAgency), i.fundingAmount, i.status, opt(i.summary)]
    );
    refresh("research");
    return { ok: `Project "${i.title}" saved.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createPatentAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      title: z.string().trim().min(2).max(200),
      applicationNo: z.string().trim().max(60).optional(),
      inventors: z.string().trim().min(2).max(400),
      departmentId: uuidOpt,
      filedOn: dateOpt,
      status: z.enum(["filed", "published", "granted", "rejected"]),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.patents (college_id, title, application_no, inventors, department_id, filed_on, status)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [collegeId, i.title, opt(i.applicationNo), i.inventors, opt(i.departmentId), opt(i.filedOn), i.status]
    );
    refresh("research");
    return { ok: `Patent "${i.title}" recorded.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createGrantAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      title: z.string().trim().min(2).max(200),
      agency: z.string().trim().min(2).max(140),
      departmentId: uuidOpt,
      amount: z.coerce.number().min(0),
      sanctionedOn: dateOpt,
      status: z.enum(["applied", "sanctioned", "disbursed", "closed"]),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.grants (college_id, title, agency, department_id, amount, sanctioned_on, status)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [collegeId, i.title, i.agency, opt(i.departmentId), i.amount, opt(i.sanctionedOn), i.status]
    );
    refresh("research");
    return { ok: `Grant "${i.title}" recorded.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

export async function createPublicationAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      title: z.string().trim().min(2).max(260),
      authors: z.string().trim().min(2).max(400),
      venue: z.string().trim().max(160).optional(),
      kind: z.enum(["journal", "conference", "book_chapter", "monograph"]),
      departmentId: uuidOpt,
      publishedYear: z.coerce.number().int().min(1950).max(2100).optional().or(z.literal("")),
      doi: z.string().trim().max(120).optional(),
      indexedIn: z.string().trim().max(80).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.publications (college_id, title, authors, venue, kind, department_id, published_year, doi, indexed_in)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [collegeId, i.title, i.authors, opt(i.venue), i.kind, opt(i.departmentId), i.publishedYear === "" || i.publishedYear === undefined ? null : Number(i.publishedYear), opt(i.doi), opt(i.indexedIn)]
    );
    refresh("research");
    return { ok: `Publication saved.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

// ------------------------------------------------------------------ 22. Integrations Registry
export async function saveIntegrationAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      providerKey: z.string().trim().min(2).max(60),
      category: z.enum(["payments", "biometric", "academic_id", "workspace", "portal"]),
      name: z.string().trim().min(2).max(120),
      status: z.enum(["connected", "sandbox", "not_configured", "pending_verification"]),
      endpointOrRef: z.string().trim().max(200).optional(),
      notes: z.string().trim().max(400).optional(),
    }).parse(raw(f));
    await campusQueryParams(
      `insert into campus_ops.integrations (college_id, provider_key, category, name, status, endpoint_or_ref, notes, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,now())
       on conflict (college_id, provider_key) do update
         set status=$5, endpoint_or_ref=$6, notes=$7, updated_at=now()`,
      [collegeId, i.providerKey, i.category, i.name, i.status, opt(i.endpointOrRef), opt(i.notes)]
    );
    refresh("integrations");
    return { ok: `${i.name} integration settings saved.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}
