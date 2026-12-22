import { NextResponse } from "next/server";
import { z } from "zod";
import { NOT_SET_UP, isMissingTable, modelRateLimit, staffRoute } from "@/lib/staff/route";
import { startAttempt, submitAttempt } from "@/lib/staff/module-assessment";
import { untyped } from "@/lib/org/db";

// Preparing the questions the first time is one model call.
export const maxDuration = 300;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), unitId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("submit"), attemptId: z.string().uuid(), answers: z.record(z.string().uuid(), z.string().max(4)) }).strict(),
]);

export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    const probe = await untyped(service).from("staff_module_attempts").select("id").order("id").limit(1);
    if (isMissingTable(probe.error)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
    if (body.action === "start") {
      const limited = await modelRateLimit(ctx.userId, "staff_module_assessment", 30);
      if (limited) return limited;
    }
    const out = body.action === "start" ? await startAttempt(service, ctx, body.unitId) : await submitAttempt(service, ctx, body.attemptId, body.answers);
    if (!out.ok) return NextResponse.json({ error: out.error }, { status: out.status });
    return "result" in out ? { result: out.result } : { attemptId: out.attemptId, attemptNo: out.attemptNo, passMark: out.passMark, questions: out.questions };
  });
}
