import { NextResponse } from "next/server";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { campusCollegeId } from "@/lib/campus/db";
import { loadPayroll } from "@/lib/campus/finance/payroll-doc";

const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** The bank transfer sheet for a salary run: who to pay and how much, with the bank columns left for the finance office. */
export async function GET(req: Request) {
  const run = new URL(req.url).searchParams.get("run") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(run)) return NextResponse.json({ error: "Bad run" }, { status: 400 });
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || (ctx.kind !== "admin" && ctx.kind !== "leader")) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  const collegeId = await campusCollegeId(ctx.institutionId);
  const doc = collegeId ? await loadPayroll(collegeId, run) : null;
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const rows = doc.slips.map((s, i) => [i + 1, s.employeeNo, s.name, s.department ?? "", s.net.toFixed(2), "", "", "", `Salary ${doc.label}`]);
  const csv = [["No.", "Employee no.", "Name", "Department", "Net pay (INR)", "Account number", "IFSC", "Transfer mode", "Narration"], ...rows, ["", "", "Total", "", doc.slips.reduce((a, s) => a + s.net, 0).toFixed(2), "", "", "", ""]].map((r) => r.map(cell).join(",")).join("\n");
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="salary-${doc.month}.csv"` } });
}
