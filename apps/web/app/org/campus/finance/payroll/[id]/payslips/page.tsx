import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId } from "@/lib/campus/db";
import { loadPayroll, type Slip } from "@/lib/campus/finance/payroll-doc";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { ReportPrint } from "@/components/campus/ReportPrint";
import "@/components/campus/finance-books.css";

export const metadata: Metadata = { title: "Payslips — Campus OS" };
const inr = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lines = (s: Slip, kind: "earning" | "deduction"): [string, number][] => [
  ...(kind === "earning" ? ([["Basic pay", s.basic], ["House rent allowance", s.hra], ["Other allowances", s.otherAllowance]] as [string, number][]) : ([["Provident fund", s.pf], ["ESI", s.esi], ["Professional tax", s.professionalTax], ["TDS", s.tds], ["Other deductions", s.otherDeduction]] as [string, number][])),
  ...s.extras.filter((e) => e.kind === kind).map((e) => [e.name, e.amount] as [string, number]),
].filter(([, v]) => v > 0) as [string, number][];

/** A payslip for every member of staff, one to a page, in the college's own pay fields. */
export default async function Payslips({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (!access.money || (ctx.kind !== "admin" && ctx.kind !== "leader")) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  const doc = collegeId ? await loadPayroll(collegeId, id) : null;
  if (!doc) notFound();
  return (
    <ModuleFrame moduleKey="finance" activeKey="payroll">
      <div className="flex flex-col gap-4">
        <div className="fb-prbar"><Link href={`/org/campus/finance/payroll/${id}`} className="at-back">← The payroll</Link><Link href={`/org/campus/finance/payroll/${id}/statement`} className="o-btn o-btn-ghost">Salary statement</Link></div>
        <ReportPrint report="Payslips" asOn={`${doc.month}-01`}>
          <div className="fb-report slips">{doc.slips.map((s) => { const e = lines(s, "earning"), d = lines(s, "deduction"), rows = Math.max(e.length, d.length); return (
            <section key={s.employeeNo} className="fb-slip"><header className="fb-lh"><h1>{doc.college}</h1>{doc.address && <p>{doc.address}</p>}<div className="fb-title"><h2>Payslip for {doc.label}</h2></div></header>
              <dl className="fb-who"><div><dt>Name</dt><dd>{s.name}</dd></div><div><dt>Employee no.</dt><dd>{s.employeeNo}</dd></div><div><dt>Designation</dt><dd>{s.designation ?? "—"}</dd></div><div><dt>Department</dt><dd>{s.department ?? "—"}</dd></div><div><dt>Days in month</dt><dd>{doc.days}</dd></div><div><dt>Loss of pay days</dt><dd>{s.lopDays}</dd></div></dl>
              <table><thead><tr><th>Earnings</th><th className="r">₹</th><th>Deductions</th><th className="r">₹</th></tr></thead><tbody>
                {Array.from({ length: rows }, (_, i) => <tr key={i}><td>{e[i]?.[0] ?? ""}</td><td className="r">{e[i] ? inr(e[i][1]) : ""}</td><td>{d[i]?.[0] ?? ""}</td><td className="r">{d[i] ? inr(d[i][1]) : ""}</td></tr>)}
                {s.lopAmount > 0 && <tr><td /><td /><td>Loss of pay ({s.lopDays} days)</td><td className="r">{inr(s.lopAmount)}</td></tr>}</tbody>
                <tfoot><tr><td>Gross earnings</td><td className="r">{inr(s.gross)}</td><td>Total deductions</td><td className="r">{inr(s.deductions + s.lopAmount)}</td></tr></tfoot></table>
              <p className="fb-net">Net pay <b>₹{inr(s.net)}</b></p><footer className="fb-sign"><div><i />Employee signature</div><div><i />Authorised signatory</div><p>This payslip is generated from the college&apos;s payroll records.</p></footer></section>); })}</div>
        </ReportPrint>
      </div>
    </ModuleFrame>
  );
}
