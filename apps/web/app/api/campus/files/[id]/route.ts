import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusQueryParams } from "@/lib/campus/db";
import { campusAccess } from "@/lib/campus/access";
import { signedUrl } from "@/lib/campus/files";

/** Opens a quotation, bill or payment proof. The file must belong to the signed-in member's own college; the link it redirects to lasts two minutes. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) return new NextResponse("Not found", { status: 404 });
  const a = await campusAccess(ctx.institutionId, ctx.role);
  const collegeId = a.money ? a.collegeId : null;
  const row = collegeId ? (await campusQueryParams<{ storage_key: string }>("select storage_key from fin.expense_files where id=$1 and college_id=$2", [id, collegeId]))[0] : null;
  const url = row ? await signedUrl(row.storage_key) : null;
  return url ? NextResponse.redirect(url) : new NextResponse("Not found", { status: 404 });
}
