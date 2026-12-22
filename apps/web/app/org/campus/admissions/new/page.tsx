import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQuery, campusQueryParams } from "@/lib/campus/db";
import { EmptyState, PageHeader } from "@/components/org/ui";
import { AdmitForm, type AdmitOptions } from "@/components/campus/AdmitForm";

export const metadata: Metadata = { title: "New admission — Campus OS" };

export default async function NewAdmissionPage({ searchParams }: { searchParams: Promise<{ enquiry?: string }> }) {
  const { enquiry } = await searchParams;
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin") notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) return <EmptyState title="Campus OS is not set up for this college" body="This college has no ERP records linked yet." />;
  const [programs, years, sections, stops, blocks] = await Promise.all([
    campusQuery<AdmitOptions["programs"][number]>("select id, name, stream from acad.programs where college_id=$1 order by name", collegeId),
    campusQuery<AdmitOptions["years"][number]>("select id, label from acad.academic_years where college_id=$1 order by starts_on desc", collegeId),
    campusQuery<AdmitOptions["sections"][number]>("select id, program_id, academic_year_id, semester, name from acad.sections where college_id=$1 order by semester, name", collegeId),
    campusQuery<AdmitOptions["stops"][number]>(
      `select r.name route, r.vehicle_no, r.driver_name, r.driver_phone, s.name stop, to_char(s.pickup_time,'HH24:MI') pickup_time
         from transport.stops s join transport.routes r on r.id=s.route_id
        where s.college_id=$1
        order by r.name, s.seq`,
      collegeId
    ),
    campusQuery<AdmitOptions["blocks"][number]>("select name, kind from hostel.blocks where college_id=$1 order by name", collegeId),
  ]);
  const lead = enquiry && /^[0-9a-f-]{36}$/i.test(enquiry)
    ? (await campusQueryParams<{ id: string; name: string; mobile: string; program_id: string | null }>("select id, name, mobile, program_id from adm.enquiries where id=$2 and college_id=$1", [collegeId, enquiry]))[0]
    : undefined;
  return (
    <ModuleFrame moduleKey="admissions" activeKey="new">
<div className="flex max-w-[980px] flex-col gap-6">
      <PageHeader title="New admission" subtitle="Add a student who has joined. The roll number can be added later, once the college issues it." />
      <AdmitForm lead={lead} options={{ programs, years, sections, stops, blocks }} />
    </div>
    </ModuleFrame>
  );
}
