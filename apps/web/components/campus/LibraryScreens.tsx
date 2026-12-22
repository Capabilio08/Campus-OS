import Link from "next/link";
import { BookOpen, LibraryBig } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { LibraryBoards } from "./LibraryViews";
import "./academics.css";
import "./attendance.css";
import "./results.css";
import "./research.css";
import "./campus-places.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const go = (v: string) => `/org/campus/library?v=${v}`;
const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const COPY: Record<string, [string, string]> = {
  books: ["Catalogue", "Every title the library owns, where it is kept and whether a copy is free."], issues: ["Loans log", "Every book issued, who has it and when it is due or came back."], overdue: ["Overdue", "Books that should have come back, and how many days late."], fines: ["Fines to collect", "Late and damage charges still unpaid."],
};

export async function LibraryView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  if (view === "overview") return <Overview collegeId={collegeId} />;
  const [k] = await q<{ titles: number; copies: number; out: number; overdue: number; fines: number; fine_n: number }>(
    `select (select count(*)::int from library.books where college_id=$1) titles, (select coalesce(sum(copies),0)::int from library.books where college_id=$1) copies, (select count(*)::int from library.issues where college_id=$1 and returned_on is null) out,
            (select count(*)::int from library.issues where college_id=$1 and returned_on is null and due_on < current_date) overdue, (select coalesce(sum(fine+damage_charge),0)::float8 from library.issues where college_id=$1 and not fine_paid and (fine>0 or damage_charge>0)) fines,
            (select count(*)::int from library.issues where college_id=$1 and not fine_paid and (fine>0 or damage_charge>0)) fine_n`, [collegeId]);
  const stats = ({ books: [{ n: k.titles, l: "titles" }, { n: k.copies, l: "copies" }], issues: [{ n: k.out, l: "out now" }], overdue: [{ n: k.overdue, l: "overdue" }], fines: [{ n: inr(k.fines), l: "to collect" }, { n: k.fine_n, l: "unpaid" }] } as Record<string, { n: string | number; l: string }[]>)[view] ?? [];
  const [title, hint] = COPY[view] ?? COPY.books;
  return <div className="flex flex-col gap-5"><Banner title={title} hint={hint} stats={stats}><Link href="/org/campus/library/desk" className="o-btn">Issue desk</Link></Banner><LibraryBoards collegeId={collegeId} view={view} canEdit={canEdit} /></div>;
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [[k], popular, months, cats, soon] = await Promise.all([
    q<{ titles: number; copies: number; out: number; overdue: number; fines: number; today: number }>(
      `select (select count(*)::int from library.books where college_id=$1) titles, (select coalesce(sum(copies),0)::int from library.books where college_id=$1) copies, (select count(*)::int from library.issues where college_id=$1 and returned_on is null) out,
              (select count(*)::int from library.issues where college_id=$1 and returned_on is null and due_on < current_date) overdue, (select coalesce(sum(fine+damage_charge),0)::float8 from library.issues where college_id=$1 and not fine_paid and (fine>0 or damage_charge>0)) fines,
              (select count(*)::int from library.issues where college_id=$1 and issued_on = current_date) today`, [collegeId]),
    q<{ id: string; title: string; author: string | null; n: number }>("select b.id, b.title, b.author, count(*)::int n from library.issues i join library.books b on b.id=i.book_id where i.college_id=$1 group by b.id order by n desc, b.title limit 6", [collegeId]),
    q<{ m: string; ym: string; n: number }>("select to_char(date_trunc('month', issued_on),'Mon') m, to_char(date_trunc('month', issued_on),'YYYY-MM') ym, count(*)::int n from library.issues where college_id=$1 and issued_on >= date_trunc('month', current_date) - interval '5 months' group by 1,2 order by 2", [collegeId]),
    q<{ category: string; titles: number; out: number }>("select coalesce(nullif(b.category,''),'Other') category, count(distinct b.id)::int titles, count(i.id) filter (where i.returned_on is null)::int out from library.books b left join library.issues i on i.book_id=b.id where b.college_id=$1 group by 1 order by 3 desc, 2 desc limit 6", [collegeId]),
    q<{ id: string; title: string; who: string | null; due: Date; days: number }>("select i.id, b.title, coalesce(s.full_name, u.full_name) who, i.due_on due, (i.due_on - current_date)::int days from library.issues i join library.books b on b.id=i.book_id left join sis.students s on s.id=i.student_id left join hr.staff h on h.id=i.staff_id left join platform.users u on u.id=h.user_id where i.college_id=$1 and i.returned_on is null and i.due_on between current_date and current_date + 3 order by i.due_on limit 6", [collegeId]),
  ]);
  const avail = Math.max(0, k.copies - k.out), pct = k.copies ? Math.round((100 * avail) / k.copies) : 0, peak = Math.max(1, ...months.map((m) => m.n)), peakC = Math.max(1, ...cats.map((c) => c.out));
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={k.copies === 0 ? "none" : pct >= 50 ? "good" : pct >= 25 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${pct * 3.6}deg, #eee9df 0)` }}><div><b>{k.copies ? `${pct}%` : "—"}</b><small>copies on the shelf</small></div></div>
        <div className="at-hbody"><small>Library</small><h2>{k.copies ? `${k.titles} titles, ${k.out} books out, ${k.overdue} overdue` : "Add the library's first books"}</h2><p>{k.copies ? `${k.copies.toLocaleString("en-IN")} copies in all, ${avail.toLocaleString("en-IN")} on the shelf. ${inr(k.fines)} in fines is still to collect. ${k.today} book${k.today === 1 ? " was" : "s were"} issued today.` : "Catalogue the books, issue them at the desk and follow every return."}</p>
          <div className="at-hk"><Link href={go("books")}><b>{k.titles}</b><small>titles</small></Link><Link href={go("issues")}><b>{k.out}</b><small>out now</small></Link><Link href={go("overdue")} data-tone={k.overdue ? "bad" : undefined}><b>{k.overdue}</b><small>overdue</small></Link><Link href={go("fines")} data-tone={k.fines ? "mid" : undefined}><b>{inr(k.fines)}</b><small>fines to collect</small></Link></div></div>
      </section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Books issued each month</h2><Link href="/org/campus/library/desk">Issue desk</Link></div>
          {months.length === 0 ? <p className="at-note">No loans yet.</p> : <div className="rs-hist">{months.map((m) => <div key={m.ym}><em>{m.n}</em><i data-g="b" style={{ height: `${Math.max(4, (100 * m.n) / peak)}%` }} /><small>{m.m}</small></div>)}</div>}</section>
        <section className="at-panel"><div className="at-head"><h2>Most borrowed</h2><small>all time</small></div>
          {popular.length === 0 ? <p className="at-note"><BookOpen size={15} aria-hidden style={{ display: "inline" }} /> Nothing borrowed yet.</p> : <ol className="lb-books">{popular.map((b, i) => <li key={b.id}><b>{i + 1}</b><span><b>{b.title}</b><small>{b.author ?? "Author not set"}</small></span><em>{b.n} loans</em></li>)}</ol>}</section>
      </div>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Due back in the next 3 days</h2><Link href={go("issues")}>Loans log</Link></div>
          {soon.length === 0 ? <p className="at-note"><LibraryBig size={15} aria-hidden style={{ display: "inline" }} /> Nothing falls due in the next three days.</p> : <ul className="iv-list">{soon.map((s) => <li key={s.id}><em>{s.days === 0 ? "Today" : `${s.days} day${s.days === 1 ? "" : "s"}`}</em><span><b>{s.title}</b><small>{s.who ?? "Borrower not set"}</small></span><time>{s.due.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</time></li>)}</ul>}</section>
        <section className="at-panel"><div className="at-head"><h2>By subject</h2><small>books out against titles</small></div>
          {cats.map((c) => <div key={c.category} className="at-dept wide"><span style={{ textTransform: "capitalize" }}>{c.category}<small>{c.titles} titles</small></span><div className="at-track"><i data-tone="good" style={{ width: `${Math.max(3, (100 * c.out) / peakC)}%` }} /></div><b>{c.out}</b></div>)}</section>
      </div>
    </div>
  );
}
