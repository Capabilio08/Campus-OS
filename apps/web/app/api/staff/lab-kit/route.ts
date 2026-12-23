import { NextResponse } from "next/server";
import { z } from "zod";
import { NOT_SET_UP, isMissingTable, modelRateLimit, staffRoute } from "@/lib/staff/route";
import { generateLabKit, loadExperimentForStaff, loadLabKit } from "@/lib/staff/lab";
import { untyped } from "@/lib/org/db";

// A lab kit is one model call of about 5,000 tokens.
export const maxDuration = 300;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), experimentId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("mark"), experimentId: z.string().uuid(), done: z.boolean() }).strict(),
]);

export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    const exp = await loadExperimentForStaff(service, ctx.membershipId, body.experimentId);
    if (!exp) return NextResponse.json({ error: "That experiment isn't in one of your assigned labs." }, { status: 404 });
    const db = untyped(service);

    if (body.action === "mark") {
      const { error } = body.done
        ? await db.from("staff_lab_progress").upsert({ membership_id: ctx.membershipId, experiment_id: exp.experimentId }, { onConflict: "membership_id,experiment_id", ignoreDuplicates: true })
        : await db.from("staff_lab_progress").delete().eq("membership_id", ctx.membershipId).eq("experiment_id", exp.experimentId);
      if (error) {
        if (isMissingTable(error)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
        throw error;
      }
      return {};
    }

    // fail fast, before the slow model call, when the migration has not been applied
    const probe = await db.from("staff_lab_kits").select("id").order("id").limit(1);
    if (isMissingTable(probe.error)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
    if (await loadLabKit(service, exp.experimentId)) return {};
    const limited = await modelRateLimit(ctx.userId, "staff_lab_kit", 30);
    if (limited) return limited;
    try {
      await generateLabKit(service, exp);
      return {};
    } catch (e) {
      if (isMissingTable(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
      return NextResponse.json({ error: "We couldn't prepare this lab kit just now. Try again in a moment." }, { status: 503 });
    }
  });
}
