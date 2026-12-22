import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId } from "@/lib/campus/db";
import { PageHeader } from "@/components/org/ui";
import { Surface, tintStyle } from "@/components/campus/Cards";
import { NewRouteForm } from "@/components/campus/TransportForms";

export const metadata: Metadata = { title: "Add bus — Campus OS" };

export default async function NewRoutePage() {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin") notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  return (
    <ModuleFrame moduleKey="transport" activeKey="new">
<div className="flex max-w-[980px] flex-col gap-6" style={tintStyle("transport")}>
      <PageHeader title="Add a bus and route" subtitle="Record the vehicle, search for a registered driver (or enter a new one), and add insurance & fitness papers. Stops and riders are managed right on the route card." />
      <Surface tint="transport" title="Vehicle and driver"><NewRouteForm /></Surface>
    </div>
    </ModuleFrame>
  );
}
