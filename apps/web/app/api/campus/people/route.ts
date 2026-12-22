import { NextResponse } from "next/server";
import { campusAdmin } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";

/** Type-ahead for the people pickers. Principal and vice principal only; always scoped to their own college. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const k = url.searchParams.get("kind");
  const kind = k === "staff" ? "staff" : k === "book" ? "book" : "student";
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 1) return NextResponse.json({ results: [] });
  try {
    const { collegeId } = await campusAdmin();
    const like = `%${q.replace(/[%_]/g, "")}%`;
    if (kind === "book") {
      const books = await campusQueryParams<{ id: string; name: string; sub: string }>(
        `select b.id, b.title name, concat_ws(' | ', b.author, 'Kept: ' || concat_ws(', ', b.location, b.shelf), (b.copies - (select count(*) from library.issues i where i.book_id=b.id and i.returned_on is null))::text || ' of ' || b.copies::text || ' in') sub
           from library.books b where b.college_id=$1 and (b.title ilike $2 or b.isbn ilike $2 or b.author ilike $2) order by b.title limit 10`, [collegeId, like]);
      return NextResponse.json({ results: books });
    }
    const results = kind === "student"
      ? await campusQueryParams<{ id: string; name: string; sub: string }>(
          `select s.id, s.full_name name, concat_ws(' · ', coalesce(s.roll_no, s.admission_no), p.name, s.email) sub
             from sis.students s
             left join acad.programs p on p.id=s.program_id
            where s.college_id=$1
              and (s.full_name ilike $2 or s.roll_no ilike $2 or s.admission_no ilike $2 or s.email ilike $2)
            order by s.full_name limit 12`, [collegeId, like])
      : await campusQueryParams<{ id: string; name: string; sub: string }>(
          `select h.id, u.full_name name, concat_ws(' · ', h.employee_no, h.designation) sub from hr.staff h join platform.users u on u.id=h.user_id
            where h.college_id=$1 and h.status='active' and (u.full_name ilike $2 or h.employee_no ilike $2) order by u.full_name limit 12`, [collegeId, like]);
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ results: [] }, { status: 403 });
  }
}
