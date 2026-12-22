import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { signedUrl } from "@/lib/campus/files";

/** Redirects to a short-lived signed URL for an Inventory/Assets proof image or PDF quotation/invoice. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid proof ID" }, { status: 400 });
  }
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) return NextResponse.json({ error: "Not linked" }, { status: 404 });

  const [row] = await campusQueryParams<{ storage_key: string }>(
    "select storage_key from campus_ops.inventory_proofs where id=$1 and college_id=$2 limit 1",
    [id, collegeId]
  );
  if (!row) return NextResponse.json({ error: "Proof not found" }, { status: 404 });

  const url = await signedUrl(row.storage_key);
  if (!url) return NextResponse.json({ error: "Could not sign proof URL" }, { status: 404 });
  return NextResponse.redirect(url, { headers: { "Cache-Control": "no-store" } });
}
