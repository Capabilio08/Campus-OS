import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { HodDashboard } from "@/components/org/HodDashboard";
import { CollegeDashboard } from "@/components/org/CollegeDashboard";

export const metadata: Metadata = { title: "Dashboard — Campus OS" };

export default async function OrgDashboardPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { ctx, service } = await orgPageContext();
  // principals open Campus OS; the career dashboard stays one link away
  if (ctx.kind === "admin" && (await searchParams).view !== "career") redirect("/org/campus");
  // plain faculty have no use for the college dashboard: their subjects, students and projects each have their own page
  if (ctx.role === "faculty") redirect("/staff");
  const { data: me } = await service.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
  const name = me?.full_name ?? null;
  return ctx.role === "hod" ? <HodDashboard ctx={ctx} service={service} name={name} /> : <CollegeDashboard ctx={ctx} service={service} name={name} />;
}
