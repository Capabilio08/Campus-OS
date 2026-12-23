import { NextResponse } from "next/server";
import { staffRoute } from "@/lib/staff/route";
import { ProfileActionSchema } from "@/lib/staff/profile-shared";
import { branchInScope, canAssign } from "@/lib/staff/assignments";
import { untyped } from "@/lib/org/db";
import { notify } from "@/lib/notifications/notify";

/** A faculty member's own profile, insights and mentor application; and a HOD or admin deciding on an application of someone in their scope. */
export async function POST(request: Request) {
  return staffRoute(request, ProfileActionSchema, async ({ ctx, service }, body) => {
    const db = untyped(service);
    const mine = ctx.membershipId;
    const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });

    switch (body.action) {
      case "save": {
        const { error } = await db.from("staff_profiles").upsert(
          { membership_id: mine, headline: body.headline || null, about: body.about || null, experience_years: body.experienceYears, qualifications: body.qualifications, research_interests: body.researchInterests, open_to: body.openTo, pursuing: body.pursuing || null, updated_at: new Date().toISOString() },
          { onConflict: "membership_id" }
        );
        if (error) throw error;
        return {};
      }

      case "insight_add": {
        const { error } = await db.from("staff_insights").insert({ membership_id: mine, title: body.title, body: body.body });
        if (error) throw error;
        return {};
      }

      case "insight_delete": {
        // the author, or a HOD / admin in the author's scope (moderation), may take an insight down; it is kept, marked removed
        const { data: ins } = await db.from("staff_insights").select("id, membership_id").eq("id", body.id).is("removed_at", null).maybeSingle();
        const row = ins as { id: string; membership_id: string } | null;
        if (!row) return notFound();
        if (row.membership_id !== mine) {
          if (!canAssign(ctx)) return notFound();
          const { data: author } = await db.from("institution_memberships").select("institution_id, branch").eq("id", row.membership_id).maybeSingle();
          const a = author as { institution_id: string; branch: string | null } | null;
          if (!a || a.institution_id !== ctx.institutionId || !branchInScope(ctx, a.branch)) return notFound();
        }
        const { error } = await db.from("staff_insights").update({ removed_at: new Date().toISOString(), removed_by_membership_id: mine }).eq("id", body.id);
        if (error) throw error;
        return {};
      }

      case "mentor_apply": {
        if (ctx.kind !== "staff") return NextResponse.json({ error: "Only faculty apply to mentor." }, { status: 403 });
        const { data: latest } = await db.from("staff_mentor_applications").select("status").eq("membership_id", mine).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if ((latest as { status: string } | null)?.status === "approved") return NextResponse.json({ error: "You are already an approved mentor." }, { status: 409 });
        const { error } = await db.from("staff_mentor_applications").insert({ membership_id: mine, topics: body.topics, statement: body.statement });
        if (error?.code === "23505") return NextResponse.json({ error: "You already have an application waiting for your Head of Department." }, { status: 409 });
        if (error) throw error;
        // tell the Head(s) of Department of the applicant's branch
        const { data: heads } = await db.from("institution_memberships").select("user_id, branch").eq("institution_id", ctx.institutionId).eq("role", "hod").eq("status", "active");
        const targets = ((heads ?? []) as { user_id: string; branch: string | null }[]).filter((h) => branchInScope({ ...ctx, role: "hod", kind: "staff", branch: h.branch }, ctx.branch)).map((h) => h.user_id);
        if (targets.length > 0) await notify(service, { userIds: targets, type: "mentor_application", title: "A faculty member applied to mentor students", body: "Review their experience in Mentoring.", href: "/staff/mentoring", actorId: ctx.userId, institutionId: ctx.institutionId, dedupeKey: `mentor-app:${mine}:${new Date().toISOString().slice(0, 10)}` });
        return {};
      }

      case "mentor_withdraw": {
        const { data, error } = await db.from("staff_mentor_applications").update({ status: "withdrawn", decided_at: new Date().toISOString() }).eq("membership_id", mine).eq("status", "pending").select("id");
        if (error) throw error;
        return data && data.length > 0 ? {} : notFound();
      }

      case "mentor_decide": {
        if (!canAssign(ctx)) return NextResponse.json({ error: "Only a Head of Department can decide on mentor applications." }, { status: 403 });
        const { data: app } = await db.from("staff_mentor_applications").select("id, membership_id, status").eq("id", body.id).maybeSingle();
        const a = app as { id: string; membership_id: string; status: string } | null;
        if (!a) return notFound();
        const { data: who } = await db.from("institution_memberships").select("user_id, institution_id, branch").eq("id", a.membership_id).maybeSingle();
        const w = who as { user_id: string; institution_id: string; branch: string | null } | null;
        if (!w || w.institution_id !== ctx.institutionId || !branchInScope(ctx, w.branch)) return notFound();
        if (a.membership_id === mine) return NextResponse.json({ error: "Someone else decides on your own application." }, { status: 403 });
        const from = body.decision === "revoke" ? "approved" : "pending";
        const to = body.decision === "approve" ? "approved" : body.decision === "decline" ? "declined" : "revoked";
        const { data: done, error } = await db.from("staff_mentor_applications").update({ status: to, decided_by_membership_id: mine, decision_note: body.note || null, decided_at: new Date().toISOString() }).eq("id", a.id).eq("status", from).select("id");
        if (error) throw error;
        if (!done || done.length === 0) return NextResponse.json({ error: "That application was already decided." }, { status: 409 });
        await notify(service, { userIds: [w.user_id], type: "mentor_decision", title: to === "approved" ? "You are now a mentor" : to === "declined" ? "Your mentor application was not approved" : "Your mentor status was ended", body: body.note || (to === "approved" ? "Students can now ask you to mentor their project groups." : "Speak to your Head of Department if you have questions."), href: "/org/profile", actorId: ctx.userId, institutionId: ctx.institutionId, dedupeKey: `mentor-decision:${a.id}:${to}` });
        return {};
      }
    }
  });
}
