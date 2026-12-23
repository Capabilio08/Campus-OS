import { NextResponse } from "next/server";
import { z } from "zod";
import { NOT_SET_UP, isMissingTable, modelRateLimit, staffRoute } from "@/lib/staff/route";
import { generateKit, kitHasVisuals, loadKit, loadTopicForStaff, regenerateKit } from "@/lib/staff/kit";
import { untyped } from "@/lib/org/db";

// A kit is one model call of a few thousand tokens.
export const maxDuration = 300;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), topicId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("mark"), topicId: z.string().uuid(), done: z.boolean() }).strict(),
  // rewrites a kit that was written before diagrams existed; a kit that already has diagrams is left alone
  z.object({ action: z.literal("refresh"), topicId: z.string().uuid() }).strict(),
]);

export async function POST(request: Request) {
  return staffRoute(request, Body, async ({ ctx, service }, body) => {
    const topic = await loadTopicForStaff(service, ctx.membershipId, body.topicId);
    if (!topic) return NextResponse.json({ error: "That topic isn't in one of your assigned subjects." }, { status: 404 });

    if (body.action === "mark") {
      const db = untyped(service);
      const { error } = body.done
        ? await db.from("staff_topic_progress").upsert({ membership_id: ctx.membershipId, topic_id: topic.topicId }, { onConflict: "membership_id,topic_id", ignoreDuplicates: true })
        : await db.from("staff_topic_progress").delete().eq("membership_id", ctx.membershipId).eq("topic_id", topic.topicId);
      if (error) throw error;
      return {};
    }

    // fail fast, before the slow model call, when the migration has not been applied
    const probe = await untyped(service).from("staff_topic_kits").select("id").order("id").limit(1);
    if (isMissingTable(probe.error)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });

    const existing = await loadKit(service, topic.topicId);
    if (existing && (body.action === "prepare" || kitHasVisuals(existing))) return {};
    const limited = await modelRateLimit(ctx.userId, "staff_kit", 30);
    if (limited) return limited;
    try {
      if (existing) await regenerateKit(service, topic);
      else await generateKit(service, topic);
      return {};
    } catch (e) {
      if (isMissingTable(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
      return NextResponse.json({ error: "We couldn't prepare this kit just now. Try again in a moment." }, { status: 503 });
    }
  });
}
