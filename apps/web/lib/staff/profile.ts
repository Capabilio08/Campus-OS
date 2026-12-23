import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { loadFacultyOverview } from "./overview";
import { EMPTY_PROFILE, QualificationSchema, type MentorStatus, type ProfileData, type Qualification } from "./profile-shared";

type Service = SupabaseClient<Database>;

export interface InsightView { id: string; title: string; body: string; createdAt: string }
export interface MentorApplicationView { id: string; status: MentorStatus; topics: string[]; statement: string; note: string | null; createdAt: string; decidedAt: string | null }

/** A profile that was never saved reads as an empty one; a missing table (migration not applied yet) reads the same, never an error page. */
export async function loadProfile(service: Service, membershipId: string): Promise<{ profile: ProfileData; insights: InsightView[]; application: MentorApplicationView | null }> {
  const db = untyped(service);
  const [{ data: p }, { data: ins }, { data: app }] = await Promise.all([
    db.from("staff_profiles").select("headline, about, experience_years, qualifications, research_interests, open_to, pursuing").eq("membership_id", membershipId).maybeSingle(),
    db.from("staff_insights").select("id, title, body, created_at").eq("membership_id", membershipId).is("removed_at", null).order("created_at", { ascending: false }).limit(20),
    db.from("staff_mentor_applications").select("id, status, topics, statement, decision_note, created_at, decided_at").eq("membership_id", membershipId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const row = p as { headline: string | null; about: string | null; experience_years: number | null; qualifications: unknown; research_interests: string[] | null; open_to: string[] | null; pursuing: string | null } | null;
  const quals = (Array.isArray(row?.qualifications) ? (row!.qualifications as unknown[]) : []).flatMap((q) => {
    const r = QualificationSchema.safeParse(q);
    return r.success ? [r.data as Qualification] : [];
  });
  const a = app as { id: string; status: MentorStatus; topics: string[]; statement: string; decision_note: string | null; created_at: string; decided_at: string | null } | null;
  return {
    profile: row ? { headline: row.headline ?? "", about: row.about ?? "", experienceYears: row.experience_years, qualifications: quals, researchInterests: row.research_interests ?? [], openTo: row.open_to ?? [], pursuing: row.pursuing ?? "" } : EMPTY_PROFILE,
    insights: ((ins ?? []) as { id: string; title: string; body: string; created_at: string }[]).map((i) => ({ id: i.id, title: i.title, body: i.body, createdAt: i.created_at })),
    application: a ? { id: a.id, status: a.status, topics: a.topics, statement: a.statement, note: a.decision_note, createdAt: a.created_at, decidedAt: a.decided_at } : null,
  };
}

export interface MentorInboxRow {
  applicationId: string;
  membershipId: string;
  name: string;
  role: string;
  branch: string | null;
  experienceYears: number | null;
  qualifications: Qualification[];
  subjects: string[];
  topics: string[];
  statement: string;
  createdAt: string;
}

/**
 * What a HOD (own branch) or admin decides from: each pending application with the applicant's experience, qualifications, the subjects they teach
 * and how their subject checks went, plus the mentors already approved (who can be revoked).
 */
export async function loadMentorInbox(service: Service, ctx: OrgContext): Promise<{ pending: MentorInboxRow[]; approved: MentorInboxRow[] }> {
  const { staff } = await loadFacultyOverview(service, ctx);
  const byId = new Map(staff.map((s) => [s.membershipId, s]));
  if (byId.size === 0) return { pending: [], approved: [] };
  const db = untyped(service);
  const ids = [...byId.keys()];
  const [{ data: apps }, { data: profs }] = await Promise.all([
    db.from("staff_mentor_applications").select("id, membership_id, status, topics, statement, created_at").in("membership_id", ids).in("status", ["pending", "approved"]).order("created_at", { ascending: false }),
    db.from("staff_profiles").select("membership_id, experience_years, qualifications").in("membership_id", ids),
  ]);
  const prof = new Map(((profs ?? []) as { membership_id: string; experience_years: number | null; qualifications: unknown }[]).map((p) => [p.membership_id, p]));
  const rows = ((apps ?? []) as { id: string; membership_id: string; status: string; topics: string[]; statement: string; created_at: string }[]).flatMap((a) => {
    const s = byId.get(a.membership_id);
    if (!s) return [];
    const p = prof.get(a.membership_id);
    const quals = (Array.isArray(p?.qualifications) ? (p!.qualifications as unknown[]) : []).flatMap((q) => {
      const r = QualificationSchema.safeParse(q);
      return r.success ? [r.data as Qualification] : [];
    });
    const row: MentorInboxRow = { applicationId: a.id, membershipId: a.membership_id, name: s.name, role: s.role, branch: s.branch, experienceYears: p?.experience_years ?? null, qualifications: quals, subjects: s.subjects.map((x) => x.title), topics: a.topics, statement: a.statement, createdAt: a.created_at };
    return [{ status: a.status, row }];
  });
  return { pending: rows.filter((r) => r.status === "pending").map((r) => r.row), approved: rows.filter((r) => r.status === "approved").map((r) => r.row) };
}
