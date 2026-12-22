import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { canViewIndividualFaculty } from "@/lib/org/roles";
import { loadFacultyOverview } from "@/lib/staff/overview";
import { INTERVENTIONS, currentMonth, departmentRollup, monthRange } from "@/lib/staff/report";
import { NEEDS_ATTENTION, STATUS_LABEL, STATUS_NOTE } from "@/lib/staff/status";
import { PrintButton } from "@/components/staff/KitActions";
import "@/components/staff/staff.css";

export const metadata: Metadata = { title: "Monthly faculty report — Campus OS" };

export default async function FacultyReportPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { ctx, service } = await orgPageContext();
  // names individuals, so leadership and admin only (never a HOD)
  if (!canViewIndividualFaculty(ctx.role)) notFound();
  const sp = await searchParams;
  const month = monthRange(sp.month ?? "") ? (sp.month as string) : currentMonth();
  const range = monthRange(month)!;
  const { staff, totals } = await loadFacultyOverview(service, ctx, new Date(), range);
  const depts = departmentRollup(staff);
  const attention = staff.filter((s) => NEEDS_ATTENTION.includes(s.status));
  const stamp = new Date().toLocaleDateString("en-IN", { dateStyle: "long" });

  return (
    <div className="staff-ui staff-embed">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/org/faculty" className="inline-flex items-center gap-1 text-[13px] text-[var(--m-muted)] hover:text-[var(--m-ink)]"><ArrowLeft size={15} aria-hidden />Faculty</Link>
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex items-center gap-2" action="/org/faculty/report">
            <label className="text-[13px] font-bold">Month <input type="month" name="month" defaultValue={month} className="o-input ml-1 font-normal" /></label>
            <button type="submit" className="o-btn-ghost">Show</button>
          </form>
          <a href={`/api/org/faculty/report?month=${month}`} className="o-btn-ghost inline-flex items-center gap-2"><Download size={15} aria-hidden />Excel (CSV)</a>
          <PrintButton label="Save as PDF" />
        </div>
      </div>

      <article className="st-sheet p-8">
        <header>
          <p className="text-[13px] text-[var(--m-muted)]">{ctx.institutionName}</p>
          <h1 className="st-serif mt-1 text-[30px] font-semibold leading-tight">Faculty development report, {range.label}</h1>
          <p className="mt-1 text-[13px] text-[var(--m-muted)]">Prepared {stamp} for the college management. This report is about learning and support. It is not an appraisal, and no one should be judged on a score or on inactivity alone.</p>
        </header>

        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["Faculty", totals.staff], ["Subject checks taken (all time)", totals.checksTaken], ["Average check score", totals.averageScore === null ? "None yet" : `${totals.averageScore}%`], ["Modules passed this month", staff.reduce((n, s) => n + s.modulesInPeriod, 0)]].map(([k, v]) => (
            <div key={String(k)} className="rounded-xl bg-[var(--m-ground)] p-4"><p className="st-serif text-[26px] font-semibold leading-none">{v}</p><p className="mt-1 text-[12px] leading-tight text-[var(--m-muted)]">{k}</p></div>
          ))}
        </section>

        <section className="mt-8 print:break-inside-avoid">
          <h2 className="st-serif text-[20px] font-semibold">By department</h2>
          <table className="mt-3 w-full border-collapse text-left text-[13.5px]">
            <thead><tr className="text-[12px] text-[var(--m-muted)]"><th scope="col" className="pb-2 pr-3 font-bold">Department</th><th scope="col" className="pb-2 pr-3 font-bold">Staff</th><th scope="col" className="pb-2 pr-3 font-bold">Checks</th><th scope="col" className="pb-2 pr-3 font-bold">Average score</th><th scope="col" className="pb-2 pr-3 font-bold">Modules passed this month</th><th scope="col" className="pb-2 font-bold">Need support</th></tr></thead>
            <tbody>{depts.map((d) => <tr key={d.branch} className="border-t border-[var(--m-rule)]"><td className="py-2 pr-3 font-bold">{d.branch}</td><td className="py-2 pr-3">{d.staff}</td><td className="py-2 pr-3">{d.checksTaken}</td><td className="py-2 pr-3">{d.averageScore === null ? "None yet" : `${d.averageScore}%`}</td><td className="py-2 pr-3">{d.modulesInPeriod}</td><td className="py-2">{d.needAttention}</td></tr>)}</tbody>
          </table>
        </section>

        <section className="mt-8">
          <h2 className="st-serif text-[20px] font-semibold">Each faculty member</h2>
          <table className="mt-3 w-full border-collapse text-left text-[13px]">
            <thead><tr className="text-[12px] text-[var(--m-muted)]"><th scope="col" className="pb-2 pr-3 font-bold">Name</th><th scope="col" className="pb-2 pr-3 font-bold">Subjects</th><th scope="col" className="pb-2 pr-3 font-bold">Check score</th><th scope="col" className="pb-2 pr-3 font-bold">Passed this month</th><th scope="col" className="pb-2 pr-3 font-bold">Attempts</th><th scope="col" className="pb-2 pr-3 font-bold">Branch modules</th><th scope="col" className="pb-2 pr-3 font-bold">Active minutes</th><th scope="col" className="pb-2 font-bold">Status</th></tr></thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.membershipId} className="border-t border-[var(--m-rule)] align-top print:break-inside-avoid">
                  <td className="py-2 pr-3 font-bold">{s.name}<span className="block text-[11.5px] font-normal text-[var(--m-muted)]">{s.branch ?? ""}</span></td>
                  <td className="py-2 pr-3">{s.subjects.length === 0 ? "None" : s.subjects.map((x) => x.title).join(", ")}</td>
                  <td className="py-2 pr-3">{s.averageScore === null ? "Not taken" : `${s.averageScore}%`}</td>
                  <td className="py-2 pr-3">{s.modulesInPeriod}</td>
                  <td className="py-2 pr-3">{s.attemptsInPeriod}</td>
                  <td className="py-2 pr-3">{s.trackModulesPassed}</td>
                  <td className="py-2 pr-3">{s.minutesInPeriod}</td>
                  <td className="py-2">{STATUS_LABEL[s.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mt-8 print:break-inside-avoid">
          <h2 className="st-serif text-[20px] font-semibold">Where support could help</h2>
          {attention.length === 0 ? <p className="mt-2 text-[14px] text-[var(--m-muted)]">No one is flagged this month.</p> : (
            <ul className="mt-3 space-y-4">
              {attention.map((s) => (
                <li key={s.membershipId}>
                  <p className="text-[14.5px] font-bold">{s.name}: {STATUS_LABEL[s.status]}</p>
                  <p className="text-[13px] text-[var(--m-muted)]">{STATUS_NOTE[s.status]}</p>
                  <ul className="mt-1 list-disc pl-5 text-[13.5px]">{INTERVENTIONS[s.status].map((i) => <li key={i}>{i}</li>)}</ul>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-[12.5px] text-[var(--m-muted)]">A flag is a prompt to talk, not a conclusion. A person flagged here should be able to explain their situation before any decision is made.</p>
        </section>
      </article>
    </div>
  );
}
