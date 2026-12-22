import { NextResponse } from "next/server";
import { campusAdmin } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";
import { decryptPii } from "@/lib/campus/pii-read";

export interface GuardianInfo {
  name: string;
  relation: string;
  phone: string | null;
  email: string | null;
}

/** Returns a student's parent/guardian contact details (decrypted server-side) for PTM & digital gate pass forms. */
export async function GET(req: Request) {
  const studentId = new URL(req.url).searchParams.get("studentId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) {
    return NextResponse.json({ student: null, guardians: [] }, { status: 400 });
  }
  try {
    const { collegeId } = await campusAdmin();
    const [[stu], gRows] = await Promise.all([
      campusQueryParams<{
        id: string;
        full_name: string;
        roll_no: string | null;
        department_id: string | null;
        phone_enc: string | null;
      }>(
        `select s.id, s.full_name, s.roll_no, p.department_id, s.phone_enc
           from sis.students s
           left join acad.programs p on p.id=s.program_id
          where s.college_id=$1 and s.id=$2
          limit 1`,
        [collegeId, studentId]
      ),
      campusQueryParams<{
        name: string;
        relation: string;
        phone_enc: string | null;
        email: string | null;
      }>(
        `select name, relation, phone_enc, email
           from sis.guardians
          where college_id=$1 and student_id=$2
          order by (relation='father') desc, (phone_enc is not null) desc, name`,
        [collegeId, studentId]
      ),
    ]);

    if (!stu) return NextResponse.json({ student: null, guardians: [] }, { status: 404 });

    const guardians: GuardianInfo[] = gRows.map((g) => ({
      name: g.name,
      relation: g.relation,
      phone: decryptPii(g.phone_enc),
      email: g.email,
    }));

    return NextResponse.json({
      student: {
        id: stu.id,
        fullName: stu.full_name,
        rollNo: stu.roll_no,
        departmentId: stu.department_id,
        phone: decryptPii(stu.phone_enc),
      },
      guardians,
    });
  } catch {
    return NextResponse.json({ student: null, guardians: [] }, { status: 403 });
  }
}
