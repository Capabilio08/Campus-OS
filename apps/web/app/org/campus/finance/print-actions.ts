"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";

const REPORTS = new Set(["Trial balance", "Income and expenditure account", "Balance sheet", "Salary statement", "Payslips"]);

/** Written just before the browser's print dialog opens, so every printed copy has a name, a time and a copy number. */
export async function logPrintAction(report: string, asOn: string | null): Promise<{ error?: string; copy?: number; by?: string; at?: string }> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const name = z.string().refine((r) => REPORTS.has(r), "Unknown report").parse(report);
    const on = asOn && /^\d{4}-\d{2}-\d{2}$/.test(asOn) ? asOn : null;
    const [u] = await campusQueryParams<{ full_name: string }>("select full_name from platform.users where id=$1", [actorId]);
    const [row] = await campusQueryParams<{ printed_at: Date }>("insert into fin.print_log(college_id, report, as_on, printed_by, printed_by_name) values ($1,$2,$3,$4,$5) returning printed_at", [collegeId, name, on, actorId, u?.full_name ?? "Finance office"]);
    const [n] = await campusQueryParams<{ n: number }>("select count(*)::int n from fin.print_log where college_id=$1 and report=$2 and as_on is not distinct from $3::date", [collegeId, name, on]);
    revalidatePath("/org/campus/finance", "layout");
    return { copy: n.n, by: u?.full_name ?? "Finance office", at: row.printed_at.toISOString() };
  } catch (e) { return { error: e instanceof Error && e.message === "Unknown report" ? "Unknown report" : "The print could not be recorded, so it was not printed." }; }
}
