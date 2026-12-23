import { NextResponse } from "next/server";
import { z } from "zod";
import { staffRoute } from "@/lib/staff/route";
import { MIN_PASS_PERCENT } from "@/lib/staff/assess-rules";
import { untyped } from "@/lib/org/db";

const Body = z.object({ passPercent: z.number().int().min(MIN_PASS_PERCENT).max(100), maxAttempts: z.number().int().min(1).max(20).nullable() }).strict();

/** The college's learning rules: the pass mark and an optional cap on attempts per module. Admin roles only. */
export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    if (ctx.kind !== "admin") return NextResponse.json({ error: "Only the principal or college admin can change these." }, { status: 403 });
    const { error } = await untyped(service).from("staff_settings").upsert({ institution_id: ctx.institutionId, pass_percent: body.passPercent, max_attempts: body.maxAttempts, updated_by_membership_id: ctx.membershipId, updated_at: new Date().toISOString() }, { onConflict: "institution_id" });
    if (error) throw error;
    return {};
  });
}
