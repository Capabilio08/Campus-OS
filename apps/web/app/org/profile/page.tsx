import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { untyped } from "@/lib/org/db";
import { nameMap } from "@/lib/org/loaders";
import { ROLE_LABEL } from "@/lib/org/nav";
import { loadMyAssignments } from "@/lib/staff/assignments";
import { loadLatestDiagnostics } from "@/lib/staff/results";
import { loadProfile } from "@/lib/staff/profile";
import { ProfileView } from "@/components/staff/ProfileView";
import "@/components/staff/staff.css";

export const metadata: Metadata = { title: "My profile — Campus OS" };

/** A faculty member's own profile, inside the college workspace. Everything on it is real. */
export default async function OrgProfilePage() {
  const { ctx, service } = await orgPageContext();
  if (ctx.kind !== "staff") notFound();
  const [names, { profile, insights, application }, assignments, latest, modules] = await Promise.all([
    nameMap(service, [ctx.userId]),
    loadProfile(service, ctx.membershipId),
    loadMyAssignments(service, ctx.membershipId),
    loadLatestDiagnostics(service, ctx.membershipId),
    untyped(service).from("staff_unit_module_progress").select("unit_id", { count: "exact", head: true }).eq("membership_id", ctx.membershipId),
  ]);
  const teaching = assignments.map((a) => {
    const d = latest.get(a.id);
    const done = d?.status === "submitted";
    return { id: a.id, title: a.courseTitle, studyYear: a.studyYear, section: a.section, academicYear: a.academicYear, level: done ? d.level : null, score: done ? d.score : null };
  });

  return (
    <div className="staff-ui staff-embed">
      <h1 className="st-serif text-[34px] font-semibold leading-tight">My profile</h1>
      <p className="mb-6 mt-1 max-w-[62ch] text-[14.5px] text-[var(--m-muted)]">How you appear to colleagues in your college. Update it any time.</p>
      <ProfileView
        name={names.get(ctx.userId) ?? "Faculty"}
        roleLabel={ROLE_LABEL[ctx.role] ?? ctx.role}
        college={ctx.institutionName}
        branch={ctx.branch}
        data={profile}
        insights={insights}
        application={application}
        teaching={teaching}
        stats={{ subjects: assignments.length, checks: teaching.filter((t) => t.level).length, modules: modules.count ?? 0 }}
        canApplyToMentor={ctx.role !== "hod"}
      />
    </div>
  );
}
