import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { canAssign, loadAssignableCourses, loadInstitutionAssignments, loadStaffOptions } from "@/lib/staff/assignments";
import { AssignForm } from "@/components/staff/AssignForm";
import { EndAssignment } from "@/components/staff/EndAssignment";
import { EmptyState, PageHeader, Panel } from "@/components/org/ui";

export const metadata: Metadata = { title: "Assign subjects — Capabilio Staff" };

/** Academic year string for a date: June onwards starts a new one (2026-27). */
function academicYearNow(d = new Date()): string {
  const start = d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export default async function AssignSubjectsPage() {
  const { ctx, service } = await orgPageContext();
  if (!canAssign(ctx)) notFound();
  const [courses, staff, assignments] = await Promise.all([loadAssignableCourses(service, ctx), loadStaffOptions(service, ctx), loadInstitutionAssignments(service, ctx)]);

  return (
    <>
      <PageHeader title="Assign subjects" subtitle="Tick every subject a staff member teaches, usually two or three, for a year of study and section. They are asked to take the subject check for each straight away." />
      {courses.length === 0 ? (
        <EmptyState title="No published curriculum yet" body="Subjects appear here once the college uploads and publishes a curriculum under Curriculum in the college workspace." />
      ) : (
        <Panel title="Assign subjects">
          <AssignForm
            staff={staff.map((m) => ({ membershipId: m.membershipId, name: m.name, branch: m.branch }))}
            courses={courses}
            defaultAcademicYear={academicYearNow()}
          />
        </Panel>
      )}

      <h2 className="o-serif mb-3 mt-8 text-[22px] text-app-charcoal">Current assignments</h2>
      {assignments.length === 0 ? (
        <EmptyState title="Nothing assigned yet" body="Assignments you make will be listed here." />
      ) : (
        <ul className="space-y-2">
          {assignments.map((a) => (
            <li key={a.id} className="o-card flex items-center justify-between gap-4 p-4">
              <div>
                <p className="font-lp-body text-[14px] font-bold text-app-charcoal">{a.courseTitle}</p>
                <p className="font-lp-body text-[12.5px] text-app-muted">
                  {a.staffName} · Year {a.studyYear}
                  {a.section ? ` · Section ${a.section}` : ""} · {a.academicYear}
                </p>
              </div>
              <EndAssignment assignmentId={a.id} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
