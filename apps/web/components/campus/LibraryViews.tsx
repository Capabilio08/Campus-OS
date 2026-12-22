import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState } from "@/components/org/ui";
import {
  BookCardGrid,
  FineCardGrid,
  LoanCardGrid,
  OverdueCardGrid,
  type BookCardItem,
  type FineCardItem,
  type LoanCardItem,
  type OverdueCardItem,
} from "./LibraryCards";

const iso = (d: Date | string | null) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);

/** Card-only Library workspace: Catalogue, Loans log, Overdue alerts, and Fines to collect. */
export async function LibraryBoards({
  collegeId,
  view,
  canEdit,
}: {
  collegeId: string;
  view: string;
  canEdit: boolean;
}) {
  if (view === "issues") {
    const raw = await campusQueryParams<{
      id: string;
      bid: string;
      sid: string | null;
      title: string;
      full_name: string | null;
      issued_on: Date | null;
      due_on: Date | null;
      returned_on: Date | null;
      state: "out" | "overdue" | "returned";
      timing: string;
      condition: string | null;
      fine: string | null;
    }>(
      `select i.id, b.id bid, s.id sid, b.title, coalesce(s.full_name, u.full_name) full_name,
              i.issued_on, i.due_on, i.returned_on,
              case when i.returned_on is null then case when i.due_on < current_date then 'overdue' else 'out' end else 'returned' end state,
              case when i.returned_on is null then case when i.due_on < current_date then 'Overdue' else 'Out' end when i.late_days > 0 then i.late_days::text || 'd late' else 'On time' end timing,
              i.return_condition condition,
              (coalesce(i.fine, 0) + coalesce(i.damage_charge, 0))::text fine
         from library.issues i
         join library.books b on b.id=i.book_id
         left join sis.students s on s.id=i.student_id
         left join hr.staff h on h.id=i.staff_id
         left join platform.users u on u.id=h.user_id
        where i.college_id=$1
        order by i.issued_on desc
        limit 1000`,
      [collegeId]
    );
    if (raw.length === 0) return <EmptyState title="No loans yet" body="Issue a book from the Issue desk to see loan records here." />;
    const rows: LoanCardItem[] = raw.map((r) => ({
      id: r.id,
      bookId: r.bid,
      studentId: r.sid,
      title: r.title,
      borrower: r.full_name ?? "Borrower",
      issuedOn: iso(r.issued_on),
      dueOn: iso(r.due_on),
      returnedOn: iso(r.returned_on),
      state: r.state,
      timing: r.timing,
      condition: r.condition,
      fine: Number(r.fine ?? 0),
    }));
    return <LoanCardGrid rows={rows} />;
  }

  if (view === "overdue") {
    const raw = await campusQueryParams<{
      id: string;
      bid: string;
      sid: string | null;
      title: string;
      full_name: string | null;
      due_on: Date | null;
      days_late: string;
      fine: string | null;
    }>(
      `select i.id, b.id bid, s.id sid, b.title, coalesce(s.full_name, u.full_name) full_name,
              i.due_on,
              (current_date - i.due_on)::text days_late,
              ((current_date - i.due_on) * coalesce((select fine_per_day from library.settings where college_id=$1), 2))::text fine
         from library.issues i
         join library.books b on b.id=i.book_id
         left join sis.students s on s.id=i.student_id
         left join hr.staff h on h.id=i.staff_id
         left join platform.users u on u.id=h.user_id
        where i.college_id=$1 and i.returned_on is null and i.due_on < current_date
        order by i.due_on asc
        limit 1000`,
      [collegeId]
    );
    if (raw.length === 0) return <EmptyState title="No overdue books" body="Every issued book is still within its return deadline." />;
    const rows: OverdueCardItem[] = raw.map((r) => ({
      id: r.id,
      bookId: r.bid,
      studentId: r.sid,
      title: r.title,
      borrower: r.full_name ?? "Borrower",
      dueOn: iso(r.due_on),
      daysLate: Number(r.days_late ?? 0),
      fine: Number(r.fine ?? 0),
    }));
    return <OverdueCardGrid rows={rows} />;
  }

  if (view === "fines") {
    const raw = await campusQueryParams<{
      id: string;
      bid: string;
      sid: string | null;
      title: string;
      full_name: string | null;
      returned_on: Date | null;
      late_days: string;
      fine: string | null;
      damage_charge: string | null;
      condition: string | null;
    }>(
      `select i.id, b.id bid, s.id sid, b.title, coalesce(s.full_name, u.full_name) full_name,
              i.returned_on, coalesce(i.late_days, 0)::text late_days,
              coalesce(i.fine, 0)::text fine,
              coalesce(i.damage_charge, 0)::text damage_charge,
              i.return_condition condition
         from library.issues i
         join library.books b on b.id=i.book_id
         left join sis.students s on s.id=i.student_id
         left join hr.staff h on h.id=i.staff_id
         left join platform.users u on u.id=h.user_id
        where i.college_id=$1 and i.returned_on is not null and not i.fine_paid and (coalesce(i.fine, 0) + coalesce(i.damage_charge, 0)) > 0
        order by i.returned_on desc
        limit 1000`,
      [collegeId]
    );
    if (raw.length === 0) return <EmptyState title="No fines waiting" body="All returned late fees and damage charges have been settled." />;
    const rows: FineCardItem[] = raw.map((r) => ({
      id: r.id,
      bookId: r.bid,
      studentId: r.sid,
      title: r.title,
      borrower: r.full_name ?? "Borrower",
      returnedOn: iso(r.returned_on),
      lateDays: Number(r.late_days ?? 0),
      fine: Number(r.fine ?? 0),
      damageCharge: Number(r.damage_charge ?? 0),
      condition: r.condition,
    }));
    return <FineCardGrid rows={rows} canEdit={canEdit} />;
  }

  // Catalogue default tab
  const raw = await campusQueryParams<{
    id: string;
    title: string;
    author: string;
    category: string;
    kept: string;
    copies: string;
    on_shelf: string;
  }>(
    `select b.id, b.title, b.author, b.category,
            concat_ws(', ', b.location, b.shelf) kept,
            b.copies::text,
            (b.copies - (select count(*) from library.issues i where i.book_id=b.id and i.returned_on is null))::text on_shelf
       from library.books b
      where b.college_id=$1
      order by b.title
      limit 1000`,
    [collegeId]
  );
  if (raw.length === 0) return <EmptyState title="Library catalogue is empty" body="Add books from the Add books tab to populate the catalogue." />;
  const rows: BookCardItem[] = raw.map((r) => ({
    id: r.id,
    title: r.title,
    author: r.author ?? "Unknown",
    category: r.category ?? "General",
    kept: r.kept ?? "",
    copies: Number(r.copies ?? 0),
    onShelf: Math.max(0, Number(r.on_shelf ?? 0)),
  }));
  const categories = [...new Set(rows.map((r) => r.category))].sort();
  return <BookCardGrid rows={rows} categories={categories} />;
}
