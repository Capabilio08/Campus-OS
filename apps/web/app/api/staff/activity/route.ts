import { z } from "zod";
import { staffRoute } from "@/lib/staff/route";
import { dayInIndia, nextMinutes } from "@/lib/staff/activity-shared";
import { untyped } from "@/lib/org/db";

/** One minute of active learning. The browser only says "still here"; the server decides whether it counts. */
export async function POST(request: Request) {
  return staffRoute(request, z.object({}).strict(), async ({ ctx, service }) => {
    const db = untyped(service);
    const now = new Date();
    const day = dayInIndia(now);
    const { data, error } = await db.from("staff_activity").select("minutes, last_ping_at").eq("membership_id", ctx.membershipId).eq("day", day).maybeSingle();
    if (error) return { counted: false };
    const row = data as { minutes: number; last_ping_at: string } | null;
    const minutes = nextMinutes(row ? { minutes: row.minutes, lastPingAt: row.last_ping_at } : null, now);
    if (minutes === null) return { counted: false };
    await db.from("staff_activity").upsert({ membership_id: ctx.membershipId, day, minutes, last_ping_at: now.toISOString() }, { onConflict: "membership_id,day" });
    return { counted: true };
  });
}
