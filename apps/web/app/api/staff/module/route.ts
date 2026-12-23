import { NextResponse } from "next/server";
import { z } from "zod";
import { NOT_SET_UP, isMissingTable, modelRateLimit, staffRoute } from "@/lib/staff/route";
import { generateModule, loadModule, loadUnitForStaff, moduleHasVisuals, regenerateModule } from "@/lib/staff/modules";
import { untyped } from "@/lib/org/db";
import { isUnlocked } from "@/lib/staff/assess-rules";
import { loadPassedUnits, orderedUnitIds } from "@/lib/staff/module-assessment";

// One module is one model call of a few thousand tokens.
export const maxDuration = 300;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), unitId: z.string().uuid() }).strict(),
  // rewrites a module that was written before diagrams existed; a module that already has diagrams is left alone
  z.object({ action: z.literal("refresh"), unitId: z.string().uuid() }).strict(),
]);

export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    const unit = await loadUnitForStaff(service, ctx.membershipId, body.unitId);
    if (!unit) return NextResponse.json({ error: "That unit isn't in one of your assigned subjects." }, { status: 404 });

    // modules open in order, and a module is finished only by passing its assessment: there is no way to mark one done
    const [order, passed] = await Promise.all([orderedUnitIds(service, unit.courseId), loadPassedUnits(service, ctx.membershipId, unit.courseId)]);
    if (!isUnlocked(order, passed, unit.unitId)) return NextResponse.json({ error: "Pass the module before this one first. Modules open in order." }, { status: 409 });
    // fail fast, before the slow model call, when the migration has not been applied
    const probe = await untyped(service).from("staff_unit_modules").select("id").order("id").limit(1);
    if (isMissingTable(probe.error)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });

    const existing = await loadModule(service, unit.unitId);
    if (existing && (body.action === "prepare" || moduleHasVisuals(existing))) return {};
    const limited = await modelRateLimit(ctx.userId, "staff_module", 20);
    if (limited) return limited;
    try {
      if (existing) await regenerateModule(service, unit);
      else await generateModule(service, unit);
      return {};
    } catch (e) {
      if (isMissingTable(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
      return NextResponse.json({ error: "We couldn't prepare this module just now. Try again in a moment." }, { status: 503 });
    }
  });
}
