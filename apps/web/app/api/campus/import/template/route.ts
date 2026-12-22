import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { datasetOf, templateCsv } from "@/lib/campus/import";

export async function GET(req: Request) {
  const ds = datasetOf(new URL(req.url).searchParams.get("kind") ?? "");
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ds || !ctx || ctx.kind !== "admin") return new NextResponse("Not found", { status: 404 });
  return new NextResponse(templateCsv(ds), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="campus-os-${ds.kind}-template.csv"` } });
}
