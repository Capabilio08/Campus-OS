import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UploadCloud } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { DATASETS } from "@/lib/campus/import";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { ModuleHero } from "@/components/campus/ModuleHero";
import { ImportForm } from "@/components/campus/ImportForm";

export const metadata: Metadata = { title: "Import data — Campus OS" };

export default async function ImportPage() {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin") notFound();
  const { money } = await campusAccess(ctx.institutionId, ctx.role);
  const sets = DATASETS.filter((d) => !d.money || money).map((d) => ({ kind: d.kind, label: d.label, columns: d.columns }));
  return (
    <ModuleFrame moduleKey="people" activeKey="import">
      <div className="flex max-w-[1100px] flex-col gap-5">
        <ModuleHero tint="people" icon={UploadCloud} title="Import data" intro="Bring in records from ECAP, MasterSoft or a spreadsheet. Every row is checked against your programmes, years and existing records before anything is saved." />
        <ImportForm datasets={sets} />
      </div>
    </ModuleFrame>
  );
}
