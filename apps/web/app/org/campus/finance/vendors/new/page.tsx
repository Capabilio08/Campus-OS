import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { ModuleHero } from "@/components/campus/ModuleHero";
import { VendorForm } from "@/components/campus/FinanceForms";
import { Landmark } from "lucide-react";

export const metadata: Metadata = { title: "Add vendor — Campus OS" };

export default async function NewVendorPage() {
  const { ctx } = await orgPageContext();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (!access.money || (ctx.kind !== "admin" && ctx.kind !== "leader")) notFound();
  return (
    <ModuleFrame moduleKey="finance" activeKey="vendors">
      <div className="flex max-w-[980px] flex-col gap-5">
        <ModuleHero tint="finance" icon={Landmark} title="Add a vendor" intro="Suppliers and service providers the college buys from. Quotations and payments are tracked against them." />
        <div className="cos-card p-6"><VendorForm /></div>
      </div>
    </ModuleFrame>
  );
}
