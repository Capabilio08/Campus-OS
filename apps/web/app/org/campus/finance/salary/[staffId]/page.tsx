import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { tintStyle } from "@/components/campus/Cards";
import { StructureForm } from "@/components/campus/FinanceForms";

export const metadata: Metadata = { title: "Salary — Campus OS" };

export default async function SalaryPage({ params }: { params: Promise<{ staffId: string }> }) {
  const { ctx } = await orgPageContext();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (!access.money || (ctx.kind !== "admin" && ctx.kind !== "leader")) notFound();
  const { staffId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(staffId)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const [s] = await campusQueryParams<{ full_name: string; designation: string | null; employee_no: string; basic: string | null; hra: string | null; other_allowance: string | null; pf: string | null; esi: string | null; professional_tax: string | null; tds: string | null; other_deduction: string | null }>(
    `select u.full_name, h.designation, h.employee_no, x.basic::text, x.hra::text, x.other_allowance::text, x.pf::text, x.esi::text, x.professional_tax::text, x.tds::text, x.other_deduction::text
       from hr.staff h join platform.users u on u.id=h.user_id left join fin.salary_structures x on x.staff_id=h.id where h.college_id=$1 and h.id=$2`, [collegeId, staffId]);
  if (!s) notFound();
  const extras = await campusQueryParams<{ name: string; kind: "earning" | "deduction"; amount: number }>("select name, kind, amount::float8 amount from fin.salary_extras where college_id=$1 and staff_id=$2 order by position", [collegeId, staffId]);
  const n = (v: string | null) => Number(v ?? 0);
  return (
    <ModuleFrame moduleKey="finance" activeKey="salaries">
      <div className="flex max-w-[980px] flex-col gap-5" style={tintStyle("finance")}>
        <header className="cos-hero p-6 sm:p-8"><Link href="/org/campus/finance?v=salaries" className="relative font-lp-body text-[12.5px] font-bold text-[var(--m-muted)] hover:text-[var(--m-ink)]">← Salaries</Link>
          <h1 className="relative mt-2 font-lp-display text-[32px] font-bold leading-tight text-[var(--m-ink)]">{s.full_name}</h1>
          <p className="relative font-lp-body text-[14px] text-[var(--m-muted)]">{s.designation}, {s.employee_no}. Monthly pay structure used for every payroll run.</p></header>
        <div className="cos-card p-6"><StructureForm staffId={staffId} extras={extras} d={{ basic: n(s.basic), hra: n(s.hra), otherAllowance: n(s.other_allowance), pf: n(s.pf), esi: n(s.esi), professionalTax: n(s.professional_tax), tds: n(s.tds), otherDeduction: n(s.other_deduction) }} /></div>
      </div>
    </ModuleFrame>
  );
}
