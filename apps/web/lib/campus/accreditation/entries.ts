import { campusQueryParams } from "@/lib/campus/db";
import type { Entries } from "./report";

export async function loadEntries(collegeId: string, framework: string): Promise<Entries> {
  const rows = await campusQueryParams<{ key: string; value: string | null; evidence_url: string | null }>("select key, value, evidence_url from accred.entries where college_id=$1 and framework=$2", [collegeId, framework]);
  return new Map(rows.map((r) => [r.key, { value: r.value, evidence: r.evidence_url }]));
}
