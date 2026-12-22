"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { untyped } from "@/lib/org/db";
import { normalizeEligibleBranches } from "@/lib/org/branch-scope";
import { notifyVisitOpened } from "@/lib/notifications/visit-open";
import { notify } from "@/lib/notifications/notify";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";

const raw = (f: FormData) =>
  Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

const dateOpt = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
  .or(z.literal(""))
  .optional();

function normaliseWebsite(input?: string): string | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withProto);
    if (!u.hostname.includes(".")) return null;
    return withProto.slice(0, 300);
  } catch {
    return null;
  }
}

function parseList(input?: string): string[] {
  return (input ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 40);
}

/** Extracts a numeric LPA figure from strings like "₹4.5–8 LPA", "7.2 LPA", "6.5". Returns the top number if a range is given. */
function parseLpa(packageText?: string): number | null {
  const s = (packageText ?? "").replace(/,/g, "");
  const matches = s.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 300);
  if (nums.length === 0) return null;
  return nums.length >= 2 ? Math.max(nums[0], nums[1]) : nums[0];
}

const visitSchema = z.object({
  company: z.string().trim().min(2, "Enter the company name").max(120),
  role: z.string().trim().min(2, "Enter the role(s) they are hiring for").max(120),
  companyWebsite: z.string().trim().max(300).optional(),
  visitType: z.enum(["job", "internship", "competition", "referral"]),
  driveOn: dateOpt,
  registrationCloses: dateOpt,
  packageText: z.string().trim().max(100).optional(),
  venue: z.string().trim().max(120).optional(),
  eligibleBranches: z.string().trim().max(500).optional(),
  skills: z.string().trim().max(500).optional(),
  status: z.enum(["registration_open", "planned", "ongoing", "completed", "cancelled"]),
  eligibility: z.string().trim().max(1000).optional(),
  minCgpa: z.coerce.number().min(0).max(10).optional().or(z.literal("")),
});

function refreshPlacements(studentId?: string) {
  revalidatePath("/org/campus/placements", "layout");
  revalidatePath("/org/campus");
  revalidatePath("/org/placements");
  revalidatePath("/launchpad");
  if (studentId) revalidatePath(`/org/campus/students/${studentId}`);
}

/** Syncs a student's placement selection into Campus OS student timeline AND Capabilio org_placements + notification. */
async function syncSelectionToStudentProfile({
  collegeId,
  institutionId,
  actorId,
  studentId,
  driveId,
  status,
}: {
  collegeId: string;
  institutionId: string;
  actorId: string;
  studentId: string;
  driveId: string;
  status: "applied" | "shortlisted" | "offered" | "rejected";
}) {
  const [info] = await campusQueryParams<{
    full_name: string;
    email: string | null;
    company: string;
    role: string;
    ctc_lpa: string | null;
    package_text: string | null;
  }>(
    `select s.full_name, s.email, co.name company, d.role, d.ctc_lpa::text, d.package_text
       from sis.students s
       join placement.drives d on d.id=$3 and d.college_id=$1
       join placement.companies co on co.id=d.company_id
      where s.id=$2 and s.college_id=$1
      limit 1`,
    [collegeId, studentId, driveId]
  );
  if (!info) return;

  const pkg = info.package_text?.trim() || (info.ctc_lpa && Number(info.ctc_lpa) > 0 ? `₹${Number(info.ctc_lpa).toFixed(1).replace(/\.0$/, "")} LPA` : null);
  const labelMap = {
    applied: "Registered for",
    shortlisted: "Shortlisted for",
    offered: "Selected at",
    rejected: "Not selected for",
  };
  const note = `${labelMap[status]} ${info.company} — ${info.role}${pkg ? ` (${pkg})` : ""}`;

  // Always record the event on the Campus OS student timeline.
  await campusQueryParams(
    `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
     values ($1, $2, $3, $4, $5)`,
    [collegeId, studentId, status === "offered" ? "placement_selected" : `placement_${status}`, actorId, note]
  );

  // If the student also has a Capabilio account, mirror offers into org_placements & notify them.
  if (status === "offered" && info.email) {
    try {
      const { user } = await requireAuthedUser();
      const service = createServiceClient();
      const { data: profile } = await service
        .from("profiles")
        .select("id")
        .ilike("email", info.email)
        .maybeSingle();
      if (!profile) return;

      const { data: officer } = await service
        .from("institution_memberships")
        .select("id")
        .eq("user_id", user.id)
        .eq("institution_id", institutionId)
        .eq("status", "active")
        .maybeSingle();

      const { data: stuMember } = await service
        .from("institution_memberships")
        .select("id")
        .eq("user_id", profile.id)
        .eq("institution_id", institutionId)
        .eq("role", "student")
        .eq("status", "active")
        .maybeSingle();

      if (officer && stuMember) {
        const { data: saved } = await untyped(service)
          .from("org_placements")
          .upsert(
            {
              institution_id: institutionId,
              student_user_id: profile.id,
              company: info.company,
              role_title: info.role,
              ctc_lpa: info.ctc_lpa ? Number(info.ctc_lpa) : null,
              offer_date: new Date().toISOString().slice(0, 10),
              confirmed_by_membership_id: officer.id,
            },
            { onConflict: "institution_id,student_user_id,company,role_title" }
          )
          .select("id")
          .maybeSingle();

        const placementId = (saved as { id?: string } | null)?.id ?? `${driveId}:${studentId}`;
        await notify(service, {
          userIds: [profile.id],
          type: "placement_confirmed",
          title: `Congratulations! You are selected at ${info.company}`,
          body: `${info.role}${pkg ? ` · Package: ${pkg}` : ""}. Open Launchpad to accept or decline your offer.`,
          href: "/launchpad",
          actorId: user.id,
          institutionId,
          dedupeKey: `placement:${placementId}`,
        });
      }
    } catch {
      // Non-fatal: Campus OS ERP record and student timeline are already saved.
    }
  }
}

export async function createVisitAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const input = visitSchema.parse(raw(form));

    const website = normaliseWebsite(input.companyWebsite);
    if ((input.companyWebsite ?? "").trim() && !website) {
      throw new FormError("Enter a valid website address (for example: infosys.com)");
    }

    const branches = normalizeEligibleBranches(parseList(input.eligibleBranches));
    const skills = parseList(input.skills);
    const packageText = input.packageText?.trim() || null;
    const ctcLpa = parseLpa(packageText ?? undefined);
    const venue = input.venue?.trim() || null;
    const eligibility = input.eligibility?.trim() || null;
    const minCgpa = input.minCgpa === "" || input.minCgpa === undefined ? 0 : Number(input.minCgpa);

    await campusTx(async (tx) => {
      const existing = await tx.query<{ id: string }>(
        `select id from placement.companies where college_id=$1 and lower(name)=lower($2) limit 1`,
        [collegeId, input.company]
      );

      let companyId: string;
      if (existing.rows[0]) {
        companyId = existing.rows[0].id;
        if (website) {
          await tx.query(
            `update placement.companies set website=$3 where id=$1 and college_id=$2`,
            [companyId, collegeId, website]
          );
        }
      } else {
        const created = await tx.query<{ id: string }>(
          `insert into placement.companies (college_id, name, website) values ($1, $2, $3) returning id`,
          [collegeId, input.company, website]
        );
        companyId = created.rows[0].id;
      }

      await tx.query(
        `insert into placement.drives
          (college_id, company_id, role, ctc_lpa, package_text, drive_on, registration_closes, visit_type, venue, eligible_branches, skills, status, eligibility, min_cgpa)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          collegeId,
          companyId,
          input.role,
          ctcLpa,
          packageText,
          input.driveOn || null,
          input.registrationCloses || null,
          input.visitType,
          venue,
          branches,
          skills,
          input.status,
          eligibility,
          minCgpa,
        ]
      );
    });

    // Mirror to Capabilio student Launchpad & notify eligible branch students with the complete company profile.
    let notified = 0;
    try {
      const service = createServiceClient();
      const oppStatus = input.status === "planned" ? "planned" : input.status === "completed" ? "completed" : input.status === "cancelled" ? "cancelled" : "registration_open";
      const { data: opp } = await untyped(service)
        .from("opportunities")
        .insert({
          institution_id: institutionId,
          created_by: user.id,
          role: input.role,
          company: input.company,
          location: venue,
          opportunity_type: input.visitType,
          skills,
          eligibility,
          deadline: input.registrationCloses || null,
          drive_date: input.driveOn || null,
          drive_status: oppStatus,
          ctc_offered: packageText,
          eligible_branches: branches,
          ...(website ? { company_website: website } : {}),
        })
        .select("id")
        .maybeSingle();

      if (opp?.id && input.status === "registration_open") {
        notified = await notifyVisitOpened(
          service,
          institutionId,
          {
            id: opp.id as string,
            company: input.company,
            role: input.role,
            deadline: input.registrationCloses || null,
            eligible_branches: branches,
            website,
            ctcOffered: packageText,
            location: venue,
            driveDate: input.driveOn || null,
            eligibility,
            skills,
          },
          user.id
        );
      }
    } catch {
      // Non-fatal if student Launchpad mirroring is unavailable; ERP record is saved.
    }

    refreshPlacements();
    const msg =
      notified > 0
        ? `${input.company} (${input.role}) saved and notified ${notified} eligible ${notified === 1 ? "student" : "students"} with full company details.`
        : `${input.company} (${input.role}) company visit saved and published to Launchpad.`;
    return { ok: msg };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e);
  }
}

export async function updateDriveStatusAction(
  driveId: string,
  status: "planned" | "registration_open" | "ongoing" | "completed" | "cancelled"
): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const okId = z.string().uuid().parse(driveId);
    const okStatus = z
      .enum(["planned", "registration_open", "ongoing", "completed", "cancelled"])
      .parse(status);
    await campusQueryParams(
      `update placement.drives set status=$3 where id=$1 and college_id=$2`,
      [okId, collegeId, okStatus]
    );
    refreshPlacements();
    return { ok: "Drive status updated." };
  } catch (e) {
    return fail(e);
  }
}

export async function updateApplicationStatusAction(
  applicationId: string,
  status: "applied" | "shortlisted" | "offered" | "rejected"
): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const okId = z.string().uuid().parse(applicationId);
    const okStatus = z.enum(["applied", "shortlisted", "offered", "rejected"]).parse(status);

    const [updated] = await campusQueryParams<{ student_id: string; drive_id: string }>(
      `update placement.applications set status=$3, updated_at=now()
        where id=$1 and college_id=$2
        returning student_id, drive_id`,
      [okId, collegeId, okStatus]
    );
    if (!updated) throw new FormError("Application not found.");

    await syncSelectionToStudentProfile({
      collegeId,
      institutionId,
      actorId,
      studentId: updated.student_id,
      driveId: updated.drive_id,
      status: okStatus,
    });

    refreshPlacements(updated.student_id);
    return { ok: "Candidate status and student profile updated." };
  } catch (e) {
    return fail(e);
  }
}

export async function recordSelectionAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const input = z
      .object({
        driveId: z.string().uuid("Select a company visit"),
        studentId: z.string().uuid("Select a student from the list"),
        status: z.enum(["offered", "shortlisted", "applied", "rejected"]).default("offered"),
      })
      .parse(raw(form));

    const drive = await campusQueryParams<{ id: string }>(
      `select id from placement.drives where id=$1 and college_id=$2 limit 1`,
      [input.driveId, collegeId]
    );
    if (drive.length === 0) throw new FormError("Company visit not found.");

    const student = await campusQueryParams<{ full_name: string }>(
      `select full_name from sis.students where id=$1 and college_id=$2 limit 1`,
      [input.studentId, collegeId]
    );
    if (student.length === 0) throw new FormError("Student not found.");

    await campusQueryParams(
      `insert into placement.applications (college_id, drive_id, student_id, status, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (drive_id, student_id) do update set status=$4, updated_at=now()`,
      [collegeId, input.driveId, input.studentId, input.status]
    );

    await syncSelectionToStudentProfile({
      collegeId,
      institutionId,
      actorId,
      studentId: input.studentId,
      driveId: input.driveId,
      status: input.status,
    });

    refreshPlacements(input.studentId);
    return { ok: `${student[0].full_name} saved and profile automatically updated.` };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e);
  }
}
