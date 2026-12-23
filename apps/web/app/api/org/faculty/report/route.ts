import { NextResponse } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/aal";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getOrgContext } from "@/lib/org/context";
import { canViewIndividualFaculty } from "@/lib/org/roles";
import { loadFacultyOverview } from "@/lib/staff/overview";
import { currentMonth, monthRange, reportCsv } from "@/lib/staff/report";

/** The monthly faculty development report as a CSV that opens in Excel. Leadership and admin only: it names individuals. */
export async function GET(request: Request) {
  const supabase = await createClient();
  const user = await getVerifiedUser(supabase);
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || !canViewIndividualFaculty(ctx.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const month = new URL(request.url).searchParams.get("month") ?? currentMonth();
  const range = monthRange(month);
  if (!range) return NextResponse.json({ error: "Use a month like 2026-11." }, { status: 400 });
  const { staff } = await loadFacultyOverview(createServiceClient(), ctx, new Date(), range);

  // a byte-order mark makes Excel read the file as UTF-8, so names and degrees keep their characters
  return new NextResponse("﻿" + reportCsv(range.label, staff), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="faculty-development-${month}.csv"`, "Cache-Control": "no-store" },
  });
}
