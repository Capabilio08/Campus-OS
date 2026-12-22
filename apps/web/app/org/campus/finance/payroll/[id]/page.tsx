import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "@/components/campus/Cards";
import { DataTable, type TableRow } from "@/components/campus/DataTable";
import { RunActions } from "@/components/campus/FinanceForms";

export const metadata: Metadata = { title: "Payroll — Campus OS" };
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TONE: Record<string, "ok" | "warn" | "neutral" | "info"> = { paid: "ok", approved: "info", in_review: "warn", draft: "neutral" };

export default async function PayrollRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (!access.money || (ctx.kind !== "admin" && ctx.kind !== "leader")) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const P = [collegeId, id];
  const [run] = await campusQueryParams<{ month: string; status: string; paid_on: Date | null; payment_method: string | null; payment_ref: string | null; created_by: string; approved_by: string | null; paid_by: string | null }>(
    `select r.month, r.status, r.paid_on, r.payment_method, r.payment_ref, c.full_name created_by, (select full_name from platform.users where id=r.approved_by) approved_by, (select full_name from platform.users where id=r.paid_by) paid_by from fin.payroll_runs r join platform.users c on c.id=r.created_by where r.college_id=$1 and r.id=$2`, P);
  if (!run) notFound();
  const days = new Date(Date.UTC(Number(run.month.slice(0, 4)), Number(run.month.slice(5, 7)), 0)).getUTCDate();
  const slips = await campusQueryParams<Record<string, unknown>>(
    `select h.id stid, u.full_name, h.employee_no, h.designation, d.name department, (p.basic+p.hra+p.other_allowance+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='earning')) gross, p.lop_days,
            round(((p.basic+p.hra+p.other_allowance+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='earning'))/${days}) * p.lop_days, 2) lop_amount, (p.pf+p.esi+p.professional_tax+p.tds+p.other_deduction+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='deduction')) deductions,
            round((p.basic+p.hra+p.other_allowance+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='earning')) - ((p.basic+p.hra+p.other_allowance+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='earning'))/${days}) * p.lop_days - (p.pf+p.esi+p.professional_tax+p.tds+p.other_deduction+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='deduction')), 2) net
       from fin.payslips p join hr.staff h on h.id=p.staff_id join platform.users u on u.id=h.user_id left join acad.departments d on d.id=h.department_id where p.run_id=$1 and p.college_id=$2 order by d.name nulls last, u.full_name`, [id, collegeId]);
  const sum = (k: string) => slips.reduce((n, s) => n + Number(s[k] ?? 0), 0);
  const events = await campusQueryParams<{ action: string; note: string | null; actor: string; at: Date }>("select ev.action, ev.note, u.full_name actor, ev.at from fin.payroll_events ev join platform.users u on u.id=ev.actor where ev.run_id=$1 order by ev.at desc", [id]);
  const title = `${MONTHS[Number(run.month.slice(5, 7)) - 1]} ${run.month.slice(0, 4)}`;
  const rows: TableRow[] = slips.map((s) => ({ ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, (v as TableRow[string]) ?? null])), amount_due: null }));

  return (
    <ModuleFrame moduleKey="finance" activeKey="payroll">
      <div className="flex flex-col gap-5" style={tintStyle("finance")}>
        <header className="cos-hero p-6 sm:p-8">
          <Link href="/org/campus/finance?v=payroll" className="relative font-lp-body text-[12.5px] font-bold text-[var(--m-muted)] hover:text-[var(--m-ink)]">← All salary runs</Link>
          <div className="relative mt-3 flex flex-wrap items-end justify-between gap-5">
            <div><h1 className="font-lp-display text-[32px] font-bold leading-tight text-[var(--m-ink)] sm:text-[40px]">Salaries for {title}</h1>
              <p className="mt-1 font-lp-body text-[14px] text-[var(--m-muted)]">Prepared by {run.created_by}{run.approved_by ? `, approved by ${run.approved_by}` : ""}{run.paid_by ? `, paid by ${run.paid_by}` : ""}. <Pill tone={TONE[run.status] ?? "neutral"}>{run.status.replace("_", " ")}</Pill></p></div>
            <div className="flex flex-wrap gap-3">{[["Staff", String(slips.length)], ["Gross", inr(sum("gross"))], ["Deductions", inr(sum("deductions") + sum("lop_amount"))], ["Net pay", inr(sum("net"))]].map(([l, v]) => <div key={l} className="min-w-[110px] rounded-2xl bg-[#fff] px-4 py-3"><p className="cos-num text-[24px] text-[var(--m-ink)]">{v}</p><p className="font-lp-body text-[12px] font-bold text-[var(--m-muted)]">{l}</p></div>)}</div>
          </div>
        </header>
        <section className="cos-card flex flex-wrap items-center gap-3 p-5"><h2 className="mr-auto font-lp-display text-[17px] font-bold text-[var(--m-ink)]">Salary papers</h2>
          <Link href={`/org/campus/finance/payroll/${id}/statement`} className="o-btn">Salary statement</Link><Link href={`/org/campus/finance/payroll/${id}/payslips`} className="o-btn o-btn-ghost">Payslips</Link><a href={`/api/campus/finance/payroll?run=${id}`} className="o-btn o-btn-ghost">Bank transfer sheet (CSV)</a></section>
        {run.status !== "paid" && true && (
          <section className="cos-card p-5"><h2 className="mb-1 font-lp-display text-[18px] font-bold text-[var(--m-ink)]">{run.status === "draft" ? "Check the payslips, then send for approval" : run.status === "in_review" ? "Waiting for approval" : "Approved, waiting for Finance"}</h2>
            <p className="mb-4 font-lp-body text-[13px] text-[var(--m-muted)]">Loss of pay comes from staff attendance in the month. When salaries are released they are booked into Expenses by department.</p><RunActions runId={id} status={run.status} /></section>
        )}
        {run.status === "paid" && <p className="cos-card px-5 py-3 font-lp-body text-[13.5px] text-[var(--m-ink)]">Paid {run.paid_on?.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} by {run.payment_method?.replace("_", " ")}{run.payment_ref ? `, reference ${run.payment_ref}` : ""}. Booked into Expenses as salaries.</p>}
        <DataTable noun="payslips" rows={rows} columns={[{ key: "full_name", label: "Name" }, { key: "designation", label: "Designation" }, { key: "department", label: "Department" }, { key: "gross", label: "Gross" }, { key: "lop_days", label: "Loss-of-pay days" }, { key: "deductions", label: "Deductions" }, { key: "net", label: "Net pay" }]} />
        <section className="cos-card p-5"><h2 className="mb-3 font-lp-display text-[18px] font-bold text-[var(--m-ink)]">What happened</h2>
          <ol className="flex flex-col border-l-2 border-[var(--m-rule)] pl-5">{events.map((ev, i) => <li key={i} className="relative pb-3"><span aria-hidden className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full bg-[var(--t-fg)]" /><p className="font-lp-body text-[14px] font-bold text-[var(--m-ink)]">{ev.action.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())} <span className="font-normal text-[var(--m-muted)]">by {ev.actor}</span></p>{ev.note && <p className="font-lp-body text-[13px] text-[var(--m-muted)]">{ev.note}</p>}</li>)}</ol></section>
      </div>
    </ModuleFrame>
  );
}
