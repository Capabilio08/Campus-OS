import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { untyped } from "@/lib/org/db";
import { loadMyAssignments } from "./assignments";
import { dayInIndia } from "./activity-shared";
import { ALL_TRACKS } from "./tracks";

export interface HistoryItem { at: string; what: string; detail: string; score: number | null; passed: boolean | null }

const rows = <T,>(r: { data: unknown }): T[] => (r.data ?? []) as T[];
const trackModuleTitle = new Map(ALL_TRACKS.flatMap((t) => t.modules.map((m) => [m.key, `${t.title}: ${m.title}`])));

/** One staff member's learning record: subject checks, module assessments (subject units and branch tracks) and active minutes. */
export async function loadLearningRecord(service: SupabaseClient<Database>, membershipId: string, now: Date = new Date()) {
  const db = untyped(service);
  const since = dayInIndia(new Date(now.getTime() - 30 * 86_400_000));
  const week = dayInIndia(new Date(now.getTime() - 6 * 86_400_000));
  const [assignments, diag, unit, trk, activity] = await Promise.all([
    loadMyAssignments(service, membershipId),
    db.from("staff_diagnostics").select("assignment_id, score, level, submitted_at").eq("membership_id", membershipId).eq("status", "submitted"),
    db.from("staff_module_attempts").select("unit_id, percentage, passed, attempt_no, submitted_at").eq("membership_id", membershipId).eq("status", "submitted"),
    db.from("staff_track_attempts").select("module_key, percentage, passed, attempt_no, submitted_at").eq("membership_id", membershipId).eq("status", "submitted"),
    db.from("staff_activity").select("day, minutes").eq("membership_id", membershipId).gte("day", since),
  ]);
  const unitRows = rows<{ unit_id: string; percentage: number | string; passed: boolean; attempt_no: number; submitted_at: string }>(unit);
  const units = unitRows.length ? rows<{ id: string; unit_no: number; title: string }>(await db.from("course_units").select("id, unit_no, title").in("id", unitRows.map((u) => u.unit_id))) : [];
  const unitTitle = new Map(units.map((u) => [u.id, `Unit ${u.unit_no}: ${u.title}`]));
  const subject = new Map(assignments.map((a) => [a.id, a.courseTitle]));

  const history: HistoryItem[] = [
    ...rows<{ assignment_id: string; score: number | string | null; level: string | null; submitted_at: string }>(diag).map((d) => ({ at: d.submitted_at, what: "Subject check", detail: `${subject.get(d.assignment_id) ?? "A subject"}${d.level ? `, ${d.level}` : ""}`, score: d.score === null ? null : Number(d.score), passed: null })),
    ...unitRows.map((u) => ({ at: u.submitted_at, what: "Subject module", detail: `${unitTitle.get(u.unit_id) ?? "A unit"}, attempt ${u.attempt_no}`, score: Number(u.percentage), passed: u.passed })),
    ...rows<{ module_key: string; percentage: number | string; passed: boolean; attempt_no: number; submitted_at: string }>(trk).map((t) => ({ at: t.submitted_at, what: "Branch module", detail: `${trackModuleTitle.get(t.module_key) ?? t.module_key}, attempt ${t.attempt_no}`, score: Number(t.percentage), passed: t.passed })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  const days = rows<{ day: string; minutes: number }>(activity);
  return {
    history,
    byDay: Object.fromEntries(days.map((d) => [d.day, d.minutes])) as Record<string, number>,
    minutes30: days.reduce((n, d) => n + d.minutes, 0),
    minutes7: days.filter((d) => d.day >= week).reduce((n, d) => n + d.minutes, 0),
    activeDays30: days.filter((d) => d.minutes > 0).length,
  };
}
