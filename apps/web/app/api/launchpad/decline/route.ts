import { NextResponse } from "next/server";
import { orgRoute } from "@/lib/api/org-route";
import { ApplySchema } from "@/lib/org/schemas";
import { untyped } from "@/lib/org/db";
import { notify } from "@/lib/notifications/notify";
import { staffWithPermission } from "@/lib/notifications/audiences";

/**
 * A student declines (marks "not interested" in) a company visit at their college.
 * Records status='rejected' on public.applications  and notifies placement staff so the TPO clearly sees who is attending vs declining.
 */
export async function POST(request: Request) {
  return orgRoute(request, ApplySchema, "applyToDrive", async ({ ctx, service }, body) => {
    const { data } = await untyped(service)
      .from("opportunities")
      .select("id, institution_id, company, role, drive_status")
      .eq("id", body.opportunityId)
      .maybeSingle();

    const opp = data as {
      id: string;
      institution_id: string | null;
      company: string;
      role: string;
      drive_status: string;
    } | null;

    if (!opp || opp.institution_id !== ctx.institutionId) {
      return NextResponse.json({ error: "Company visit not found." }, { status: 404 });
    }
    if (opp.drive_status === "completed" || opp.drive_status === "cancelled") {
      return NextResponse.json({ error: "This company visit is already closed." }, { status: 409 });
    }

    const { data: existing } = await service
      .from("applications")
      .select("status")
      .eq("opportunity_id", opp.id)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (existing?.status === "accepted") {
      return NextResponse.json({ error: "You have already been selected for this drive." }, { status: 409 });
    }

    const { error } = await service
      .from("applications")
      .upsert(
        { opportunity_id: opp.id, user_id: ctx.userId, status: "rejected" },
        { onConflict: "opportunity_id,user_id" }
      );
    if (error) throw error;

    const { data: me } = await service.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();

    await notify(service, {
      userIds: await staffWithPermission(service, ctx.institutionId, "placements"),
      type: "drive_registration",
      title: `${me?.full_name ?? "A student"} declined ${opp.company}`,
      body: `${opp.role} · student chose not to attend.`,
      href: `/org/placements/${opp.id}`,
      actorId: ctx.userId,
      institutionId: ctx.institutionId,
      dedupeKey: `decline:${opp.id}:${ctx.userId}`,
    });

    return {};
  });
}
