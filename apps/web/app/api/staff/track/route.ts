import { NextResponse } from "next/server";
import { z } from "zod";
import { NOT_SET_UP, isMissingTable, modelRateLimit, staffRoute } from "@/lib/staff/route";
import { findModule } from "@/lib/staff/tracks";
import { generateTrackModule, isTrackModuleOpen, loadPassedTrackModules, loadTrackModule, startTrackAttempt, submitTrackAttempt } from "@/lib/staff/track-modules";
import { untyped } from "@/lib/org/db";

export const maxDuration = 300;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), moduleKey: z.string().max(60) }).strict(),
  z.object({ action: z.literal("start"), moduleKey: z.string().max(60) }).strict(),
  z.object({ action: z.literal("submit"), attemptId: z.string().uuid(), answers: z.record(z.string().uuid(), z.string().max(4)) }).strict(),
]);

/** Branch learning tracks. The branch comes from the caller's membership, so nobody opens another branch's modules. */
export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    const probe = await untyped(service).from("staff_track_attempts").select("id").order("id").limit(1);
    if (isMissingTable(probe.error)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });

    if (body.action === "submit") {
      const out = await submitTrackAttempt(service, ctx, body.attemptId, body.answers);
      return out.ok ? { result: out.result } : NextResponse.json({ error: out.error }, { status: out.status });
    }
    const found = findModule(ctx.branch, body.moduleKey);
    if (!found) return NextResponse.json({ error: "That module isn't part of your branch's tracks." }, { status: 404 });
    if (!isTrackModuleOpen(found.track, await loadPassedTrackModules(service, ctx.membershipId), body.moduleKey)) return NextResponse.json({ error: "Pass the module before this one first. Modules open in order." }, { status: 409 });

    if (body.action === "prepare") {
      if (await loadTrackModule(service, body.moduleKey)) return {};
      const limited = await modelRateLimit(ctx.userId, "staff_track_module", 20);
      if (limited) return limited;
      try {
        await generateTrackModule(service, found.track, found.module, ctx.branch);
        return {};
      } catch (e) {
        if (isMissingTable(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
        return NextResponse.json({ error: "We couldn't prepare this module just now. Try again in a moment." }, { status: 503 });
      }
    }
    const limited = await modelRateLimit(ctx.userId, "staff_track_assessment", 30);
    if (limited) return limited;
    const out = await startTrackAttempt(service, ctx, body.moduleKey);
    return out.ok ? { attemptId: out.attemptId, attemptNo: out.attemptNo, passMark: out.passMark, questions: out.questions } : NextResponse.json({ error: out.error }, { status: out.status });
  });
}
