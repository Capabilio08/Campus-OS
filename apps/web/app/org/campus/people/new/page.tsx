import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQuery } from "@/lib/campus/db";
import { PageHeader } from "@/components/org/ui";
import { Surface, tintStyle } from "@/components/campus/Cards";
import { AddStaffForm } from "@/components/campus/PeopleForms";

export const metadata: Metadata = { title: "Add a person — Campus OS" };

export default async function NewPersonPage() {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin") notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const [departments, roles] = await Promise.all([
    campusQuery<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", collegeId),
    campusQuery<{ code: string; name: string }>("select code, name from platform.roles where college_id=$1 order by name", collegeId),
  ]);
  return (
    <ModuleFrame moduleKey="people" activeKey="new">
<div className="flex max-w-[980px] flex-col gap-6" style={tintStyle("people")}>
      <PageHeader title="Add a staff member" subtitle="Teaching and non-teaching staff. To add a student, use Admissions." />
      <Surface tint="people" title="Details"><AddStaffForm departments={departments} roles={roles} /></Surface>
      <p className="font-lp-body text-[13px] text-app-muted">Adding a student? <Link href="/org/campus/admissions/new" className="font-bold underline">Open the admission form</Link>.</p>
    </div>
    </ModuleFrame>
  );
}
