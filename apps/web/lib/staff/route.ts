import { NextResponse } from "next/server";
import type { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getVerifiedUser } from "@/lib/supabase/aal";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/types";
import { getOrgContext, type OrgContext } from "@/lib/org/context";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit/check";

export interface StaffEnv { ctx: OrgContext; service: SupabaseClient<Database> }

/**
 * Shared gate for /api/staff writes: strict-parse the body, require a signed-in user with an ACTIVE staff or admin membership.
 * The college and role come from the membership, never from the request. Handlers do their own finer checks (HOD branch, ownership).
 */
export async function staffRoute<S extends z.ZodTypeAny>(
  request: Request,
  schema: S,
  handler: (env: StaffEnv, body: z.infer<S>) => Promise<NextResponse | Record<string, unknown>>
): Promise<NextResponse> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
  const supabase = await createClient();
  const user = await getVerifiedUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || (ctx.kind !== "staff" && ctx.kind !== "admin")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const out = await handler({ ctx, service: createServiceClient() }, parsed.data);
    return out instanceof NextResponse ? out : NextResponse.json({ ok: true, ...out });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

/** True when the database error means a table is missing (a migration has not been applied yet). */
export function isMissingTable(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "42P01" || code === "PGRST205" || code === "PGRST200";
}

export const NOT_SET_UP = "This part of the staff portal isn't switched on yet: its database tables haven't been added. Ask your Capabilio administrator to apply the latest migration.";

/**
 * A per-person hourly cap on routes that call a model, so a stuck button or a script cannot run up cost. It fails closed: if the limiter itself
 * cannot be read, the paid call is refused. Returns the 429 response to send, or null when the call may go ahead.
 */
export async function modelRateLimit(userId: string, bucket: string, perHour: number): Promise<NextResponse | null> {
  const r = await checkRateLimit(userId, { bucket, maxRequests: perHour, windowSeconds: 3600, failClosed: true });
  return r.allowed ? null : rateLimitedResponse(r.remaining, 3600);
}
