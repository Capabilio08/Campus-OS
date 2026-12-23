import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { nameMap } from "@/lib/org/loaders";
import { branchInScope } from "./assignments";
import { daysBetween, staffStatus, type StaffStatus } from "./status";

const STATUSES: StaffStatus[] = ["no_subjects", "just_assigned", "not_started", "needs_support", "stalled", "on_track"];

type Service = SupabaseClient<Database>;

export interface SubjectRow { assignmentId: string; title: string; score: number | null; level: string | null }
export interface StaffRow {
  membershipId: string;
  name: string;
  role: string;
  branch: string | null;
  subjects: SubjectRow[];
  checksTaken: number;
  averageScore: number | null;
  modulesFinished: number;
  modulesTotal: number;
  kitsPrepared: number;
  kitsTotal: number;
  lastActive: string | null;
  status: StaffStatus;
  /** inside the reporting period only */
  modulesInPeriod: number;
  attemptsInPeriod: number;
  checksInPeriod: number;
  /** branch-track modules passed, all time, and active learning minutes inside the period */
  trackModulesPassed: number;
  minutesInPeriod: number;
}
export interface FacultyOverview {
  staff: StaffRow[];
  /** how many people are in each status: safe to show without names */
  statusCounts: Record<StaffStatus, number>;
  totals: { staff: number; subjects: number; checksTaken: number; averageScore: number | null; modulesFinished: number; modulesTotal: number; kitsPrepared: number; attention: number };
}

const rows = <T,>(r: { data: unknown }): T[] => ((r.data ?? []) as T[]);
const latest = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

/**
 * Everyone who teaches in the college (a HOD sees their own branch only), with what they were assigned, how the subject checks went
 * and how far they are through the learning path. One pass of a few set-based queries, so a college of hundreds of staff stays one page load.
 * A missing progress table (migration not applied yet) reads as no progress rather than an error.
 */
export async function loadFacultyOverview(service: Service, ctx: OrgContext, now: Date = new Date(), period?: { from: Date; to: Date }): Promise<FacultyOverview> {
  const inPeriod = (iso: string | null) => Boolean(iso && period && new Date(iso) >= period.from && new Date(iso) < period.to);
  const db = untyped(service);
  const members = rows<{ id: string; user_id: string; role: string; branch: string | null }>(await db.from("institution_memberships").select("id, user_id, role, branch").eq("institution_id", ctx.institutionId).eq("status", "active").in("role", ["faculty", "hod"])).filter((m) => branchInScope(ctx, m.branch));
  const ids = members.map((m) => m.id);
  const emptyCounts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<StaffStatus, number>;
  if (ids.length === 0) return { staff: [], statusCounts: emptyCounts, totals: { staff: 0, subjects: 0, checksTaken: 0, averageScore: null, modulesFinished: 0, modulesTotal: 0, kitsPrepared: 0, attention: 0 } };

  const [names, assignments, diagnostics, modProg, topicProg, attempts, trackAttempts, activity] = await Promise.all([
    nameMap(service, members.map((m) => m.user_id)),
    db.from("teaching_assignments").select("id, membership_id, course_id, created_at").in("membership_id", ids).eq("status", "active"),
    db.from("staff_diagnostics").select("membership_id, assignment_id, score, level, submitted_at").in("membership_id", ids).eq("status", "submitted").order("submitted_at", { ascending: false }),
    db.from("staff_unit_module_progress").select("membership_id, unit_id, updated_at").in("membership_id", ids),
    db.from("staff_topic_progress").select("membership_id, topic_id, updated_at").in("membership_id", ids),
    db.from("staff_module_attempts").select("membership_id, submitted_at").in("membership_id", ids).eq("status", "submitted"),
    db.from("staff_track_attempts").select("membership_id, module_key, passed, submitted_at").in("membership_id", ids).eq("status", "submitted"),
    db.from("staff_activity").select("membership_id, day, minutes").in("membership_id", ids),
  ]);
  const trk = rows<{ membership_id: string; module_key: string; passed: boolean | null; submitted_at: string | null }>(trackAttempts);
  const act = rows<{ membership_id: string; day: string; minutes: number }>(activity);
  const att = rows<{ membership_id: string; submitted_at: string | null }>(attempts);
  const asg = rows<{ id: string; membership_id: string; course_id: string; created_at: string }>(assignments);
  const courseIds = [...new Set(asg.map((a) => a.course_id))];
  const [courses, units, topics] = courseIds.length
    ? await Promise.all([db.from("courses").select("id, title").in("id", courseIds), db.from("course_units").select("id, course_id").in("course_id", courseIds), db.from("unit_topics").select("id, course_id").in("course_id", courseIds)])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const title = new Map(rows<{ id: string; title: string }>(courses).map((c) => [c.id, c.title]));
  const unitCourse = new Map(rows<{ id: string; course_id: string }>(units).map((u) => [u.id, u.course_id]));
  const topicCourse = new Map(rows<{ id: string; course_id: string }>(topics).map((t) => [t.id, t.course_id]));
  const unitsPer = (cid: string) => rows<{ id: string; course_id: string }>(units).filter((u) => u.course_id === cid).length;
  const topicsPer = (cid: string) => rows<{ id: string; course_id: string }>(topics).filter((t) => t.course_id === cid).length;

  const diag = rows<{ membership_id: string; assignment_id: string; score: number | string | null; level: string | null; submitted_at: string | null }>(diagnostics);
  const mods = rows<{ membership_id: string; unit_id: string; updated_at: string }>(modProg);
  const tps = rows<{ membership_id: string; topic_id: string; updated_at: string }>(topicProg);

  const staff: StaffRow[] = members.map((m) => {
    const mine = asg.filter((a) => a.membership_id === m.id);
    const myCourses = new Set(mine.map((a) => a.course_id));
    const myTrk = trk.filter((x) => x.membership_id === m.id);
    const subjects: SubjectRow[] = mine.map((a) => {
      const d = diag.find((x) => x.assignment_id === a.id);
      return { assignmentId: a.id, title: title.get(a.course_id) ?? "Subject", score: d && d.score !== null ? Number(d.score) : null, level: d?.level ?? null };
    });
    const scored = subjects.filter((s) => s.score !== null);
    const averageScore = scored.length ? Math.round((scored.reduce((n, s) => n + (s.score ?? 0), 0) / scored.length) * 10) / 10 : null;
    const myMods = mods.filter((p) => p.membership_id === m.id && myCourses.has(unitCourse.get(p.unit_id) ?? ""));
    const myTopics = tps.filter((p) => p.membership_id === m.id && myCourses.has(topicCourse.get(p.topic_id) ?? ""));
    const modulesTotal = [...myCourses].reduce((n, c) => n + unitsPer(c), 0);
    const kitsTotal = [...myCourses].reduce((n, c) => n + topicsPer(c), 0);
    const unchecked = mine.filter((a) => !diag.some((d) => d.assignment_id === a.id));
    const lastActive = [...myTrk.map((x) => x.submitted_at), ...diag.filter((d) => d.membership_id === m.id).map((d) => d.submitted_at), ...myMods.map((p) => p.updated_at), ...myTopics.map((p) => p.updated_at)].reduce<string | null>((acc, v) => latest(acc, v), null);
    const checksTaken = subjects.filter((s) => s.score !== null).length;
    const status = staffStatus({
      subjects: subjects.length,
      checksTaken,
      averageScore,
      oldestUncheckedDays: unchecked.length ? Math.max(...unchecked.map((a) => daysBetween(a.created_at, now))) : null,
      daysSinceActive: lastActive ? daysBetween(lastActive, now) : null,
      modulesFinished: myMods.length,
      modulesTotal,
    });
    const modulesInPeriod = myMods.filter((p) => inPeriod(p.updated_at)).length;
    const trackModulesPassed = new Set(myTrk.filter((x) => x.passed).map((x) => x.module_key)).size;
    const minutesInPeriod = act.filter((x) => x.membership_id === m.id && inPeriod(`${x.day}T00:00:00Z`)).reduce((n, x) => n + x.minutes, 0);
    const attemptsInPeriod = att.filter((x) => x.membership_id === m.id && inPeriod(x.submitted_at)).length + myTrk.filter((x) => inPeriod(x.submitted_at)).length;
    const checksInPeriod = diag.filter((d) => d.membership_id === m.id && inPeriod(d.submitted_at)).length;
    return { trackModulesPassed, minutesInPeriod, modulesInPeriod, attemptsInPeriod, checksInPeriod, membershipId: m.id, name: names.get(m.user_id) ?? "Staff", role: m.role, branch: m.branch, subjects, checksTaken, averageScore, modulesFinished: myMods.length, modulesTotal, kitsPrepared: myTopics.length, kitsTotal, lastActive, status };
  });

  const scoredStaff = staff.filter((s) => s.averageScore !== null);
  return {
    staff: staff.sort((a, b) => a.name.localeCompare(b.name)),
    statusCounts: STATUSES.reduce((acc, s) => ({ ...acc, [s]: staff.filter((x) => x.status === s).length }), emptyCounts),
    totals: {
      staff: staff.length,
      subjects: staff.reduce((n, s) => n + s.subjects.length, 0),
      checksTaken: staff.reduce((n, s) => n + s.checksTaken, 0),
      averageScore: scoredStaff.length ? Math.round((scoredStaff.reduce((n, s) => n + (s.averageScore ?? 0), 0) / scoredStaff.length) * 10) / 10 : null,
      modulesFinished: staff.reduce((n, s) => n + s.modulesFinished, 0),
      modulesTotal: staff.reduce((n, s) => n + s.modulesTotal, 0),
      kitsPrepared: staff.reduce((n, s) => n + s.kitsPrepared, 0),
      attention: staff.filter((s) => ["not_started", "needs_support", "stalled"].includes(s.status)).length,
    },
  };
}
