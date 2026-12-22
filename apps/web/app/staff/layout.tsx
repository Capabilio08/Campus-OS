import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { ROLE_LABEL } from "@/lib/org/nav";
import { canAssign } from "@/lib/staff/assignments";
import { workspaceHref } from "@/lib/org/roles";
import { nameMap } from "@/lib/org/loaders";
import { createServiceClient } from "@/lib/supabase/service";
import { OrgTheme } from "@/components/org/OrgTheme";
import { StaffShell } from "@/components/staff/StaffShell";

/** Every /staff page: signed in AND an ACTIVE faculty/HOD membership (admin roles may look in; students and companies are sent home). */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx) redirect("/login?path=organisation");
  if (ctx.kind === "student") redirect("/dashboard");
  if (ctx.kind === "company") redirect("/company");
  if (ctx.kind === "tpo") redirect("/org");
  // leadership has no subjects of their own: their view of the staff is the Faculty page in the college workspace
  if (ctx.kind === "leader") redirect("/org/faculty");
  const links = [
    { href: "/staff", label: "My subjects" },
    ...(canAssign(ctx) ? [{ href: "/staff/assign", label: "Assign subjects" }, { href: "/staff/mentoring", label: "Mentoring" }] : []),
    { href: "/org/campus/mine", label: "My students" },
    { href: "/staff/learning", label: "Learning" },
    { href: workspaceHref(ctx.role), label: "College workspace" },
  ];
  const names = await nameMap(createServiceClient(), [ctx.userId]);
  return (
    <OrgTheme workspace>
      <StaffShell institution={ctx.institutionName} role={ROLE_LABEL[ctx.role] ?? ctx.role} personName={names.get(ctx.userId)} links={links}>
        {children}
      </StaffShell>
    </OrgTheme>
  );
}
