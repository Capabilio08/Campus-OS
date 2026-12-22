import { NextResponse } from "next/server";
import { campusAdmin } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";

/** The finance desk's student lookup: type a name, roll or admission number, then pull the student's dues to fill a receipt. Principal and vice principal only. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  try {
    const { collegeId } = await campusAdmin();
    const id = url.searchParams.get("id");
    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
      const [student] = await campusQueryParams<{ id: string; name: string; roll: string | null; admission: string; email: string | null; programme: string | null; status: string }>(
        "select s.id, s.full_name name, s.roll_no roll, s.admission_no admission, s.email, p.name programme, s.status from sis.students s left join acad.programs p on p.id=s.program_id where s.id=$1 and s.college_id=$2", [id, collegeId]);
      if (!student) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const [dues, recent] = await Promise.all([
        campusQueryParams<{ ledgerId: string; feeType: string; description: string; dueOn: string | null; due: number; paid: number; overdue: boolean }>(
          "select id \"ledgerId\", fee_type \"feeType\", description, to_char(due_on,'YYYY-MM-DD') \"dueOn\", amount_due::float8 due, amount_paid::float8 paid, (due_on < current_date) overdue from fin.fee_ledger where college_id=$1 and student_id=$2 and status in ('due','partial') order by due_on nulls last, fee_type", [collegeId, id]),
        campusQueryParams<{ amount: number; method: string; on: string; reference: string | null }>("select amount::float8 amount, method, to_char(paid_at,'YYYY-MM-DD') \"on\", reference from fin.payments where college_id=$1 and student_id=$2 and status='settled' order by paid_at desc limit 5", [collegeId, id]),
      ]);
      return NextResponse.json({ student, dues, recent });
    }
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60).replace(/[%_]/g, "");
    if (q.length < 1) return NextResponse.json({ results: [] });
    const results = await campusQueryParams<{ id: string; name: string; roll: string | null; programme: string | null; outstanding: number }>(
      `select s.id, s.full_name name, coalesce(s.roll_no, s.admission_no) roll, p.name programme, coalesce((select sum(l.amount_due - l.amount_paid) from fin.fee_ledger l where l.student_id=s.id and l.status in ('due','partial')), 0)::float8 outstanding
         from sis.students s left join acad.programs p on p.id=s.program_id where s.college_id=$1 and (s.full_name ilike $2 or s.roll_no ilike $2 or s.admission_no ilike $2 or s.email ilike $2) order by (s.roll_no ilike $2 or s.admission_no ilike $2) desc, s.full_name limit 8`, [collegeId, `%${q}%`]);
    return NextResponse.json({ results });
  } catch { return NextResponse.json({ error: "Not allowed" }, { status: 403 }); }
}
