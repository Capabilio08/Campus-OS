import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";
import type { StaffLevel } from "./diagnostic";

export interface DiagnosticSummary {
  id: string;
  assignmentId: string;
  status: "in_progress" | "submitted";
  score: number | null;
  level: StaffLevel | null;
  unitScores: Record<string, { correct: number; total: number }> | null;
  submittedAt: string | null;
}

type Row = { id: string; assignment_id: string; status: "in_progress" | "submitted"; score: number | null; level: StaffLevel | null; unit_scores: DiagnosticSummary["unitScores"]; submitted_at: string | null };

/** Newest attempt per assignment for one staff member (an open attempt wins over an older submitted one). */
export async function loadLatestDiagnostics(service: SupabaseClient<Database>, membershipId: string): Promise<Map<string, DiagnosticSummary>> {
  const { data } = await untyped(service).from("staff_diagnostics").select("id, assignment_id, status, score, level, unit_scores, submitted_at").eq("membership_id", membershipId).order("started_at", { ascending: false });
  const out = new Map<string, DiagnosticSummary>();
  for (const r of (data ?? []) as Row[]) {
    if (out.has(r.assignment_id)) continue;
    out.set(r.assignment_id, { id: r.id, assignmentId: r.assignment_id, status: r.status, score: r.score === null ? null : Number(r.score), level: r.level, unitScores: r.unit_scores, submittedAt: r.submitted_at });
  }
  return out;
}
