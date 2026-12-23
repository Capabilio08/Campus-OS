import { campusQueryParams } from "@/lib/campus/db";
import { netPay } from "./pay";

export interface Slip { employeeNo: string; name: string; designation: string | null; department: string | null; basic: number; hra: number; otherAllowance: number; pf: number; esi: number; professionalTax: number; tds: number; otherDeduction: number; lopDays: number; extras: { name: string; kind: "earning" | "deduction"; amount: number }[]; gross: number; deductions: number; lopAmount: number; net: number }
export interface PayrollDoc { college: string; address: string | null; month: string; label: string; status: string; days: number; slips: Slip[] }
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const r2 = (n: number) => Math.round(n * 100) / 100;

/** One payroll run, with every payslip worked out the way the run itself is: gross, loss of pay, deductions, net. */
export async function loadPayroll(collegeId: string, runId: string): Promise<PayrollDoc | null> {
  const [run] = await campusQueryParams<{ month: string; status: string; college: string; address: string | null }>(
    "select r.month, r.status, (select name from platform.colleges where id=r.college_id) college, (select value from accred.entries e where e.college_id=r.college_id and e.framework='profile' and e.key='address') address from fin.payroll_runs r where r.id=$1 and r.college_id=$2", [runId, collegeId]);
  if (!run) return null;
  const days = new Date(Date.UTC(Number(run.month.slice(0, 4)), Number(run.month.slice(5, 7)), 0)).getUTCDate();
  const rows = await campusQueryParams<{ employee_no: string; name: string; designation: string | null; department: string | null; basic: number; hra: number; other_allowance: number; pf: number; esi: number; professional_tax: number; tds: number; other_deduction: number; lop_days: number; extras: Slip["extras"] }>(
    `select h.employee_no, u.full_name name, h.designation, d.name department, p.basic::float8 basic, p.hra::float8 hra, p.other_allowance::float8 other_allowance, p.pf::float8 pf, p.esi::float8 esi, p.professional_tax::float8 professional_tax, p.tds::float8 tds, p.other_deduction::float8 other_deduction, p.lop_days::float8 lop_days,
            coalesce((select json_agg(json_build_object('name', x.name, 'kind', x.kind, 'amount', x.amount::float8) order by x.kind desc, x.position) from fin.payslip_extras x where x.payslip_id=p.id), '[]'::json) extras
       from fin.payslips p join hr.staff h on h.id=p.staff_id join platform.users u on u.id=h.user_id left join acad.departments d on d.id=h.department_id where p.run_id=$1 and p.college_id=$2 order by d.name nulls last, u.full_name`, [runId, collegeId]);
  const slips = rows.map<Slip>((r) => {
    const earn = r.extras.filter((e) => e.kind === "earning").reduce((a, e) => a + e.amount, 0), ded = r.extras.filter((e) => e.kind === "deduction").reduce((a, e) => a + e.amount, 0);
    const gross = r2(r.basic + r.hra + r.other_allowance + earn), deductions = r2(r.pf + r.esi + r.professional_tax + r.tds + r.other_deduction + ded);
    return { employeeNo: r.employee_no, name: r.name, designation: r.designation, department: r.department, basic: r.basic, hra: r.hra, otherAllowance: r.other_allowance, pf: r.pf, esi: r.esi, professionalTax: r.professional_tax, tds: r.tds, otherDeduction: r.other_deduction, lopDays: r.lop_days, extras: r.extras, gross, deductions, lopAmount: r2((gross / days) * r.lop_days), net: netPay(gross, r.lop_days, days, deductions) };
  });
  return { college: run.college ?? "The institution", address: run.address, month: run.month, label: `${MONTHS[Number(run.month.slice(5, 7)) - 1]} ${run.month.slice(0, 4)}`, status: run.status, days, slips };
}
