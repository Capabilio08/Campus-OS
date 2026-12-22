import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId } from "@/lib/campus/db";
import { loadPayroll } from "@/lib/campus/finance/payroll-doc";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { ReportPrint } from "@/components/campus/ReportPrint";
import "@/components/campus/finance-books.css";

export const metadata: Metadata = { title: "Salary statement — Campus OS" };
const inr = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The salary statement: one printable register of everyone's pay for the month, with a column to sign for it. */
export default async function SalaryStatement({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (!access.money || (ctx.kind !== "admin" && ctx.kind !== "leader")) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  const doc = collegeId ? await loadPayroll(collegeId, id) : null;
  if (!doc) notFound();
  const t = (k: "gross" | "lopAmount" | "deductions" | "net") => doc.slips.reduce((a, s) => a + s[k], 0);
  return (
    <ModuleFrame moduleKey="finance" activeKey="payroll">
      <div className="flex flex-col gap-4">
        <div className="fb-prbar"><Link href={`/org/campus/finance/payroll/${id}`} className="at-back">← The payroll</Link><Link href={`/org/campus/finance/payroll/${id}/payslips`} className="o-btn o-btn-ghost">Individual payslips</Link><a href={`/api/campus/finance/payroll?run=${id}`} className="o-btn o-btn-ghost">Bank transfer sheet (CSV)</a></div>
        <ReportPrint report="Salary statement" asOn={`${doc.month}-01`}>
          <article className="fb-report wide">
            <header className="fb-lh"><h1>{doc.college}</h1>{doc.address && <p>{doc.address}</p>}<div className="fb-title"><h2>Salary statement</h2><p>For the month of {doc.label} {doc.status !== "paid" && <span>· {doc.status.replace("_", " ")}</span>}</p><small>All amounts in rupees (₹)</small></div></header>
            <table><thead><tr><th>No.</th><th>Employee</th><th>Designation</th><th className="r">Gross</th><th className="r">LOP days</th><th className="r">LOP amount</th><th className="r">Deductions</th><th className="r">Net pay</th><th>Signature</th></tr></thead>
              <tbody>{doc.slips.map((s, i) => <tr key={s.employeeNo}><td>{i + 1}</td><td>{s.name}<br /><small>{s.employeeNo}{s.department ? ` · ${s.department}` : ""}</small></td><td>{s.designation ?? ""}</td><td className="r">{inr(s.gross)}</td><td className="r">{s.lopDays || ""}</td><td className="r">{s.lopAmount ? inr(s.lopAmount) : ""}</td><td className="r">{inr(s.deductions)}</td><td className="r"><b>{inr(s.net)}</b></td><td className="sig" /></tr>)}</tbody>
              <tfoot><tr><td /><td>Total for {doc.slips.length} staff</td><td /><td className="r">{inr(t("gross"))}</td><td /><td className="r">{inr(t("lopAmount"))}</td><td className="r">{inr(t("deductions"))}</td><td className="r">{inr(t("net"))}</td><td /></tr></tfoot></table>
            <footer className="fb-sign"><div><i />Prepared by</div><div><i />Finance officer</div><div><i />Principal</div><p>Net pay is gross pay less loss of pay and deductions. Loss of pay is worked out on {doc.days} days.</p></footer>
          </article>
        </ReportPrint>
      </div>
    </ModuleFrame>
  );
}
