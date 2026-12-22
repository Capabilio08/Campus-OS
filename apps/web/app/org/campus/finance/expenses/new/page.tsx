import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId, campusQuery } from "@/lib/campus/db";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { ModuleHero } from "@/components/campus/ModuleHero";
import { NewExpenseForm } from "@/components/campus/FinanceForms";
import { Landmark } from "lucide-react";

export const metadata: Metadata = { title: "New expense — Campus OS" };

export default async function NewExpensePage() {
  const { ctx } = await orgPageContext();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (!access.money || (ctx.kind !== "admin" && ctx.kind !== "leader")) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const [staff, departments, vendors] = await Promise.all([
    campusQuery<{ id: string; name: string; sub: string }>("select u.id, u.full_name name, coalesce(h.designation, h.kind) sub from hr.staff h join platform.users u on u.id=h.user_id where h.college_id=$1 and h.status='active' order by u.full_name", collegeId),
    campusQuery<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", collegeId),
    campusQuery<{ id: string; name: string }>("select id, name from fin.vendors where college_id=$1 and active order by name", collegeId),
  ]);
  return (
    <ModuleFrame moduleKey="finance" activeKey="expenses">
      <div className="flex max-w-[980px] flex-col gap-5">
        <ModuleHero tint="finance" icon={Landmark} title="New expense" intro="Record what the college needs to buy or pay for. Next you attach vendor quotations, then it goes to management for approval and to Finance for payment." />
        <div className="cos-card p-6"><NewExpenseForm staff={staff} departments={departments} vendors={vendors} /></div>
      </div>
    </ModuleFrame>
  );
}
