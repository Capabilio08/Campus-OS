import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, MapPin } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { EmptyState, Pill } from "@/components/org/ui";
import { StatCard, Surface, tintStyle } from "@/components/campus/Cards";
import { KV } from "@/components/campus/ProfileKit";
import { DataTable, type TableRow } from "@/components/campus/DataTable";
import { MarkPaid } from "@/components/campus/LibraryForms";

export const metadata: Metadata = { title: "Book — Campus OS" };
const dmy = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : null);

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const P = [collegeId, id];
  const [b] = await campusQueryParams<{ title: string; author: string | null; isbn: string | null; category: string | null; publisher: string | null; copies: number; location: string | null; shelf: string | null; purchased_on: Date | null; price: string | null; vendor: string | null }>(
    "select title, author, isbn, category, publisher, copies, location, shelf, purchased_on, price, vendor from library.books where college_id=$1 and id=$2", P);
  if (!b) notFound();
  const hist = await campusQueryParams<{ id: string; sid: string | null; stid: string | null; full_name: string; kind: string; issued_on: Date; due_on: Date; returned_on: Date | null; late_days: number; fine: string; damage_charge: string; fine_paid: boolean; return_condition: string | null; condition_note: string | null }>(
    `select i.id, s.id sid, h.id stid, coalesce(s.full_name, u.full_name) full_name, case when i.student_id is null then 'Staff' else 'Student' end kind, i.issued_on, i.due_on, i.returned_on, i.late_days, i.fine, i.damage_charge, i.fine_paid, i.return_condition, i.condition_note
       from library.issues i left join sis.students s on s.id=i.student_id left join hr.staff h on h.id=i.staff_id left join platform.users u on u.id=h.user_id where i.college_id=$1 and i.book_id=$2 order by i.issued_on desc`, P);
  const out = hist.filter((h) => !h.returned_on);
  const today = Date.now();
  const rows: TableRow[] = hist.map((h) => ({
    ...(h.sid ? { sid: h.sid } : { stid: h.stid }), full_name: h.full_name, type: h.kind, issued_on: h.issued_on.toISOString(), due_on: h.due_on.toISOString(), returned_on: h.returned_on?.toISOString() ?? null,
    on_time: h.returned_on ? (h.late_days > 0 ? `${h.late_days} days late` : "On time") : today > h.due_on.getTime() ? "Overdue" : "Out", condition: h.return_condition, fine: Number(h.fine) + Number(h.damage_charge), note: h.condition_note,
  }));
  const owed = hist.filter((h) => h.returned_on && !h.fine_paid && Number(h.fine) + Number(h.damage_charge) > 0);
  return (
    <div className="flex flex-col gap-6" style={tintStyle("library")}>
      <header className="cos-card p-6 pt-8">
        <Link href="/org/campus/library?v=books" className="font-lp-body text-[12.5px] font-bold text-app-muted hover:text-app-charcoal">← Catalogue</Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-5">
          <div className="flex items-center gap-4"><span className="cos-chip h-16 w-16"><BookOpen size={30} strokeWidth={2} /></span>
            <div><h1 className="o-serif text-[30px] leading-tight text-app-charcoal">{b.title}</h1><p className="font-lp-body text-[14px] text-app-muted">{[b.author, b.category, b.isbn && `ISBN ${b.isbn}`].filter(Boolean).join("  |  ")}</p></div></div>
          <p className="inline-flex items-center gap-2 rounded-2xl bg-[#fffdf8]/80 px-4 py-3 font-lp-body text-[14px] font-bold text-app-charcoal"><MapPin size={16} aria-hidden="true" />{[b.location, b.shelf && `Shelf ${b.shelf}`].filter(Boolean).join(", ") || "Location not recorded"}</p>
        </div>
      </header>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard tint="library" label="Copies owned" value={b.copies} /><StatCard tint="library" label="On the shelf" value={Math.max(0, b.copies - out.length)} /><StatCard tint="library" label="Out on issue" value={out.length} /><StatCard tint="library" label="Times borrowed" value={hist.length} />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Surface tint="library" title="Purchase"><KV items={[["Bought on", dmy(b.purchased_on)], ["Price per copy", b.price ? `₹${Number(b.price).toLocaleString("en-IN")}` : null], ["Bought from", b.vendor], ["Publisher", b.publisher]]} /></Surface>
        <Surface tint="library" title="Who has it now">
          {out.length === 0 ? <p className="font-lp-body text-[13.5px] text-app-muted">Every copy is on the shelf.</p> : <ul className="flex flex-col gap-2">{out.map((o) => <li key={o.id} className="flex items-center justify-between gap-3 font-lp-body text-[14px]"><Link href={o.sid ? `/org/campus/students/${o.sid}` : `/org/campus/faculty/${o.stid}`} className="font-bold text-app-charcoal hover:underline">{o.full_name}</Link><span className="text-app-muted">due {dmy(o.due_on)}</span></li>)}</ul>}
        </Surface>
      </div>
      {owed.length > 0 && <Surface tint="library" title="Fines still to collect"><ul className="flex flex-col gap-2">{owed.map((o) => <li key={o.id} className="flex items-center justify-between gap-3 font-lp-body text-[14px]"><span className="font-bold text-app-charcoal">{o.full_name} <Pill tone="warn">₹{(Number(o.fine) + Number(o.damage_charge)).toLocaleString("en-IN")}</Pill></span><MarkPaid issueId={o.id} /></li>)}</ul></Surface>}
      <h2 className="font-lp-body text-[15px] font-extrabold text-app-charcoal">Borrowing history</h2>
      {rows.length ? <DataTable noun="loans" rows={rows} columns={[{ key: "full_name", label: "Borrower" }, { key: "type", label: "Type" }, { key: "issued_on", label: "Issued" }, { key: "due_on", label: "Due" }, { key: "returned_on", label: "Returned" }, { key: "on_time", label: "Returned on time" }, { key: "condition", label: "Condition" }, { key: "fine", label: "Fine" }, { key: "note", label: "Note" }]} /> : <EmptyState title="Never borrowed" body="Nobody has borrowed this book yet." />}
    </div>
  );
}
