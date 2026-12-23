import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQuery } from "@/lib/campus/db";
import { EmptyState, PageHeader } from "@/components/org/ui";
import { StatCard, Surface, tintStyle } from "@/components/campus/Cards";
import { IssueForm, ReturnRow, SettingsForm } from "@/components/campus/LibraryForms";
import { BookOpen, Clock, IndianRupee } from "lucide-react";

export const metadata: Metadata = { title: "Issue and return — Campus OS" };

interface Open { id: string; title: string; borrower: string; due: string; late: number; rate: number }

export default async function LibraryDeskPage() {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin") notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const [[set], open, [unpaid]] = await Promise.all([
    campusQuery<{ fine_per_day: string; loan_days: number; max_books: number }>("select fine_per_day, loan_days, max_books from library.settings where college_id=$1", collegeId),
    campusQuery<Open>(`select i.id, b.title, coalesce(s.full_name, u.full_name) borrower, to_char(i.due_on,'DD Mon YYYY') due, greatest(0, current_date - i.due_on)::int late, (select fine_per_day from library.settings where college_id=$1)::float rate
        from library.issues i join library.books b on b.id=i.book_id left join sis.students s on s.id=i.student_id left join hr.staff h on h.id=i.staff_id left join platform.users u on u.id=h.user_id
       where i.college_id=$1 and i.returned_on is null order by i.due_on limit 200`, collegeId),
    campusQuery<{ n: string; amt: string }>("select count(*) n, coalesce(sum(fine+damage_charge),0) amt from library.issues where college_id=$1 and returned_on is not null and fine_paid=false and fine+damage_charge>0", collegeId),
  ]);
  const rate = Number(set?.fine_per_day ?? 2);
  const late = open.filter((o) => o.late > 0).length;
  return (
    <ModuleFrame moduleKey="library" activeKey="desk">
<div className="flex flex-col gap-6" style={tintStyle("library")}>
      <PageHeader title="Issue and return" subtitle="Lend a book, take it back, check its condition and collect any late fee or damage charge." />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard tint="library" icon={BookOpen} label="Out on issue" value={open.length} />
        <StatCard tint="library" icon={Clock} label="Overdue now" value={late} />
        <StatCard tint="library" icon={IndianRupee} label="Fines still to collect" value={`₹${Number(unpaid?.amt ?? 0).toLocaleString("en-IN")}`} hint={`${unpaid?.n ?? 0} returned books`} />
        <StatCard tint="library" label="Late fee per day" value={`₹${rate}`} hint={`${set?.loan_days ?? 14} days to keep a book`} />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="flex flex-col gap-5">
          <Surface tint="library" title="Issue a book"><IssueForm loanDays={set?.loan_days ?? 14} /></Surface>
          <Surface tint="library" title="Library rules"><SettingsForm fine={rate} days={set?.loan_days ?? 14} max={set?.max_books ?? 3} /></Surface>
        </div>
        <Surface tint="library" title="Books out now">
          {open.length === 0 ? <EmptyState title="No book is out" body="Issued books appear here until they are returned." /> : (
            <ul className="flex flex-col gap-3">{open.map((o) => <ReturnRow key={o.id} issueId={o.id} title={o.title} borrower={o.borrower} due={o.due} lateDays={o.late} estFine={o.late * o.rate} />)}</ul>
          )}
        </Surface>
      </div>
    </div>
    </ModuleFrame>
  );
}
