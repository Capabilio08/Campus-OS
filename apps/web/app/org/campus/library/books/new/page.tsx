import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { orgPageContext } from "@/lib/org/page";
import { PageHeader } from "@/components/org/ui";
import { Surface, tintStyle } from "@/components/campus/Cards";
import { AddBookForm } from "@/components/campus/LibraryForms";

export const metadata: Metadata = { title: "Add books — Campus OS" };

export default async function NewBookPage() {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin") notFound();
  return (
    <ModuleFrame moduleKey="library" activeKey="new">
<div className="flex max-w-[980px] flex-col gap-6" style={tintStyle("library")}>
      <PageHeader title="Add books" subtitle="Record a purchase: what was bought, from whom, at what price, and where the copies are kept." />
      <Surface tint="library" title="Purchase details"><AddBookForm /></Surface>
    </div>
    </ModuleFrame>
  );
}
