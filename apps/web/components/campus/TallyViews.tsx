import Link from "next/link";
import { ArrowRight, CheckCircle2, Scale, ShieldAlert } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { ensureDefaultAccounts, ensureDefaultVoucherTypes } from "@/app/org/campus/finance/tally-actions";
import { StaffSalariesBoard } from "./StaffSalariesBoard";
import { LedgerCard } from "./LedgerCard";
import {
  DeleteBudgetButton,
  DeleteVoucherButton,
  NewAccountForm,
  NewBudgetForm,
  NewPayrollRunForm,
  NewVoucherForm,
  SyncErpButton,
  type VoucherTypeOpt,
} from "./TallyForms";

const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const fmtDate = (d: Date | string | null) => {
  if (!d) return "—";
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? String(d) : dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const Empty = ({ title, body }: { title: string; body: string }) => (
  <div className="cos-card border-dashed px-6 py-12 text-center">
    <p className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{title}</p>
    <p className="mx-auto mt-1 text-[13px] text-[var(--m-muted)]">{body}</p>
  </div>
);

/** End-to-end Tally-style accounting & interactive Payroll/Budget views inside Finance. */
export async function TallyView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  // ------------------------------------------------------------------ Interactive Salary Runs
  if (view === "payroll") {
    const [runs, [configured]] = await Promise.all([
      campusQueryParams<{ id: string; month: string; status: string; payslips: string; net: string; paid_on: Date | null }>(
        `select r.id, r.month, r.status,
                (select count(*) from fin.payslips p where p.run_id=r.id)::text payslips,
                (select coalesce(sum((p.basic+p.hra+p.other_allowance+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='earning'))-(p.pf+p.esi+p.professional_tax+p.tds+p.other_deduction+(select coalesce(sum(x.amount),0) from fin.payslip_extras x where x.payslip_id=p.id and x.kind='deduction'))),0) from fin.payslips p where p.run_id=r.id)::text net,
                r.paid_on
           from fin.payroll_runs r
          where r.college_id=$1
          order by r.month desc`,
        [collegeId]
      ),
      campusQueryParams<{ set_n: string; total_n: string }>(
        `select (select count(*) from fin.salary_structures x where x.college_id=$1)::text set_n,
                (select count(*) from hr.staff h where h.college_id=$1 and h.status<>'resigned')::text total_n`,
        [collegeId]
      ),
    ]);

    return (
      <div className="flex flex-col gap-5" style={tintStyle("finance")}>
        <div className="cos-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={Number(configured.set_n) > 0 ? "ok" : "warn"}>
              {configured.set_n} / {configured.total_n} staff salaries set
            </Pill>
            <span className="text-[var(--m-muted)]">
              Workflow: Set salaries → Run monthly payroll → Review &amp; Approve → Mark paid (auto-books to Expenses and the books).
            </span>
          </div>
          <Link href="/org/campus/finance?v=salaries" className="inline-flex items-center gap-1 font-semibold text-[var(--m-accent-ink)] hover:text-[var(--m-ink)]">
            Set staff salaries <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        {canEdit && <NewPayrollRunForm />}

        {runs.length === 0 ? (
          <Empty
            title="No salary runs yet"
            body="First enter salaries under Staff salaries, then choose a month above and click Run payroll."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {runs.map((r) => (
              <Link
                key={r.id}
                href={`/org/campus/finance/payroll/${r.id}`}
                className="cos-card cos-lift flex h-full flex-col gap-3 p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="cos-mono text-[11px] font-semibold text-[var(--m-muted)]">PAYROLL RUN</span>
                    <h3 className="font-lp-display text-[19px] font-semibold text-[var(--m-ink)]">{r.month}</h3>
                  </div>
                  <Pill tone={r.status === "paid" ? "ok" : r.status === "approved" ? "info" : "warn"}>
                    {pretty(r.status)}
                  </Pill>
                </div>
                <p className="cos-num text-[24px] leading-none text-[#0c1020]">{inr(r.net)}</p>
                <p className="mt-auto text-[12px] text-[var(--m-muted)]">
                  {r.payslips} payslips{r.paid_on ? ` · Paid ${fmtDate(r.paid_on)}` : " · Click to review / approve / pay"}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Interactive Staff Salaries Cards
  if (view === "salaries") {
    const rows = await campusQueryParams<{
      id: string;
      full_name: string;
      employee_no: string | null;
      designation: string | null;
      department: string | null;
      is_set: boolean;
      gross: string;
      deductions: string;
    }>(
      `select h.id, u.full_name, h.employee_no, h.designation, d.name department,
              (x.staff_id is not null) is_set,
              coalesce(x.basic+x.hra+x.other_allowance, 0)::text gross,
              coalesce(x.pf+x.esi+x.professional_tax+x.tds+x.other_deduction, 0)::text deductions
         from hr.staff h
         join platform.users u on u.id=h.user_id
         left join acad.departments d on d.id=h.department_id
         left join fin.salary_structures x on x.staff_id=h.id
        where h.college_id=$1 and h.status<>'resigned'
        order by (x.staff_id is null) desc, u.full_name
        limit 500`,
      [collegeId]
    );
    return (
      <div style={tintStyle("finance")}>
        <StaffSalariesBoard
          rows={rows.map((r) => ({
            id: r.id,
            fullName: r.full_name,
            employeeNo: r.employee_no,
            designation: r.designation,
            department: r.department,
            isSet: r.is_set,
            gross: Number(r.gross),
            deductions: Number(r.deductions),
          }))}
        />
      </div>
    );
  }

  // ------------------------------------------------------------------ Interactive Budgets Cards
  if (view === "budgets") {
    const [depts, rows] = await Promise.all([
      campusQueryParams<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]),
      campusQueryParams<{ id: string; period: string; department: string | null; category: string | null; amount: string; note: string | null; spent: string }>(
        `select b.id, b.period, d.name department, b.category, b.amount::text, b.note,
                (select coalesce(sum(coalesce(e.paid_amount,e.approved_amount,e.estimated_amount)),0)
                   from fin.expenses e
                  where e.college_id=b.college_id
                    and e.status in ('approved','paid')
                    and to_char(coalesce(e.paid_on,e.created_at),'YYYY-MM')=b.period
                    and (b.department_id is null or e.department_id=b.department_id)
                    and (b.category is null or e.category=b.category))::text spent
           from fin.budgets b
           left join acad.departments d on d.id=b.department_id
          where b.college_id=$1
          order by b.period desc, b.updated_at desc`,
        [collegeId]
      ),
    ]);

    return (
      <div className="flex flex-col gap-5" style={tintStyle("finance")}>
        {canEdit && <NewBudgetForm departments={depts} />}
        {rows.length === 0 ? (
          <Empty title="No budget has been set" body="Click Set budget above to allocate monthly spending limits by department or category." />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((b) => {
              const amt = Number(b.amount);
              const spent = Number(b.spent);
              const left = amt - spent;
              const pct = amt > 0 ? Math.min(100, Math.round((spent / amt) * 100)) : 0;
              return (
                <article key={b.id} className="cos-card flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="cos-mono text-[11px] font-semibold text-[var(--m-muted)]">{b.period}</span>
                      <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">
                        {b.department ?? "All college"}
                      </h3>
                      <p className="text-[12px] capitalize text-[var(--m-muted)]">{b.category ?? "All categories"}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Pill tone={left < 0 ? "bad" : pct >= 80 ? "warn" : "ok"}>{pct}% used</Pill>
                      {canEdit && <DeleteBudgetButton id={b.id} />}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--m-rule)] bg-[#faf9f5] p-3 text-[12px]">
                    <div><p className="text-[var(--m-off)]">Budget</p><p className="cos-num text-[17px] text-[var(--m-ink)]">{inr(amt)}</p></div>
                    <div><p className="text-[var(--m-off)]">Spent</p><p className="cos-num text-[17px] text-[#0c1020]">{inr(spent)}</p></div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--m-ground)]">
                    <div className={`cos-bar h-full rounded-full ${left < 0 ? "bg-[#dc2626]" : pct >= 80 ? "bg-[#d97706]" : "bg-[#4361ee]"}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className={`cos-mono mt-auto text-[11.5px] font-semibold ${left < 0 ? "text-[#b42318]" : "text-[#0c1020]"}`}>
                    {left < 0 ? `Over budget by ${inr(-left)}` : `${inr(left)} remaining`}
                  </p>
                  {b.note && <p className="text-[12px] text-[var(--m-muted)]">{b.note}</p>}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return null;
}
