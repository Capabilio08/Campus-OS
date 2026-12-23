"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";
import { log, type Tx } from "@/lib/campus/roles";
import { addStaff } from "@/lib/campus/staff";

const raw = (f: FormData) => Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const nul = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
const refresh = () => { revalidatePath("/org/campus", "layout"); };

/** The ERP's own functions read the college and acting user from the transaction settings. */
async function asCollege(tx: { query: (sql: string, p?: unknown[]) => Promise<unknown> }, collegeId: string, actorId: string) {
  await tx.query("select set_config('app.college_id', $1, true), set_config('app.user_id', $2, true)", [collegeId, actorId]);
}

export async function addStaffAction(_p: FormState, form: FormData): Promise<FormState> {
  let staffId: string;
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({
      firstName: z.string().trim().min(1, "Enter the first name").max(80), surname: z.string().trim().min(1, "Enter the surname").max(80),
      email: z.string().trim().email("Enter a valid email address").max(160), mobile: z.string().optional(),
      kind: z.enum(["teaching", "non_teaching"]), designation: z.string().trim().min(2, "Enter the designation").max(80),
      departmentId: z.string().uuid().or(z.literal("")).optional(), qualification: z.string().trim().max(120).optional(),
      joinedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the joining date").or(z.literal("")).optional(), roleCode: z.string().regex(/^[a-z_]{2,40}$/, "Choose a role"),
    }).parse(raw(form));
    staffId = await campusTx(async (tx) => {
      await asCollege(tx, collegeId, actorId);
      return (await addStaff(tx, collegeId, { firstName: i.firstName, surname: i.surname, email: i.email, mobile: i.mobile, kind: i.kind, designation: i.designation, departmentId: nul(i.departmentId), qualification: nul(i.qualification), joinedOn: nul(i.joinedOn), roleCode: i.roleCode })).id;
    });
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    if (e instanceof Error && /unknown role/.test(e.message)) return { error: "That role does not exist for this college" };
    return fail(e);
  }
  refresh();
  redirect(`/org/campus/faculty/${staffId}`);
}

export async function removeStaffAction(staffId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const i = z.object({ leftOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the last working day"), reason: z.string().trim().min(3, "Give a reason").max(300), clear: z.string().optional() }).parse(raw(form));
    await campusTx(async (tx) => {
      await asCollege(tx, collegeId, actorId);
      const s = (await tx.query<{ user_id: string }>("select user_id from hr.staff where id=$1 and college_id=$2 for update", [staffId, collegeId])).rows[0];
      if (!s) throw new FormError("Staff member not found");
      await tx.query("select platform.offboard_person($1, $2::date, $3, $4)", [s.user_id, i.leftOn, i.reason, i.clear === "on"]);
    });
    refresh();
    return { ok: "Removed from the working lists. Their history is kept and their login is suspended." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function rehireStaffAction(staffId: string): Promise<void> {
  const { collegeId, actorId } = await campusAdmin();
  await campusTx(async (tx) => {
    await asCollege(tx, collegeId, actorId);
    const s = (await tx.query<{ user_id: string }>("select user_id from hr.staff where id=$1 and college_id=$2", [staffId, collegeId])).rows[0];
    if (s) await tx.query("select platform.rehire_person($1)", [s.user_id]);
  });
  refresh();
}

// ------------------------------------------------------------ Email Invite + First-Login Password Setup
export interface InviteActionState {
  ok?: string;
  error?: string;
  inviteLink?: string;
  emailSent?: boolean;
}

export async function invitePersonAction(_p: InviteActionState, form: FormData): Promise<InviteActionState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const i = z.object({
      fullName: z.string().trim().min(2, "Enter the user's full name").max(160),
      email: z.string().trim().toLowerCase().email("Enter a valid email address").max(160),
      phone: z.string().trim().max(32).optional(),
      roleCode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/, "Select a role"),
    }).parse(raw(form));

    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3001";
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    const redirectTo = `${proto}://${host}/auth/confirm?next=/reset-password`;

    const service = createServiceClient();
    let emailSent = false;
    let inviteLink: string | null = null;
    let authUserId: string | null = null;

    // 1. Try Supabase Auth email invite first (sends email -> clicks link -> sets password on /reset-password)
    const invited = await service.auth.admin.inviteUserByEmail(i.email, {
      redirectTo,
      data: {
        full_name: i.fullName,
        phone: i.phone || null,
        institution_id: institutionId,
        role_code: i.roleCode,
      },
    });

    if (!invited.error && invited.data?.user) {
      emailSent = true;
      authUserId = invited.data.user.id;
    } else {
      // 2. Fallback: generate an invite or recovery link so admin always has a working first-login password setup URL
      const genInvite = await service.auth.admin.generateLink({
        type: "invite",
        email: i.email,
        options: {
          redirectTo,
          data: {
            full_name: i.fullName,
            phone: i.phone || null,
            institution_id: institutionId,
            role_code: i.roleCode,
          },
        },
      });
      if (!genInvite.error && genInvite.data?.properties?.action_link) {
        inviteLink = genInvite.data.properties.action_link;
        authUserId = genInvite.data.user?.id ?? null;
      } else {
        const genRecovery = await service.auth.admin.generateLink({
          type: "recovery",
          email: i.email,
          options: { redirectTo },
        });
        if (!genRecovery.error && genRecovery.data?.properties?.action_link) {
          inviteLink = genRecovery.data.properties.action_link;
          authUserId = genRecovery.data.user?.id ?? null;
        }
      }
    }

    // Also try generating a direct copyable link if emailSent didn't return one
    if (!inviteLink && emailSent) {
      // Leave null when Supabase already dispatched the email directly (calling generateLink again would invalidate the emailed token)
    }

    // 3. Upsert platform.users, platform.memberships, platform.user_permissions, and platform.invitations
    await campusTx(async (tx) => {
      await asCollege(tx, collegeId, actorId);
      const role = (
        await tx.query<{ id: string; name: string }>(
          "select id, name from platform.roles where college_id=$1 and code=$2 limit 1",
          [collegeId, i.roleCode]
        )
      ).rows[0];
      if (!role) throw new FormError("Selected role does not exist for this college.");

      const existing = (
        await tx.query<{ id: string }>(
          "select id from platform.users where lower(email)=lower($1) limit 1",
          [i.email]
        )
      ).rows[0];

      let userId: string;
      if (existing) {
        userId = existing.id;
        await tx.query(
          `update platform.users
              set full_name=$1, phone=coalesce(nullif($2,''), phone), auth_id=coalesce($3, auth_id)
            where id=$4`,
          [i.fullName, i.phone ?? "", authUserId, userId]
        );
      } else {
        const inserted = (
          await tx.query<{ id: string }>(
            `insert into platform.users (email, full_name, phone, auth_id)
             values ($1, $2, nullif($3,''), $4) returning id`,
            [i.email, i.fullName, i.phone ?? "", authUserId]
          )
        ).rows[0];
        userId = inserted.id;
      }

      await tx.query(
        "insert into platform.memberships (college_id, user_id, role_id, status) values ($1, $2, $3, 'active') on conflict (college_id, user_id, role_id) do update set status='active'",
        [collegeId, userId, role.id]
      );
      await log(tx as unknown as Tx, { collegeId, actorId }, "role.assigned", "user", userId, { userId, userName: i.fullName, roleId: role.id, roleName: role.name });

      await tx.query(
        `insert into platform.invitations (college_id, user_id, role_id, email, full_name, phone, permission_count, status, invite_link, invited_by)
         values ($1, $2, $3, $4, $5, nullif($6,''), $7, 'sent', $8, $9)`,
        [collegeId, userId, role.id, i.email, i.fullName, i.phone ?? "", 0, inviteLink, actorId]
      );
    });

    refresh();
    return {
      ok: emailSent
        ? `Invitation email sent to ${i.email}. They will click the link to set their password on first login.`
        : `Account saved for ${i.email}.${inviteLink ? " Copy the setup link below to share with them." : ""}`,
      inviteLink: inviteLink ?? undefined,
      emailSent,
    };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}
