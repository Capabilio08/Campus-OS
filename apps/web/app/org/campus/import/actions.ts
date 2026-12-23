"use server";

import { revalidatePath } from "next/cache";
import { campusAdmin, campusMoney, fail, FormError } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { parseCsv } from "@/lib/campus/csv";
import { datasetOf, importRows, type RowResult } from "@/lib/campus/import";

export interface ImportState { error?: string; mode?: "preview" | "commit"; kind?: string; total?: number; ok?: number; failed?: number; rows?: RowResult[] }
const MAX_ROWS = 5000;

/** "Check file" runs the whole import and rolls it back, so nothing is saved. "Import" runs it again and keeps the rows that passed. */
export async function importAction(_p: ImportState, form: FormData): Promise<ImportState> {
  try {
    const kind = String(form.get("kind") ?? "");
    const mode = form.get("mode") === "commit" ? "commit" : "preview";
    const ds = datasetOf(kind);
    if (!ds) return { error: "Choose what you are importing" };
    const { collegeId, actorId } = ds.money ? await campusMoney() : await campusAdmin();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file" };
    if (file.size > 2 * 1024 * 1024) return { error: "The file is larger than 2 MB. Split it into parts." };
    const { headers, rows } = parseCsv(await file.text());
    const missing = ds.columns.filter((c) => c.required && !headers.includes(c.key)).map((c) => c.key);
    if (missing.length) return { error: `The file is missing these columns: ${missing.join(", ")}. Download the template to see the layout.` };
    if (rows.length === 0) return { error: "The file has no rows" };
    if (rows.length > MAX_ROWS) return { error: `The file has more than ${MAX_ROWS} rows. Split it into parts.` };
    const results = await campusTx(async (tx) => {
      await tx.query("select set_config('app.college_id', $1, true), set_config('app.user_id', $2, true)", [collegeId, actorId]);
      const res = await importRows(tx, ds.kind, collegeId, rows);
      if (mode === "preview") throw Object.assign(new FormError("preview"), { results: res });
      return res;
    }).catch((e) => { if (e && (e as { results?: RowResult[] }).results) return (e as { results: RowResult[] }).results; throw e; });
    if (mode === "commit") revalidatePath("/org/campus", "layout");
    const ok = results.filter((r) => r.ok).length;
    return { mode, kind, total: results.length, ok, failed: results.length - ok, rows: results };
  } catch (e) { return { error: fail(e, "The file could not be read. Check that it is a CSV.").error }; }
}
