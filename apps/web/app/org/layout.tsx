import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { orgNavGroupsFor, ROLE_LABEL } from "@/lib/org/nav";
import { createServiceClient } from "@/lib/supabase/service";
import { isInstitutionApproved } from "@/lib/org/public-org";
import { OrgShell } from "@/components/org/OrgShell";
import { CAMPUS_NAV } from "@/lib/campus/modules";
import { isCampusStudent } from "@/lib/campus/person";
import { campusAccess } from "@/lib/campus/access";
import { OrgTheme } from "@/components/org/OrgTheme";

/** Every /org page: signed in AND an ACTIVE staff/admin/TPO membership. Pending or revoked accounts never render this. */
export default async function OrgLayout({ children }: { children: ReactNode }) {
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx) redirect((await isCampusStudent(user.email)) ? "/me" : "/login?path=organisation");
  if (ctx.kind === "student") redirect("/me");
  if (ctx.kind === "company") redirect("/company");
  const money = ctx.kind === "admin" || ctx.kind === "leader" ? (await campusAccess(ctx.institutionId, ctx.role)).money : false;
  const campusGroups = ctx.kind === "admin" || ctx.kind === "leader" ? [{ label: "Campus OS", items: CAMPUS_NAV.filter((i) => money || i.href !== "/org/campus/finance").map(({ label, href }) => ({ label, href })) }] : null;
  const approved = await isInstitutionApproved(createServiceClient(), ctx.institutionId);
  return (
    <OrgTheme workspace>
      <OrgShell approved={approved} institutionName={ctx.institutionName} roleLabel={ROLE_LABEL[ctx.role] ?? ctx.role} groups={campusGroups ?? [...(ctx.kind === "staff" ? [{ label: "Staff", items: [{ label: "Staff portal", href: "/staff" }, { label: "My students", href: "/org/campus/mine" }, { label: "My profile", href: "/org/profile" }] }] : []), ...orgNavGroupsFor(ctx.permissions, ctx.role)]} publicHref={`/college/${ctx.institutionSlug}`}>
      <OrgShell approved={approved} institutionName={ctx.institutionName} roleLabel={ROLE_LABEL[ctx.role] ?? ctx.role} groups={campusGroups ?? [...(ctx.kind === "staff" ? [{ label: "Staff", items: [{ label: "Staff portal", href: "/staff" }, { label: "My students", href: "/org/campus/mine" }, { label: "My profile", href: "/org/profile" }] }] : []), ...orgNavGroupsFor(ctx.permissions, ctx.role)]} publicHref={`/o/${ctx.institutionSlug}`}>
        {children}
      </OrgShell>
    </OrgTheme>
  );
}
