import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { nameMap } from "@/lib/org/loaders";
import { branchMatches, sameBranch } from "@/lib/org/branch-scope";
import { loadCourseMeta } from "./course-meta";
import { displayUnitTitle } from "./unit-title";

type Service = SupabaseClient<Database>;

export const AssignSchema = z
  .object({
    membershipId: z.string().uuid(),
    // a staff member usually teaches two or three subjects of the stream: the HOD ticks them all at once
    courseIds: z.array(z.string().uuid()).min(1, "Pick at least one subject.").max(12).transform((ids) => [...new Set(ids)]),
    academicYear: z.string().regex(/^[0-9]{4}-[0-9]{2}$/, "Use the academic year like 2026-27."),
    studyYear: z.number().int().min(1).max(6),
    section: z.string().trim().max(10).default(""),
  })
  .strict();
export type AssignInput = z.infer<typeof AssignSchema>;

/** Who may hand out subjects: a HOD (for their own branch) or an admin role. Pure. */
export const canAssign = (ctx: Pick<OrgContext, "role" | "kind">): boolean => ctx.role === "hod" || ctx.kind === "admin";

/** A HOD only touches their own branch; admins and branch-less HODs see every branch. Pure. */
export function branchInScope(ctx: Pick<OrgContext, "role" | "kind" | "branch">, branch: string | null): boolean {
  if (ctx.kind === "admin" || !ctx.branch) return true;
  return sameBranch(ctx.branch, branch) || branchMatches(ctx.branch, branch) || branchMatches(branch ?? "", ctx.branch);
}

export interface AssignableCourse { id: string; title: string; code: string | null; year: number; semester: number | null; branch: string }
export interface StaffOption { membershipId: string; name: string; role: string; branch: string | null }
export interface AssignmentView {
  id: string;
  membershipId: string;
  staffName: string;
  courseId: string;
  courseTitle: string;
  courseCode: string | null;
  academicYear: string;
  studyYear: number;
  section: string;
  status: string;
}

/** Courses of the college's PUBLISHED curricula that this person may assign. */
export async function loadAssignableCourses(service: Service, ctx: OrgContext): Promise<AssignableCourse[]> {
  const db = untyped(service);
  const { data: imports } = await db.from("curriculum_imports").select("id, branch").eq("institution_id", ctx.institutionId).eq("status", "PUBLISHED").is("deleted_at", null);
  const mine = ((imports ?? []) as { id: string; branch: string }[]).filter((i) => branchInScope(ctx, i.branch));
  if (mine.length === 0) return [];
  const branchOf = new Map(mine.map((i) => [i.id, i.branch]));
  const { data: courses } = await db.from("courses").select("id, import_id, title, course_code, year, semester").in("import_id", mine.map((i) => i.id)).order("year").order("sort_order");
  return ((courses ?? []) as { id: string; import_id: string; title: string; course_code: string | null; year: number; semester: number | null }[]).map((c) => ({
    id: c.id,
    title: c.title,
    code: c.course_code,
    year: c.year,
    semester: c.semester,
    branch: branchOf.get(c.import_id) ?? "",
  }));
}

export async function loadStaffOptions(service: Service, ctx: OrgContext): Promise<StaffOption[]> {
  const { data } = await untyped(service).from("institution_memberships").select("id, user_id, role, branch").eq("institution_id", ctx.institutionId).eq("status", "active").in("role", ["faculty", "hod"]);
  const rows = ((data ?? []) as { id: string; user_id: string; role: string; branch: string | null }[]).filter((r) => branchInScope(ctx, r.branch));
  const names = await nameMap(service, rows.map((r) => r.user_id));
  return rows.map((r) => ({ membershipId: r.id, name: names.get(r.user_id) ?? "Staff", role: r.role, branch: r.branch })).sort((a, b) => a.name.localeCompare(b.name));
}

async function toViews(service: Service, rows: { id: string; membership_id: string; course_id: string; academic_year: string; study_year: number; section: string; status: string }[]): Promise<AssignmentView[]> {
  const db = untyped(service);
  const [{ data: courses }, { data: members }] = await Promise.all([
    db.from("courses").select("id, title, course_code").in("id", [...new Set(rows.map((r) => r.course_id))]),
    db.from("institution_memberships").select("id, user_id").in("id", [...new Set(rows.map((r) => r.membership_id))]),
  ]);
  const course = new Map(((courses ?? []) as { id: string; title: string; course_code: string | null }[]).map((c) => [c.id, c]));
  const member = new Map(((members ?? []) as { id: string; user_id: string }[]).map((m) => [m.id, m.user_id]));
  const names = await nameMap(service, [...member.values()]);
  return rows.map((r) => ({
    id: r.id,
    membershipId: r.membership_id,
    staffName: names.get(member.get(r.membership_id) ?? "") ?? "Staff",
    courseId: r.course_id,
    courseTitle: course.get(r.course_id)?.title ?? "Subject",
    courseCode: course.get(r.course_id)?.course_code ?? null,
    academicYear: r.academic_year,
    studyYear: r.study_year,
    section: r.section,
    status: r.status,
  }));
}

const COLS = "id, membership_id, course_id, academic_year, study_year, section, status";
type Row = Parameters<typeof toViews>[1];

export async function loadMyAssignments(service: Service, membershipId: string): Promise<AssignmentView[]> {
  const { data } = await untyped(service).from("teaching_assignments").select(COLS).eq("membership_id", membershipId).eq("status", "active").order("created_at", { ascending: false });
  return toViews(service, (data ?? []) as Row);
}

/** Active assignments across the college, narrowed to the viewer's branch for a HOD (through the staff member's branch). */
export async function loadInstitutionAssignments(service: Service, ctx: OrgContext): Promise<AssignmentView[]> {
  const { data } = await untyped(service).from("teaching_assignments").select(COLS).eq("institution_id", ctx.institutionId).eq("status", "active").order("created_at", { ascending: false }).limit(300);
  const rows = (data ?? []) as Row;
  if (ctx.kind === "admin" || !ctx.branch) return toViews(service, rows);
  const { data: members } = await untyped(service).from("institution_memberships").select("id, branch").in("id", [...new Set(rows.map((r) => r.membership_id))]);
  const inScope = new Set(((members ?? []) as { id: string; branch: string | null }[]).filter((m) => branchInScope(ctx, m.branch)).map((m) => m.id));
  return toViews(service, rows.filter((r) => inScope.has(r.membership_id)));
}

export async function loadAssignment(service: Service, id: string) {
  const { data } = await untyped(service).from("teaching_assignments").select("id, institution_id, membership_id, course_id, status").eq("id", id).maybeSingle();
  return (data as { id: string; institution_id: string; membership_id: string; course_id: string; status: string } | null) ?? null;
}

export interface CourseUnit { id: string; unitNo: number; title: string; topics: string[] }
export interface CourseContent { id: string; title: string; code: string | null; credits: number | null; objectives: string[]; units: CourseUnit[]; /** a lab subject has experiments instead of units */ experiments: { id: string; text: string }[]; kind: string; branch: string | null; program: string | null }

/** The subject with its units and topics, straight from the college's uploaded curriculum. */
export async function loadCourseContent(service: Service, courseId: string): Promise<CourseContent | null> {
  const db = untyped(service);
  const [{ data: course }, { data: units }, { data: topics }, meta, { data: exps }] = await Promise.all([
    db.from("courses").select("id, title, course_code, credits, objectives").eq("id", courseId).maybeSingle(),
    db.from("course_units").select("id, unit_no, title").eq("course_id", courseId).order("unit_no"),
    db.from("unit_topics").select("unit_id, text, sort_order").eq("course_id", courseId).order("sort_order"),
    loadCourseMeta(service, courseId),
    db.from("lab_experiments").select("id, text, sort_order").eq("course_id", courseId).order("sort_order"),
  ]);
  const c = course as { id: string; title: string; course_code: string | null; credits: number | null; objectives: string[] | null } | null;
  if (!c) return null;
  const byUnit = new Map<string, string[]>();
  for (const t of (topics ?? []) as { unit_id: string; text: string }[]) byUnit.set(t.unit_id, [...(byUnit.get(t.unit_id) ?? []), t.text]);
  return {
    id: c.id,
    title: c.title,
    code: c.course_code,
    credits: c.credits,
    objectives: c.objectives ?? [],
    units: ((units ?? []) as { id: string; unit_no: number; title: string }[]).map((u) => ({ id: u.id, unitNo: u.unit_no, title: displayUnitTitle(u.title, byUnit.get(u.id) ?? []), topics: byUnit.get(u.id) ?? [] })),
    experiments: ((exps ?? []) as { id: string; text: string }[]).map((e) => ({ id: e.id, text: e.text })),
    kind: meta?.kind ?? "course",
    branch: meta?.branch ?? null,
    program: meta?.program ?? null,
  };
}
