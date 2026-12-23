import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";

export interface Confirmation { confirmedAt: string | null; clarificationNote: string | null; clarificationAt: string | null }

/**
 * Confirmation state for some assignments. `available` is false when the database has no confirmation columns yet (migration not applied):
 * the portal then behaves as before instead of blocking everyone.
 */
export async function loadConfirmations(service: Service, assignmentIds: string[]): Promise<{ available: boolean; byId: Map<string, Confirmation> }> {
  if (assignmentIds.length === 0) return { available: true, byId: new Map() };
  const { data, error } = await untyped(service).from("teaching_assignments").select("id, confirmed_at, clarification_note, clarification_at").in("id", assignmentIds);
  if (error) return { available: false, byId: new Map() };
  return { available: true, byId: new Map(((data ?? []) as { id: string; confirmed_at: string | null; clarification_note: string | null; clarification_at: string | null }[]).map((r) => [r.id, { confirmedAt: r.confirmed_at, clarificationNote: r.clarification_note, clarificationAt: r.clarification_at }])) };
}

type Service = SupabaseClient<Database>;
